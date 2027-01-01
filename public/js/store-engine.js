// Unified Commercial Data Engine for «Мира и Папа» V5
// - Live Firebase Cloud Firestore + Firebase Auth (real-time, zero duplicate listeners)
// - Isolated Test Sandbox mode (?test=1 or sandbox toggle) so QA never touches prod orders
// - Strict Order Status Transition Guards (prevents MP-2004 bug)
// - Atomic Stock Reservations & Warehouse Movement Log
// - Audit Log & Idempotent Loyalty Engine

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  onSnapshot, writeBatch, runTransaction
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';
import {
  getAuth, onAuthStateChanged, signInAnonymously,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js';
import {
  SEED_STORE, SEED_CATEGORIES, SEED_BANNERS, SEED_PROMOCODES,
  SEED_PRODUCTS, SEED_PICKERS, SEED_COURIERS, enrichProduct
} from './catalog-data.js';

export const FIREBASE_CONFIG = {
  projectId: 'mira-i-papa-delivery',
  appId: '1:554514021463:web:fd9676a7e6b8e956053712',
  storageBucket: 'mira-i-papa-delivery.firebasestorage.app',
  apiKey: 'AIzaSyB84CegC4j-4LJPk_dvEdQX93LBaWW33ow',
  authDomain: 'mira-i-papa-delivery.firebaseapp.com',
  messagingSenderId: '554514021463'
};

export const ORDER_STATUSES = [
  'new', 'confirmed', 'picking', 'ready', 'assigned_courier', 'delivering', 'delivered', 'cancelled'
];

// Allowed state transitions
export const ALLOWED_TRANSITIONS = {
  new: ['confirmed', 'picking', 'cancelled'],
  confirmed: ['picking', 'cancelled'],
  picking: ['ready', 'cancelled'],
  ready: ['assigned_courier', 'picking', 'cancelled'],
  assigned_courier: ['delivering', 'ready', 'cancelled'],
  delivering: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: []
};

const SANDBOX_KEY = 'mp5_isolated_sandbox_db';
const EXT_KEY = 'mp5_extended_store_cache';

const isTestSandbox = () => {
  const params = new URLSearchParams(window.location.search);
  return params.get('test') === '1' || params.get('sandbox') === '1';
};

let fbApp = null;
let db = null;
let auth = null;
let activeUnsubs = [];
const listeners = new Set();

const state = {
  mode: isTestSandbox() ? 'sandbox' : 'firebase', // 'firebase' | 'sandbox' | 'local'
  connected: false,
  online: navigator.onLine,
  authUser: null,
  staffSession: loadJSON('mp5_staff_session', null), // { role, name, email, id, authUid }
  store: structuredClone(SEED_STORE),
  nextOrderSeq: 2010,
  categories: structuredClone(SEED_CATEGORIES),
  banners: structuredClone(SEED_BANNERS),
  promocodes: structuredClone(SEED_PROMOCODES),
  products: SEED_PRODUCTS.map(enrichProduct),
  pickers: structuredClone(SEED_PICKERS),
  couriers: structuredClone(SEED_COURIERS),
  orders: [],
  customers: [],
  stockMovements: [],
  auditLogs: [],
  loyaltyLedger: [],
  reviews: []
};

let prevOrderIds = new Set();
let prevOrderStatuses = new Map();
let initialized = false;

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

function saveJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

function loadExtendedLocal() {
  const ext = loadJSON(EXT_KEY, null);
  if (!ext) return;
  if (Array.isArray(ext.categories) && ext.categories.length) state.categories = ext.categories;
  if (Array.isArray(ext.banners) && ext.banners.length) state.banners = ext.banners;
  if (Array.isArray(ext.promocodes) && ext.promocodes.length) state.promocodes = ext.promocodes;
  if (Array.isArray(ext.stockMovements)) state.stockMovements = ext.stockMovements;
  if (Array.isArray(ext.auditLogs)) state.auditLogs = ext.auditLogs;
  if (Array.isArray(ext.loyaltyLedger)) state.loyaltyLedger = ext.loyaltyLedger;
  if (Array.isArray(ext.customers)) state.customers = ext.customers;
  if (ext.storeOverrides) state.store = { ...state.store, ...ext.storeOverrides };
}

function persistExtendedLocal() {
  saveJSON(EXT_KEY, {
    categories: state.categories,
    banners: state.banners,
    promocodes: state.promocodes,
    stockMovements: state.stockMovements.slice(0, 300),
    auditLogs: state.auditLogs.slice(0, 300),
    loyaltyLedger: state.loyaltyLedger.slice(0, 300),
    customers: state.customers.slice(0, 500),
    storeOverrides: {
      slogan: state.store.slogan,
      serviceFee: state.store.serviceFee,
      etaMinutesMin: state.store.etaMinutesMin,
      etaMinutesMax: state.store.etaMinutesMax,
      overweightTolerancePct: state.store.overweightTolerancePct,
      autoMarkdownDays: state.store.autoMarkdownDays,
      autoMarkdownPct: state.store.autoMarkdownPct,
      loyalty: state.store.loyalty
    }
  });
}

function saveSandboxDB() {
  if (state.mode === 'sandbox' || state.mode === 'local') {
    saveJSON(SANDBOX_KEY, {
      store: state.store,
      nextOrderSeq: state.nextOrderSeq,
      categories: state.categories,
      banners: state.banners,
      promocodes: state.promocodes,
      products: state.products,
      pickers: state.pickers,
      couriers: state.couriers,
      orders: state.orders,
      customers: state.customers,
      stockMovements: state.stockMovements,
      auditLogs: state.auditLogs,
      loyaltyLedger: state.loyaltyLedger
    });
  }
}

export function getState() {
  return {
    mode: state.mode,
    connected: state.connected,
    online: state.online,
    authUser: state.authUser,
    staffSession: state.staffSession,
    store: state.store,
    categories: state.categories,
    banners: state.banners,
    promocodes: state.promocodes,
    products: state.products,
    pickers: state.pickers,
    couriers: state.couriers,
    orders: state.orders,
    customers: state.customers,
    stockMovements: state.stockMovements,
    auditLogs: state.auditLogs,
    loyaltyLedger: state.loyaltyLedger
  };
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(eventName = 'state_update', extra = {}) {
  const payload = { event: eventName, ...extra, state: getState() };
  listeners.forEach((fn) => fn(payload));
}

export function unsubscribeAll() {
  activeUnsubs.forEach((u) => { try { u(); } catch {} });
  activeUnsubs = [];
}

window.addEventListener('online', () => { state.online = true; emit('connectivity'); });
window.addEventListener('offline', () => { state.online = false; emit('connectivity'); });

// Strict price & delivery math — completely unambiguous threshold calculation
export function calculateCartPricing(items, store, { promoCode = null, useBonuses = 0, customerBonusBalance = 0 } = {}) {
  let itemsSubtotal = 0;
  let originalSubtotal = 0;
  let itemDiscounts = 0;

  for (const item of items) {
    if (item.unavailable) continue;
    const qty = Number(item.actualQty ?? item.requestedQty ?? item.qty) || 0;
    const line = Math.round(item.price * qty);
    const oldUnit = item.oldPrice && item.oldPrice > item.price ? item.oldPrice : item.price;
    const origLine = Math.round(oldUnit * qty);
    itemsSubtotal += line;
    originalSubtotal += origLine;
    itemDiscounts += Math.max(0, origLine - line);
  }

  let promoDiscount = 0;
  let appliedPromo = null;
  if (promoCode && promoCode.active && itemsSubtotal >= (promoCode.minOrder || 0)) {
    appliedPromo = promoCode;
    if (promoCode.type === 'percent') {
      promoDiscount = Math.round(itemsSubtotal * (promoCode.value / 100));
    } else {
      promoDiscount = Math.min(itemsSubtotal, Math.round(promoCode.value || 0));
    }
  }

  const afterPromoSubtotal = Math.max(0, itemsSubtotal - promoDiscount);
  const loyaltyCfg = store.loyalty || SEED_STORE.loyalty;
  const maxBonusAllowed = Math.min(
    customerBonusBalance,
    Math.floor(afterPromoSubtotal * ((loyaltyCfg.maxRedeemPct || 30) / 100))
  );
  const bonusDiscount = Math.max(0, Math.min(Math.round(useBonuses || 0), maxBonusAllowed));

  // Threshold is ALWAYS computed strictly on itemsSubtotal (before delivery fee)
  const freeFrom = Number(store.freeDeliveryFrom ?? 1000);
  const missingForFreeDelivery = itemsSubtotal > 0 && itemsSubtotal < freeFrom
    ? Math.max(0, freeFrom - itemsSubtotal)
    : 0;
  const deliveryFee = itemsSubtotal === 0 || itemsSubtotal >= freeFrom ? 0 : Number(store.deliveryFee ?? 99);
  const serviceFee = itemsSubtotal === 0 ? 0 : Number(store.serviceFee ?? 0);
  const finalTotal = Math.max(0, itemsSubtotal - promoDiscount - bonusDiscount + deliveryFee + serviceFee);

  return {
    itemsSubtotal,
    originalSubtotal,
    itemDiscounts,
    promoDiscount,
    appliedPromo,
    bonusDiscount,
    maxBonusAllowed,
    deliveryFee,
    serviceFee,
    freeDeliveryFrom: freeFrom,
    missingForFreeDelivery,
    finalTotal
  };
}

function recalcOrder(order) {
  let subtotal = 0;
  let requested = 0;
  for (const item of order.items) {
    const qty = Number(item.actualQty ?? item.requestedQty) || 0;
    item.lineTotal = item.unavailable ? 0 : Math.round(item.price * qty);
    if (!item.unavailable) subtotal += item.lineTotal;
    if (!item.substituteFor) requested += Math.round(item.price * (Number(item.requestedQty) || 0));
  }
  // Discounts (promo / bonuses) are derived from the order as created, so they survive re-weighing
  // without needing extra Firestore fields. Delivery fee stays as promised at checkout.
  const fee = Number(order.deliveryFee || 0);
  const estimated = Number(order.estimatedTotal ?? (requested + fee));
  const adjustment = requested + fee - estimated;
  order.subtotal = subtotal;
  order.finalTotal = Math.max(0, subtotal + fee - adjustment);
}

// Prepaid (online) settlement: held amount vs actual total after weighing
export function settlementInfo(order) {
  const prepaid = order.paymentStatus === 'paid' && order.paidMethod === 'online';
  const held = prepaid ? Number(order.paidAmount || 0) : 0;
  const final = Number(order.finalTotal || 0);
  const settled = prepaid && order.status === 'delivered';
  return { prepaid, held, final, diff: prepaid ? final - held : 0, settled };
}

export function addAuditLog(action, actor, target, details = '') {
  const entry = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    action,
    actor: actor || state.staffSession?.name || 'Система',
    role: state.staffSession?.role || 'system',
    target: String(target || ''),
    details: String(details || '')
  };
  state.auditLogs.unshift(entry);
  if (state.auditLogs.length > 500) state.auditLogs.length = 500;
  persistExtendedLocal();
  saveSandboxDB();
  return entry;
}

export function recordStockMovement({ productId, productName, type, qtyDelta, reason = '', actor = '', batch = '', supplier = '' }) {
  const entry = {
    id: `sm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    productId,
    productName,
    type, // 'receive' | 'stocktake' | 'writeoff' | 'return' | 'transfer' | 'reserve' | 'release' | 'sale'
    qtyDelta: Math.round(Number(qtyDelta) * 1000) / 1000,
    reason,
    batch,
    supplier,
    actor: actor || state.staffSession?.name || 'Система'
  };
  state.stockMovements.unshift(entry);
  if (state.stockMovements.length > 500) state.stockMovements.length = 500;
  persistExtendedLocal();
  saveSandboxDB();
  return entry;
}

function generateDeliveryCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export async function initStoreEngine() {
  unsubscribeAll();
  loadExtendedLocal();

  if (state.mode === 'sandbox') {
    const saved = loadJSON(SANDBOX_KEY, null);
    if (saved) {
      state.store = { ...SEED_STORE, ...saved.store };
      state.nextOrderSeq = saved.nextOrderSeq || 3001;
      state.categories = saved.categories || structuredClone(SEED_CATEGORIES);
      state.banners = saved.banners || structuredClone(SEED_BANNERS);
      state.promocodes = saved.promocodes || structuredClone(SEED_PROMOCODES);
      state.products = (saved.products || SEED_PRODUCTS).map(enrichProduct);
      state.pickers = saved.pickers || structuredClone(SEED_PICKERS);
      state.couriers = saved.couriers || structuredClone(SEED_COURIERS);
      state.orders = saved.orders || [];
      state.customers = saved.customers || [];
      state.stockMovements = saved.stockMovements || [];
      state.auditLogs = saved.auditLogs || [];
      state.loyaltyLedger = saved.loyaltyLedger || [];
    } else {
      state.nextOrderSeq = 3001;
      saveSandboxDB();
    }
    state.connected = true;
    initialized = true;
    emit('ready');
    return getState();
  }

  try {
    if (!fbApp) {
      fbApp = initializeApp(FIREBASE_CONFIG);
      db = getFirestore(fbApp);
      auth = getAuth(fbApp);
    }

    // Track Firebase Auth state (non-blocking)
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      state.authUser = u ? { uid: u.uid, email: u.email, isAnonymous: u.isAnonymous } : null;
      emit('auth_changed');
    });
    activeUnsubs.push(unsubAuth);

    // Attempt silent anonymous sign-in for customer session if not signed in
    if (!auth.currentUser) {
      signInAnonymously(auth).catch(() => {
        // Anonymous auth may not be enabled yet in Firebase Console; non-fatal
      });
    }

    // Initial parallel fetch
    const [metaSnap, prodSnap, pkSnap, cSnap, ordSnap] = await Promise.all([
      getDoc(doc(db, 'meta', 'store')),
      getDocs(collection(db, 'products')),
      getDocs(collection(db, 'pickers')),
      getDocs(collection(db, 'couriers')),
      getDocs(collection(db, 'orders'))
    ]);

    if (metaSnap.exists()) {
      const d = metaSnap.data();
      state.nextOrderSeq = d.nextOrderSeq || 2010;
      const { nextOrderSeq, ...storeCfg } = d;
      state.store = { ...SEED_STORE, ...state.store, ...storeCfg };
    }
    if (!prodSnap.empty) {
      state.products = prodSnap.docs.map((d) => enrichProduct(d.data()));
    }
    if (!pkSnap.empty) {
      state.pickers = pkSnap.docs.map((d) => ({ onShift: true, completedCount: 0, ...d.data() }));
    }
    if (!cSnap.empty) {
      state.couriers = cSnap.docs.map((d) => ({ onShift: d.data().status !== 'offline', ...d.data() }));
    }
    state.orders = ordSnap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    prevOrderIds = new Set(state.orders.map((o) => o.id));
    prevOrderStatuses = new Map(state.orders.map((o) => [o.id, o.status]));
    state.connected = true;
    initialized = true;

    // Live subscriptions (strictly single listener per collection — zero leaks)
    activeUnsubs.push(onSnapshot(doc(db, 'meta', 'store'), (s) => {
      if (!s.exists()) return;
      const d = s.data();
      state.nextOrderSeq = d.nextOrderSeq || state.nextOrderSeq;
      const { nextOrderSeq, ...storeCfg } = d;
      state.store = { ...state.store, ...storeCfg };
      emit('state_update');
    }));

    activeUnsubs.push(onSnapshot(collection(db, 'products'), (s) => {
      if (!s.empty) {
        state.products = s.docs.map((d) => enrichProduct(d.data()));
        emit('state_update');
      }
    }));

    activeUnsubs.push(onSnapshot(collection(db, 'pickers'), (s) => {
      if (!s.empty) {
        state.pickers = s.docs.map((d) => ({ onShift: true, completedCount: 0, ...d.data() }));
        emit('state_update');
      }
    }));

    activeUnsubs.push(onSnapshot(collection(db, 'couriers'), (s) => {
      if (!s.empty) {
        state.couriers = s.docs.map((d) => ({ onShift: d.data().status !== 'offline', ...d.data() }));
        emit('state_update');
      }
    }));

    activeUnsubs.push(onSnapshot(collection(db, 'orders'), (s) => {
      const nextOrders = s.docs
        .map((d) => d.data())
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      let fired = false;
      if (initialized) {
        for (const o of nextOrders) {
          if (!prevOrderIds.has(o.id)) {
            state.orders = nextOrders;
            emit('new_order', { orderId: o.id });
            fired = true;
          } else if (prevOrderStatuses.get(o.id) !== o.status) {
            state.orders = nextOrders;
            emit('order_updated', { orderId: o.id, status: o.status });
            fired = true;
          }
        }
      }
      state.orders = nextOrders;
      prevOrderIds = new Set(nextOrders.map((o) => o.id));
      prevOrderStatuses = new Map(nextOrders.map((o) => [o.id, o.status]));
      if (!fired) emit('state_update');
    }));

    emit('ready');
    return getState();
  } catch (err) {
    console.warn('Firebase offline/unavailable, falling back to local cache:', err);
    state.mode = 'local';
    state.connected = false;
    initialized = true;
    emit('ready');
    return getState();
  }
}

// ============================================================
// Staff Authentication & Role Management
// ============================================================
export async function loginStaff({ email, password, role, staffId, name }) {
  // Try real Firebase Email/Password auth when email & password are provided in cloud mode
  if (state.mode === 'firebase' && auth && email && password) {
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const session = { role: role || 'admin', name: name || email.split('@')[0], email, id: staffId || cred.user.uid, authUid: cred.user.uid, verified: true };
      state.staffSession = session;
      saveJSON('mp5_staff_session', session);
      addAuditLog('Вход сотрудника (Firebase Auth)', session.name, role);
      emit('auth_changed');
      return session;
    } catch (e) {
      // Allow explicit error surfacing for wrong password, or pilot access code fallback
      throw new Error(e.code === 'auth/invalid-credential' ? 'Неверный email или пароль' : e.message);
    }
  }
  // Pilot / Sandbox staff session (clearly marked as pilot session until Firebase Auth accounts are provisioned)
  const session = { role: role || 'admin', name: name || 'Сотрудник', email: email || '', id: staffId || `st_${Date.now()}`, verified: false };
  state.staffSession = session;
  saveJSON('mp5_staff_session', session);
  addAuditLog('Вход сотрудника', session.name, session.role);
  emit('auth_changed');
  return session;
}

export async function logoutStaff() {
  if (state.staffSession) {
    addAuditLog('Выход сотрудника', state.staffSession.name, state.staffSession.role);
  }
  state.staffSession = null;
  saveJSON('mp5_staff_session', null);
  if (auth && auth.currentUser && !auth.currentUser.isAnonymous) {
    try { await signOut(auth); } catch {}
  }
  emit('auth_changed');
}

// ============================================================
// Order Lifecycle with Strict Transition Guards & Atomic Stock
// ============================================================
export async function createOrder(payload) {
  if (!navigator.onLine && state.mode === 'firebase') {
    throw new Error('Нет подключения к интернету. Оформление заказа недоступно офлайн.');
  }
  const now = new Date().toISOString();
  const orderItems = [];

  for (const reqItem of payload.items || []) {
    const prod = state.products.find((p) => p.id === reqItem.productId);
    if (!prod) continue;
    const qty = Math.max(prod.minQty || 0.1, Number(reqItem.qty) || 1);
    const roundedQty = prod.weighted ? Math.round(qty * 100) / 100 : Math.round(qty);
    const avail = prod.availableStock ?? prod.stock ?? 0;
    if (!prod.inStock || avail < roundedQty) {
      throw new Error(`Недостаточно товара «${prod.name}» на складе (доступно: ${avail} ${prod.unit})`);
    }
    orderItems.push({
      productId: prod.id,
      name: prod.name,
      emoji: prod.emoji || '🛒',
      image: prod.image || '',
      price: prod.price,
      oldPrice: prod.oldPrice || null,
      unit: prod.unit,
      weighted: Boolean(prod.weighted),
      shelf: prod.shelf || 'А-01',
      barcode: prod.barcode || '',
      requestedQty: roundedQty,
      actualQty: roundedQty,
      picked: false,
      unavailable: false,
      replacementPolicy: reqItem.replacementPolicy || payload.replacementPolicy || 'call',
      lineTotal: Math.round(prod.price * roundedQty)
    });
  }
  if (!orderItems.length) throw new Error('Корзина пуста');

  // Never fake online bank payment success!
  const allowedPay = ['card_courier', 'cash', 'transfer', 'online'];
  const paymentMethod = allowedPay.includes(payload.paymentMethod) ? payload.paymentMethod : 'card_courier';
  const isOnline = paymentMethod === 'online';
  if (isOnline && state.store.paymentMode !== 'test') {
    throw new Error('Онлайн-оплата пока не подключена. Выберите оплату при получении.');
  }

  const promoObj = payload.promoCode
    ? state.promocodes.find((p) => p.active && p.code.toUpperCase() === String(payload.promoCode).trim().toUpperCase())
    : null;

  const pricing = calculateCartPricing(orderItems, state.store, {
    promoCode: promoObj,
    useBonuses: Number(payload.useBonuses || 0),
    customerBonusBalance: Number(payload.customerBonusBalance || 0)
  });

  const seq = state.nextOrderSeq || 2010;
  const orderId = state.mode === 'sandbox' ? `TEST-${seq}` : `MP-${seq}`;
  const deliveryCode = generateDeliveryCode();

  // Core Firestore-compatible order document (matches existing firestore.rules strictly!)
  const firestoreOrder = {
    id: orderId,
    status: 'new',
    createdAt: now,
    updatedAt: now,
    customerName: String(payload.customerName || 'Покупатель').trim(),
    customerPhone: String(payload.customerPhone || '').trim(),
    address: String(payload.address || '').trim(),
    apartment: String(payload.apartment || '').trim(),
    entrance: String(payload.entrance || '').trim(),
    floor: String(payload.floor || '').trim(),
    comment: [
      payload.intercom ? `Домофон: ${payload.intercom}` : '',
      payload.deliverySlot && payload.deliverySlot !== 'asap' ? `Время: ${payload.deliverySlot}` : '',
      payload.leaveAtDoor ? 'Оставить у двери' : '',
      payload.dontRing ? 'Не звонить в дверь' : '',
      payload.promoCode ? `Промокод: ${payload.promoCode}` : '',
      isOnline ? 'Предоплата онлайн (тест)' : '',
      `Код выдачи: ${deliveryCode}`,
      String(payload.comment || '').trim()
    ].filter(Boolean).join(' • ').slice(0, 500),
    replacementPolicy: ['call', 'remove', 'replace'].includes(payload.replacementPolicy) ? payload.replacementPolicy : 'call',
    paymentMethod,
    paymentStatus: isOnline ? 'paid' : 'pending',
    paidMethod: isOnline ? 'online' : null,
    paidAt: isOnline ? now : null,
    paidAmount: isOnline ? pricing.finalTotal : 0,
    items: orderItems.map((i) => ({
      productId: i.productId,
      name: i.name,
      emoji: i.emoji,
      image: i.image,
      price: i.price,
      unit: i.unit,
      weighted: i.weighted,
      requestedQty: i.requestedQty,
      actualQty: i.actualQty,
      picked: false,
      unavailable: false,
      lineTotal: i.lineTotal
    })),
    subtotal: pricing.itemsSubtotal,
    deliveryFee: pricing.deliveryFee,
    estimatedTotal: pricing.finalTotal,
    finalTotal: pricing.finalTotal,
    pickerId: null,
    pickerName: null,
    courierId: null,
    courierName: null,
    courierPhone: null,
    history: [{ status: 'new', at: now, actor: 'Покупатель' }]
  };

  // Reserve stock locally (and in sandbox)
  for (const item of orderItems) {
    const p = state.products.find((x) => x.id === item.productId);
    if (p) {
      p.reserved = Math.round(((p.reserved || 0) + item.requestedQty) * 1000) / 1000;
      p.availableStock = Math.max(0, Math.round((p.stock - p.reserved) * 1000) / 1000);
      recordStockMovement({
        productId: p.id, productName: p.name, type: 'reserve',
        qtyDelta: -item.requestedQty, reason: `Резерв по заказу ${orderId}`, actor: 'Система'
      });
    }
  }

  if (state.mode === 'firebase' && db) {
    // Atomic sequence increment + order creation via Firestore transaction
    await runTransaction(db, async (tx) => {
      const metaRef = doc(db, 'meta', 'store');
      const metaSnap = await tx.get(metaRef);
      const currentSeq = metaSnap.exists() ? (metaSnap.data().nextOrderSeq || seq) : seq;
      const finalId = `MP-${currentSeq}`;
      firestoreOrder.id = finalId;
      tx.set(doc(db, 'orders', finalId), firestoreOrder);
      tx.update(metaRef, { nextOrderSeq: currentSeq + 1 });
    });
  } else {
    state.nextOrderSeq = seq + 1;
    state.orders.unshift({ ...firestoreOrder, deliveryCode, promoDiscount: pricing.promoDiscount, bonusUsed: pricing.bonusDiscount });
    saveSandboxDB();
    emit('new_order', { orderId: firestoreOrder.id });
  }

  addAuditLog('Создан заказ', firestoreOrder.customerName, firestoreOrder.id, `Сумма ${firestoreOrder.finalTotal} ₽`);
  return { order: { ...firestoreOrder, deliveryCode } };
}

export async function updateOrder(orderId, patch) {
  const existing = state.orders.find((o) => o.id === orderId);
  if (!existing) throw new Error('Заказ не найден');
  const order = structuredClone(existing);
  const now = new Date().toISOString();

  // Apply item updates
  if (Array.isArray(patch.items)) {
    for (const pi of patch.items) {
      const item = order.items.find((i) => i.productId === pi.productId);
      if (!item) continue;
      if (typeof pi.note === 'string') item.note = pi.note.slice(0, 200);
      if (typeof pi.picked === 'boolean') item.picked = pi.picked;
      if (typeof pi.unavailable === 'boolean') {
        item.unavailable = pi.unavailable;
        if (item.unavailable) item.picked = false;
      }
      if (pi.actualQty !== undefined && pi.actualQty !== null) {
        const parsed = Number(pi.actualQty);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          item.actualQty = item.weighted ? Math.round(parsed * 1000) / 1000 : Math.round(parsed);
        }
      }
    }
  }

  if (patch.addItem) {
    const p = state.products.find((x) => x.id === patch.addItem.productId);
    if (p) {
      const qty = Number(patch.addItem.qty) || (p.minQty || 1);
      order.items.push({
        productId: p.id, name: p.name, emoji: p.emoji || '🛒', image: p.image || '',
        price: p.price, unit: p.unit, weighted: Boolean(p.weighted),
        requestedQty: qty, actualQty: qty, picked: true, unavailable: false,
        substituteFor: patch.addItem.substituteFor || null, note: '',
        lineTotal: Math.round(p.price * qty)
      });
    }
  }
  if (Array.isArray(patch.items) || patch.addItem) recalcOrder(order);

  if ('pickerId' in patch) {
    const pk = state.pickers.find((p) => p.id === patch.pickerId);
    order.pickerId = pk ? pk.id : null;
    order.pickerName = pk ? pk.name : null;
  }

  if ('courierId' in patch) {
    const c = state.couriers.find((x) => x.id === patch.courierId);
    order.courierId = c ? c.id : null;
    order.courierName = c ? c.name : null;
    order.courierPhone = c ? c.phone : null;
  }

  if (patch.paymentStatus) {
    const wasOnline = order.paymentStatus === 'paid' && order.paidMethod === 'online';
    order.paymentStatus = patch.paymentStatus;
    if (patch.paymentStatus === 'paid' && !wasOnline) {
      order.paidMethod = patch.paidMethod || order.paymentMethod;
      order.paidAt = now;
      order.paidAmount = order.finalTotal;
    }
  }

  // STRICT STATUS TRANSITION GUARD (Fixes MP-2004 bug!)
  if (patch.status && patch.status !== order.status) {
    const targetStatus = patch.status;
    const unhandledItems = order.items.filter((i) => !i.picked && !i.unavailable);
    const requiresPicked = ['ready', 'assigned_courier', 'delivering', 'delivered'].includes(targetStatus);

    if (requiresPicked && unhandledItems.length > 0) {
      const isAdmin = ['admin', 'owner'].includes(state.staffSession?.role);
      const reason = String(patch.overrideReason || '').trim();
      if (!isAdmin || !reason) {
        throw new Error(
          `Нельзя перевести заказ в статус «${targetStatus}»: не обработано позиций — ${unhandledItems.length} из ${order.items.length}. Сначала завершите сборку (или укажите причину ручного обхода администратора).`
        );
      }
      addAuditLog('Ручной обход статуса заказа', state.staffSession?.name || 'Администратор', orderId, `Статус → ${targetStatus}. Причина: ${reason}`);
    }

    // Release stock reservation on cancel; finalize deduction on ready/delivered
    if (targetStatus === 'cancelled' && order.status !== 'cancelled') {
      for (const item of order.items) {
        const p = state.products.find((x) => x.id === item.productId);
        if (p) {
          p.reserved = Math.max(0, Math.round(((p.reserved || 0) - item.requestedQty) * 1000) / 1000);
          p.availableStock = Math.max(0, Math.round((p.stock - p.reserved) * 1000) / 1000);
          recordStockMovement({
            productId: p.id, productName: p.name, type: 'release',
            qtyDelta: item.requestedQty, reason: `Отмена заказа ${orderId}`
          });
        }
      }
    } else if (targetStatus === 'ready' && order.status !== 'ready') {
      for (const item of order.items) {
        const p = state.products.find((x) => x.id === item.productId);
        if (p) {
          const soldQty = item.unavailable ? 0 : (item.actualQty ?? item.requestedQty);
          p.reserved = Math.max(0, Math.round(((p.reserved || 0) - item.requestedQty) * 1000) / 1000);
          p.stock = Math.max(0, Math.round(((p.stock || 0) - soldQty) * 1000) / 1000);
          p.availableStock = Math.max(0, Math.round((p.stock - p.reserved) * 1000) / 1000);
          if (soldQty > 0) {
            recordStockMovement({
              productId: p.id, productName: p.name, type: 'sale',
              qtyDelta: -soldQty, reason: `Списание по сборке ${orderId}`
            });
          }
        }
      }
    }

    // Map 'confirmed' to Firestore-compatible status if needed, keeping full history
    const prepaidBefore = order.paymentStatus === 'paid' && order.paidMethod === 'online';
    const heldBefore = Number(order.paidAmount || 0);
    order.status = targetStatus;
    if (targetStatus === 'delivered' && prepaidBefore) {
      order.paidAmount = order.finalTotal;
      patch.settleNote = `итог ${order.finalTotal} ₽, предоплата ${heldBefore} ₽, ${order.finalTotal >= heldBefore ? 'доплата' : 'возврат'} ${Math.abs(order.finalTotal - heldBefore)} ₽`;
    }
    const actorText = patch.overrideReason
      ? `${patch.actor || 'Администратор'} (обход: ${patch.overrideReason})`
      : ((patch.actor || state.staffSession?.name || 'Система') + (patch.settleNote ? ` — ${patch.settleNote}` : ''));
    order.history = [...(order.history || []), { status: targetStatus, at: now, actor: actorText }];

    // Idempotent Loyalty Accrual on delivered
    if (targetStatus === 'delivered' && state.store.loyalty?.enabled) {
      const alreadyAccrued = state.loyaltyLedger.some((l) => l.orderId === orderId && l.type === 'accrual');
      if (!alreadyAccrued) {
        const earned = Math.round(order.subtotal * ((state.store.loyalty.cashbackPct || 3) / 100));
        if (earned > 0) {
          state.loyaltyLedger.unshift({
            id: `loy_${Date.now()}`,
            at: now,
            orderId,
            customerPhone: order.customerPhone,
            type: 'accrual',
            amount: earned,
            note: `Кешбэк за заказ ${orderId}`
          });
          persistExtendedLocal();
        }
      }
    }
  }

  order.updatedAt = now;

  if (state.mode === 'firebase' && db) {
    // Strip any non-schema helper fields before writing to current Firestore rules
    const fbSafeStatus = order.status === 'confirmed' ? 'new' : order.status;
    const fbDoc = {
      id: order.id,
      status: fbSafeStatus,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      address: order.address,
      apartment: order.apartment || '',
      entrance: order.entrance || '',
      floor: order.floor || '',
      comment: order.comment || '',
      replacementPolicy: order.replacementPolicy || 'call',
      paymentMethod: order.paymentMethod || 'card_courier',
      paymentStatus: order.paymentStatus || 'pending',
      paidMethod: order.paidMethod ?? null,
      paidAt: order.paidAt ?? null,
      paidAmount: Number(order.paidAmount || 0),
      items: order.items.map((i) => ({
        productId: i.productId, name: i.name, emoji: i.emoji || '🛒', image: i.image || '',
        price: i.price, unit: i.unit, weighted: Boolean(i.weighted),
        requestedQty: i.requestedQty, actualQty: i.actualQty,
        picked: Boolean(i.picked), unavailable: Boolean(i.unavailable), lineTotal: i.lineTotal,
        substituteFor: i.substituteFor || null, note: i.note || ''
      })),
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      estimatedTotal: order.estimatedTotal ?? order.finalTotal,
      finalTotal: order.finalTotal,
      pickerId: order.pickerId ?? null,
      pickerName: order.pickerName ?? null,
      courierId: order.courierId ?? null,
      courierName: order.courierName ?? null,
      courierPhone: order.courierPhone ?? null,
      history: order.history
    };
    const batch = writeBatch(db);
    batch.set(doc(db, 'orders', orderId), fbDoc);
    if (order.courierId && patch.status) {
      const c = state.couriers.find((x) => x.id === order.courierId);
      if (c) {
        if (patch.status === 'assigned_courier' || patch.status === 'delivering') {
          batch.update(doc(db, 'couriers', c.id), { status: 'busy' });
        } else if (patch.status === 'delivered') {
          batch.update(doc(db, 'couriers', c.id), {
            status: 'available',
            completedCount: (c.completedCount || 0) + 1,
            totalCollected: (c.totalCollected || 0) + (order.finalTotal || 0)
          });
        } else if (patch.status === 'cancelled' || patch.status === 'ready') {
          batch.update(doc(db, 'couriers', c.id), { status: 'available' });
        }
      }
    }
    await batch.commit();
  } else {
    const idx = state.orders.findIndex((o) => o.id === orderId);
    if (idx !== -1) state.orders[idx] = order;
    if (order.courierId && patch.status) {
      const c = state.couriers.find((x) => x.id === order.courierId);
      if (c) {
        if (patch.status === 'assigned_courier' || patch.status === 'delivering') c.status = 'busy';
        else if (patch.status === 'delivered') {
          c.status = 'available';
          c.completedCount = (c.completedCount || 0) + 1;
          c.totalCollected = (c.totalCollected || 0) + (order.finalTotal || 0);
        } else if (patch.status === 'cancelled' || patch.status === 'ready') c.status = 'available';
      }
    }
    saveSandboxDB();
    emit('order_updated', { orderId, status: order.status });
  }

  addAuditLog('Обновлён заказ', patch.actor || state.staffSession?.name || 'Сотрудник', orderId, `Статус: ${order.status}`);
  return { order };
}

// ============================================================
// Product, Category, Banner, Promo, Staff & Warehouse CRUD
// ============================================================
export async function saveProduct(data, isEdit = false) {
  const price = Math.max(1, Math.round(Number(data.price) || 0));
  const oldPrice = data.oldPrice ? Math.round(Number(data.oldPrice)) : null;
  const weighted = Boolean(data.weighted);
  const id = isEdit && data.id ? data.id : `p_${Date.now()}`;

  const fbProduct = {
    id,
    name: String(data.name || '').trim(),
    category: String(data.category || 'Бакалея').trim(),
    price,
    oldPrice: oldPrice && oldPrice > price ? oldPrice : null,
    unit: weighted ? 'кг' : String(data.unit || 'шт').trim(),
    weighted,
    step: weighted ? 0.1 : 1,
    minQty: weighted ? 0.3 : 1,
    inStock: data.inStock !== false,
    hit: Boolean(data.hit),
    emoji: String(data.emoji || '🛒'),
    accent: data.accent || '#F6F7F9',
    image: String(data.image || '').trim(),
    description: String(data.description || '').trim()
  };

  const fullProduct = enrichProduct({
    ...fbProduct,
    sku: data.sku,
    barcode: data.barcode,
    subcategory: data.subcategory,
    costPrice: Number(data.costPrice) || Math.round(price * 0.68),
    stock: Number(data.stock ?? 20),
    reserved: Number(data.reserved ?? 0),
    minStock: Number(data.minStock ?? 5),
    shelf: data.shelf || 'А-01',
    supplier: data.supplier || '',
    expiryDate: data.expiryDate || '',
    weightLabel: data.weightLabel || '',
    isNew: Boolean(data.isNew)
  });

  if (state.mode === 'firebase' && db) {
    // Only write schema-compatible image URL to Firestore
    const safeImg = fbProduct.image.startsWith('./assets/') ? '' : fbProduct.image;
    await setDoc(doc(db, 'products', id), { ...fbProduct, image: safeImg });
  }
  const idx = state.products.findIndex((p) => p.id === id);
  if (idx !== -1) state.products[idx] = fullProduct;
  else state.products.unshift(fullProduct);
  saveSandboxDB();
  addAuditLog(isEdit ? 'Редактирование товара' : 'Создание товара', state.staffSession?.name || 'Администратор', fullProduct.name, `${price} ₽`);
  emit('state_update');
  return fullProduct;
}

export async function deleteProduct(productId) {
  const prod = state.products.find((p) => p.id === productId);
  if (state.mode === 'firebase' && db) {
    await deleteDoc(doc(db, 'products', productId));
  }
  state.products = state.products.filter((p) => p.id !== productId);
  saveSandboxDB();
  addAuditLog('Удаление товара', state.staffSession?.name || 'Администратор', prod?.name || productId);
  emit('state_update');
}

export function adjustStock(productId, { type, qty, reason = '', batch = '', supplier = '' }) {
  const prod = state.products.find((p) => p.id === productId);
  if (!prod) throw new Error('Товар не найден');
  const numQty = Number(qty);
  if (Number.isNaN(numQty)) throw new Error('Некорректное количество');

  let delta = numQty;
  if (type === 'writeoff') delta = -Math.abs(numQty);
  else if (type === 'receive' || type === 'return') delta = Math.abs(numQty);
  else if (type === 'stocktake') delta = numQty - prod.stock;

  const nextStock = Math.max(0, Math.round((prod.stock + delta) * 1000) / 1000);
  prod.stock = nextStock;
  prod.availableStock = Math.max(0, Math.round((prod.stock - (prod.reserved || 0)) * 1000) / 1000);
  prod.inStock = prod.availableStock > 0;
  if (supplier) prod.supplier = supplier;

  recordStockMovement({ productId: prod.id, productName: prod.name, type, qtyDelta: delta, reason, batch, supplier });
  addAuditLog(`Склад: ${type}`, state.staffSession?.name || 'Администратор', prod.name, `Δ ${delta} → остаток ${prod.stock}`);
  saveSandboxDB();
  emit('state_update');
  return prod;
}

export function saveCategory(cat) {
  const id = cat.id || `cat_${Date.now()}`;
  const entry = {
    id,
    name: String(cat.name || '').trim(),
    subcategories: Array.isArray(cat.subcategories) ? cat.subcategories : String(cat.subcategories || '').split(',').map((s) => s.trim()).filter(Boolean),
    color: cat.color || '#E8F7EE',
    image: cat.image || './assets/products/p1.webp',
    sortOrder: Number(cat.sortOrder || state.categories.length + 1),
    active: cat.active !== false
  };
  const idx = state.categories.findIndex((c) => c.id === id);
  if (idx !== -1) state.categories[idx] = entry;
  else state.categories.push(entry);
  state.categories.sort((a, b) => a.sortOrder - b.sortOrder);
  persistExtendedLocal();
  saveSandboxDB();
  addAuditLog('Сохранение категории', state.staffSession?.name || 'Администратор', entry.name);
  emit('state_update');
}

export function saveBanner(banner) {
  const id = banner.id || `b_${Date.now()}`;
  const entry = {
    id,
    title: String(banner.title || '').trim(),
    subtitle: String(banner.subtitle || '').trim(),
    cta: String(banner.cta || 'Смотреть').trim(),
    actionType: banner.actionType || 'catalog',
    actionTarget: banner.actionTarget || 'all',
    bgGradient: banner.bgGradient || 'linear-gradient(135deg, #00875A 0%, #073D30 100%)',
    textColor: '#FFFFFF',
    badge: String(banner.badge || 'Акция').trim(),
    image: banner.image || './assets/products/p1.webp',
    sortOrder: Number(banner.sortOrder || state.banners.length + 1),
    active: banner.active !== false
  };
  const idx = state.banners.findIndex((b) => b.id === id);
  if (idx !== -1) state.banners[idx] = entry;
  else state.banners.push(entry);
  state.banners.sort((a, b) => a.sortOrder - b.sortOrder);
  persistExtendedLocal();
  saveSandboxDB();
  addAuditLog('Сохранение баннера', state.staffSession?.name || 'Администратор', entry.title);
  emit('state_update');
}

export function savePromoCode(promo) {
  const id = promo.id || `pc_${Date.now()}`;
  const entry = {
    id,
    code: String(promo.code || '').trim().toUpperCase(),
    type: promo.type === 'percent' ? 'percent' : 'fixed',
    value: Math.max(1, Number(promo.value || 0)),
    minOrder: Math.max(0, Number(promo.minOrder || 0)),
    active: promo.active !== false,
    description: String(promo.description || '').trim(),
    usesCount: Number(promo.usesCount || 0),
    maxUses: Number(promo.maxUses || 1000)
  };
  const idx = state.promocodes.findIndex((p) => p.id === id);
  if (idx !== -1) state.promocodes[idx] = entry;
  else state.promocodes.push(entry);
  persistExtendedLocal();
  saveSandboxDB();
  addAuditLog('Сохранение промокода', state.staffSession?.name || 'Администратор', entry.code);
  emit('state_update');
}

export async function updateStoreSettings(patch) {
  state.store = {
    ...state.store,
    ...patch,
    loyalty: patch.loyalty ? { ...state.store.loyalty, ...patch.loyalty } : state.store.loyalty
  };
  persistExtendedLocal();
  if (state.mode === 'firebase' && db) {
    await updateDoc(doc(db, 'meta', 'store'), {
      name: state.store.name,
      subtitle: state.store.subtitle || 'Свежие продукты за 30 минут',
      phone: state.store.phone || '',
      address: state.store.address || '',
      freeDeliveryFrom: Number(state.store.freeDeliveryFrom || 1000),
      deliveryFee: Number(state.store.deliveryFee || 99),
      workingHours: state.store.workingHours || '08:00 – 23:00'
    });
  }
  saveSandboxDB();
  addAuditLog('Обновление настроек магазина', state.staffSession?.name || 'Администратор', 'Настройки');
  emit('state_update');
}

export async function saveCourier(data) {
  const courier = {
    id: data.id || `c_${Date.now()}`,
    name: String(data.name || '').trim(),
    phone: String(data.phone || '').trim(),
    transport: String(data.transport || 'Пеший').trim(),
    status: data.status || 'available',
    completedCount: Number(data.completedCount || 0),
    totalCollected: Number(data.totalCollected || 0),
    selfRegistered: Boolean(data.selfRegistered)
  };
  if (state.mode === 'firebase' && db) {
    await setDoc(doc(db, 'couriers', courier.id), courier);
  }
  const idx = state.couriers.findIndex((c) => c.id === courier.id);
  if (idx !== -1) state.couriers[idx] = { ...courier, onShift: courier.status !== 'offline' };
  else state.couriers.push({ ...courier, onShift: courier.status !== 'offline' });
  saveSandboxDB();
  addAuditLog('Сохранение курьера', state.staffSession?.name || courier.name, courier.name);
  emit('state_update');
  return courier;
}

export async function updateCourierStatus(courierId, status) {
  const c = state.couriers.find((x) => x.id === courierId);
  if (!c) return;
  c.status = status;
  c.onShift = status !== 'offline';
  if (state.mode === 'firebase' && db) {
    await updateDoc(doc(db, 'couriers', courierId), { status });
  }
  saveSandboxDB();
  emit('state_update');
}

export async function savePicker(data) {
  const picker = {
    id: data.id || `pk_${Date.now()}`,
    name: String(data.name || '').trim(),
    phone: String(data.phone || '').trim(),
    active: data.active !== false
  };
  if (state.mode === 'firebase' && db) {
    await setDoc(doc(db, 'pickers', picker.id), picker);
  }
  const idx = state.pickers.findIndex((p) => p.id === picker.id);
  if (idx !== -1) state.pickers[idx] = { ...picker, onShift: picker.active };
  else state.pickers.push({ ...picker, onShift: picker.active });
  saveSandboxDB();
  addAuditLog('Сохранение сборщика', state.staffSession?.name || 'Администратор', picker.name);
  emit('state_update');
  return picker;
}
