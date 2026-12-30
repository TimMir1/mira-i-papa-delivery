// Real-time Cloud Firestore engine for «Мира и папа» V2
// Works seamlessly on Firebase Hosting, GitHub Pages, and any device over 4G/Wi-Fi.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';
import { SEED_STORE, SEED_PRODUCTS, SEED_PICKERS, SEED_COURIERS } from './local-engine.js';

export const FIREBASE_CONFIG = {
  projectId: 'mira-i-papa-delivery',
  appId: '1:554514021463:web:fd9676a7e6b8e956053712',
  storageBucket: 'mira-i-papa-delivery.firebasestorage.app',
  apiKey: 'AIzaSyB84CegC4j-4LJPk_dvEdQX93LBaWW33ow',
  authDomain: 'mira-i-papa-delivery.firebaseapp.com',
  messagingSenderId: '554514021463'
};

const app = initializeApp(FIREBASE_CONFIG);
const db = getFirestore(app);

const cache = {
  store: structuredClone(SEED_STORE),
  nextOrderSeq: 2001,
  products: [],
  pickers: [],
  couriers: [],
  orders: []
};

let prevOrderIds = new Set();
let prevOrderStatuses = new Map();
let initialized = false;
const listeners = new Set();

function toPublic() {
  return {
    store: cache.store,
    products: cache.products,
    pickers: cache.pickers,
    couriers: cache.couriers,
    orders: cache.orders,
    network: {
      port: 0,
      ips: [],
      primaryUrl: window.location.origin + window.location.pathname.replace(/\/(admin|store|picker|courier).*$/, '').replace(/\/$/, ''),
      cloudMode: true
    }
  };
}

function emit(eventName, extra = {}) {
  const payload = { event: eventName, ...extra, state: toPublic() };
  listeners.forEach((fn) => fn(payload));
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

async function seedIfEmpty() {
  const metaRef = doc(db, 'meta', 'store');
  const snap = await getDoc(metaRef);
  if (snap.exists()) return;

  const batch = writeBatch(db);
  batch.set(metaRef, { ...SEED_STORE, nextOrderSeq: 2001 });
  for (const p of SEED_PRODUCTS) {
    batch.set(doc(db, 'products', p.id), p);
  }
  for (const pk of SEED_PICKERS) {
    batch.set(doc(db, 'pickers', pk.id), pk);
  }
  for (const c of SEED_COURIERS) {
    batch.set(doc(db, 'couriers', c.id), c);
  }
  await batch.commit();
}

export async function initFirebaseEngine() {
  await seedIfEmpty();

  // Initial load so first render has all data immediately
  const [metaSnap, prodSnap, pkSnap, cSnap, ordSnap] = await Promise.all([
    getDoc(doc(db, 'meta', 'store')),
    getDocs(collection(db, 'products')),
    getDocs(collection(db, 'pickers')),
    getDocs(collection(db, 'couriers')),
    getDocs(collection(db, 'orders'))
  ]);

  if (metaSnap.exists()) {
    const d = metaSnap.data();
    cache.nextOrderSeq = d.nextOrderSeq || 2001;
    const { nextOrderSeq, ...storeCfg } = d;
    cache.store = { ...SEED_STORE, ...storeCfg };
  }
  cache.products = prodSnap.docs.map((d) => d.data());
  cache.pickers = pkSnap.docs.map((d) => d.data());
  cache.couriers = cSnap.docs.map((d) => d.data());
  cache.orders = ordSnap.docs
    .map((d) => d.data())
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  prevOrderIds = new Set(cache.orders.map((o) => o.id));
  prevOrderStatuses = new Map(cache.orders.map((o) => [o.id, o.status]));
  initialized = true;

  // Live real-time subscriptions
  onSnapshot(doc(db, 'meta', 'store'), (s) => {
    if (!s.exists()) return;
    const d = s.data();
    cache.nextOrderSeq = d.nextOrderSeq || cache.nextOrderSeq;
    const { nextOrderSeq, ...storeCfg } = d;
    cache.store = { ...SEED_STORE, ...storeCfg };
    emit('state_update');
  });

  onSnapshot(collection(db, 'products'), (s) => {
    cache.products = s.docs.map((d) => d.data());
    emit('state_update');
  });

  onSnapshot(collection(db, 'pickers'), (s) => {
    cache.pickers = s.docs.map((d) => d.data());
    emit('state_update');
  });

  onSnapshot(collection(db, 'couriers'), (s) => {
    cache.couriers = s.docs.map((d) => d.data());
    emit('state_update');
  });

  onSnapshot(collection(db, 'orders'), (s) => {
    const nextOrders = s.docs
      .map((d) => d.data())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    let fired = false;
    if (initialized) {
      for (const o of nextOrders) {
        if (!prevOrderIds.has(o.id)) {
          cache.orders = nextOrders;
          emit('new_order', { orderId: o.id });
          fired = true;
        } else if (prevOrderStatuses.get(o.id) !== o.status) {
          cache.orders = nextOrders;
          emit('order_updated', { orderId: o.id, status: o.status });
          fired = true;
        }
      }
    }
    cache.orders = nextOrders;
    prevOrderIds = new Set(nextOrders.map((o) => o.id));
    prevOrderStatuses = new Map(nextOrders.map((o) => [o.id, o.status]));
    if (!fired) emit('state_update');
  });

  return toPublic();
}

export function subscribeFirebase(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function firebaseApi(url, method = 'GET', body = null) {
  const now = new Date().toISOString();

  if (method === 'GET' && url === '/api/state') {
    return toPublic();
  }

  if (method === 'POST' && url === '/api/reset-demo') {
    // Delete all orders and re-seed defaults
    const [ordSnap, prodSnap, cSnap, pkSnap] = await Promise.all([
      getDocs(collection(db, 'orders')),
      getDocs(collection(db, 'products')),
      getDocs(collection(db, 'couriers')),
      getDocs(collection(db, 'pickers'))
    ]);
    const batch = writeBatch(db);
    ordSnap.docs.forEach((d) => batch.delete(d.ref));
    prodSnap.docs.forEach((d) => batch.delete(d.ref));
    cSnap.docs.forEach((d) => batch.delete(d.ref));
    pkSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.set(doc(db, 'meta', 'store'), { ...SEED_STORE, nextOrderSeq: 2001 });
    for (const p of SEED_PRODUCTS) batch.set(doc(db, 'products', p.id), p);
    for (const pk of SEED_PICKERS) batch.set(doc(db, 'pickers', pk.id), pk);
    for (const c of SEED_COURIERS) batch.set(doc(db, 'couriers', c.id), c);
    await batch.commit();
    return { ok: true };
  }

  if (method === 'POST' && url === '/api/orders') {
    const orderItems = [];
    for (const reqItem of body.items || []) {
      const prod = cache.products.find((p) => p.id === reqItem.productId);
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
    if (orderItems.length === 0) throw new Error('Корзина пуста');

    const seq = (cache.nextOrderSeq || 2001);
    const orderId = `MP-${seq}`;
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
    recalc(order, cache.store);
    order.estimatedTotal = order.finalTotal;
    if (order.paymentStatus === 'paid') order.paidAmount = order.finalTotal;

    const batch = writeBatch(db);
    batch.set(doc(db, 'orders', orderId), order);
    batch.update(doc(db, 'meta', 'store'), { nextOrderSeq: seq + 1 });
    await batch.commit();
    return { order };
  }

  const orderMatch = url.match(/^\/api\/orders\/([^/]+)$/);
  if (method === 'PATCH' && orderMatch) {
    const orderId = decodeURIComponent(orderMatch[1]);
    const existing = cache.orders.find((o) => o.id === orderId);
    if (!existing) throw new Error('Заказ не найден');
    const order = structuredClone(existing);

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
      recalc(order, cache.store);
    }

    if ('pickerId' in body) {
      const pk = cache.pickers.find((p) => p.id === body.pickerId);
      order.pickerId = pk ? pk.id : null;
      order.pickerName = pk ? pk.name : null;
    }

    if ('courierId' in body) {
      const c = cache.couriers.find((x) => x.id === body.courierId);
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

    const batch = writeBatch(db);
    if (body.status && body.status !== order.status) {
      order.status = body.status;
      order.history.push({ status: body.status, at: now, actor: body.actor || 'Система' });
      if (order.courierId) {
        const c = cache.couriers.find((x) => x.id === order.courierId);
        if (c) {
          if (body.status === 'assigned_courier' || body.status === 'delivering') {
            batch.update(doc(db, 'couriers', c.id), { status: 'busy' });
          } else if (body.status === 'delivered') {
            batch.update(doc(db, 'couriers', c.id), {
              status: 'available',
              completedCount: (c.completedCount || 0) + 1,
              totalCollected: (c.totalCollected || 0) + (order.finalTotal || 0)
            });
          } else if (body.status === 'cancelled' || body.status === 'ready') {
            batch.update(doc(db, 'couriers', c.id), { status: 'available' });
          }
        }
      }
    }

    order.updatedAt = now;
    batch.set(doc(db, 'orders', orderId), order);
    await batch.commit();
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
    await setDoc(doc(db, 'products', product.id), product);
    return { product };
  }

  const prodMatch = url.match(/^\/api\/products\/([^/]+)$/);
  if (prodMatch) {
    const prodId = decodeURIComponent(prodMatch[1]);
    if (method === 'DELETE') {
      await deleteDoc(doc(db, 'products', prodId));
      return { ok: true };
    }
    const patch = {};
    if (typeof body.inStock === 'boolean') patch.inStock = body.inStock;
    if (typeof body.hit === 'boolean') patch.hit = body.hit;
    if (typeof body.weighted === 'boolean') {
      patch.weighted = body.weighted;
      patch.unit = body.weighted ? 'кг' : String(body.unit || 'шт');
    } else if (body.unit) {
      patch.unit = String(body.unit).trim();
    }
    if (body.step !== undefined) {
      const s = Number(body.step);
      if (!Number.isNaN(s) && s > 0) {
        patch.step = s;
        patch.minQty = s;
      }
    }
    if (body.price !== undefined) patch.price = Math.max(1, Math.round(Number(body.price)));
    if ('oldPrice' in body) {
      const op = body.oldPrice ? Math.round(Number(body.oldPrice)) : null;
      const basePrice = patch.price ?? cache.products.find((x) => x.id === prodId)?.price ?? 0;
      patch.oldPrice = op && op > basePrice ? op : null;
    }
    if (body.category && String(body.category).trim()) patch.category = String(body.category).trim();
    if (body.name && String(body.name).trim()) patch.name = String(body.name).trim();
    if (body.description !== undefined) patch.description = String(body.description).trim();
    if (body.emoji !== undefined && String(body.emoji).trim()) patch.emoji = String(body.emoji).trim();
    if (body.image !== undefined) patch.image = String(body.image).trim();
    await updateDoc(doc(db, 'products', prodId), patch);
    return { ok: true };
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
    await setDoc(doc(db, 'couriers', courier.id), courier);
    return { courier };
  }

  const cMatch = url.match(/^\/api\/couriers\/([^/]+)$/);
  if (method === 'PATCH' && cMatch) {
    const cid = decodeURIComponent(cMatch[1]);
    const patch = {};
    if (body.status) patch.status = body.status;
    await updateDoc(doc(db, 'couriers', cid), patch);
    return { ok: true };
  }

  if (method === 'POST' && url === '/api/pickers') {
    const picker = {
      id: `pk_${Date.now()}`,
      name: String(body.name || '').trim(),
      phone: String(body.phone || '').trim(),
      active: true
    };
    await setDoc(doc(db, 'pickers', picker.id), picker);
    return { picker };
  }

  throw new Error('Unknown endpoint');
}
