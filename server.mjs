import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { getState, loadState, saveState, resetState, recalcOrderTotals } from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '0.0.0.0';

loadState();

const sseClients = new Set();

function getLocalIPs() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function getPublicPayload() {
  const st = getState();
  const ips = getLocalIPs();
  return {
    store: st.store,
    products: st.products,
    pickers: st.pickers,
    couriers: st.couriers,
    orders: st.orders,
    network: {
      port: PORT,
      ips,
      primaryUrl: ips[0] ? `http://${ips[0]}:${PORT}` : `http://localhost:${PORT}`
    }
  };
}

function broadcast(eventName, extra = {}) {
  const payload = JSON.stringify({
    event: eventName,
    timestamp: new Date().toISOString(),
    ...extra,
    state: getPublicPayload()
  });
  for (const res of sseClients) {
    try {
      res.write(`event: ${eventName}\ndata: ${payload}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2_000_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

const SPA_ROUTES = new Set(['/', '/store', '/admin', '/picker', '/courier']);

function serveStatic(req, res, pathname) {
  let filePath;
  if (SPA_ROUTES.has(pathname)) {
    filePath = path.join(PUBLIC_DIR, 'index.html');
  } else {
    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    filePath = path.join(PUBLIC_DIR, safePath);
  }

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60'
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, store: getState().store.name, version: 2 });
    }

    if (method === 'GET' && pathname === '/api/state') {
      return sendJson(res, 200, getPublicPayload());
    }

    if (method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive'
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ state: getPublicPayload() })}\n\n`);
      sseClients.add(res);

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          sseClients.delete(res);
        }
      }, 20000);

      req.on('close', () => {
        clearInterval(keepAlive);
        sseClients.delete(res);
      });
      return;
    }

    // Create new order
    if (method === 'POST' && pathname === '/api/orders') {
      const body = await readBody(req);
      const st = getState();

      if (!Array.isArray(body.items) || body.items.length === 0) {
        return sendJson(res, 400, { error: 'Корзина пуста' });
      }
      if (!body.address || !String(body.address).trim()) {
        return sendJson(res, 400, { error: 'Укажите адрес доставки' });
      }

      const orderItems = [];
      for (const reqItem of body.items) {
        const prod = st.products.find((p) => p.id === reqItem.productId);
        if (!prod) continue;
        const qty = Math.max(prod.minQty || 0.1, Number(reqItem.qty) || prod.minQty || 1);
        const roundedQty = prod.weighted ? Math.round(qty * 100) / 100 : Math.round(qty);
        orderItems.push({
          productId: prod.id,
          name: prod.name,
          emoji: prod.emoji,
          image: prod.image || '',
          price: prod.price,
          unit: prod.unit,
          weighted: prod.weighted,
          requestedQty: roundedQty,
          actualQty: roundedQty,
          picked: false,
          unavailable: false,
          lineTotal: Math.round(prod.price * roundedQty)
        });
      }

      if (orderItems.length === 0) {
        return sendJson(res, 400, { error: 'Выбранные товары не найдены' });
      }

      const now = new Date().toISOString();
      const orderId = `MP-${st.nextOrderSeq++}`;
      const order = {
        id: orderId,
        status: 'new',
        createdAt: now,
        updatedAt: now,
        customerName: String(body.customerName || 'Покупатель').trim(),
        customerPhone: String(body.customerPhone || '').trim(),
        address: String(body.address || '').trim(),
        apartment: String(body.apartment || '').trim(),
        entrance: String(body.entrance || '').trim(),
        floor: String(body.floor || '').trim(),
        comment: String(body.comment || '').trim(),
        replacementPolicy: body.replacementPolicy || 'call',
        paymentMethod: body.paymentMethod || 'card_courier',
        paymentStatus: body.paymentMethod === 'online' ? 'paid' : 'pending',
        paidMethod: body.paymentMethod === 'online' ? 'online' : null,
        paidAt: body.paymentMethod === 'online' ? now : null,
        paidAmount: 0,
        items: orderItems,
        subtotal: 0,
        deliveryFee: 0,
        estimatedTotal: 0,
        finalTotal: 0,
        pickerId: null,
        pickerName: null,
        courierId: null,
        courierName: null,
        courierPhone: null,
        history: [{ status: 'new', at: now, actor: 'Покупатель' }]
      };

      recalcOrderTotals(order, st.store);
      order.estimatedTotal = order.finalTotal;
      if (order.paymentStatus === 'paid') {
        order.paidAmount = order.finalTotal;
      }

      st.orders.unshift(order);
      saveState();
      broadcast('new_order', { orderId: order.id });
      return sendJson(res, 201, { order });
    }

    // Update order (status, items/weights, picker, courier, payment)
    const orderMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
    if (method === 'PATCH' && orderMatch) {
      const orderId = decodeURIComponent(orderMatch[1]);
      const body = await readBody(req);
      const st = getState();
      const order = st.orders.find((o) => o.id === orderId);
      if (!order) {
        return sendJson(res, 404, { error: 'Заказ не найден' });
      }

      const now = new Date().toISOString();

      // Update items
      if (Array.isArray(body.items)) {
        for (const patchItem of body.items) {
          const item = order.items.find((i) => i.productId === patchItem.productId);
          if (!item) continue;
          if (typeof patchItem.picked === 'boolean') item.picked = patchItem.picked;
          if (typeof patchItem.unavailable === 'boolean') {
            item.unavailable = patchItem.unavailable;
            if (item.unavailable) item.picked = false;
          }
          if (patchItem.actualQty !== undefined && patchItem.actualQty !== null) {
            const parsed = Number(patchItem.actualQty);
            if (!Number.isNaN(parsed) && parsed >= 0) {
              item.actualQty = item.weighted ? Math.round(parsed * 1000) / 1000 : Math.round(parsed);
            }
          }
        }
        recalcOrderTotals(order, st.store);
      }

      // Assign picker
      if ('pickerId' in body) {
        if (!body.pickerId) {
          order.pickerId = null;
          order.pickerName = null;
        } else {
          const picker = st.pickers.find((p) => p.id === body.pickerId);
          if (picker) {
            order.pickerId = picker.id;
            order.pickerName = picker.name;
          }
        }
      }

      // Assign courier
      if ('courierId' in body) {
        const prevCourierId = order.courierId;
        if (prevCourierId && prevCourierId !== body.courierId) {
          const prevC = st.couriers.find((c) => c.id === prevCourierId);
          if (prevC && prevC.status === 'busy') {
            const hasOther = st.orders.some(
              (o) => o.id !== order.id && o.courierId === prevCourierId && ['assigned_courier', 'delivering'].includes(o.status)
            );
            if (!hasOther) prevC.status = 'available';
          }
        }

        if (!body.courierId) {
          order.courierId = null;
          order.courierName = null;
          order.courierPhone = null;
        } else {
          const courier = st.couriers.find((c) => c.id === body.courierId);
          if (courier) {
            order.courierId = courier.id;
            order.courierName = courier.name;
            order.courierPhone = courier.phone;
          }
        }
      }

      // Payment confirmation
      if (body.paymentStatus) {
        order.paymentStatus = body.paymentStatus;
        if (body.paymentStatus === 'paid') {
          order.paidMethod = body.paidMethod || order.paymentMethod;
          order.paidAt = now;
          order.paidAmount = order.finalTotal;
        }
      }

      // Status transition (admin can set ANY allowed status)
      if (body.status && body.status !== order.status) {
        const allowed = ['new', 'picking', 'ready', 'assigned_courier', 'delivering', 'delivered', 'cancelled'];
        if (!allowed.includes(body.status)) {
          return sendJson(res, 400, { error: 'Некорректный статус' });
        }
        order.status = body.status;
        order.history.push({ status: body.status, at: now, actor: body.actor || 'Система' });

        if (order.courierId) {
          const courier = st.couriers.find((c) => c.id === order.courierId);
          if (courier) {
            if (body.status === 'assigned_courier' || body.status === 'delivering') {
              courier.status = 'busy';
            } else if (body.status === 'delivered') {
              courier.completedCount = (courier.completedCount || 0) + 1;
              courier.totalCollected = (courier.totalCollected || 0) + (order.finalTotal || 0);
              const hasOther = st.orders.some(
                (o) => o.id !== order.id && o.courierId === courier.id && ['assigned_courier', 'delivering'].includes(o.status)
              );
              if (!hasOther) courier.status = 'available';
            } else if (body.status === 'cancelled' || body.status === 'ready') {
              const hasOther = st.orders.some(
                (o) => o.id !== order.id && o.courierId === courier.id && ['assigned_courier', 'delivering'].includes(o.status)
              );
              if (!hasOther && courier.status === 'busy') courier.status = 'available';
            }
          }
        }
      }

      order.updatedAt = now;
      saveState();
      broadcast('order_updated', { orderId: order.id, status: order.status });
      return sendJson(res, 200, { order });
    }

    // Create product
    if (method === 'POST' && pathname === '/api/products') {
      const body = await readBody(req);
      const st = getState();
      if (!body.name || !String(body.name).trim()) {
        return sendJson(res, 400, { error: 'Укажите название товара' });
      }
      const price = Math.max(1, Math.round(Number(body.price) || 0));
      const oldPrice = body.oldPrice ? Math.round(Number(body.oldPrice)) : null;
      const weighted = Boolean(body.weighted);
      const product = {
        id: `p_${Date.now()}`,
        name: String(body.name).trim(),
        category: String(body.category || 'Новинки').trim(),
        price,
        oldPrice: oldPrice && oldPrice > price ? oldPrice : null,
        unit: weighted ? 'кг' : String(body.unit || 'шт'),
        weighted,
        step: weighted ? Number(body.step) || 0.5 : 1,
        minQty: weighted ? Number(body.step) || 0.5 : 1,
        inStock: true,
        hit: Boolean(body.hit),
        emoji: String(body.emoji || '🛒'),
        accent: '#F1F5F9',
        image: String(body.image || '').trim(),
        description: String(body.description || 'Свежий товар из магазина «Мира и папа»').trim()
      };
      st.products.unshift(product);
      saveState();
      broadcast('state_update');
      return sendJson(res, 201, { product });
    }

    // Update or delete product
    const prodMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
    if (prodMatch) {
      const prodId = decodeURIComponent(prodMatch[1]);
      const st = getState();
      const idx = st.products.findIndex((p) => p.id === prodId);
      if (idx === -1) return sendJson(res, 404, { error: 'Товар не найден' });

      if (method === 'DELETE') {
        st.products.splice(idx, 1);
        saveState();
        broadcast('state_update');
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'PATCH') {
        const body = await readBody(req);
        const prod = st.products[idx];
        if (typeof body.inStock === 'boolean') prod.inStock = body.inStock;
        if (typeof body.hit === 'boolean') prod.hit = body.hit;
        if (body.price !== undefined) {
          const p = Math.round(Number(body.price));
          if (!Number.isNaN(p) && p > 0) prod.price = p;
        }
        if ('oldPrice' in body) {
          const op = body.oldPrice ? Math.round(Number(body.oldPrice)) : null;
          prod.oldPrice = op && op > prod.price ? op : null;
        }
        if (body.name && String(body.name).trim()) prod.name = String(body.name).trim();
        if (body.category && String(body.category).trim()) prod.category = String(body.category).trim();
        if (body.description !== undefined) prod.description = String(body.description).trim();
        if (body.image !== undefined) prod.image = String(body.image).trim();
        saveState();
        broadcast('state_update');
        return sendJson(res, 200, { product: prod });
      }
    }

    // Create courier (admin OR self-registration!)
    if (method === 'POST' && pathname === '/api/couriers') {
      const body = await readBody(req);
      const st = getState();
      if (!body.name || !String(body.name).trim()) {
        return sendJson(res, 400, { error: 'Укажите имя курьера' });
      }
      const courier = {
        id: `c_${Date.now()}`,
        name: String(body.name).trim(),
        phone: String(body.phone || '+7 (999) 000-00-00').trim(),
        transport: String(body.transport || 'Пеший').trim(),
        status: 'available',
        completedCount: 0,
        totalCollected: 0,
        selfRegistered: Boolean(body.selfRegistered)
      };
      st.couriers.unshift(courier);
      saveState();
      broadcast('state_update');
      return sendJson(res, 201, { courier });
    }

    // Update courier
    const courierMatch = pathname.match(/^\/api\/couriers\/([^/]+)$/);
    if (method === 'PATCH' && courierMatch) {
      const courierId = decodeURIComponent(courierMatch[1]);
      const body = await readBody(req);
      const st = getState();
      const courier = st.couriers.find((c) => c.id === courierId);
      if (!courier) return sendJson(res, 404, { error: 'Курьер не найден' });

      if (['available', 'busy', 'offline'].includes(body.status)) {
        courier.status = body.status;
      }
      if (body.transport) courier.transport = String(body.transport).trim();
      if (body.phone) courier.phone = String(body.phone).trim();

      saveState();
      broadcast('state_update');
      return sendJson(res, 200, { courier });
    }

    // Create picker
    if (method === 'POST' && pathname === '/api/pickers') {
      const body = await readBody(req);
      const st = getState();
      if (!body.name || !String(body.name).trim()) {
        return sendJson(res, 400, { error: 'Укажите имя сборщика' });
      }
      const picker = {
        id: `pk_${Date.now()}`,
        name: String(body.name).trim(),
        phone: String(body.phone || '').trim(),
        active: true
      };
      st.pickers.push(picker);
      saveState();
      broadcast('state_update');
      return sendJson(res, 201, { picker });
    }

    // Reset demo data
    if (method === 'POST' && pathname === '/api/reset-demo') {
      resetState();
      broadcast('state_update');
      return sendJson(res, 200, { ok: true });
    }

    serveStatic(req, res, pathname);
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
});

server.listen(PORT, HOST, () => {
  const ips = getLocalIPs();
  console.log(`\n🛒 Сервер «Мира и папа» V2 запущен!`);
  console.log(`   Админ-панель: http://localhost:${PORT}/admin`);
  console.log(`   Сборщик:      http://localhost:${PORT}/picker`);
  console.log(`   Курьер:       http://localhost:${PORT}/courier`);
  console.log(`   Витрина:      http://localhost:${PORT}/`);
  if (ips.length > 0) {
    console.log(`\n📱 По Wi-Fi:`);
    for (const ip of ips) {
      console.log(`   http://${ip}:${PORT}/`);
    }
  }
  console.log('');
});
