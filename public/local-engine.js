// Autonomous client-side fallback engine for static hosting (GitHub Pages)
// Syncs across open browser tabs in real time via BroadcastChannel + localStorage.

const STORAGE_KEY = 'mira_i_papa_v2_static_db';
const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mira_i_papa_sync') : null;

export const SEED_STORE = {
  name: 'Мира и Папа',
  subtitle: 'Свежие продукты у дома • Доставка за 25–35 мин',
  phone: '+7 (999) 555-01-23',
  address: 'Магазин у дома «Мира и Папа»',
  freeDeliveryFrom: 1000,
  deliveryFee: 99,
  workingHours: '08:00 – 23:00'
};

export const SEED_PRODUCTS = [
  { id: 'p1', name: 'Помидоры розовые фермерские', category: 'Овощи и фрукты', price: 289, oldPrice: 339, unit: 'кг', weighted: true, step: 0.5, minQty: 0.5, inStock: true, hit: true, emoji: '🍅', accent: '#FEE2E2', image: 'https://images.unsplash.com/photo-1546470427-e26264be0b11?auto=format&fit=crop&w=420&q=80', description: 'Сладкие, мясистые, отбираем вручную' },
  { id: 'p2', name: 'Огурцы хрустящие короткие', category: 'Овощи и фрукты', price: 179, oldPrice: null, unit: 'кг', weighted: true, step: 0.5, minQty: 0.5, inStock: true, hit: false, emoji: '🥒', accent: '#DCFCE7', image: 'https://images.unsplash.com/photo-1604977042946-1eecc30f269e?auto=format&fit=crop&w=420&q=80', description: 'Свежий сбор, ароматные и тонкокожие' },
  { id: 'p3', name: 'Яблоки Гала отборные', category: 'Овощи и фрукты', price: 149, oldPrice: 175, unit: 'кг', weighted: true, step: 0.5, minQty: 0.5, inStock: true, hit: true, emoji: '🍎', accent: '#FFEDD5', image: 'https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?auto=format&fit=crop&w=420&q=80', description: 'Сочные, сладкие, хрустящие' },
  { id: 'p4', name: 'Бананы спелые Эквадор', category: 'Овощи и фрукты', price: 159, oldPrice: null, unit: 'кг', weighted: true, step: 0.5, minQty: 0.5, inStock: true, hit: true, emoji: '🍌', accent: '#FEF9C3', image: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=420&q=80', description: 'Отборные жёлтые бананы' },
  { id: 'p5', name: 'Авокадо Хасс спелое', category: 'Овощи и фрукты', price: 169, oldPrice: 199, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: true, emoji: '🥑', accent: '#ECFCCB', image: 'https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?auto=format&fit=crop&w=420&q=80', description: 'Мягкое, готово к тостам и салатам' },
  { id: 'p6', name: 'Картофель мытый молодой', category: 'Овощи и фрукты', price: 89, oldPrice: null, unit: 'кг', weighted: true, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🥔', accent: '#FEF3C7', image: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=420&q=80', description: 'Чистый, ровный, тонкая кожура' },
  { id: 'p7', name: 'Молоко фермерское 3.2%', category: 'Молочное и сыры', price: 98, oldPrice: null, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: true, emoji: '🥛', accent: '#E0F2FE', image: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=420&q=80', description: 'Бутылка 1 л, утренний завоз' },
  { id: 'p8', name: 'Творог домашний 5%', category: 'Молочное и сыры', price: 119, oldPrice: 135, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🥣', accent: '#F1F5F9', image: 'https://images.unsplash.com/photo-1628088062854-d1870b4553da?auto=format&fit=crop&w=420&q=80', description: '200 г, мягкий рассыпчатый' },
  { id: 'p9', name: 'Сыр Российский выдержанный', category: 'Молочное и сыры', price: 780, oldPrice: 860, unit: 'кг', weighted: true, step: 0.2, minQty: 0.2, inStock: true, hit: true, emoji: '🧀', accent: '#FEF3C7', image: 'https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?auto=format&fit=crop&w=420&q=80', description: 'Отрежем свежий кусок на весах' },
  { id: 'p10', name: 'Яйца куриные С1 отборные', category: 'Молочное и сыры', price: 129, oldPrice: null, unit: 'уп', weighted: false, step: 1, minQty: 1, inStock: true, hit: true, emoji: '🥚', accent: '#FFFBEB', image: 'https://images.unsplash.com/photo-1582722872445-44dc5f7e3c8f?auto=format&fit=crop&w=420&q=80', description: 'Упаковка 10 шт, яркий желток' },
  { id: 'p11', name: 'Сметана деревенская 20%', category: 'Молочное и сыры', price: 109, oldPrice: null, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🍶', accent: '#F8FAFC', image: 'https://images.unsplash.com/photo-1563636619-e9143da7973b?auto=format&fit=crop&w=420&q=80', description: 'Стакан 300 г, густая натуральная' },
  { id: 'p12', name: 'Масло сливочное 82.5%', category: 'Молочное и сыры', price: 189, oldPrice: 215, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🧈', accent: '#FEF9C3', image: 'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?auto=format&fit=crop&w=420&q=80', description: 'Пачка 180 г, ГОСТ из свежих сливок' },
  { id: 'p13', name: 'Батон нарезной свежий', category: 'Хлеб и выпечка', price: 54, oldPrice: null, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: true, emoji: '🥖', accent: '#FEF3C7', image: 'https://images.unsplash.com/photo-1549931319-a545dcf3bc73?auto=format&fit=crop&w=420&q=80', description: '400 г, мягкий, утренняя выпечка' },
  { id: 'p14', name: 'Хлеб Бородинский ремесленный', category: 'Хлеб и выпечка', price: 68, oldPrice: null, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🍞', accent: '#F5E6D3', image: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=420&q=80', description: '350 г, на закваске с кориандром' },
  { id: 'p15', name: 'Круассан сливочный тёплый', category: 'Хлеб и выпечка', price: 89, oldPrice: 109, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: true, emoji: '🥐', accent: '#FFEDD5', image: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=420&q=80', description: 'Слоёный, хрустящий, 75 г' },
  { id: 'p16', name: 'Лаваш армянский тонкий', category: 'Хлеб и выпечка', price: 64, oldPrice: null, unit: 'уп', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🫓', accent: '#FEF3C7', image: 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?auto=format&fit=crop&w=420&q=80', description: '2 листа, свежий без дрожжей' },
  { id: 'p17', name: 'Куриная грудка охлаждённая', category: 'Мясо и птица', price: 369, oldPrice: 410, unit: 'кг', weighted: true, step: 0.5, minQty: 0.5, inStock: true, hit: true, emoji: '🍗', accent: '#FFE4E6', image: 'https://images.unsplash.com/photo-1604503468506-a8da13d82791?auto=format&fit=crop&w=420&q=80', description: 'Филе без кожи, взвесим по факту' },
  { id: 'p18', name: 'Фарш домашний говядина/свинина', category: 'Мясо и птица', price: 499, oldPrice: null, unit: 'кг', weighted: true, step: 0.5, minQty: 0.5, inStock: true, hit: false, emoji: '🥩', accent: '#FEE2E2', image: 'https://images.unsplash.com/photo-1588168333986-5078d3ae3976?auto=format&fit=crop&w=420&q=80', description: 'Свежая прокрутка, без добавок' },
  { id: 'p19', name: 'Сосиски молочные ГОСТ', category: 'Мясо и птица', price: 259, oldPrice: 299, unit: 'уп', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🌭', accent: '#FFEDD5', image: 'https://images.unsplash.com/photo-1595436065982-84fa400d8d8e?auto=format&fit=crop&w=420&q=80', description: 'Упаковка 420 г, нежные' },
  { id: 'p20', name: 'Колбаса Докторская варёная', category: 'Мясо и птица', price: 540, oldPrice: null, unit: 'кг', weighted: true, step: 0.3, minQty: 0.3, inStock: true, hit: false, emoji: '🥓', accent: '#FCE7F3', image: 'https://images.unsplash.com/photo-1625937286074-9ca519d5d9df?auto=format&fit=crop&w=420&q=80', description: 'Нарежем или отрежем нужный вес' },
  { id: 'p21', name: 'Спагетти из твёрдых сортов', category: 'Бакалея', price: 89, oldPrice: null, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🍝', accent: '#FFEDD5', image: 'https://images.unsplash.com/photo-1551462147-ff29053bfc14?auto=format&fit=crop&w=420&q=80', description: '450 г, итальянская рецептура' },
  { id: 'p22', name: 'Гречка ядрица отборная', category: 'Бакалея', price: 105, oldPrice: 125, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🌾', accent: '#F5E6D3', image: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=420&q=80', description: '900 г, чистая, быстро варится' },
  { id: 'p23', name: 'Масло оливковое Extra Virgin', category: 'Бакалея', price: 589, oldPrice: 679, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🫒', accent: '#ECFCCB', image: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=420&q=80', description: '500 мл, первый холодный отжим' },
  { id: 'p24', name: 'Кофе в зёрнах Арабика 100%', category: 'Бакалея', price: 449, oldPrice: 520, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: true, emoji: '☕', accent: '#E7E5E4', image: 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?auto=format&fit=crop&w=420&q=80', description: '250 г, средняя обжарка, мягкий вкус' },
  { id: 'p25', name: 'Вода питьевая артезианская', category: 'Напитки', price: 49, oldPrice: null, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '💧', accent: '#E0F2FE', image: 'https://images.unsplash.com/photo-1560023907-5f339617ea30?auto=format&fit=crop&w=420&q=80', description: '1.5 л, без газа, мягкая' },
  { id: 'p26', name: 'Сок апельсиновый 100%', category: 'Напитки', price: 169, oldPrice: 195, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: true, emoji: '🍊', accent: '#FFEDD5', image: 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=420&q=80', description: '1 л, с мякотью, без сахара' },
  { id: 'p27', name: 'Морс клюквенный домашний', category: 'Напитки', price: 145, oldPrice: null, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🧃', accent: '#FCE7F3', image: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=420&q=80', description: '1 л, из северных ягод' },
  { id: 'p28', name: 'Шоколад тёмный 70% какао', category: 'Сладости и снеки', price: 139, oldPrice: 169, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🍫', accent: '#F5E6D3', image: 'https://images.unsplash.com/photo-1511381939415-e44015466834?auto=format&fit=crop&w=420&q=80', description: 'Плитка 90 г, насыщенный вкус' },
  { id: 'p29', name: 'Печенье овсяное с шоколадом', category: 'Сладости и снеки', price: 119, oldPrice: null, unit: 'уп', weighted: false, step: 1, minQty: 1, inStock: true, hit: false, emoji: '🍪', accent: '#FEF3C7', image: 'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?auto=format&fit=crop&w=420&q=80', description: '250 г, мягкое, к чаю' },
  { id: 'p30', name: 'Мороженое пломбир ванильный', category: 'Сладости и снеки', price: 279, oldPrice: 319, unit: 'шт', weighted: false, step: 1, minQty: 1, inStock: true, hit: true, emoji: '🍨', accent: '#E0F2FE', image: 'https://images.unsplash.com/photo-1570197788417-0e82375c9371?auto=format&fit=crop&w=420&q=80', description: 'Ведёрко 450 г, в термопакете' }
];

export const SEED_PICKERS = [
  { id: 'pk1', name: 'Марина Иванова', phone: '+7 (999) 401-10-10', active: true },
  { id: 'pk2', name: 'Оксана Соколова', phone: '+7 (999) 402-20-20', active: true }
];

export const SEED_COURIERS = [
  { id: 'c1', name: 'Алексей Смирнов', phone: '+7 (999) 111-22-33', transport: 'Велосипед', status: 'available', completedCount: 18, totalCollected: 24650, selfRegistered: false },
  { id: 'c2', name: 'Дмитрий Волков', phone: '+7 (999) 222-33-44', transport: 'Авто', status: 'available', completedCount: 14, totalCollected: 19820, selfRegistered: false },
  { id: 'c3', name: 'Сергей Козлов', phone: '+7 (999) 333-44-55', transport: 'Самокат', status: 'offline', completedCount: 9, totalCollected: 11240, selfRegistered: false }
];

function defaultDB() {
  return {
    version: 2,
    store: structuredClone(SEED_STORE),
    nextOrderSeq: 2001,
    products: structuredClone(SEED_PRODUCTS),
    pickers: structuredClone(SEED_PICKERS),
    couriers: structuredClone(SEED_COURIERS),
    orders: []
  };
}

function loadDB() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const db = defaultDB();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      return db;
    }
    const parsed = JSON.parse(raw);
    if (!parsed.version || parsed.version < 2) {
      const db = defaultDB();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      return db;
    }
    return parsed;
  } catch {
    return defaultDB();
  }
}

function saveDB(db, eventName = 'state_update', extra = {}) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  const payload = { event: eventName, ...extra, state: toPublic(db) };
  if (bc) bc.postMessage(payload);
  listeners.forEach((fn) => fn(payload));
}

function toPublic(db) {
  return {
    store: db.store,
    products: db.products,
    pickers: db.pickers,
    couriers: db.couriers,
    orders: db.orders,
    network: {
      port: 0,
      ips: [],
      primaryUrl: window.location.origin + window.location.pathname.replace(/\/$/, ''),
      staticMode: true
    }
  };
}

function recalc(order, store) {
  let subtotal = 0;
  for (const item of order.items) {
    if (item.unavailable) {
      item.lineTotal = 0;
    } else {
      const qty = Number(item.actualQty ?? item.requestedQty) || 0;
      item.lineTotal = Math.round(item.price * qty);
      subtotal += item.lineTotal;
    }
  }
  order.subtotal = subtotal;
  order.deliveryFee = subtotal === 0 || subtotal >= store.freeDeliveryFrom ? 0 : store.deliveryFee;
  order.finalTotal = subtotal + order.deliveryFee;
}

const listeners = new Set();
if (bc) {
  bc.onmessage = (e) => {
    listeners.forEach((fn) => fn(e.data));
  };
}

export function subscribeLocal(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function localApi(url, method = 'GET', body = null) {
  const db = loadDB();
  const now = new Date().toISOString();

  if (method === 'GET' && url === '/api/state') {
    return toPublic(db);
  }

  if (method === 'POST' && url === '/api/reset-demo') {
    const fresh = defaultDB();
    saveDB(fresh, 'state_update');
    return { ok: true };
  }

  if (method === 'POST' && url === '/api/orders') {
    const orderItems = [];
    for (const reqItem of body.items || []) {
      const prod = db.products.find((p) => p.id === reqItem.productId);
      if (!prod) continue;
      const qty = Math.max(prod.minQty || 0.1, Number(reqItem.qty) || 1);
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
    const order = {
      id: `MP-${db.nextOrderSeq++}`,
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
    recalc(order, db.store);
    order.estimatedTotal = order.finalTotal;
    if (order.paymentStatus === 'paid') order.paidAmount = order.finalTotal;
    db.orders.unshift(order);
    saveDB(db, 'new_order', { orderId: order.id });
    return { order };
  }

  const orderMatch = url.match(/^\/api\/orders\/([^/]+)$/);
  if (method === 'PATCH' && orderMatch) {
    const orderId = decodeURIComponent(orderMatch[1]);
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Заказ не найден');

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
      recalc(order, db.store);
    }

    if ('pickerId' in body) {
      const pk = db.pickers.find((p) => p.id === body.pickerId);
      order.pickerId = pk ? pk.id : null;
      order.pickerName = pk ? pk.name : null;
    }

    if ('courierId' in body) {
      const c = db.couriers.find((x) => x.id === body.courierId);
      order.courierId = c ? c.id : null;
      order.courierName = c ? c.name : null;
      order.courierPhone = c ? c.phone : null;
    }

    if (body.paymentStatus) {
      order.paymentStatus = body.paymentStatus;
      if (body.paymentStatus === 'paid') {
        order.paidMethod = body.paidMethod || order.paymentMethod;
        order.paidAt = now;
        order.paidAmount = order.finalTotal;
      }
    }

    if (body.status && body.status !== order.status) {
      order.status = body.status;
      order.history.push({ status: body.status, at: now, actor: body.actor || 'Система' });
      if (order.courierId) {
        const c = db.couriers.find((x) => x.id === order.courierId);
        if (c) {
          if (body.status === 'assigned_courier' || body.status === 'delivering') c.status = 'busy';
          else if (body.status === 'delivered') {
            c.completedCount = (c.completedCount || 0) + 1;
            c.totalCollected = (c.totalCollected || 0) + (order.finalTotal || 0);
            c.status = 'available';
          } else if (body.status === 'cancelled' || body.status === 'ready') {
            c.status = 'available';
          }
        }
      }
    }

    order.updatedAt = now;
    saveDB(db, 'order_updated', { orderId: order.id, status: order.status });
    return { order };
  }

  if (method === 'POST' && url === '/api/products') {
    const price = Math.max(1, Math.round(Number(body.price) || 0));
    const oldPrice = body.oldPrice ? Math.round(Number(body.oldPrice)) : null;
    const weighted = Boolean(body.weighted);
    const product = {
      id: `p_${Date.now()}`,
      name: String(body.name || '').trim(),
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
    db.products.unshift(product);
    saveDB(db, 'state_update');
    return { product };
  }

  const prodMatch = url.match(/^\/api\/products\/([^/]+)$/);
  if (prodMatch) {
    const prodId = decodeURIComponent(prodMatch[1]);
    const idx = db.products.findIndex((p) => p.id === prodId);
    if (idx === -1) throw new Error('Товар не найден');
    if (method === 'DELETE') {
      db.products.splice(idx, 1);
      saveDB(db, 'state_update');
      return { ok: true };
    }
    const prod = db.products[idx];
    if (typeof body.inStock === 'boolean') prod.inStock = body.inStock;
    if (typeof body.hit === 'boolean') prod.hit = body.hit;
    if (typeof body.weighted === 'boolean') {
      prod.weighted = body.weighted;
      prod.unit = body.weighted ? 'кг' : String(body.unit || prod.unit || 'шт');
    } else if (body.unit) {
      prod.unit = String(body.unit).trim();
    }
    if (body.step !== undefined) {
      const s = Number(body.step);
      if (!Number.isNaN(s) && s > 0) { prod.step = s; prod.minQty = s; }
    }
    if (body.price !== undefined) prod.price = Math.max(1, Math.round(Number(body.price)));
    if ('oldPrice' in body) {
      const op = body.oldPrice ? Math.round(Number(body.oldPrice)) : null;
      prod.oldPrice = op && op > prod.price ? op : null;
    }
    if (body.category) prod.category = String(body.category).trim();
    if (body.name) prod.name = String(body.name).trim();
    if (body.description !== undefined) prod.description = String(body.description).trim();
    if (body.emoji !== undefined && String(body.emoji).trim()) prod.emoji = String(body.emoji).trim();
    if (body.image !== undefined) prod.image = String(body.image).trim();
    saveDB(db, 'state_update');
    return { product: prod };
  }

  if (method === 'POST' && url === '/api/couriers') {
    const courier = {
      id: `c_${Date.now()}`,
      name: String(body.name || '').trim(),
      phone: String(body.phone || '').trim(),
      transport: String(body.transport || 'Пеший').trim(),
      status: 'available',
      completedCount: 0,
      totalCollected: 0,
      selfRegistered: Boolean(body.selfRegistered)
    };
    db.couriers.unshift(courier);
    saveDB(db, 'state_update');
    return { courier };
  }

  const cMatch = url.match(/^\/api\/couriers\/([^/]+)$/);
  if (method === 'PATCH' && cMatch) {
    const cid = decodeURIComponent(cMatch[1]);
    const c = db.couriers.find((x) => x.id === cid);
    if (!c) throw new Error('Курьер не найден');
    if (body.status) c.status = body.status;
    saveDB(db, 'state_update');
    return { courier: c };
  }

  if (method === 'POST' && url === '/api/pickers') {
    const picker = {
      id: `pk_${Date.now()}`,
      name: String(body.name || '').trim(),
      phone: String(body.phone || '').trim(),
      active: true
    };
    db.pickers.push(picker);
    saveDB(db, 'state_update');
    return { picker };
  }

  throw new Error('Unknown endpoint');
}
