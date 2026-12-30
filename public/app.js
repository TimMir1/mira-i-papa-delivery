import { localApi, subscribeLocal } from './local-engine.js';
import { initFirebaseEngine, firebaseApi, subscribeFirebase } from './firebase-engine.js';

// «Мира и Папа» V3 — Mobile-First Pro Grocery Delivery PWA (4 Roles + Cloud Firestore)

const STATUS_META = {
  new: { label: 'Новый (у админа)', short: 'Принят', badge: 'badge-new', step: 1, pct: 16 },
  picking: { label: 'У сборщика', short: 'Сборка', badge: 'badge-picking', step: 2, pct: 36 },
  ready: { label: 'Собран — ждёт курьера', short: 'Собран', badge: 'badge-ready', step: 3, pct: 56 },
  assigned_courier: { label: 'Назначен курьер', short: 'Курьер', badge: 'badge-assigned_courier', step: 4, pct: 74 },
  delivering: { label: 'В пути к клиенту', short: 'В пути', badge: 'badge-delivering', step: 5, pct: 88 },
  delivered: { label: 'Доставлен', short: 'Доставлен', badge: 'badge-delivered', step: 6, pct: 100 },
  cancelled: { label: 'Отменён', short: 'Отменён', badge: 'badge-cancelled', step: 0, pct: 0 }
};

const PAYMENT_LABELS = {
  card_courier: '💳 Картой курьеру',
  cash: '💵 Наличными',
  transfer: '📱 Перевод СБП',
  online: '🌐 Оплачено онлайн'
};

const REPLACEMENT_LABELS = {
  call: 'Позвонить и согласовать',
  remove: 'Убрать из заказа',
  replace: 'Подобрать аналог'
};

const COURIER_STATUS_META = {
  available: { label: 'Свободен', badge: 'badge-delivered' },
  busy: { label: 'На заказе', badge: 'badge-delivering' },
  offline: { label: 'Не на смене', badge: 'badge-cancelled' }
};

const ui = {
  route: getRoute(),
  backendMode: 'firebase',
  staticMode: false,
  connected: false,
  state: null,

  // Customer
  customerTab: 'catalog',
  search: '',
  category: 'Все',
  cart: loadJSON('mp2_cart', {}),
  customerProfile: loadJSON('mp2_profile', {
    customerName: '',
    customerPhone: '',
    address: '',
    apartment: '',
    entrance: '',
    floor: '',
    comment: '',
    replacementPolicy: 'call',
    paymentMethod: 'card_courier'
  }),
  myOrderIds: loadJSON('mp2_my_orders', []),
  submittingOrder: false,
  showStaffMenu: false,
  quickViewProductId: null,

  // Admin
  adminTab: 'orders', // orders | products | customers | couriers | pickers
  orderFilter: 'active',
  selectedOrderId: null,
  productSearch: '',
  productCatFilter: 'Все',
  productEditor: null, // null | { mode: 'create'|'edit', data: {...} }
  showPhoneModal: false,
  soundEnabled: true,

  // Picker
  selectedPickerId: localStorage.getItem('mp2_picker_id') || 'pk1',

  // Courier
  courierAuthMode: 'login',
  courierTab: 'active', // active | cashbox
  selectedCourierId: localStorage.getItem('mp2_courier_id') || '',
  courierPaySelection: {}
};

function getRoute() {
  const hash = window.location.hash.replace(/^#/, '');
  const path = hash || window.location.pathname;
  if (path.includes('/admin') || path.includes('/store')) return 'admin';
  if (path.includes('/picker')) return 'picker';
  if (path.includes('/courier')) return 'courier';
  return 'customer';
}

function navigate(target) {
  if (ui.backendMode === 'static' || window.location.hostname.includes('github.io')) {
    window.location.hash = `#${target}`;
  } else {
    window.history.pushState({}, '', target);
  }
  ui.route = getRoute();
  ui.showStaffMenu = false;
  ui.quickViewProductId = null;
  window.scrollTo({ top: 0 });
  render();
}

window.addEventListener('popstate', () => { ui.route = getRoute(); render(); });
window.addEventListener('hashchange', () => { ui.route = getRoute(); render(); });

function loadJSON(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
function saveJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}
function esc(str) {
  return String(str ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
function fmtPrice(num) { return `${Math.round(Number(num) || 0).toLocaleString('ru-RU')} ₽`; }
function fmtQty(qty, unit, weighted) {
  if (weighted) {
    const n = Number(qty) || 0;
    return `${n.toFixed(n % 1 === 0 ? 1 : 2).replace(/0$/, '').replace(/\.$/, '')} ${unit}`;
  }
  return `${Math.round(Number(qty) || 0)} ${unit}`;
}
function fmtTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function fmtElapsed(iso) {
  if (!iso) return '';
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} мин`;
  return `${Math.floor(mins / 60)} ч ${mins % 60} м`;
}

// Compress uploaded image from computer/phone to crisp 480x360 JPEG Data URL (<45 KB)
function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Файл не является изображением'));
      img.onload = () => {
        const maxW = 480;
        const maxH = 360;
        let { width, height } = img;
        const ratio = Math.min(maxW / width, maxH / height, 1);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function playChime() {
  if (!ui.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [587.33, 880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.12;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  } catch {}
}

async function api(url, method = 'GET', body = null) {
  if (ui.backendMode === 'firebase') return firebaseApi(url, method, body);
  if (ui.backendMode === 'static') return localApi(url, method, body);
  const opts = { method, headers: {} };
  if (body !== null) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Ошибка (${res.status})`);
  return data;
}

function handleRealtimeEvent(eventName, data) {
  ui.state = data.state;
  ensureSelectedOrder();
  if (eventName === 'new_order' && ui.route === 'admin') {
    playChime();
    showToast(`🔔 Новый заказ ${data.orderId}!`, 'success');
    if (!ui.selectedOrderId) ui.selectedOrderId = data.orderId;
  } else if (eventName === 'order_updated') {
    if (ui.route === 'picker' && data.status === 'picking') {
      playChime();
      showToast(`🧺 Заказ ${data.orderId} на сборку!`, 'success');
    } else if (ui.route === 'admin' && data.status === 'ready') {
      playChime();
      showToast(`✅ Заказ ${data.orderId} собран — назначьте курьера!`, 'success');
    } else if (ui.route === 'courier' && data.status === 'assigned_courier') {
      playChime();
      showToast(`🚴 Вам назначен заказ ${data.orderId}!`, 'success');
    } else if (ui.route === 'customer' && ui.myOrderIds.includes(data.orderId)) {
      const m = STATUS_META[data.status];
      if (m) showToast(`Заказ ${data.orderId}: ${m.label}`, 'success');
    }
  }
  render();
}

function connectRealtime() {
  if (ui.backendMode === 'firebase') {
    ui.connected = true;
    subscribeFirebase((msg) => handleRealtimeEvent(msg.event, msg));
    return;
  }
  if (ui.backendMode === 'static') {
    ui.connected = true;
    subscribeLocal((msg) => handleRealtimeEvent(msg.event, msg));
    return;
  }
  const es = new EventSource('/api/events');
  es.addEventListener('connected', (e) => {
    const data = JSON.parse(e.data);
    ui.connected = true;
    ui.state = data.state;
    ensureSelectedOrder();
    render();
  });
  ['new_order', 'order_updated', 'state_update'].forEach((ev) => {
    es.addEventListener(ev, (e) => handleRealtimeEvent(ev, JSON.parse(e.data)));
  });
}

function ensureSelectedOrder() {
  if (!ui.state) return;
  const exists = ui.state.orders.some((o) => o.id === ui.selectedOrderId);
  if (!exists) {
    const active = ui.state.orders.find((o) => !['delivered', 'cancelled'].includes(o.status));
    ui.selectedOrderId = active ? active.id : (ui.state.orders[0]?.id || null);
  }
}

function getCartEntries() {
  if (!ui.state) return [];
  return Object.entries(ui.cart)
    .map(([productId, qty]) => {
      const product = ui.state.products.find((p) => p.id === productId);
      if (!product || qty <= 0) return null;
      return { product, qty, lineTotal: Math.round(product.price * qty) };
    })
    .filter(Boolean);
}

function getCartTotals() {
  const entries = getCartEntries();
  const subtotal = entries.reduce((s, e) => s + e.lineTotal, 0);
  const store = ui.state?.store || { freeDeliveryFrom: 1000, deliveryFee: 99 };
  const deliveryFee = subtotal === 0 || subtotal >= store.freeDeliveryFrom ? 0 : store.deliveryFee;
  return {
    entries,
    count: entries.length,
    subtotal,
    deliveryFee,
    total: subtotal + deliveryFee,
    remainingForFree: Math.max(0, store.freeDeliveryFrom - subtotal)
  };
}

function updateCartQty(productId, deltaDir) {
  const prod = ui.state?.products.find((p) => p.id === productId);
  if (!prod || !prod.inStock) return;
  const current = Number(ui.cart[productId] || 0);
  const step = prod.step || 1;
  const next = current === 0 && deltaDir > 0
    ? (prod.minQty || step)
    : Math.round((current + deltaDir * step) * 100) / 100;
  if (next < (prod.minQty || step) - 0.001) delete ui.cart[productId];
  else ui.cart[productId] = next;
  saveJSON('mp2_cart', ui.cart);
  render();
}

function render() {
  const app = document.getElementById('app');
  if (!ui.state) return;

  const activeEl = document.activeElement;
  const activeId = activeEl?.id || null;
  const selStart = activeEl && 'selectionStart' in activeEl ? activeEl.selectionStart : null;

  if (ui.route === 'admin') app.innerHTML = renderAdminView();
  else if (ui.route === 'picker') app.innerHTML = renderPickerView();
  else if (ui.route === 'courier') app.innerHTML = renderCourierView();
  else app.innerHTML = renderCustomerView();

  bindEvents();

  if (activeId) {
    const el = document.getElementById(activeId);
    if (el) {
      el.focus();
      if (selStart !== null && typeof el.setSelectionRange === 'function') {
        try { el.setSelectionRange(selStart, selStart); } catch {}
      }
    }
  }
}

// ================= 1. CUSTOMER STOREFRONT =================
function renderCustomerView() {
  const { store, products, orders } = ui.state;
  const cartInfo = getCartTotals();
  const activeOrders = orders.filter(
    (o) => (ui.myOrderIds.includes(o.id) || ui.myOrderIds.length === 0) && !['delivered', 'cancelled'].includes(o.status)
  );
  const quickProduct = ui.quickViewProductId ? products.find((p) => p.id === ui.quickViewProductId) : null;

  return `
    <div class="customer-shell">
      <header class="c-header">
        <div class="c-header-row">
          <div class="brand">
            <img class="brand-logo-img" src="./logo.jpg" alt="Мира и Папа" />
            <div class="brand-text">
              <div class="brand-name">Мира и Папа</div>
              <div class="brand-sub">
                <span class="live-dot ${ui.connected ? '' : 'offline'}"></span>
                <span>${esc(store.workingHours)} • у дома</span>
              </div>
            </div>
          </div>
          <div class="c-header-actions">
            <div class="eta-badge">⚡ 25–35 мин</div>
            <button class="icon-pill-btn" data-action="toggle-staff-menu" aria-label="Меню персонала">☰</button>
          </div>
        </div>
        ${ui.customerTab === 'catalog' ? `
          <div class="c-search-wrap">
            <span class="c-search-icon">🔍</span>
            <input id="c-search-input" class="c-search" type="search" placeholder="Найти молоко, овощи, хлеб..." value="${esc(ui.search)}" />
          </div>
        ` : ''}
      </header>

      ${ui.customerTab === 'catalog' ? renderCustomerCatalog(store, products, cartInfo) : ''}
      ${ui.customerTab === 'cart' ? renderCustomerCart(store, products, cartInfo) : ''}
      ${ui.customerTab === 'orders' ? renderCustomerOrders(orders) : ''}

      ${ui.customerTab === 'catalog' && cartInfo.count > 0 ? `
        <button class="floating-cart-bar" data-action="go-cart">
          <span>🛒 Корзина • ${cartInfo.count} поз.</span>
          <span>${fmtPrice(cartInfo.total)} →</span>
        </button>
      ` : ''}

      <nav class="c-bottom-nav">
        <button class="nav-tab ${ui.customerTab === 'catalog' ? 'active' : ''}" data-c-tab="catalog">
          <span class="nav-tab-icon">🏪</span><span>Витрина</span>
        </button>
        <button class="nav-tab ${ui.customerTab === 'orders' ? 'active' : ''}" data-c-tab="orders">
          <span class="nav-tab-icon">📦</span><span>Заказы</span>
          ${activeOrders.length > 0 ? `<span class="nav-badge">${activeOrders.length}</span>` : ''}
        </button>
        <button class="nav-tab ${ui.customerTab === 'cart' ? 'active' : ''}" data-c-tab="cart">
          <span class="nav-tab-icon">🛒</span><span>Корзина</span>
          ${cartInfo.count > 0 ? `<span class="nav-badge">${cartInfo.count}</span>` : ''}
        </button>
      </nav>

      ${quickProduct ? renderProductQuickView(quickProduct) : ''}

      ${ui.showStaffMenu ? `
        <div class="modal-backdrop" data-action="toggle-staff-menu">
          <div class="modal-box" onclick="event.stopPropagation()">
            <div class="card-title">
              <span>Кабинеты сотрудников</span>
              <button class="btn btn-secondary btn-sm" data-action="toggle-staff-menu">✕</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:9px">
              <button class="btn btn-dark btn-block" data-nav="/admin">🏢 Администратор магазина</button>
              <button class="btn btn-amber btn-block" data-nav="/picker">🧺 Кабинет сборщика</button>
              <button class="btn btn-blue btn-block" data-nav="/courier">🚴 Кабинет курьера</button>
            </div>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderProductQuickView(p) {
  const qty = Number(ui.cart[p.id] || 0);
  return `
    <div class="modal-backdrop" data-action="close-quick-view">
      <div class="modal-box" onclick="event.stopPropagation()">
        <div class="card-title">
          <span>${esc(p.category)}</span>
          <button class="btn btn-secondary btn-sm" data-action="close-quick-view">✕</button>
        </div>
        ${p.image
          ? `<img class="pdp-hero-img" src="${esc(p.image)}" alt="${esc(p.name)}" onerror="this.style.display='none'" />`
          : ''}
        <div class="price-row" style="margin-bottom:6px">
          <span style="font-size:24px;font-weight:800">${fmtPrice(p.price)}</span>
          ${p.oldPrice ? `<span class="product-old-price" style="font-size:15px">${fmtPrice(p.oldPrice)}</span>` : ''}
          <span class="product-unit" style="font-size:14px">/ ${esc(p.unit)}</span>
        </div>
        <div style="font-size:19px;font-weight:800;margin-bottom:6px">${esc(p.name)}</div>
        <p style="font-size:14px;color:var(--text-muted);margin:0 0 14px">${esc(p.description)}</p>
        ${p.weighted ? `<div class="weight-notice" style="margin-bottom:14px">⚖️ Весовой товар. Сборщик взвесит на кассе — вы оплачиваете точный фактический вес.</div>` : ''}
        ${!p.inStock
          ? `<button class="btn btn-secondary btn-block" disabled>Нет в наличии</button>`
          : qty > 0
            ? `
              <div class="stepper" style="min-height:46px;padding:5px">
                <button data-cart-dec="${esc(p.id)}" style="width:42px;height:36px">−</button>
                <span class="stepper-val" style="font-size:15px">${fmtQty(qty, p.unit, p.weighted)} • ${fmtPrice(p.price * qty)}</span>
                <button data-cart-inc="${esc(p.id)}" style="width:42px;height:36px">+</button>
              </div>
            `
            : `<button class="btn btn-primary btn-block" data-cart-inc="${esc(p.id)}">+ Добавить в корзину • ${fmtPrice(p.price * (p.minQty || 1))}</button>`
        }
      </div>
    </div>
  `;
}

function renderCustomerCatalog(store, products, cartInfo) {
  const realCats = [...new Set(products.map((p) => p.category))];
  const chips = ['Все', '🔥 Хиты', '🏷️ Скидки', '⚖️ Весовые', ...realCats];
  const q = ui.search.trim().toLowerCase();

  const filtered = products.filter((p) => {
    const matchQ = !q || p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    if (!matchQ) return false;
    if (ui.category === 'Все') return true;
    if (ui.category === '🔥 Хиты') return Boolean(p.hit);
    if (ui.category === '🏷️ Скидки') return Boolean(p.oldPrice && p.oldPrice > p.price);
    if (ui.category === '⚖️ Весовые') return Boolean(p.weighted);
    return p.category === ui.category;
  });

  const pct = Math.min(100, Math.round((cartInfo.subtotal / store.freeDeliveryFrom) * 100));

  return `
    ${!q ? `
      <div class="hero-carousel">
        <div class="hero-card emerald">
          <span class="hero-tag">Магазин у дома</span>
          <div>
            <div class="hero-title">Свежие продукты за 30 минут</div>
            <div class="hero-sub">Бесплатная доставка от ${store.freeDeliveryFrom} ₽</div>
          </div>
        </div>
        <div class="hero-card dark">
          <span class="hero-tag">⚖️ Честный вес</span>
          <div>
            <div class="hero-title">Овощи и сыры с кассы</div>
            <div class="hero-sub">Взвешиваем точно, сумма обновляется сразу</div>
          </div>
        </div>
      </div>
    ` : ''}

    <div class="category-strip">
      ${chips.map((cat) => `<button class="cat-chip ${ui.category === cat ? 'active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>`).join('')}
    </div>

    <div class="free-delivery-banner">
      <div>
        ${cartInfo.remainingForFree > 0
          ? `🚚 Ещё <strong>${fmtPrice(cartInfo.remainingForFree)}</strong> до бесплатной доставки`
          : `🎉 <strong>Бесплатная доставка</strong> активирована!`}
      </div>
      <div class="fd-bar-track"><div class="fd-bar-fill" style="width:${pct}%"></div></div>
    </div>

    <div class="product-grid">
      ${filtered.map((p) => {
        const qty = Number(ui.cart[p.id] || 0);
        const discPct = p.oldPrice && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
        return `
          <div class="product-card ${p.inStock ? '' : 'out-of-stock'}">
            <div class="product-visual" style="background:${esc(p.accent || '#eef2f0')}" data-quick-view="${esc(p.id)}">
              <div class="product-badges">
                ${discPct > 0 ? `<span class="p-pill discount">-${discPct}%</span>` : ''}
                ${p.hit ? `<span class="p-pill hit">Хит</span>` : ''}
                ${p.weighted ? `<span class="p-pill weight">⚖️ кг</span>` : ''}
              </div>
              ${p.image
                ? `<img class="product-img" src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'" /><span style="display:none;font-size:44px">${esc(p.emoji)}</span>`
                : `<span>${esc(p.emoji)}</span>`
              }
            </div>
            <div class="price-row">
              <span class="product-price">${fmtPrice(p.price)}</span>
              ${p.oldPrice ? `<span class="product-old-price">${fmtPrice(p.oldPrice)}</span>` : ''}
              <span class="product-unit">/${esc(p.unit)}</span>
            </div>
            <div class="product-name" data-quick-view="${esc(p.id)}">${esc(p.name)}</div>
            ${!p.inStock
              ? `<button class="add-btn" disabled>Нет</button>`
              : qty > 0
                ? `
                  <div class="stepper">
                    <button data-cart-dec="${esc(p.id)}">−</button>
                    <span class="stepper-val">${fmtQty(qty, p.unit, p.weighted)}</span>
                    <button data-cart-inc="${esc(p.id)}">+</button>
                  </div>
                `
                : `<button class="add-btn" data-cart-inc="${esc(p.id)}">+ В корзину</button>`
            }
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderCustomerCart(store, products, cartInfo) {
  if (cartInfo.entries.length === 0) {
    return `
      <div class="c-section">
        <div class="card empty-state">
          <div class="empty-state-icon">🛒</div>
          <div style="font-weight:800;font-size:17px;color:var(--text)">Корзина пуста</div>
          <p style="font-size:13.5px">Выберите свежие продукты на витрине.</p>
          <button class="btn btn-primary" data-c-tab="catalog">Перейти в каталог</button>
        </div>
      </div>
    `;
  }

  const upsells = products.filter((p) => p.inStock && p.hit && !ui.cart[p.id]).slice(0, 4);
  const hasWeighted = cartInfo.entries.some((e) => e.product.weighted);
  const p = ui.customerProfile;

  return `
    <div class="c-section">
      <div class="card">
        <div class="card-title">
          <span>Ваш заказ (${cartInfo.count})</span>
          <button class="btn btn-secondary btn-sm" data-action="clear-cart">Очистить</button>
        </div>
        ${cartInfo.entries.map(({ product, qty, lineTotal }) => `
          <div class="cart-row">
            <div style="display:flex;align-items:center;gap:9px;min-width:0;flex:1">
              ${product.image
                ? `<img class="cart-thumb" src="${esc(product.image)}" alt="" onerror="this.outerHTML='<div class=cart-thumb>${esc(product.emoji)}</div>'" />`
                : `<div class="cart-thumb">${esc(product.emoji)}</div>`
              }
              <div style="min-width:0">
                <div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(product.name)}</div>
                <div style="font-size:11.5px;color:var(--text-muted)">${fmtPrice(product.price)} / ${esc(product.unit)}</div>
              </div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-weight:800;font-size:13.5px;margin-bottom:3px">${fmtPrice(lineTotal)}</div>
              <div class="stepper" style="min-height:30px;padding:2px;gap:4px">
                <button data-cart-dec="${esc(product.id)}" style="width:26px;height:24px;font-size:15px">−</button>
                <span class="stepper-val" style="font-size:11.5px">${fmtQty(qty, product.unit, product.weighted)}</span>
                <button data-cart-inc="${esc(product.id)}" style="width:26px;height:24px;font-size:15px">+</button>
              </div>
            </div>
          </div>
        `).join('')}

        ${hasWeighted ? `<div class="weight-notice" style="margin-top:8px">⚖️ Весовые товары взвесим на кассе — сумма обновится автоматически.</div>` : ''}
      </div>

      ${upsells.length > 0 ? `
        <div class="card">
          <div class="card-title" style="font-size:14px">Добавить к заказу</div>
          <div class="upsell-strip">
            ${upsells.map((u) => `
              <div class="upsell-card">
                <div style="font-size:22px">${esc(u.emoji)}</div>
                <div style="font-size:12px;font-weight:700;line-height:1.2;flex:1">${esc(u.name)}</div>
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <strong style="font-size:12.5px">${fmtPrice(u.price)}</strong>
                  <button class="btn btn-primary btn-sm" style="min-height:28px;padding:3px 9px" data-cart-inc="${esc(u.id)}">+</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="card">
        <div class="card-title">Доставка и оплата</div>
        <div class="form-grid">
          <div class="field">
            <label>Улица и дом *</label>
            <input id="f-address" class="input" placeholder="ул. Мира, д. 5" value="${esc(p.address)}" data-profile="address" />
          </div>
          <div class="form-row-3">
            <div class="field"><label>Кв</label><input id="f-apt" class="input" placeholder="24" value="${esc(p.apartment)}" data-profile="apartment" /></div>
            <div class="field"><label>Подъезд</label><input id="f-ent" class="input" placeholder="1" value="${esc(p.entrance)}" data-profile="entrance" /></div>
            <div class="field"><label>Этаж</label><input id="f-floor" class="input" placeholder="4" value="${esc(p.floor)}" data-profile="floor" /></div>
          </div>
          <div class="form-row-2">
            <div class="field"><label>Имя</label><input id="f-name" class="input" placeholder="Анна" value="${esc(p.customerName)}" data-profile="customerName" /></div>
            <div class="field"><label>Телефон *</label><input id="f-phone" class="input" type="tel" placeholder="+7 999 123-45-67" value="${esc(p.customerPhone)}" data-profile="customerPhone" /></div>
          </div>
          <div class="field">
            <label>Комментарий</label>
            <input id="f-comment" class="input" placeholder="Помидоры поспелее, домофон 24" value="${esc(p.comment)}" data-profile="comment" />
          </div>
          <div class="field">
            <label>Если товара нет в наличии</label>
            <select id="f-replace" class="input" data-profile="replacementPolicy">
              <option value="call" ${p.replacementPolicy === 'call' ? 'selected' : ''}>Позвонить и согласовать</option>
              <option value="remove" ${p.replacementPolicy === 'remove' ? 'selected' : ''}>Убрать из заказа</option>
              <option value="replace" ${p.replacementPolicy === 'replace' ? 'selected' : ''}>Подобрать аналог</option>
            </select>
          </div>
          <div class="field">
            <label>Способ оплаты</label>
            <div class="radio-group-4">
              <button class="radio-pill ${p.paymentMethod === 'card_courier' ? 'active' : ''}" data-pay="card_courier">💳 Картой</button>
              <button class="radio-pill ${p.paymentMethod === 'cash' ? 'active' : ''}" data-pay="cash">💵 Наличные</button>
              <button class="radio-pill ${p.paymentMethod === 'transfer' ? 'active' : ''}" data-pay="transfer">📱 СБП</button>
              <button class="radio-pill ${p.paymentMethod === 'online' ? 'active' : ''}" data-pay="online">🌐 Онлайн</button>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="summary-line"><span>Товары</span><span>${fmtPrice(cartInfo.subtotal)}</span></div>
        <div class="summary-line"><span>Доставка</span><span>${cartInfo.deliveryFee === 0 ? 'Бесплатно' : fmtPrice(cartInfo.deliveryFee)}</span></div>
        <div class="summary-total"><span>К оплате</span><span>${fmtPrice(cartInfo.total)}</span></div>
        <button class="btn btn-primary btn-block" style="margin-top:12px;min-height:48px;font-size:15px" data-action="submit-order" ${ui.submittingOrder ? 'disabled' : ''}>
          ${ui.submittingOrder ? 'Отправляем заказ...' : `Оформить заказ • ${fmtPrice(cartInfo.total)}`}
        </button>
      </div>
    </div>
  `;
}

function renderCustomerOrders(orders) {
  const list = ui.myOrderIds.length > 0 ? orders.filter((o) => ui.myOrderIds.includes(o.id)) : orders;
  if (list.length === 0) {
    return `
      <div class="c-section">
        <div class="card empty-state">
          <div class="empty-state-icon">📦</div>
          <div style="font-weight:800;font-size:17px;color:var(--text)">Заказов пока нет</div>
          <p style="font-size:13.5px">После оформления здесь появится живой трекер.</p>
          <button class="btn btn-primary" data-c-tab="catalog">Выбрать продукты</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="c-section">
      ${list.map((o) => {
        const meta = STATUS_META[o.status] || STATUS_META.new;
        return `
          <div class="card">
            <div class="card-title">
              <span>Заказ ${esc(o.id)}</span>
              <span class="badge ${meta.badge}">${meta.label}</span>
            </div>
            <div style="font-size:12.5px;color:var(--text-muted)">
              ${fmtTime(o.createdAt)} • ${esc(o.address)}${o.apartment ? `, кв. ${esc(o.apartment)}` : ''}
            </div>

            ${o.status !== 'cancelled' ? `
              <div class="progress-track-wrap">
                <div class="progress-bar-bg"><div class="progress-bar-fg" style="width:${meta.pct}%"></div></div>
                <div class="progress-labels">
                  <span class="${meta.step >= 1 ? 'done' : ''}">Принят</span>
                  <span class="${meta.step >= 2 ? 'done' : ''}">Сборка</span>
                  <span class="${meta.step >= 4 ? 'done' : ''}">Курьер</span>
                  <span class="${meta.step >= 6 ? 'done' : ''}">Доставлен</span>
                </div>
              </div>
            ` : ''}

            ${o.courierName ? `
              <div style="background:var(--blue-soft);color:#1e40af;padding:9px 12px;border-radius:12px;font-size:12.5px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <span>🚴 <strong>${esc(o.courierName)}</strong></span>
                <a href="tel:${esc(o.courierPhone)}" style="font-weight:800;color:#1e40af">${esc(o.courierPhone)}</a>
              </div>
            ` : ''}

            <div style="border-top:1px solid var(--surface-soft);padding-top:8px">
              ${o.items.map((it) => {
                const changed = it.weighted && Math.abs(it.actualQty - it.requestedQty) > 0.001;
                return `
                  <div class="summary-line" style="${it.unavailable ? 'text-decoration:line-through;opacity:0.5' : ''}">
                    <span style="min-width:0">
                      ${it.picked ? '✅' : it.unavailable ? '❌' : '•'} ${esc(it.name)}
                      <span style="color:var(--text-muted);font-size:11.5px">
                        (${changed ? `${fmtQty(it.requestedQty, it.unit, it.weighted)} → <strong>${fmtQty(it.actualQty, it.unit, it.weighted)}</strong>` : fmtQty(it.actualQty, it.unit, it.weighted)})
                      </span>
                    </span>
                    <strong style="flex-shrink:0">${it.unavailable ? 'Нет' : fmtPrice(it.lineTotal)}</strong>
                  </div>
                `;
              }).join('')}
            </div>

            <div class="summary-total">
              <span>${o.paymentStatus === 'paid' ? '✅ Оплачено' : 'К оплате'}</span>
              <span>${fmtPrice(o.finalTotal)}</span>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// ================= 2. ADMIN PRO CRM SUITE =================
function renderAdminView() {
  const { products, pickers, couriers, orders, network } = ui.state;
  const newCount = orders.filter((o) => o.status === 'new').length;
  const readyCount = orders.filter((o) => o.status === 'ready').length;
  const activeCount = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length;
  const paidOrders = orders.filter((o) => o.paymentStatus === 'paid' || o.status === 'delivered');
  const revenue = paidOrders.reduce((s, o) => s + (o.finalTotal || 0), 0);
  const avgCheck = paidOrders.length ? Math.round(revenue / paidOrders.length) : 0;
  const freeCouriers = couriers.filter((c) => c.status === 'available').length;

  const payTotals = { card_courier: 0, cash: 0, transfer: 0, online: 0 };
  for (const o of paidOrders) {
    const m = o.paidMethod || o.paymentMethod || 'card_courier';
    payTotals[m] = (payTotals[m] || 0) + (o.paidAmount || o.finalTotal || 0);
  }

  const customersMap = buildCustomerCRM(orders);

  return `
    <div class="admin-shell">
      <aside class="admin-sidebar">
        <div class="side-top-row">
          <div class="brand">
            <img class="brand-logo-img" src="./logo.jpg" alt="Мира и Папа" />
            <div class="brand-text">
              <div class="brand-name" style="color:#fff">Мира и Папа</div>
              <div style="font-size:11px;color:#9cb3a9;display:flex;align-items:center;gap:5px">
                <span class="live-dot ${ui.connected ? '' : 'offline'}"></span>
                <span>${ui.backendMode === 'firebase' ? 'Firebase Cloud • Онлайн' : ui.backendMode === 'static' ? 'Локальный демо' : 'Сервер онлайн'}</span>
              </div>
            </div>
          </div>
          <button class="btn btn-sm side-mobile-only" style="background:rgba(255,255,255,0.12);color:#fff" data-action="toggle-sound">
            ${ui.soundEnabled ? '🔔' : '🔕'}
          </button>
        </div>

        <nav class="side-nav">
          <button class="side-btn ${ui.adminTab === 'orders' ? 'active' : ''}" data-a-tab="orders">
            <span>📋 Заказы</span>
            ${newCount + readyCount > 0 ? `<span class="side-pill">${newCount + readyCount}</span>` : ''}
          </button>
          <button class="side-btn ${ui.adminTab === 'products' ? 'active' : ''}" data-a-tab="products">
            <span>🍎 Каталог (${products.length})</span>
          </button>
          <button class="side-btn ${ui.adminTab === 'customers' ? 'active' : ''}" data-a-tab="customers">
            <span>👥 Клиенты (${customersMap.length})</span>
          </button>
          <button class="side-btn ${ui.adminTab === 'couriers' ? 'active' : ''}" data-a-tab="couriers">
            <span>🚴 Курьеры (${couriers.length})</span>
          </button>
          <button class="side-btn ${ui.adminTab === 'pickers' ? 'active' : ''}" data-a-tab="pickers">
            <span>🧺 Сборщики (${pickers.length})</span>
          </button>
          <button class="side-btn side-mobile-only" data-nav="/"><span>🛒 Витрина</span></button>
          <button class="side-btn side-mobile-only" data-nav="/picker"><span>🧺 Сборщик</span></button>
          <button class="side-btn side-mobile-only" data-nav="/courier"><span>🚴 Курьер</span></button>
        </nav>

        <div class="side-desktop-only" style="margin-top:8px;border-top:1px solid rgba(255,255,255,0.08);padding-top:12px">
          <div style="font-size:10.5px;font-weight:800;color:#64748b;text-transform:uppercase;padding:0 12px 4px">Рабочие места</div>
          <button class="side-btn" data-nav="/"><span>🛒 Витрина покупателя</span></button>
          <button class="side-btn" data-nav="/picker"><span>🧺 Терминал сборщика</span></button>
          <button class="side-btn" data-nav="/courier"><span>🚴 Приложение курьера</span></button>
        </div>

        <div class="side-desktop-only" style="margin-top:auto">
          <button class="btn btn-secondary btn-sm" style="background:rgba(255,255,255,0.08);color:#fff;border-color:rgba(255,255,255,0.12)" data-action="toggle-sound">
            ${ui.soundEnabled ? '🔔 Звук вкл' : '🔕 Звук выкл'}
          </button>
          <button class="btn btn-primary btn-sm" data-action="open-phone-modal">📱 Ссылки для телефона</button>
        </div>
      </aside>

      <main class="admin-content">
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">Выручка (оплачено)</div>
            <div class="kpi-val">${fmtPrice(revenue)}</div>
            <div class="kpi-sub">Средний чек: ${fmtPrice(avgCheck)}</div>
            <div class="payment-breakdown">
              <span class="pay-chip">💳 <strong>${fmtPrice(payTotals.card_courier)}</strong></span>
              <span class="pay-chip">💵 <strong>${fmtPrice(payTotals.cash)}</strong></span>
              <span class="pay-chip">📱 <strong>${fmtPrice(payTotals.transfer + payTotals.online)}</strong></span>
            </div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">В работе сейчас</div>
            <div class="kpi-val">${activeCount}</div>
            <div class="kpi-sub">🔴 Новых: ${newCount} • 🟡 Сборка: ${orders.filter((o) => o.status === 'picking').length}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Ждут курьера</div>
            <div class="kpi-val" style="color:${readyCount > 0 ? 'var(--purple)' : 'inherit'}">${readyCount}</div>
            <div class="kpi-sub">${readyCount > 0 ? '🟣 Пора назначить курьера!' : 'Очередь свободна'}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Команда на смене</div>
            <div class="kpi-val">${freeCouriers} / ${couriers.length}</div>
            <div class="kpi-sub">Свободно курьеров • Сборщиков: ${pickers.length}</div>
          </div>
        </div>

        ${ui.adminTab === 'orders' ? renderAdminOrders(orders, pickers, couriers) : ''}
        ${ui.adminTab === 'products' ? renderAdminProducts(products) : ''}
        ${ui.adminTab === 'customers' ? renderAdminCustomers(customersMap) : ''}
        ${ui.adminTab === 'couriers' ? renderAdminCouriers(couriers, orders) : ''}
        ${ui.adminTab === 'pickers' ? renderAdminPickers(pickers, orders) : ''}
      </main>

      ${ui.productEditor ? renderProductEditorModal(products, ui.productEditor) : ''}
      ${ui.showPhoneModal ? renderPhoneModal(network) : ''}
    </div>
  `;
}

function buildCustomerCRM(orders) {
  const map = new Map();
  for (const o of orders) {
    const key = (o.customerPhone || o.customerName || 'guest').trim();
    if (!map.has(key)) {
      map.set(key, {
        name: o.customerName || 'Покупатель',
        phone: o.customerPhone || '',
        lastAddress: o.address,
        ordersCount: 0,
        totalSpent: 0,
        lastOrderAt: o.createdAt
      });
    }
    const c = map.get(key);
    c.ordersCount += 1;
    if (o.status !== 'cancelled') c.totalSpent += (o.finalTotal || 0);
  }
  return [...map.values()].sort((a, b) => b.totalSpent - a.totalSpent);
}

function renderAdminCustomers(customers) {
  return `
    <div class="card">
      <div class="card-title">
        <span>👥 База клиентов CRM (${customers.length})</span>
        <span style="font-size:12px;color:var(--text-muted)">Формируется автоматически из всех заказов</span>
      </div>
      ${customers.length === 0 ? `
        <div class="empty-state">
          <div class="empty-state-icon">👥</div>
          <div style="font-weight:800;color:var(--text)">Клиенты появятся после первого заказа</div>
          <p style="font-size:13px">Здесь будут видны постоянные покупатели, их адреса, средний чек и сумма всех покупок (LTV).</p>
        </div>
      ` : `
        <div style="display:flex;flex-direction:column;gap:10px">
          ${customers.map((c) => `
            <div class="crm-customer-card">
              <div>
                <div style="font-weight:800;font-size:15px">${esc(c.name)} ${c.ordersCount >= 3 ? '<span class="badge badge-delivered">⭐ Постоянный</span>' : ''}</div>
                <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px">📍 ${esc(c.lastAddress)}</div>
                <div style="font-size:12px;color:var(--text-muted)">Заказов: <strong>${c.ordersCount}</strong> • Последний: ${fmtTime(c.lastOrderAt)}</div>
              </div>
              <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:6px">
                <div style="font-size:18px;font-weight:800;color:var(--brand)">${fmtPrice(c.totalSpent)}</div>
                ${c.phone ? `<a class="btn btn-secondary btn-sm" href="tel:${esc(c.phone)}">📞 ${esc(c.phone)}</a>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;
}

function renderAdminOrders(orders, pickers, couriers) {
  const counts = {
    active: orders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length,
    new: orders.filter((o) => o.status === 'new').length,
    picking: orders.filter((o) => o.status === 'picking').length,
    ready: orders.filter((o) => o.status === 'ready').length,
    delivering: orders.filter((o) => ['assigned_courier', 'delivering'].includes(o.status)).length,
    done: orders.filter((o) => ['delivered', 'cancelled'].includes(o.status)).length,
    all: orders.length
  };

  const filtered = orders.filter((o) => {
    if (ui.orderFilter === 'active') return !['delivered', 'cancelled'].includes(o.status);
    if (ui.orderFilter === 'new') return o.status === 'new';
    if (ui.orderFilter === 'picking') return o.status === 'picking';
    if (ui.orderFilter === 'ready') return o.status === 'ready';
    if (ui.orderFilter === 'delivering') return ['assigned_courier', 'delivering'].includes(o.status);
    if (ui.orderFilter === 'done') return ['delivered', 'cancelled'].includes(o.status);
    return true;
  });
  const selected = orders.find((o) => o.id === ui.selectedOrderId) || filtered[0] || null;

  return `
    <div class="pipeline-strip">
      ${[
        { id: 'active', label: 'Активные', cnt: counts.active },
        { id: 'new', label: '🔴 Новые', cnt: counts.new },
        { id: 'picking', label: '🟡 Сборка', cnt: counts.picking },
        { id: 'ready', label: '🟣 Ждут курьера', cnt: counts.ready },
        { id: 'delivering', label: '🔵 В доставке', cnt: counts.delivering },
        { id: 'done', label: '🟢 Завершённые', cnt: counts.done },
        { id: 'all', label: 'Все', cnt: counts.all }
      ].map((f) => `
        <button class="pipe-pill ${ui.orderFilter === f.id ? 'active' : ''}" data-o-filter="${f.id}">
          <span>${f.label}</span>
          <span class="pipe-count">${f.cnt}</span>
        </button>
      `).join('')}
    </div>

    <div class="orders-split">
      <div>
        ${filtered.length === 0 ? `
          <div class="card empty-state">
            <div class="empty-state-icon">🛎️</div>
            <div style="font-weight:800;color:var(--text)">В этом статусе заказов нет</div>
            <p style="font-size:13px">Новые заказы с витрины прилетают сюда автоматически со звуком.</p>
          </div>
        ` : filtered.map((o) => {
          const meta = STATUS_META[o.status] || STATUS_META.new;
          const picked = o.items.filter((i) => i.picked).length;
          return `
            <div class="order-card-item ${selected?.id === o.id ? 'selected' : ''} ${o.status === 'new' ? 'is-new' : ''} ${o.status === 'ready' ? 'is-ready' : ''}" data-select-order="${esc(o.id)}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px">
                <strong style="font-size:15px">${esc(o.id)}</strong>
                <span class="badge ${meta.badge}">${meta.short}</span>
              </div>
              <div style="font-size:13.5px;font-weight:700">${esc(o.address)}${o.apartment ? `, кв. ${esc(o.apartment)}` : ''}</div>
              <div style="font-size:12px;color:var(--text-muted);margin-top:4px;display:flex;justify-content:space-between">
                <span>⏱ ${fmtElapsed(o.createdAt)} • ${picked}/${o.items.length} поз.</span>
                <strong style="color:var(--text);font-size:14px">${fmtPrice(o.finalTotal)}</strong>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div>
        ${!selected ? `
          <div class="card empty-state">
            <div class="empty-state-icon">📋</div>
            <div style="font-weight:800;color:var(--text)">Выберите заказ слева</div>
            <p style="font-size:13.5px">Полная карточка заказа, таймлайн, весы и назначение персонала.</p>
          </div>
        ` : renderAdminOrderDetail(selected, pickers, couriers)}
      </div>
    </div>
  `;
}

function renderAdminOrderDetail(o, pickers, couriers) {
  const meta = STATUS_META[o.status] || STATUS_META.new;
  const freeCouriers = couriers.filter((c) => c.status === 'available');

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h2 style="margin:0;font-size:21px">Заказ ${esc(o.id)}</h2>
            <span class="badge ${meta.badge}">${meta.label}</span>
            ${o.paymentStatus === 'paid' ? `<span class="badge badge-delivered">✅ Оплачен</span>` : `<span class="badge badge-picking">⏳ Ожидает оплаты</span>`}
          </div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px">
            Создан в ${fmtTime(o.createdAt)} (⏱ ${fmtElapsed(o.createdAt)}) • Сборщик: <strong>${esc(o.pickerName || '—')}</strong> • Курьер: <strong>${esc(o.courierName || '—')}</strong>
          </div>
        </div>
        <div style="text-align:right">
          <div style="font-size:23px;font-weight:800;color:var(--brand)">${fmtPrice(o.finalTotal)}</div>
          ${o.finalTotal !== o.estimatedTotal ? `<div style="font-size:11.5px;color:#b45309">Было ${fmtPrice(o.estimatedTotal)} до весов</div>` : ''}
        </div>
      </div>

      <div class="field" style="margin-bottom:12px">
        <label>Управление статусом вручную (любой переход)</label>
        <select class="input" data-manual-status="${esc(o.id)}">
          ${Object.entries(STATUS_META).map(([k, v]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}
        </select>
      </div>

      ${o.status === 'new' ? `
        <div class="action-banner amber">
          <div>
            <div style="font-weight:800;font-size:14.5px">Шаг 1 • Передайте заказ сборщику</div>
            <div style="font-size:12.5px;color:#92400e">Сборщик получит уведомление, соберёт и взвесит позиции, затем вернёт заказ вам.</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;width:100%;max-width:380px">
            <select id="admin-picker-select" class="input" style="flex:1;min-width:140px;background:#fff">
              ${pickers.map((pk) => `<option value="${esc(pk.id)}">${esc(pk.name)}</option>`).join('')}
            </select>
            <button class="btn btn-amber" data-send-to-picker="${esc(o.id)}">🧺 Сборщику →</button>
          </div>
        </div>
      ` : ''}

      ${o.status === 'picking' ? `
        <div class="action-banner amber">
          <div style="font-size:13.5px;font-weight:700">🧺 В сборке у ${esc(o.pickerName || 'сборщика')} — готово ${o.items.filter((i) => i.picked).length} из ${o.items.length}</div>
          <button class="btn btn-secondary btn-sm" data-nav="/picker">Открыть терминал сборщика →</button>
        </div>
      ` : ''}

      ${o.status === 'ready' ? `
        <div class="action-banner purple">
          <div>
            <div style="font-weight:800;font-size:14.5px;color:#5b21b6">Шаг 2 • Заказ собран! Назначьте курьера</div>
            <div style="font-size:12.5px;color:#6d28d9">Свободно курьеров: ${freeCouriers.length} из ${couriers.length}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;width:100%;max-width:400px">
            <select id="admin-courier-select" class="input" style="flex:1;min-width:160px;background:#fff">
              <option value="">— Выберите курьера —</option>
              ${couriers.map((c) => {
                const sm = COURIER_STATUS_META[c.status] || COURIER_STATUS_META.available;
                return `<option value="${esc(c.id)}" ${o.courierId === c.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.transport)} • ${sm.label})</option>`;
              }).join('')}
            </select>
            <button class="btn btn-purple" data-dispatch-courier="${esc(o.id)}">🚴 Назначить →</button>
          </div>
        </div>
      ` : ''}

      ${o.status === 'delivered' ? `
        <div class="action-banner emerald">
          <div style="font-size:13.5px;font-weight:700;color:#065f46">
            🎉 Заказ доставлен • Оплата: ${esc(PAYMENT_LABELS[o.paidMethod || o.paymentMethod])} • ${fmtPrice(o.paidAmount || o.finalTotal)}
          </div>
        </div>
      ` : ''}

      <div class="info-grid">
        <div>
          <div class="info-label">Покупатель</div>
          <div class="info-val">${esc(o.customerName)}</div>
          <a href="tel:${esc(o.customerPhone)}" style="font-size:12.5px;color:var(--blue);font-weight:700">${esc(o.customerPhone || '—')}</a>
        </div>
        <div>
          <div class="info-label">Адрес доставки</div>
          <div class="info-val">${esc(o.address)}</div>
          <div style="font-size:11.5px;color:var(--text-muted)">${[o.apartment && `кв. ${o.apartment}`, o.entrance && `под. ${o.entrance}`, o.floor && `эт. ${o.floor}`].filter(Boolean).join(', ') || '—'}</div>
        </div>
        <div>
          <div class="info-label">Оплата и замены</div>
          <div class="info-val">${esc(PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod)}</div>
          <div style="font-size:11.5px;color:var(--text-muted)">${esc(REPLACEMENT_LABELS[o.replacementPolicy] || '')}</div>
        </div>
        ${o.comment ? `<div><div class="info-label">Комментарий</div><div class="info-val" style="color:#b45309">«${esc(o.comment)}»</div></div>` : ''}
      </div>

      <div style="font-size:12.5px;font-weight:800;color:var(--text-muted);text-transform:uppercase;margin:8px 0">Состав заказа (${o.items.length} поз.)</div>
      ${o.items.map((it) => renderPickItemCard(o.id, it)).join('')}

      ${Array.isArray(o.history) && o.history.length > 0 ? `
        <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border)">
          <div style="font-size:12px;font-weight:800;color:var(--text-muted);text-transform:uppercase">Хронология заказа</div>
          <div class="timeline">
            ${o.history.map((h) => `
              <div class="tl-item">
                <span class="tl-time">${fmtTime(h.at)}</span>
                <strong>${esc(STATUS_META[h.status]?.label || h.status)}</strong>
                <span style="color:var(--text-muted)">• ${esc(h.actor || 'Система')}</span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderPickItemCard(orderId, it) {
  const diffQty = it.weighted ? Math.round((Number(it.actualQty) - Number(it.requestedQty)) * 1000) : 0;
  return `
    <div class="pick-item-card ${it.picked ? 'is-picked' : ''} ${it.unavailable ? 'is-unavailable' : ''}">
      <div class="pick-item-top">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">
          <input type="checkbox" class="pick-checkbox" data-pick-order="${esc(orderId)}" data-pick-prod="${esc(it.productId)}" ${it.picked ? 'checked' : ''} ${it.unavailable ? 'disabled' : ''} />
          ${it.image
            ? `<img class="picker-item-thumb" src="${esc(it.image)}" alt="" onerror="this.outerHTML='<div class=picker-item-thumb>${esc(it.emoji)}</div>'" />`
            : `<div class="picker-item-thumb">${esc(it.emoji)}</div>`
          }
          <div style="min-width:0">
            <div style="font-weight:800;font-size:14px;${it.unavailable ? 'text-decoration:line-through' : ''}">${esc(it.name)}</div>
            <div style="font-size:12px;color:var(--text-muted)">
              Заказано: <strong>${fmtQty(it.requestedQty, it.unit, it.weighted)}</strong> • ${fmtPrice(it.price)}/${esc(it.unit)}
              ${diffQty !== 0 ? `<span class="delta-chip">${diffQty > 0 ? '+' : ''}${diffQty} г</span>` : ''}
            </div>
          </div>
        </div>
        <strong style="font-size:15px;flex-shrink:0">${it.unavailable ? '0 ₽' : fmtPrice(it.lineTotal)}</strong>
      </div>

      <div class="pick-item-controls">
        ${it.weighted && !it.unavailable ? `
          <div class="weight-editor">
            <button class="w-step-btn" data-w-step="-0.1" data-w-order="${esc(orderId)}" data-w-prod="${esc(it.productId)}" title="-100 г">−.1</button>
            <button class="w-step-btn" data-w-step="-0.05" data-w-order="${esc(orderId)}" data-w-prod="${esc(it.productId)}">−</button>
            <input class="weight-input" type="number" step="0.01" min="0.05" value="${it.actualQty}" data-w-input="${esc(it.productId)}" data-w-order="${esc(orderId)}" />
            <button class="w-step-btn" data-w-step="0.05" data-w-order="${esc(orderId)}" data-w-prod="${esc(it.productId)}">+</button>
            <button class="w-step-btn" data-w-step="0.1" data-w-order="${esc(orderId)}" data-w-prod="${esc(it.productId)}" title="+100 г">+.1</button>
          </div>
        ` : `<span style="font-size:12px;color:var(--text-muted)">Штучная позиция • ${fmtQty(it.actualQty, it.unit, false)}</span>`}
        <button class="btn btn-sm ${it.unavailable ? 'btn-secondary' : 'btn-danger'}" data-unavail-order="${esc(orderId)}" data-unavail-prod="${esc(it.productId)}">
          ${it.unavailable ? 'Вернуть' : 'Нет на полке'}
        </button>
      </div>
    </div>
  `;
}

function renderAdminProducts(products) {
  const cats = ['Все', ...new Set(products.map((p) => p.category))];
  const q = ui.productSearch.trim().toLowerCase();
  const list = products.filter((p) => {
    const matchCat = ui.productCatFilter === 'Все' || p.category === ui.productCatFilter;
    const matchQ = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  return `
    <div class="card">
      <div class="card-title">
        <span>🍎 Каталог товаров (${products.length})</span>
        <button class="btn btn-primary btn-sm" data-action="open-add-product">+ Новый товар / фото</button>
      </div>

      <input id="admin-prod-search" class="input" style="margin-bottom:10px" placeholder="Поиск товара по названию или категории..." value="${esc(ui.productSearch)}" />

      <div class="category-strip" style="padding:0 0 12px">
        ${cats.map((c) => `<button class="cat-chip ${ui.productCatFilter === c ? 'active' : ''}" data-admin-cat="${esc(c)}">${esc(c)}</button>`).join('')}
      </div>

      <div class="admin-catalog-grid">
        ${list.map((p) => `
          <div class="admin-prod-card ${p.inStock ? '' : 'hidden-prod'}">
            <div class="admin-prod-top">
              ${p.image
                ? `<img class="admin-prod-img" src="${esc(p.image)}" alt="" onerror="this.outerHTML='<div class=admin-prod-img>${esc(p.emoji)}</div>'" />`
                : `<div class="admin-prod-img">${esc(p.emoji)}</div>`
              }
              <div style="min-width:0;flex:1">
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:3px">
                  <span class="badge badge-cancelled" style="font-size:10.5px">${esc(p.category)}</span>
                  ${p.weighted ? '<span class="badge badge-picking" style="font-size:10.5px">⚖️ кг</span>' : ''}
                  ${p.hit ? '<span class="badge badge-new" style="font-size:10.5px">🔥 Хит</span>' : ''}
                </div>
                <div style="font-weight:800;font-size:14px;line-height:1.25">${esc(p.name)}</div>
                <div style="margin-top:4px;display:flex;align-items:baseline;gap:6px">
                  <strong style="font-size:16px;color:var(--brand)">${fmtPrice(p.price)}</strong>
                  ${p.oldPrice ? `<span style="font-size:12px;color:var(--text-muted);text-decoration:line-through">${fmtPrice(p.oldPrice)}</span>` : ''}
                  <span style="font-size:11.5px;color:var(--text-muted)">/ ${esc(p.unit)}</span>
                </div>
              </div>
            </div>

            <div class="admin-prod-actions">
              <button class="btn btn-sm ${p.inStock ? 'btn-primary' : 'btn-danger'}" data-toggle-stock="${esc(p.id)}">
                ${p.inStock ? '✓ В наличии' : 'Скрыт'}
              </button>
              <div style="display:flex;gap:6px">
                <button class="btn btn-secondary btn-sm" data-edit-product="${esc(p.id)}">✏️ Изменить</button>
                <button class="btn btn-danger btn-sm" data-delete-product="${esc(p.id)}" title="Удалить">🗑</button>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderProductEditorModal(products, editor) {
  const isEdit = editor.mode === 'edit';
  const d = editor.data;
  const cats = [...new Set(products.map((p) => p.category))];

  return `
    <div class="modal-backdrop" data-action="close-product-editor">
      <div class="modal-box" onclick="event.stopPropagation()">
        <div class="card-title">
          <span>${isEdit ? '✏️ Редактировать товар' : '➕ Новый товар'}</span>
          <button class="btn btn-secondary btn-sm" data-action="close-product-editor">✕</button>
        </div>

        <form id="product-editor-form" class="form-grid">
          <div class="field">
            <label>Фотография товара (загрузите с компьютера или телефона)</label>
            <div class="photo-uploader">
              <div class="photo-preview-box" id="editor-photo-preview">
                ${d.image ? `<img src="${esc(d.image)}" alt="Превью" />` : `<span>${esc(d.emoji || '🛒')}</span>`}
              </div>
              <div class="photo-upload-controls">
                <label class="file-upload-label">
                  📁 Выбрать фото с устройства
                  <input id="editor-photo-file" type="file" accept="image/*" />
                </label>
                <input id="editor-image-url" name="image" class="input" style="padding:8px 10px;font-size:12.5px" placeholder="Или вставьте ссылку https://..." value="${esc(d.image || '')}" />
                ${d.image ? `<button type="button" class="btn btn-danger btn-sm" style="width:fit-content" data-action="clear-editor-photo">Убрать фото</button>` : ''}
              </div>
            </div>
          </div>

          <div class="field">
            <label>Название товара *</label>
            <input name="name" class="input" placeholder="Например, Кефир фермерский 2.5%" value="${esc(d.name || '')}" required />
          </div>

          <div class="form-row-2">
            <div class="field">
              <label>Категория (выберите или введите новую) *</label>
              <input name="category" list="cat-list" class="input" placeholder="Молочное и сыры" value="${esc(d.category || '')}" required />
              <datalist id="cat-list">
                ${cats.map((c) => `<option value="${esc(c)}"></option>`).join('')}
                <option value="Бытовая химия"></option>
                <option value="Заморозка"></option>
                <option value="Готовая еда"></option>
              </datalist>
            </div>
            <div class="field">
              <label>Эмодзи (если без фото)</label>
              <input name="emoji" class="input" value="${esc(d.emoji || '🛒')}" />
            </div>
          </div>

          <div class="form-row-2">
            <div class="field">
              <label>Цена (₽) *</label>
              <input name="price" type="number" min="1" class="input" value="${esc(d.price || '')}" required />
            </div>
            <div class="field">
              <label>Старая цена (для скидки)</label>
              <input name="oldPrice" type="number" min="1" class="input" placeholder="Необязательно" value="${esc(d.oldPrice || '')}" />
            </div>
          </div>

          <div class="form-row-2">
            <div class="field">
              <label>Единица измерения</label>
              <select name="unit" class="input">
                <option value="шт" ${d.unit === 'шт' ? 'selected' : ''}>шт</option>
                <option value="уп" ${d.unit === 'уп' ? 'selected' : ''}>уп</option>
                <option value="л" ${d.unit === 'л' ? 'selected' : ''}>л</option>
                <option value="кг" ${d.unit === 'кг' ? 'selected' : ''}>кг</option>
              </select>
            </div>
            <div class="field">
              <label>Шаг веса (если весовой, кг)</label>
              <input name="step" type="number" step="0.1" min="0.1" value="${esc(d.step || 0.5)}" class="input" />
            </div>
          </div>

          <div class="field">
            <label>Описание</label>
            <input name="description" class="input" placeholder="Свежий продукт, вес / состав" value="${esc(d.description || '')}" />
          </div>

          <div style="display:flex;gap:16px;flex-wrap:wrap;padding:4px 0">
            <label style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:13.5px">
              <input type="checkbox" name="weighted" ${d.weighted ? 'checked' : ''} /> ⚖️ Весовой (кг)
            </label>
            <label style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:13.5px">
              <input type="checkbox" name="hit" ${d.hit ? 'checked' : ''} /> 🔥 Хит продаж
            </label>
            <label style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:13.5px">
              <input type="checkbox" name="inStock" ${d.inStock !== false ? 'checked' : ''} /> ✓ В наличии
            </label>
          </div>

          <button type="submit" class="btn btn-primary btn-block" style="min-height:46px">
            ${isEdit ? '💾 Сохранить изменения' : '➕ Добавить товар на витрину'}
          </button>
        </form>
      </div>
    </div>
  `;
}

function renderAdminCouriers(couriers, orders) {
  return `
    <div class="card" style="margin-bottom:14px">
      <div class="card-title">Добавить курьера</div>
      <form id="add-courier-form" class="form-grid">
        <div class="form-row-2">
          <div class="field"><label>Имя</label><input name="name" class="input" placeholder="Иван Петров" required /></div>
          <div class="field"><label>Телефон</label><input name="phone" class="input" placeholder="+7 999 444-55-66" required /></div>
        </div>
        <div class="form-row-2">
          <div class="field"><label>Транспорт</label><select name="transport" class="input"><option>Пеший</option><option>Велосипед</option><option>Самокат</option><option>Авто</option></select></div>
          <div class="field" style="display:flex;align-items:flex-end"><button type="submit" class="btn btn-primary btn-block">+ Добавить</button></div>
        </div>
      </form>
    </div>

    <div class="card">
      <div class="card-title">База курьеров (${couriers.length})</div>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>Курьер</th><th>Телефон</th><th>Статус</th><th>Доставлено</th><th>Управление</th></tr></thead>
          <tbody>
            ${couriers.map((c) => {
              const sm = COURIER_STATUS_META[c.status] || COURIER_STATUS_META.available;
              return `
                <tr>
                  <td>
                    <strong>${esc(c.name)}</strong> (${esc(c.transport)})
                    ${c.selfRegistered ? `<span class="badge badge-ready">Сам рег.</span>` : ''}
                  </td>
                  <td><a href="tel:${esc(c.phone)}" style="color:var(--blue);font-weight:700">${esc(c.phone)}</a></td>
                  <td><span class="badge ${sm.badge}">${sm.label}</span></td>
                  <td><strong>${c.completedCount || 0}</strong> (${fmtPrice(c.totalCollected || 0)})</td>
                  <td>
                    <div style="display:flex;gap:5px">
                      <button class="btn btn-sm ${c.status === 'available' ? 'btn-primary' : 'btn-secondary'}" data-c-status="available" data-c-id="${esc(c.id)}">Свободен</button>
                      <button class="btn btn-sm ${c.status === 'offline' ? 'btn-danger' : 'btn-secondary'}" data-c-status="offline" data-c-id="${esc(c.id)}">Оффлайн</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderAdminPickers(pickers, orders) {
  return `
    <div class="card" style="margin-bottom:14px">
      <div class="card-title">Добавить сборщика</div>
      <form id="add-picker-form" class="form-grid">
        <div class="form-row-2">
          <div class="field"><label>Имя</label><input name="name" class="input" placeholder="Елена Кузнецова" required /></div>
          <div class="field"><label>Телефон</label><input name="phone" class="input" placeholder="+7 999 555-66-77" /></div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">+ Добавить сборщика</button>
      </form>
    </div>

    <div class="card">
      <div class="card-title">Сборщики (${pickers.length})</div>
      ${pickers.map((pk) => {
        const inWork = orders.filter((o) => o.pickerId === pk.id && o.status === 'picking').length;
        const done = orders.filter((o) => o.pickerId === pk.id && ['ready', 'assigned_courier', 'delivering', 'delivered'].includes(o.status)).length;
        return `
          <div class="cart-row">
            <div><strong>🧺 ${esc(pk.name)}</strong><div style="font-size:12px;color:var(--text-muted)">${esc(pk.phone || '—')} • Собрано: ${done}</div></div>
            <span class="badge ${inWork ? 'badge-picking' : 'badge-delivered'}">В работе: ${inWork}</span>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderPhoneModal(network) {
  const base = network?.primaryUrl || window.location.origin;
  const sep = window.location.hostname.includes('github.io') ? '/#' : '';
  return `
    <div class="modal-backdrop" data-action="close-phone-modal">
      <div class="modal-box" onclick="event.stopPropagation()">
        <div class="card-title">
          <span>📱 Ссылки сервиса</span>
          <button class="btn btn-secondary btn-sm" data-action="close-phone-modal">✕</button>
        </div>
        <div class="info-label">Витрина покупателя</div>
        <div class="url-box">${esc(base)}/</div>
        <div class="info-label">Администратор (CRM)</div>
        <div class="url-box">${esc(base)}${sep}/admin</div>
        <div class="info-label">Терминал сборщика</div>
        <div class="url-box">${esc(base)}${sep}/picker</div>
        <div class="info-label">Приложение курьера</div>
        <div class="url-box">${esc(base)}${sep}/courier</div>
        <div style="display:flex;justify-content:space-between;margin-top:14px">
          <button class="btn btn-danger btn-sm" data-action="reset-demo">Сбросить заказы</button>
          <button class="btn btn-primary" data-action="close-phone-modal">Готово</button>
        </div>
      </div>
    </div>
  `;
}

// ================= 3. PRO PICKER TERMINAL =================
function renderPickerView() {
  const { pickers, orders } = ui.state;
  const me = pickers.find((p) => p.id === ui.selectedPickerId) || pickers[0];
  const myPickingOrders = orders.filter((o) => o.status === 'picking');
  const readyCount = orders.filter((o) => o.status === 'ready').length;
  const doneToday = orders.filter((o) => ['ready', 'assigned_courier', 'delivering', 'delivered'].includes(o.status)).length;

  return `
    <div class="portal-shell">
      <header class="portal-header">
        <div class="c-header-row">
          <div class="brand">
            <img class="brand-logo-img" src="./logo.jpg" alt="Мира и Папа" />
            <div class="brand-text">
              <div class="brand-name" style="color:#fff">Сборщик</div>
              <div style="font-size:11.5px;color:#9cb3a9">Мира и Папа • терминал сборки</div>
            </div>
          </div>
          <div style="display:flex;gap:6px">
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.14);color:#fff" data-action="toggle-sound">${ui.soundEnabled ? '🔔' : '🔕'}</button>
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.14);color:#fff" data-nav="/admin">CRM</button>
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.14);color:#fff" data-nav="/">Витрина</button>
          </div>
        </div>

        <div style="margin-top:10px">
          <select id="picker-select" class="input" style="background:#162922;color:#fff;border-color:#28453a">
            ${pickers.map((pk) => `<option value="${esc(pk.id)}" ${pk.id === me?.id ? 'selected' : ''}>Сотрудник: ${esc(pk.name)}</option>`).join('')}
          </select>
        </div>

        <div class="picker-stat-strip">
          <div class="p-stat-box">
            <div class="p-stat-num">${myPickingOrders.length}</div>
            <div class="p-stat-lbl">В сборке</div>
          </div>
          <div class="p-stat-box">
            <div class="p-stat-num">${readyCount}</div>
            <div class="p-stat-lbl">Ждут курьера</div>
          </div>
          <div class="p-stat-box">
            <div class="p-stat-num">${doneToday}</div>
            <div class="p-stat-lbl">Собрано</div>
          </div>
        </div>
      </header>

      <div class="c-section">
        ${myPickingOrders.length === 0 ? `
          <div class="card empty-state">
            <div class="empty-state-icon">✅</div>
            <div style="font-weight:800;font-size:17px;color:var(--text)">Очередь сборки пуста</div>
            <p style="font-size:13.5px">Как только администратор перекинет заказ, прозвучит сигнал и он сразу появится здесь с фото каждого товара.</p>
          </div>
        ` : myPickingOrders.map((o) => {
          const pickedCount = o.items.filter((i) => i.picked || i.unavailable).length;
          const pct = Math.round((pickedCount / Math.max(1, o.items.length)) * 100);
          return `
            <div class="card">
              <div class="card-title">
                <span>Заказ ${esc(o.id)}</span>
                <span class="badge badge-picking">⏱ ${fmtElapsed(o.createdAt)} • ${pickedCount}/${o.items.length}</span>
              </div>

              <div class="progress-bar-bg" style="margin-bottom:10px">
                <div class="progress-bar-fg" style="width:${pct}%"></div>
              </div>

              <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:8px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
                <span>👤 <strong>${esc(o.customerName)}</strong></span>
                <span>🔄 Замены: <strong>${esc(REPLACEMENT_LABELS[o.replacementPolicy])}</strong></span>
              </div>
              ${o.comment ? `<div class="weight-notice" style="margin-bottom:10px">💬 ${esc(o.comment)}</div>` : ''}

              ${o.items.map((it) => renderPickItemCard(o.id, it)).join('')}

              <div class="summary-total" style="margin-bottom:12px">
                <span>Итого после весов</span>
                <span style="color:var(--brand)">${fmtPrice(o.finalTotal)}</span>
              </div>
              <button class="btn btn-primary btn-block" style="min-height:50px;font-size:15px" data-picker-done="${esc(o.id)}">
                ✅ Заказ собран (${pickedCount}/${o.items.length}) — вернуть админу
              </button>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

// ================= 4. PRO COURIER APP =================
function renderCourierView() {
  const { couriers, orders } = ui.state;
  const me = couriers.find((c) => c.id === ui.selectedCourierId) || null;

  if (!me) {
    return `
      <div class="portal-shell">
        <header class="portal-header">
          <div class="c-header-row">
            <div class="brand">
              <img class="brand-logo-img" src="./logo.jpg" alt="Мира и Папа" />
              <div class="brand-text">
                <div class="brand-name" style="color:#fff">Курьер</div>
                <div style="font-size:11.5px;color:#9cb3a9">Мира и Папа • вход</div>
              </div>
            </div>
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.14);color:#fff" data-nav="/">Витрина</button>
          </div>
        </header>

        <div class="c-section">
          <div class="card">
            <div class="form-row-2" style="margin-bottom:14px">
              <button class="btn ${ui.courierAuthMode === 'login' ? 'btn-dark' : 'btn-secondary'}" data-c-auth="login">Войти</button>
              <button class="btn ${ui.courierAuthMode === 'register' ? 'btn-primary' : 'btn-secondary'}" data-c-auth="register">Регистрация</button>
            </div>

            ${ui.courierAuthMode === 'login' ? `
              <div style="display:flex;flex-direction:column;gap:8px">
                ${couriers.map((c) => {
                  const sm = COURIER_STATUS_META[c.status] || COURIER_STATUS_META.available;
                  return `
                    <button class="order-card-item" style="margin:0;text-align:left;display:flex;justify-content:space-between;align-items:center;gap:8px" data-login-courier="${esc(c.id)}">
                      <div style="min-width:0">
                        <div style="font-weight:800;font-size:14.5px">${esc(c.name)}</div>
                        <div style="font-size:12px;color:var(--text-muted)">${esc(c.transport)} • ${esc(c.phone)}</div>
                      </div>
                      <span class="badge ${sm.badge}">${sm.label}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            ` : `
              <form id="courier-self-register" class="form-grid">
                <div class="field"><label>Имя и фамилия *</label><input name="name" class="input" placeholder="Артём Новиков" required /></div>
                <div class="field"><label>Телефон *</label><input name="phone" type="tel" class="input" placeholder="+7 999 777-88-99" required /></div>
                <div class="field"><label>Транспорт</label><select name="transport" class="input"><option>Пеший</option><option>Велосипед</option><option>Самокат</option><option>Авто</option></select></div>
                <button type="submit" class="btn btn-primary btn-block">🚀 Зарегистрироваться и выйти на линию</button>
              </form>
            `}
          </div>
        </div>
      </div>
    `;
  }

  const sm = COURIER_STATUS_META[me.status] || COURIER_STATUS_META.available;
  const myActive = orders.filter((o) => o.courierId === me.id && ['assigned_courier', 'delivering'].includes(o.status));
  const myDone = orders.filter((o) => o.courierId === me.id && o.status === 'delivered');
  const cashSum = myDone.filter((o) => (o.paidMethod || o.paymentMethod) === 'cash').reduce((s, o) => s + (o.paidAmount || o.finalTotal || 0), 0);
  const cardSum = myDone.filter((o) => (o.paidMethod || o.paymentMethod) !== 'cash').reduce((s, o) => s + (o.paidAmount || o.finalTotal || 0), 0);

  return `
    <div class="portal-shell">
      <header class="portal-header">
        <div class="c-header-row">
          <div class="brand">
            <img class="brand-logo-img" src="./logo.jpg" alt="Мира и Папа" />
            <div class="brand-text">
              <div class="brand-name" style="color:#fff">${esc(me.name)}</div>
              <div style="font-size:11.5px;color:#9cb3a9">${esc(me.transport)} • ${esc(me.phone)}</div>
            </div>
          </div>
          <span class="badge ${sm.badge}">${sm.label}</span>
        </div>

        <div class="picker-stat-strip">
          <div class="p-stat-box">
            <div class="p-stat-num">${myDone.length}</div>
            <div class="p-stat-lbl">Доставок</div>
          </div>
          <div class="p-stat-box">
            <div class="p-stat-num">${fmtPrice(cashSum)}</div>
            <div class="p-stat-lbl">Наличными</div>
          </div>
          <div class="p-stat-box">
            <div class="p-stat-num">${fmtPrice(cardSum)}</div>
            <div class="p-stat-lbl">Карта / СБП</div>
          </div>
        </div>

        <div class="courier-tabs">
          <button class="c-seg-btn ${ui.courierTab === 'active' ? 'active' : ''}" data-courier-tab="active">📦 Активные (${myActive.length})</button>
          <button class="c-seg-btn ${ui.courierTab === 'cashbox' ? 'active' : ''}" data-courier-tab="cashbox">💰 Касса и история</button>
        </div>

        <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">
          <button class="btn btn-sm ${me.status === 'offline' ? 'btn-primary' : 'btn-secondary'}" data-c-status="${me.status === 'offline' ? 'available' : 'offline'}" data-c-id="${esc(me.id)}">
            ${me.status === 'offline' ? '🟢 На линию' : '⚫ Со смены'}
          </button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.14);color:#fff" data-action="logout-courier">Сменить</button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.14);color:#fff" data-nav="/admin">CRM</button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.14);color:#fff" data-nav="/">Витрина</button>
        </div>
      </header>

      <div class="c-section">
        ${ui.courierTab === 'active' ? (myActive.length === 0 ? `
          <div class="card empty-state">
            <div class="empty-state-icon">📡</div>
            <div style="font-weight:800;font-size:16.5px;color:var(--text)">
              ${me.status === 'offline' ? 'Вы не на смене' : 'На линии — ждём назначения'}
            </div>
            <p style="font-size:13.5px">Как только администратор назначит вам собранный заказ, он сразу появится здесь со звуком.</p>
          </div>
        ` : myActive.map((o) => {
          const meta = STATUS_META[o.status] || STATUS_META.assigned_courier;
          const payMethod = ui.courierPaySelection[o.id] || o.paymentMethod || 'card_courier';
          const mapUrl = `https://yandex.ru/maps/?text=${encodeURIComponent(o.address)}`;
          return `
            <div class="card">
              <div class="card-title">
                <span>Заказ ${esc(o.id)}</span>
                <span class="badge ${meta.badge}">⏱ ${fmtElapsed(o.createdAt)} • ${meta.short}</span>
              </div>

              <div class="courier-addr-box">
                <div style="font-size:11px;color:#9cb3a9;font-weight:800;text-transform:uppercase">Адрес доставки</div>
                <div style="font-size:17px;font-weight:800;margin-top:2px">${esc(o.address)}</div>
                <div style="font-size:13px;color:#d1fae5;margin-top:2px">
                  ${[o.apartment && `кв. ${o.apartment}`, o.entrance && `подъезд ${o.entrance}`, o.floor && `этаж ${o.floor}`].filter(Boolean).join(' • ') || 'Частный дом / без кв.'}
                </div>
                <div class="courier-addr-actions">
                  <a class="btn btn-sm" style="background:rgba(255,255,255,0.16);color:#fff" href="${mapUrl}" target="_blank" rel="noopener">🗺️ На карте</a>
                  ${o.customerPhone ? `<a class="btn btn-primary btn-sm" href="tel:${esc(o.customerPhone)}">📞 Позвонить</a>` : `<span class="btn btn-sm" style="opacity:0.5">Нет тел.</span>`}
                </div>
              </div>

              ${o.comment ? `<div class="weight-notice" style="margin-bottom:10px">💬 ${esc(o.comment)}</div>` : ''}

              <div style="background:var(--surface-soft);border-radius:13px;padding:10px 12px;margin-bottom:12px">
                <div style="font-size:11px;font-weight:800;color:var(--text-muted);text-transform:uppercase;margin-bottom:6px">Пакет (${o.items.filter((i) => !i.unavailable).length} поз.)</div>
                ${o.items.filter((i) => !i.unavailable).map((i) => `
                  <div style="display:flex;justify-content:space-between;font-size:13px;padding:2px 0">
                    <span>${esc(i.emoji)} ${esc(i.name)}</span>
                    <strong>${fmtQty(i.actualQty, i.unit, i.weighted)}</strong>
                  </div>
                `).join('')}
              </div>

              ${o.status === 'assigned_courier' ? `
                <button class="btn btn-blue btn-block" style="min-height:50px;font-size:15px" data-courier-pickup="${esc(o.id)}">
                  📦 Забрал в магазине — выезжаю
                </button>
              ` : `
                <div style="background:var(--surface-soft);border-radius:14px;padding:12px;margin-bottom:10px">
                  <div style="font-size:11px;font-weight:800;color:var(--text-muted);margin-bottom:7px;text-transform:uppercase">Фактическая оплата от клиента</div>
                  <div class="radio-group-4">
                    <button class="radio-pill ${payMethod === 'card_courier' ? 'active' : ''}" data-c-pay="card_courier" data-order-id="${esc(o.id)}">💳 Картой</button>
                    <button class="radio-pill ${payMethod === 'cash' ? 'active' : ''}" data-c-pay="cash" data-order-id="${esc(o.id)}">💵 Наличные</button>
                    <button class="radio-pill ${payMethod === 'transfer' ? 'active' : ''}" data-c-pay="transfer" data-order-id="${esc(o.id)}">📱 СБП</button>
                    <button class="radio-pill ${payMethod === 'online' ? 'active' : ''}" data-c-pay="online" data-order-id="${esc(o.id)}">🌐 Онлайн</button>
                  </div>
                </div>
                <button class="btn btn-primary btn-block" style="min-height:50px;font-size:15px" data-courier-deliver="${esc(o.id)}">
                  ✅ Доставлен и оплачен (${fmtPrice(o.finalTotal)})
                </button>
              `}
            </div>
          `;
        }).join('')) : `
          <div class="card">
            <div class="card-title">💰 Сверка кассы курьера</div>
            <div class="summary-line"><span>Наличные к сдаче в кассу</span><strong>${fmtPrice(cashSum)}</strong></div>
            <div class="summary-line"><span>Безнал (Терминал / СБП / Онлайн)</span><strong>${fmtPrice(cardSum)}</strong></div>
            <div class="summary-total"><span>Всего принято за смену</span><span style="color:var(--brand)">${fmtPrice(cashSum + cardSum)}</span></div>
          </div>

          ${myDone.length === 0 ? `
            <div class="card empty-state"><div style="font-size:13.5px">Выполненных заказов пока нет.</div></div>
          ` : myDone.map((o) => `
            <div class="card" style="padding:12px 14px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <div>
                  <strong style="font-size:14px">${esc(o.id)} • ${esc(o.address)}</strong>
                  <div style="font-size:11.5px;color:var(--text-muted)">${fmtTime(o.paidAt || o.updatedAt)} • ${esc(PAYMENT_LABELS[o.paidMethod || o.paymentMethod])}</div>
                </div>
                <span class="badge badge-delivered">✅ ${fmtPrice(o.finalTotal)}</span>
              </div>
            </div>
          `).join('')}
        `}
      </div>
    </div>
  `;
}

// ================= EVENTS =================
function bindEvents() {
  document.querySelectorAll('[data-nav]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); navigate(el.getAttribute('data-nav')); }));
  document.querySelectorAll('[data-quick-view]').forEach((el) => el.addEventListener('click', () => { ui.quickViewProductId = el.getAttribute('data-quick-view'); render(); }));

  const cSearch = document.getElementById('c-search-input');
  if (cSearch) cSearch.addEventListener('input', (e) => { ui.search = e.target.value; render(); });
  const aProdSearch = document.getElementById('admin-prod-search');
  if (aProdSearch) aProdSearch.addEventListener('input', (e) => { ui.productSearch = e.target.value; render(); });

  document.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => { ui.category = b.getAttribute('data-cat'); render(); }));
  document.querySelectorAll('[data-admin-cat]').forEach((b) => b.addEventListener('click', () => { ui.productCatFilter = b.getAttribute('data-admin-cat'); render(); }));
  document.querySelectorAll('[data-c-tab]').forEach((b) => b.addEventListener('click', () => { ui.customerTab = b.getAttribute('data-c-tab'); window.scrollTo({ top: 0 }); render(); }));
  document.querySelectorAll('[data-a-tab]').forEach((b) => b.addEventListener('click', () => { ui.adminTab = b.getAttribute('data-a-tab'); render(); }));
  document.querySelectorAll('[data-o-filter]').forEach((b) => b.addEventListener('click', () => { ui.orderFilter = b.getAttribute('data-o-filter'); render(); }));
  document.querySelectorAll('[data-select-order]').forEach((el) => el.addEventListener('click', () => { ui.selectedOrderId = el.getAttribute('data-select-order'); render(); }));
  document.querySelectorAll('[data-courier-tab]').forEach((b) => b.addEventListener('click', () => { ui.courierTab = b.getAttribute('data-courier-tab'); render(); }));

  document.querySelectorAll('[data-cart-inc]').forEach((b) => b.addEventListener('click', () => updateCartQty(b.getAttribute('data-cart-inc'), 1)));
  document.querySelectorAll('[data-cart-dec]').forEach((b) => b.addEventListener('click', () => updateCartQty(b.getAttribute('data-cart-dec'), -1)));

  document.querySelectorAll('[data-profile]').forEach((inp) => {
    const fn = (e) => { ui.customerProfile[inp.getAttribute('data-profile')] = e.target.value; saveJSON('mp2_profile', ui.customerProfile); };
    inp.addEventListener('input', fn);
    inp.addEventListener('change', fn);
  });

  document.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => {
    ui.customerProfile.paymentMethod = b.getAttribute('data-pay');
    saveJSON('mp2_profile', ui.customerProfile);
    render();
  }));

  // Open product editor for ANY existing product
  document.querySelectorAll('[data-edit-product]').forEach((b) => b.addEventListener('click', () => {
    const prod = ui.state.products.find((p) => p.id === b.getAttribute('data-edit-product'));
    if (!prod) return;
    ui.productEditor = { mode: 'edit', data: structuredClone(prod) };
    render();
  }));

  document.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const act = btn.getAttribute('data-action');
      if (act === 'go-cart') { ui.customerTab = 'cart'; window.scrollTo({ top: 0 }); render(); }
      else if (act === 'clear-cart') { ui.cart = {}; saveJSON('mp2_cart', ui.cart); render(); }
      else if (act === 'submit-order') { await submitCustomerOrder(); }
      else if (act === 'toggle-staff-menu') { ui.showStaffMenu = !ui.showStaffMenu; render(); }
      else if (act === 'close-quick-view') { ui.quickViewProductId = null; render(); }
      else if (act === 'toggle-sound') { ui.soundEnabled = !ui.soundEnabled; if (ui.soundEnabled) playChime(); render(); }
      else if (act === 'open-phone-modal') { ui.showPhoneModal = true; render(); }
      else if (act === 'close-phone-modal') { ui.showPhoneModal = false; render(); }
      else if (act === 'open-add-product') {
        ui.productEditor = { mode: 'create', data: { name: '', category: '', price: '', oldPrice: '', unit: 'шт', step: 0.5, weighted: false, hit: false, inStock: true, emoji: '🛒', image: '', description: '' } };
        render();
      }
      else if (act === 'close-product-editor') { ui.productEditor = null; render(); }
      else if (act === 'clear-editor-photo') {
        if (ui.productEditor) { ui.productEditor.data.image = ''; render(); }
      }
      else if (act === 'logout-courier') { ui.selectedCourierId = ''; localStorage.removeItem('mp2_courier_id'); render(); }
      else if (act === 'reset-demo') {
        if (confirm('Очистить тестовые заказы и восстановить 30 товаров?')) {
          await api('/api/reset-demo', 'POST');
          ui.showPhoneModal = false;
          showToast('Демо-данные сброшены', 'success');
        }
      }
    });
  });

  // Upload photo from computer/phone with live compression & preview
  const photoFile = document.getElementById('editor-photo-file');
  if (photoFile) {
    photoFile.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file || !ui.productEditor) return;
      try {
        showToast('Сжимаем фото...', 'info');
        const dataUrl = await compressImageFile(file);
        ui.productEditor.data.image = dataUrl;
        const urlInp = document.getElementById('editor-image-url');
        if (urlInp) urlInp.value = dataUrl;
        const prev = document.getElementById('editor-photo-preview');
        if (prev) prev.innerHTML = `<img src="${dataUrl}" alt="Превью" />`;
        showToast('Фото готово! Нажмите «Сохранить».', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // Unified Product Editor Submit (Create OR Edit)
  const editorForm = document.getElementById('product-editor-form');
  if (editorForm && ui.productEditor) {
    editorForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(editorForm);
      const payload = {
        name: fd.get('name'),
        category: fd.get('category'),
        price: Number(fd.get('price')),
        oldPrice: fd.get('oldPrice') ? Number(fd.get('oldPrice')) : null,
        unit: fd.get('unit'),
        step: Number(fd.get('step')) || 0.5,
        description: fd.get('description'),
        image: fd.get('image'),
        emoji: fd.get('emoji') || '🛒',
        weighted: fd.get('weighted') === 'on',
        hit: fd.get('hit') === 'on',
        inStock: fd.get('inStock') === 'on'
      };
      try {
        if (ui.productEditor.mode === 'edit') {
          await api(`/api/products/${encodeURIComponent(ui.productEditor.data.id)}`, 'PATCH', payload);
          showToast('Товар обновлён на витрине!', 'success');
        } else {
          await api('/api/products', 'POST', payload);
          showToast('Новый товар добавлен!', 'success');
        }
        ui.productEditor = null;
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  document.querySelectorAll('[data-manual-status]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const id = sel.getAttribute('data-manual-status');
      const status = sel.value;
      try {
        await api(`/api/orders/${encodeURIComponent(id)}`, 'PATCH', { status, actor: 'Администратор' });
        showToast(`Статус ${id}: ${STATUS_META[status]?.label}`, 'success');
      } catch (err) { showToast(err.message, 'error'); render(); }
    });
  });

  document.querySelectorAll('[data-send-to-picker]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-send-to-picker');
      const pickerId = document.getElementById('admin-picker-select')?.value || ui.state.pickers[0]?.id;
      await api(`/api/orders/${encodeURIComponent(id)}`, 'PATCH', { pickerId, status: 'picking', actor: 'Администратор' });
      showToast(`Заказ ${id} передан сборщику!`, 'success');
    });
  });

  document.querySelectorAll('[data-dispatch-courier]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-dispatch-courier');
      const courierId = document.getElementById('admin-courier-select')?.value;
      if (!courierId) { showToast('Выберите курьера из списка', 'error'); return; }
      await api(`/api/orders/${encodeURIComponent(id)}`, 'PATCH', { courierId, status: 'assigned_courier', actor: 'Администратор' });
      showToast(`Курьер назначен на заказ ${id}!`, 'success');
    });
  });

  document.querySelectorAll('[data-pick-order]').forEach((cb) => {
    cb.addEventListener('change', async () => {
      await api(`/api/orders/${encodeURIComponent(cb.getAttribute('data-pick-order'))}`, 'PATCH', {
        items: [{ productId: cb.getAttribute('data-pick-prod'), picked: cb.checked }]
      });
    });
  });
  document.querySelectorAll('[data-w-step]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const oid = btn.getAttribute('data-w-order');
      const pid = btn.getAttribute('data-w-prod');
      const delta = Number(btn.getAttribute('data-w-step'));
      const item = ui.state.orders.find((o) => o.id === oid)?.items.find((i) => i.productId === pid);
      if (!item) return;
      const next = Math.max(0.05, Math.round((Number(item.actualQty) + delta) * 100) / 100);
      await api(`/api/orders/${encodeURIComponent(oid)}`, 'PATCH', { items: [{ productId: pid, actualQty: next, picked: true }] });
    });
  });
  document.querySelectorAll('[data-w-input]').forEach((inp) => {
    inp.addEventListener('change', async () => {
      const val = Number(inp.value);
      if (Number.isNaN(val) || val <= 0) return;
      await api(`/api/orders/${encodeURIComponent(inp.getAttribute('data-w-order'))}`, 'PATCH', {
        items: [{ productId: inp.getAttribute('data-w-input'), actualQty: val, picked: true }]
      });
    });
  });
  document.querySelectorAll('[data-unavail-order]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const oid = btn.getAttribute('data-unavail-order');
      const pid = btn.getAttribute('data-unavail-prod');
      const item = ui.state.orders.find((o) => o.id === oid)?.items.find((i) => i.productId === pid);
      if (!item) return;
      await api(`/api/orders/${encodeURIComponent(oid)}`, 'PATCH', { items: [{ productId: pid, unavailable: !item.unavailable }] });
    });
  });

  document.querySelectorAll('[data-picker-done]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const oid = btn.getAttribute('data-picker-done');
      await api(`/api/orders/${encodeURIComponent(oid)}`, 'PATCH', { status: 'ready', actor: 'Сборщик' });
      showToast(`Заказ ${oid} собран и возвращён админу!`, 'success');
    });
  });

  const pickerSel = document.getElementById('picker-select');
  if (pickerSel) pickerSel.addEventListener('change', () => { ui.selectedPickerId = pickerSel.value; localStorage.setItem('mp2_picker_id', ui.selectedPickerId); render(); });

  document.querySelectorAll('[data-c-auth]').forEach((b) => b.addEventListener('click', () => { ui.courierAuthMode = b.getAttribute('data-c-auth'); render(); }));
  document.querySelectorAll('[data-login-courier]').forEach((b) => b.addEventListener('click', () => { ui.selectedCourierId = b.getAttribute('data-login-courier'); localStorage.setItem('mp2_courier_id', ui.selectedCourierId); render(); }));

  const cSelfReg = document.getElementById('courier-self-register');
  if (cSelfReg) {
    cSelfReg.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(cSelfReg);
      const { courier } = await api('/api/couriers', 'POST', { name: fd.get('name'), phone: fd.get('phone'), transport: fd.get('transport'), selfRegistered: true });
      ui.selectedCourierId = courier.id;
      localStorage.setItem('mp2_courier_id', courier.id);
      showToast(`Вы на линии, ${courier.name}!`, 'success');
      render();
    });
  }
  document.querySelectorAll('[data-c-status]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/couriers/${encodeURIComponent(b.getAttribute('data-c-id'))}`, 'PATCH', { status: b.getAttribute('data-c-status') });
    showToast('Статус смены обновлён');
  }));
  document.querySelectorAll('[data-courier-pickup]').forEach((b) => b.addEventListener('click', async () => {
    const oid = b.getAttribute('data-courier-pickup');
    await api(`/api/orders/${encodeURIComponent(oid)}`, 'PATCH', { status: 'delivering', actor: 'Курьер' });
    showToast(`Заказ ${oid} в пути!`, 'success');
  }));
  document.querySelectorAll('[data-c-pay]').forEach((b) => b.addEventListener('click', () => { ui.courierPaySelection[b.getAttribute('data-order-id')] = b.getAttribute('data-c-pay'); render(); }));
  document.querySelectorAll('[data-courier-deliver]').forEach((b) => b.addEventListener('click', async () => {
    const oid = b.getAttribute('data-courier-deliver');
    const order = ui.state.orders.find((o) => o.id === oid);
    const paidMethod = ui.courierPaySelection[oid] || order?.paymentMethod || 'card_courier';
    await api(`/api/orders/${encodeURIComponent(oid)}`, 'PATCH', { status: 'delivered', paymentStatus: 'paid', paidMethod, actor: 'Курьер' });
    showToast(`🎉 Заказ ${oid} доставлен и оплачен!`, 'success');
  }));

  document.querySelectorAll('[data-toggle-stock]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.getAttribute('data-toggle-stock');
    const prod = ui.state.products.find((p) => p.id === id);
    if (!prod) return;
    await api(`/api/products/${encodeURIComponent(id)}`, 'PATCH', { inStock: !prod.inStock });
  }));
  document.querySelectorAll('[data-delete-product]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Удалить товар?')) return;
    await api(`/api/products/${encodeURIComponent(b.getAttribute('data-delete-product'))}`, 'DELETE');
    showToast('Товар удалён');
  }));

  const addCourierForm = document.getElementById('add-courier-form');
  if (addCourierForm) {
    addCourierForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(addCourierForm);
      await api('/api/couriers', 'POST', { name: fd.get('name'), phone: fd.get('phone'), transport: fd.get('transport') });
      addCourierForm.reset();
      showToast('Курьер добавлен', 'success');
    });
  }
  const addPickerForm = document.getElementById('add-picker-form');
  if (addPickerForm) {
    addPickerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(addPickerForm);
      await api('/api/pickers', 'POST', { name: fd.get('name'), phone: fd.get('phone') });
      addPickerForm.reset();
      showToast('Сборщик добавлен', 'success');
    });
  }
}

async function submitCustomerOrder() {
  const p = ui.customerProfile;
  if (!p.address.trim()) { showToast('Укажите адрес доставки', 'error'); document.getElementById('f-address')?.focus(); return; }
  if (!p.customerPhone.trim()) { showToast('Укажите телефон', 'error'); document.getElementById('f-phone')?.focus(); return; }
  const entries = getCartEntries();
  if (entries.length === 0) return;

  ui.submittingOrder = true;
  render();
  try {
    const { order } = await api('/api/orders', 'POST', {
      ...p,
      items: entries.map((e) => ({ productId: e.product.id, qty: e.qty }))
    });
    ui.cart = {};
    saveJSON('mp2_cart', ui.cart);
    ui.myOrderIds = [order.id, ...ui.myOrderIds.filter((id) => id !== order.id)].slice(0, 20);
    saveJSON('mp2_my_orders', ui.myOrderIds);
    ui.customerTab = 'orders';
    showToast(`Заказ ${order.id} принят магазином!`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    ui.submittingOrder = false;
    render();
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

(async function init() {
  try {
    ui.state = await initFirebaseEngine();
    ui.backendMode = 'firebase';
    ui.staticMode = false;
  } catch (fbErr) {
    console.warn('Firebase init fallback:', fbErr);
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) throw new Error('No live API');
      ui.state = await res.json();
      ui.backendMode = 'server';
      ui.staticMode = false;
    } catch {
      ui.backendMode = 'static';
      ui.staticMode = true;
      ui.state = await localApi('/api/state');
    }
  }
  ui.route = getRoute();
  ensureSelectedOrder();
  render();
  connectRealtime();
})();
