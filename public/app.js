import { localApi, subscribeLocal } from './local-engine.js';
import { initFirebaseEngine, firebaseApi, subscribeFirebase } from './firebase-engine.js';

// «Мира и папа» V2 — 4 роли: Покупатель, Администратор, Сборщик, Курьер

const STATUS_META = {
  new: { label: 'Новый (у админа)', short: 'Принят', badge: 'badge-new', step: 1 },
  picking: { label: 'У сборщика', short: 'Сборка', badge: 'badge-picking', step: 2 },
  ready: { label: 'Собран — ждёт курьера', short: 'Собран', badge: 'badge-ready', step: 3 },
  assigned_courier: { label: 'Назначен курьер', short: 'Курьер', badge: 'badge-assigned_courier', step: 4 },
  delivering: { label: 'В пути к клиенту', short: 'В пути', badge: 'badge-delivering', step: 5 },
  delivered: { label: 'Доставлен', short: 'Доставлен', badge: 'badge-delivered', step: 6 },
  cancelled: { label: 'Отменён', short: 'Отменён', badge: 'badge-cancelled', step: 0 }
};

const PAYMENT_LABELS = {
  card_courier: '💳 Картой курьеру (терминал)',
  cash: '💵 Наличными курьеру',
  transfer: '📱 Перевод СБП',
  online: '🌐 Оплачено онлайн'
};

const REPLACEMENT_LABELS = {
  call: 'Позвонить и согласовать замену',
  remove: 'Просто убрать из заказа',
  replace: 'Подобрать похожий аналог'
};

const COURIER_STATUS_META = {
  available: { label: 'Свободен', badge: 'badge-delivered' },
  busy: { label: 'На заказе', badge: 'badge-delivering' },
  offline: { label: 'Не на смене', badge: 'badge-cancelled' }
};

const ui = {
  route: getRoute(),
  backendMode: 'firebase', // firebase | server | static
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

  // Admin
  adminTab: 'orders', // orders | products | couriers | pickers
  orderFilter: 'active',
  selectedOrderId: null,
  productSearch: '',
  showAddProductModal: false,
  showPhoneModal: false,
  soundEnabled: true,

  // Picker
  selectedPickerId: localStorage.getItem('mp2_picker_id') || 'pk1',

  // Courier
  courierAuthMode: 'login', // login | register
  selectedCourierId: localStorage.getItem('mp2_courier_id') || '',
  courierPaySelection: {} // orderId -> paidMethod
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
  window.scrollTo({ top: 0 });
  render();
}

window.addEventListener('popstate', () => {
  ui.route = getRoute();
  render();
});
window.addEventListener('hashchange', () => {
  ui.route = getRoute();
  render();
});

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function fmtPrice(num) {
  return `${Math.round(Number(num) || 0).toLocaleString('ru-RU')} ₽`;
}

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

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3400);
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

// Unified API layer (Firebase Cloud Firestore -> Live Node Server -> Local Fallback)
async function api(url, method = 'GET', body = null) {
  if (ui.backendMode === 'firebase') {
    return firebaseApi(url, method, body);
  }
  if (ui.backendMode === 'static') {
    return localApi(url, method, body);
  }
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
    showToast(`🔔 Новый заказ ${data.orderId}! Передайте сборщику.`, 'success');
    if (!ui.selectedOrderId) ui.selectedOrderId = data.orderId;
  } else if (eventName === 'order_updated') {
    if (ui.route === 'picker' && data.status === 'picking') {
      playChime();
      showToast(`🧺 Новый заказ ${data.orderId} на сборку!`, 'success');
    } else if (ui.route === 'admin' && data.status === 'ready') {
      playChime();
      showToast(`✅ Заказ ${data.orderId} собран! Назначьте курьера.`, 'success');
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
  es.onerror = () => {
    ui.connected = false;
    document.querySelectorAll('.live-dot').forEach((d) => d.classList.add('offline'));
  };
}

function ensureSelectedOrder() {
  if (!ui.state) return;
  const exists = ui.state.orders.some((o) => o.id === ui.selectedOrderId);
  if (!exists) {
    const active = ui.state.orders.find((o) => !['delivered', 'cancelled'].includes(o.status));
    ui.selectedOrderId = active ? active.id : (ui.state.orders[0]?.id || null);
  }
}

// Cart helpers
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

  return `
    <div class="customer-shell">
      <header class="c-header">
        <div class="c-header-inner">
          <div class="brand">
            <div class="brand-icon">🛒</div>
            <div>
              <div class="brand-name">${esc(store.name)}</div>
              <div class="brand-sub">
                <span class="live-dot ${ui.connected ? '' : 'offline'}"></span>
                <span>${ui.backendMode === 'firebase' ? 'Firebase Cloud' : ui.backendMode === 'static' ? 'Локальный режим' : 'Онлайн'} • ${esc(store.workingHours)}</span>
              </div>
            </div>
          </div>
          <div class="c-header-right">
            <div class="eta-badge">⚡ 25–35 мин</div>
            <button class="btn btn-secondary btn-sm" data-action="toggle-staff-menu">⚙️ Персонал</button>
          </div>
        </div>
        ${ui.customerTab === 'catalog' ? `
          <div class="c-search-wrap">
            <span class="c-search-icon">🔍</span>
            <input id="c-search-input" class="c-search" type="search" placeholder="Искать среди ${products.length} свежих товаров..." value="${esc(ui.search)}" />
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
          <span class="nav-tab-icon">🏪</span>
          <span>Витрина</span>
        </button>
        <button class="nav-tab ${ui.customerTab === 'orders' ? 'active' : ''}" data-c-tab="orders">
          <span class="nav-tab-icon">📦</span>
          <span>Заказы</span>
          ${activeOrders.length > 0 ? `<span class="nav-badge">${activeOrders.length}</span>` : ''}
        </button>
        <button class="nav-tab ${ui.customerTab === 'cart' ? 'active' : ''}" data-c-tab="cart">
          <span class="nav-tab-icon">🛒</span>
          <span>Корзина</span>
          ${cartInfo.count > 0 ? `<span class="nav-badge">${cartInfo.count}</span>` : ''}
        </button>
      </nav>

      ${ui.showStaffMenu ? `
        <div class="modal-backdrop" data-action="toggle-staff-menu">
          <div class="modal-box" onclick="event.stopPropagation()">
            <div class="card-title">
              <span>Портал сотрудников «Мира и папа»</span>
              <button class="btn btn-secondary btn-sm" data-action="toggle-staff-menu">✕</button>
            </div>
            <p style="font-size:13.5px;color:var(--text-muted);margin-top:0">Выберите рабочий интерфейс для демонстрации или работы:</p>
            <div style="display:flex;flex-direction:column;gap:10px">
              <button class="btn btn-dark btn-block" data-nav="/admin">🏢 Администратор магазина (Заказы, Каталог, Курьеры)</button>
              <button class="btn btn-amber btn-block" data-nav="/picker">🧺 Кабинет сборщика (Сборка и весы)</button>
              <button class="btn btn-blue btn-block" data-nav="/courier">🚴 Кабинет курьера (Регистрация, Доставка, Оплата)</button>
            </div>
          </div>
        </div>
      ` : ''}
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
      <div class="hero-banners">
        <div class="hero-card emerald">
          <span class="hero-tag">Магазин у дома</span>
          <div>
            <div class="hero-title">Свежие продукты за 30 минут</div>
            <div class="hero-sub">Собираем вручную прямо с полок «Мира и папа». Бесплатно от ${store.freeDeliveryFrom} ₽.</div>
          </div>
        </div>
        <div class="hero-card dark">
          <span class="hero-tag">⚖️ Точный вес</span>
          <div>
            <div class="hero-title">Овощи, сыры и мясо на весах</div>
            <div class="hero-sub">Сборщик взвешивает на кассе — платите ровно за фактический вес.</div>
          </div>
        </div>
      </div>
    ` : ''}

    <div class="category-strip">
      ${chips.map((cat) => `
        <button class="cat-chip ${ui.category === cat ? 'active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>
      `).join('')}
    </div>

    <div class="free-delivery-banner">
      <div>
        ${cartInfo.remainingForFree > 0
          ? `🚚 До бесплатной доставки осталось <strong>${fmtPrice(cartInfo.remainingForFree)}</strong> (иначе ${store.deliveryFee} ₽)`
          : `🎉 <strong>Бесплатная доставка</strong> уже в вашей корзине!`}
      </div>
      <div class="fd-bar-track"><div class="fd-bar-fill" style="width:${pct}%"></div></div>
    </div>

    <div class="product-grid">
      ${filtered.map((p) => {
        const qty = Number(ui.cart[p.id] || 0);
        const discPct = p.oldPrice && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
        return `
          <div class="product-card ${p.inStock ? '' : 'out-of-stock'}">
            <div class="product-visual" style="background:${esc(p.accent || '#f1f5f9')}">
              <div class="product-badges">
                ${discPct > 0 ? `<span class="p-pill discount">-${discPct}%</span>` : ''}
                ${p.hit ? `<span class="p-pill hit">Хит</span>` : ''}
                ${p.weighted ? `<span class="p-pill weight">⚖️ Весовой</span>` : ''}
              </div>
              ${p.image
                ? `<img class="product-img" src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'" /><span style="display:none;font-size:48px">${esc(p.emoji)}</span>`
                : `<span>${esc(p.emoji)}</span>`
              }
            </div>
            <div class="price-row">
              <span class="product-price">${fmtPrice(p.price)}</span>
              ${p.oldPrice ? `<span class="product-old-price">${fmtPrice(p.oldPrice)}</span>` : ''}
              <span class="product-unit">/ ${esc(p.unit)}</span>
            </div>
            <div class="product-name">${esc(p.name)}</div>
            <div class="product-desc">${esc(p.description)}</div>
            ${!p.inStock
              ? `<button class="add-btn" disabled>Нет в наличии</button>`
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
          <div style="font-weight:800;font-size:18px;color:var(--text)">Корзина пуста</div>
          <p style="font-size:14px">Добавьте свежие продукты из нашего каталога (30 позиций).</p>
          <button class="btn btn-primary" data-c-tab="catalog">Перейти к покупкам</button>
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
            <div style="display:flex;align-items:center;gap:10px;min-width:0">
              ${product.image
                ? `<img class="cart-thumb" src="${esc(product.image)}" alt="" onerror="this.outerHTML='<div class=cart-thumb>${esc(product.emoji)}</div>'" />`
                : `<div class="cart-thumb">${esc(product.emoji)}</div>`
              }
              <div style="min-width:0">
                <div style="font-weight:700;font-size:14px">${esc(product.name)}</div>
                <div style="font-size:12px;color:var(--text-muted)">${fmtPrice(product.price)} / ${esc(product.unit)}</div>
              </div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-weight:800;font-size:14px;margin-bottom:4px">${fmtPrice(lineTotal)}</div>
              <div class="stepper" style="padding:2px 4px;gap:6px">
                <button data-cart-dec="${esc(product.id)}" style="width:26px;height:24px;font-size:15px">−</button>
                <span class="stepper-val" style="font-size:12px">${fmtQty(qty, product.unit, product.weighted)}</span>
                <button data-cart-inc="${esc(product.id)}" style="width:26px;height:24px;font-size:15px">+</button>
              </div>
            </div>
          </div>
        `).join('')}

        ${hasWeighted ? `<div class="weight-notice" style="margin-top:10px">⚖️ Весовые товары сборщик взвесит на кассе — итоговая сумма обновится в реальном времени.</div>` : ''}
      </div>

      ${upsells.length > 0 ? `
        <div class="card">
          <div class="card-title" style="font-size:14px">Часто берут к заказу</div>
          <div class="upsell-strip">
            ${upsells.map((u) => `
              <div class="upsell-card">
                <div style="font-size:24px">${esc(u.emoji)}</div>
                <div style="font-size:12px;font-weight:700;line-height:1.2;flex:1">${esc(u.name)}</div>
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <strong style="font-size:13px">${fmtPrice(u.price)}</strong>
                  <button class="btn btn-primary btn-sm" style="padding:4px 9px" data-cart-inc="${esc(u.id)}">+</button>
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
            <input id="f-address" class="input" placeholder="ул. Мира, д. 14" value="${esc(p.address)}" data-profile="address" />
          </div>
          <div class="form-row-3">
            <div class="field"><label>Кв</label><input id="f-apt" class="input" placeholder="24" value="${esc(p.apartment)}" data-profile="apartment" /></div>
            <div class="field"><label>Подъезд</label><input id="f-ent" class="input" placeholder="1" value="${esc(p.entrance)}" data-profile="entrance" /></div>
            <div class="field"><label>Этаж</label><input id="f-floor" class="input" placeholder="4" value="${esc(p.floor)}" data-profile="floor" /></div>
          </div>
          <div class="form-row-2">
            <div class="field"><label>Ваше имя</label><input id="f-name" class="input" placeholder="Анна" value="${esc(p.customerName)}" data-profile="customerName" /></div>
            <div class="field"><label>Телефон *</label><input id="f-phone" class="input" type="tel" placeholder="+7 999 123-45-67" value="${esc(p.customerPhone)}" data-profile="customerPhone" /></div>
          </div>
          <div class="field">
            <label>Комментарий сборщику / курьеру</label>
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
              <button class="radio-pill ${p.paymentMethod === 'card_courier' ? 'active' : ''}" data-pay="card_courier">💳 Картой курьеру</button>
              <button class="radio-pill ${p.paymentMethod === 'cash' ? 'active' : ''}" data-pay="cash">💵 Наличными</button>
              <button class="radio-pill ${p.paymentMethod === 'transfer' ? 'active' : ''}" data-pay="transfer">📱 Перевод СБП</button>
              <button class="radio-pill ${p.paymentMethod === 'online' ? 'active' : ''}" data-pay="online">🌐 Онлайн-оплата</button>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="summary-line"><span>Товары</span><span>${fmtPrice(cartInfo.subtotal)}</span></div>
        <div class="summary-line"><span>Доставка</span><span>${cartInfo.deliveryFee === 0 ? 'Бесплатно' : fmtPrice(cartInfo.deliveryFee)}</span></div>
        <div class="summary-total"><span>К оплате</span><span>${fmtPrice(cartInfo.total)}</span></div>
        <button class="btn btn-primary btn-block" style="margin-top:14px;padding:14px" data-action="submit-order" ${ui.submittingOrder ? 'disabled' : ''}>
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
          <div style="font-weight:800;font-size:18px;color:var(--text)">Заказов пока нет</div>
          <p style="font-size:14px">После оформления здесь появится живой трекер сборки и доставки.</p>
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
              <div class="tracker-steps-6">
                ${[
                  { n: 1, t: 'Принят' },
                  { n: 2, t: 'Сборка' },
                  { n: 3, t: 'Собран' },
                  { n: 4, t: 'Курьер' },
                  { n: 5, t: 'В пути' },
                  { n: 6, t: 'У вас' }
                ].map((s) => `
                  <div class="t-step ${meta.step >= s.n ? 'done' : ''} ${meta.step === s.n && meta.step < 6 ? 'current' : ''}">
                    <div class="t-bar"></div>
                    <span>${s.t}</span>
                  </div>
                `).join('')}
              </div>
            ` : ''}

            ${o.courierName ? `
              <div style="background:var(--blue-soft);color:#1e40af;padding:10px 12px;border-radius:12px;font-size:13px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center">
                <span>🚴 Курьер: <strong>${esc(o.courierName)}</strong></span>
                <a href="tel:${esc(o.courierPhone)}" style="font-weight:800;color:#1e40af">${esc(o.courierPhone)}</a>
              </div>
            ` : ''}

            <div style="border-top:1px solid var(--surface-soft);padding-top:8px">
              ${o.items.map((it) => {
                const changed = it.weighted && Math.abs(it.actualQty - it.requestedQty) > 0.001;
                return `
                  <div class="summary-line" style="${it.unavailable ? 'text-decoration:line-through;opacity:0.5' : ''}">
                    <span>
                      ${it.picked ? '✅' : it.unavailable ? '❌' : '•'} ${esc(it.name)}
                      <span style="color:var(--text-muted);font-size:12px">
                        (${changed ? `${fmtQty(it.requestedQty, it.unit, it.weighted)} → <strong>${fmtQty(it.actualQty, it.unit, it.weighted)}</strong>` : fmtQty(it.actualQty, it.unit, it.weighted)})
                      </span>
                    </span>
                    <strong>${it.unavailable ? 'Нет' : fmtPrice(it.lineTotal)}</strong>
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

// ================= 2. ADMIN SAAS DASHBOARD =================
function renderAdminView() {
  const { store, products, pickers, couriers, orders, network } = ui.state;
  const newCount = orders.filter((o) => o.status === 'new').length;
  const readyCount = orders.filter((o) => o.status === 'ready').length;
  const activeCount = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length;
  const paidOrders = orders.filter((o) => o.paymentStatus === 'paid' || o.status === 'delivered');
  const revenue = paidOrders.reduce((s, o) => s + (o.finalTotal || 0), 0);
  const avgCheck = paidOrders.length ? Math.round(revenue / paidOrders.length) : 0;
  const freeCouriers = couriers.filter((c) => c.status === 'available').length;

  return `
    <div class="admin-shell">
      <aside class="admin-sidebar">
        <div class="side-brand">
          <div class="brand-icon" style="width:38px;height:38px;font-size:18px">🏪</div>
          <div>
            <div style="font-weight:800;font-size:16px;color:#fff">${esc(store.name)}</div>
            <div style="font-size:11px;color:#94a3b8;display:flex;align-items:center;gap:5px">
              <span class="live-dot ${ui.connected ? '' : 'offline'}"></span>
              <span>${ui.backendMode === 'firebase' ? 'Firebase Cloud • Онлайн' : ui.backendMode === 'static' ? 'Локальный демо' : 'Сервер онлайн'}</span>
            </div>
          </div>
        </div>

        <div class="side-section-label">Управление</div>
        <nav class="side-nav">
          <button class="side-btn ${ui.adminTab === 'orders' ? 'active' : ''}" data-a-tab="orders">
            <span>📋 Заказы</span>
            ${newCount + readyCount > 0 ? `<span class="side-pill">${newCount + readyCount}</span>` : ''}
          </button>
          <button class="side-btn ${ui.adminTab === 'products' ? 'active' : ''}" data-a-tab="products">
            <span>🍎 Каталог (${products.length})</span>
          </button>
          <button class="side-btn ${ui.adminTab === 'couriers' ? 'active' : ''}" data-a-tab="couriers">
            <span>🚴 Курьеры (${couriers.length})</span>
          </button>
          <button class="side-btn ${ui.adminTab === 'pickers' ? 'active' : ''}" data-a-tab="pickers">
            <span>🧺 Сборщики (${pickers.length})</span>
          </button>
        </nav>

        <div class="side-divider"></div>
        <div class="side-section-label">Роли и интерфейсы</div>
        <nav class="side-nav">
          <button class="side-btn" data-nav="/"><span>🛒 Витрина покупателя</span></button>
          <button class="side-btn" data-nav="/picker"><span>🧺 Экран сборщика</span></button>
          <button class="side-btn" data-nav="/courier"><span>🚴 Экран курьера</span></button>
        </nav>

        <div style="margin-top:auto;display:flex;flex-direction:column;gap:8px">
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
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Активные заказы</div>
            <div class="kpi-val">${activeCount}</div>
            <div class="kpi-sub">Новых: ${newCount} • На сборке: ${orders.filter((o) => o.status === 'picking').length}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Собраны — ждут курьера</div>
            <div class="kpi-val" style="color:${readyCount > 0 ? 'var(--purple)' : 'inherit'}">${readyCount}</div>
            <div class="kpi-sub">${readyCount > 0 ? 'Назначьте курьера!' : 'Очередь свободна'}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Свободные курьеры</div>
            <div class="kpi-val">${freeCouriers} / ${couriers.length}</div>
            <div class="kpi-sub">Сборщиков на смене: ${pickers.length}</div>
          </div>
        </div>

        ${ui.adminTab === 'orders' ? renderAdminOrders(orders, pickers, couriers) : ''}
        ${ui.adminTab === 'products' ? renderAdminProducts(products) : ''}
        ${ui.adminTab === 'couriers' ? renderAdminCouriers(couriers, orders) : ''}
        ${ui.adminTab === 'pickers' ? renderAdminPickers(pickers, orders) : ''}
      </main>

      ${ui.showAddProductModal ? renderAddProductModal(products) : ''}
      ${ui.showPhoneModal ? renderPhoneModal(network) : ''}
    </div>
  `;
}

function renderAdminOrders(orders, pickers, couriers) {
  const filtered = orders.filter((o) => {
    if (ui.orderFilter === 'active') return !['delivered', 'cancelled'].includes(o.status);
    if (ui.orderFilter === 'ready') return o.status === 'ready';
    if (ui.orderFilter === 'done') return ['delivered', 'cancelled'].includes(o.status);
    return true;
  });
  const selected = orders.find((o) => o.id === ui.selectedOrderId) || filtered[0] || null;

  return `
    <div class="orders-split">
      <div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
          <button class="cat-chip ${ui.orderFilter === 'active' ? 'active' : ''}" data-o-filter="active">Активные</button>
          <button class="cat-chip ${ui.orderFilter === 'ready' ? 'active' : ''}" data-o-filter="ready">Ждут курьера</button>
          <button class="cat-chip ${ui.orderFilter === 'all' ? 'active' : ''}" data-o-filter="all">Все (${orders.length})</button>
          <button class="cat-chip ${ui.orderFilter === 'done' ? 'active' : ''}" data-o-filter="done">Завершённые</button>
        </div>

        ${filtered.length === 0 ? `
          <div class="card empty-state">
            <div class="empty-state-icon">🛎️</div>
            <div style="font-weight:800;color:var(--text)">Нет заказов в этом списке</div>
            <p style="font-size:13px">Оформите заказ на витрине — он сразу прилетит сюда.</p>
          </div>
        ` : filtered.map((o) => {
          const meta = STATUS_META[o.status] || STATUS_META.new;
          const picked = o.items.filter((i) => i.picked).length;
          return `
            <div class="order-card-item ${selected?.id === o.id ? 'selected' : ''} ${o.status === 'new' ? 'is-new' : ''} ${o.status === 'ready' ? 'is-ready' : ''}" data-select-order="${esc(o.id)}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <strong style="font-size:16px">${esc(o.id)}</strong>
                <span class="badge ${meta.badge}">${meta.label}</span>
              </div>
              <div style="font-size:14px;font-weight:700">${esc(o.address)}${o.apartment ? `, кв. ${esc(o.apartment)}` : ''}</div>
              <div style="font-size:12px;color:var(--text-muted);margin-top:4px;display:flex;justify-content:space-between">
                <span>${fmtTime(o.createdAt)} • ${o.items.length} поз. (${picked} собр.)</span>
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
            <p style="font-size:14px">Администратор перекидывает заказ сборщику, получает собранный заказ обратно и назначает свободного курьера.</p>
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
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap;margin-bottom:14px">
        <div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h2 style="margin:0;font-size:22px">Заказ ${esc(o.id)}</h2>
            <span class="badge ${meta.badge}">${meta.label}</span>
            ${o.paymentStatus === 'paid' ? `<span class="badge badge-delivered">✅ Оплачен</span>` : `<span class="badge badge-picking">⏳ Ожидает оплаты</span>`}
          </div>
          <div style="font-size:12.5px;color:var(--text-muted);margin-top:4px">
            Создан: ${fmtTime(o.createdAt)} • Сборщик: <strong>${esc(o.pickerName || 'не назначен')}</strong> • Курьер: <strong>${esc(o.courierName || 'не назначен')}</strong>
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <div>
            <div style="font-size:11px;font-weight:800;color:var(--text-muted);text-transform:uppercase">Изменить статус вручную</div>
            <select class="input" style="padding:7px 10px;font-size:13px;font-weight:700;margin-top:2px" data-manual-status="${esc(o.id)}">
              ${Object.entries(STATUS_META).map(([k, v]) => `
                <option value="${k}" ${o.status === k ? 'selected' : ''}>${v.label}</option>
              `).join('')}
            </select>
          </div>
          <div style="text-align:right">
            <div style="font-size:11px;font-weight:800;color:var(--text-muted);text-transform:uppercase">Сумма</div>
            <div style="font-size:24px;font-weight:800;color:var(--primary-dark)">${fmtPrice(o.finalTotal)}</div>
          </div>
        </div>
      </div>

      ${o.status === 'new' ? `
        <div class="action-banner amber">
          <div>
            <div style="font-weight:800;font-size:15px">1. Новый заказ — перекиньте сборщику</div>
            <div style="font-size:13px;color:#92400e">Сборщик увидит заказ на своём экране, отметит товары, взвесит на весах и вернёт вам.</div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <select id="admin-picker-select" class="input" style="width:auto;padding:9px 12px;background:#fff">
              ${pickers.map((pk) => `<option value="${esc(pk.id)}">${esc(pk.name)}</option>`).join('')}
            </select>
            <button class="btn btn-amber" data-send-to-picker="${esc(o.id)}">🧺 Перекинуть сборщику →</button>
          </div>
        </div>
      ` : ''}

      ${o.status === 'picking' ? `
        <div class="action-banner amber">
          <div>
            <div style="font-weight:800;font-size:15px">🧺 Заказ у сборщика (${esc(o.pickerName || 'Сборщик')})</div>
            <div style="font-size:13px;color:#92400e">Собрано позиций: ${o.items.filter((i) => i.picked).length} из ${o.items.length}. Как только сборщик нажмёт «Собран», заказ вернётся к вам.</div>
          </div>
          <button class="btn btn-secondary btn-sm" data-nav="/picker">Открыть экран сборщика →</button>
        </div>
      ` : ''}

      ${o.status === 'ready' ? `
        <div class="action-banner purple">
          <div>
            <div style="font-weight:800;font-size:15px;color:#5b21b6">✅ Заказ собран! Назначьте свободного курьера</div>
            <div style="font-size:13px;color:#6d28d9">Свободно курьеров: ${freeCouriers.length}. Выберите курьера — заказ сразу улетит ему на телефон.</div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <select id="admin-courier-select" class="input" style="width:auto;min-width:220px;padding:9px 12px;background:#fff">
              <option value="">— Выберите курьера —</option>
              ${couriers.map((c) => {
                const sm = COURIER_STATUS_META[c.status] || COURIER_STATUS_META.available;
                return `<option value="${esc(c.id)}" ${o.courierId === c.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.transport)} • ${sm.label})</option>`;
              }).join('')}
            </select>
            <button class="btn btn-purple" data-dispatch-courier="${esc(o.id)}">🚴 Назначить курьера →</button>
          </div>
        </div>
      ` : ''}

      ${o.status === 'delivered' ? `
        <div class="action-banner emerald">
          <div>
            <div style="font-weight:800;font-size:15px;color:#065f46">🎉 Заказ доставлен и закрыт</div>
            <div style="font-size:13px;color:#047857">
              Оплата: <strong>${esc(PAYMENT_LABELS[o.paidMethod || o.paymentMethod])}</strong> • Сумма: <strong>${fmtPrice(o.paidAmount || o.finalTotal)}</strong> • Курьер: ${esc(o.courierName || '—')}
            </div>
          </div>
        </div>
      ` : ''}

      <div class="info-grid">
        <div>
          <div class="info-label">Покупатель</div>
          <div class="info-val">${esc(o.customerName)}</div>
          <a href="tel:${esc(o.customerPhone)}" style="font-size:13px;color:var(--blue);font-weight:700">${esc(o.customerPhone || '—')}</a>
        </div>
        <div>
          <div class="info-label">Адрес</div>
          <div class="info-val">${esc(o.address)}</div>
          <div style="font-size:12px;color:var(--text-muted)">
            ${[o.apartment && `кв. ${o.apartment}`, o.entrance && `подъезд ${o.entrance}`, o.floor && `этаж ${o.floor}`].filter(Boolean).join(', ') || '—'}
          </div>
        </div>
        <div>
          <div class="info-label">Оплата и замены</div>
          <div class="info-val">${esc(PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod)}</div>
          <div style="font-size:12px;color:var(--text-muted)">${esc(REPLACEMENT_LABELS[o.replacementPolicy] || '')}</div>
        </div>
        ${o.comment ? `<div><div class="info-label">Комментарий</div><div class="info-val" style="color:#b45309">«${esc(o.comment)}»</div></div>` : ''}
      </div>

      <div style="overflow-x:auto">
        <table class="picking-table">
          <thead>
            <tr>
              <th>Собр.</th>
              <th>Товар</th>
              <th>Заказано</th>
              <th>Факт (весы)</th>
              <th style="text-align:right">Сумма</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${o.items.map((it) => `
              <tr class="${it.picked ? 'is-picked' : ''} ${it.unavailable ? 'is-unavailable' : ''}">
                <td>
                  <input type="checkbox" class="pick-checkbox" data-pick-order="${esc(o.id)}" data-pick-prod="${esc(it.productId)}" ${it.picked ? 'checked' : ''} ${it.unavailable ? 'disabled' : ''} />
                </td>
                <td>
                  <div class="item-title" style="font-weight:700">${esc(it.emoji)} ${esc(it.name)}</div>
                  <div style="font-size:12px;color:var(--text-muted)">${fmtPrice(it.price)} / ${esc(it.unit)}</div>
                </td>
                <td>${fmtQty(it.requestedQty, it.unit, it.weighted)}</td>
                <td>
                  ${it.weighted && !it.unavailable ? `
                    <div class="weight-editor">
                      <button class="w-step-btn" data-w-step="-0.05" data-w-order="${esc(o.id)}" data-w-prod="${esc(it.productId)}">−</button>
                      <input class="weight-input" type="number" step="0.01" min="0.05" value="${it.actualQty}" data-w-input="${esc(it.productId)}" data-w-order="${esc(o.id)}" />
                      <button class="w-step-btn" data-w-step="0.05" data-w-order="${esc(o.id)}" data-w-prod="${esc(it.productId)}">+</button>
                    </div>
                  ` : fmtQty(it.actualQty, it.unit, it.weighted)}
                </td>
                <td style="text-align:right;font-weight:800">${it.unavailable ? '0 ₽' : fmtPrice(it.lineTotal)}</td>
                <td style="text-align:right">
                  <button class="btn btn-sm ${it.unavailable ? 'btn-secondary' : 'btn-danger'}" data-unavail-order="${esc(o.id)}" data-unavail-prod="${esc(it.productId)}">
                    ${it.unavailable ? 'Вернуть' : 'Нет'}
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderAdminProducts(products) {
  const q = ui.productSearch.trim().toLowerCase();
  const list = products.filter((p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q));

  return `
    <div class="card">
      <div class="card-title">
        <span>Каталог товаров (${products.length})</span>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input id="admin-prod-search" class="input" style="width:240px;padding:8px 12px" placeholder="Поиск товара..." value="${esc(ui.productSearch)}" />
          <button class="btn btn-primary btn-sm" data-action="open-add-product">+ Добавить товар / категорию</button>
        </div>
      </div>

      <div style="overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>Товар</th>
              <th>Категория</th>
              <th>Цена (₽)</th>
              <th>Старая цена</th>
              <th>Статус</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${list.map((p) => `
              <tr>
                <td>
                  <div style="display:flex;align-items:center;gap:10px">
                    ${p.image
                      ? `<img class="cart-thumb" style="width:38px;height:38px" src="${esc(p.image)}" alt="" onerror="this.outerHTML='<div class=cart-thumb style=width:38px;height:38px>${esc(p.emoji)}</div>'" />`
                      : `<div class="cart-thumb" style="width:38px;height:38px">${esc(p.emoji)}</div>`
                    }
                    <div>
                      <div style="font-weight:700">${esc(p.name)}</div>
                      <div style="font-size:11.5px;color:var(--text-muted)">${p.weighted ? '⚖️ Весовой / кг' : `Штучный / ${esc(p.unit)}`} ${p.hit ? '• 🔥 Хит' : ''}</div>
                    </div>
                  </div>
                </td>
                <td><span class="badge badge-cancelled">${esc(p.category)}</span></td>
                <td>
                  <div style="display:inline-flex;gap:5px;align-items:center">
                    <input class="weight-input" type="number" min="1" value="${p.price}" data-price-input="${esc(p.id)}" />
                    <button class="btn btn-secondary btn-sm" data-save-price="${esc(p.id)}">Ок</button>
                  </div>
                </td>
                <td style="color:var(--text-muted);font-size:13px">${p.oldPrice ? fmtPrice(p.oldPrice) : '—'}</td>
                <td>
                  <button class="btn btn-sm ${p.inStock ? 'btn-primary' : 'btn-danger'}" data-toggle-stock="${esc(p.id)}">
                    ${p.inStock ? 'В наличии' : 'Скрыт'}
                  </button>
                </td>
                <td style="text-align:right">
                  <button class="btn btn-danger btn-sm" data-delete-product="${esc(p.id)}" title="Удалить товар">🗑</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderAddProductModal(products) {
  const cats = [...new Set(products.map((p) => p.category))];
  return `
    <div class="modal-backdrop" data-action="close-add-product">
      <div class="modal-box" onclick="event.stopPropagation()">
        <div class="card-title">
          <span>➕ Новый товар в каталог</span>
          <button class="btn btn-secondary btn-sm" data-action="close-add-product">✕</button>
        </div>
        <form id="add-product-form" class="form-grid">
          <div class="field">
            <label>Название товара *</label>
            <input name="name" class="input" placeholder="Например, Кефир фермерский 2.5%" required />
          </div>
          <div class="form-row-2">
            <div class="field">
              <label>Категория (выберите или введите новую) *</label>
              <input name="category" list="cat-list" class="input" placeholder="Молочное и сыры" required />
              <datalist id="cat-list">
                ${cats.map((c) => `<option value="${esc(c)}"></option>`).join('')}
                <option value="Бытовая химия"></option>
                <option value="Заморозка"></option>
                <option value="Детское питание"></option>
              </datalist>
            </div>
            <div class="field">
              <label>Эмодзи-иконка</label>
              <input name="emoji" class="input" value="🛒" />
            </div>
          </div>
          <div class="form-row-2">
            <div class="field">
              <label>Цена (₽) *</label>
              <input name="price" type="number" min="1" class="input" placeholder="149" required />
            </div>
            <div class="field">
              <label>Старая цена для скидки (необяз.)</label>
              <input name="oldPrice" type="number" min="1" class="input" placeholder="189" />
            </div>
          </div>
          <div class="form-row-2">
            <div class="field">
              <label>Единица измерения (если не весовой)</label>
              <select name="unit" class="input">
                <option value="шт">шт</option>
                <option value="уп">уп</option>
                <option value="л">л</option>
              </select>
            </div>
            <div class="field">
              <label>Шаг веса (если весовой, кг)</label>
              <input name="step" type="number" step="0.1" value="0.5" class="input" />
            </div>
          </div>
          <div class="field">
            <label>Описание</label>
            <input name="description" class="input" placeholder="Свежий продукт, 500 г" />
          </div>
          <div class="field">
            <label>Ссылка на фото (необязательно)</label>
            <input name="image" class="input" placeholder="https://images.unsplash.com/..." />
          </div>
          <div style="display:flex;gap:18px;padding:4px 0">
            <label style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:14px">
              <input type="checkbox" name="weighted" /> ⚖️ Весовой товар (продаётся на кг)
            </label>
            <label style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:14px">
              <input type="checkbox" name="hit" /> 🔥 Пометить как Хит
            </label>
          </div>
          <button type="submit" class="btn btn-primary btn-block">Добавить на витрину</button>
        </form>
      </div>
    </div>
  `;
}

function renderAdminCouriers(couriers, orders) {
  return `
    <div class="card" style="margin-bottom:16px">
      <div class="card-title">Добавить курьера вручную (или курьер может сам зарегистрироваться на /courier)</div>
      <form id="add-courier-form" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
        <div class="field" style="flex:1;min-width:160px"><label>Имя и фамилия</label><input name="name" class="input" placeholder="Иван Петров" required /></div>
        <div class="field" style="flex:1;min-width:160px"><label>Телефон</label><input name="phone" class="input" placeholder="+7 (999) 444-55-66" required /></div>
        <div class="field" style="width:160px"><label>Транспорт</label>
          <select name="transport" class="input"><option>Пеший</option><option>Велосипед</option><option>Самокат</option><option>Авто</option></select>
        </div>
        <button type="submit" class="btn btn-primary">+ Добавить</button>
      </form>
    </div>

    <div class="card">
      <div class="card-title">База курьеров (${couriers.length})</div>
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr><th>Курьер</th><th>Телефон</th><th>Транспорт</th><th>Статус</th><th>Доставлено</th><th>Принято оплат</th><th>Управление</th></tr>
          </thead>
          <tbody>
            ${couriers.map((c) => {
              const sm = COURIER_STATUS_META[c.status] || COURIER_STATUS_META.available;
              const active = orders.filter((o) => o.courierId === c.id && ['assigned_courier', 'delivering'].includes(o.status));
              return `
                <tr>
                  <td>
                    <strong>${esc(c.name)}</strong>
                    ${c.selfRegistered ? `<span class="badge badge-ready" style="margin-left:6px">Сам рег.</span>` : ''}
                    ${active.length ? `<div style="font-size:12px;color:var(--blue)">На руках: ${active.map((x) => x.id).join(', ')}</div>` : ''}
                  </td>
                  <td><a href="tel:${esc(c.phone)}" style="color:var(--blue);font-weight:700">${esc(c.phone)}</a></td>
                  <td>${esc(c.transport)}</td>
                  <td><span class="badge ${sm.badge}">${sm.label}</span></td>
                  <td><strong>${c.completedCount || 0}</strong></td>
                  <td><strong>${fmtPrice(c.totalCollected || 0)}</strong></td>
                  <td>
                    <div style="display:flex;gap:6px">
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
    <div class="card" style="margin-bottom:16px">
      <div class="card-title">Добавить сборщика в смену</div>
      <form id="add-picker-form" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
        <div class="field" style="flex:1;min-width:180px"><label>Имя сборщика</label><input name="name" class="input" placeholder="Елена Кузнецова" required /></div>
        <div class="field" style="flex:1;min-width:180px"><label>Телефон</label><input name="phone" class="input" placeholder="+7 (999) 555-66-77" /></div>
        <button type="submit" class="btn btn-primary">+ Добавить сборщика</button>
      </form>
    </div>

    <div class="card">
      <div class="card-title">Сборщики магазина (${pickers.length})</div>
      <table class="data-table">
        <thead><tr><th>Сборщик</th><th>Телефон</th><th>В работе сейчас</th><th>Собрано всего</th></tr></thead>
        <tbody>
          ${pickers.map((pk) => {
            const inWork = orders.filter((o) => o.pickerId === pk.id && o.status === 'picking').length;
            const total = orders.filter((o) => o.pickerId === pk.id).length;
            return `
              <tr>
                <td><strong>🧺 ${esc(pk.name)}</strong></td>
                <td>${esc(pk.phone || '—')}</td>
                <td><span class="badge ${inWork ? 'badge-picking' : 'badge-delivered'}">${inWork} заказов</span></td>
                <td><strong>${total}</strong></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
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
          <span>📱 Ссылки для телефона и персонала</span>
          <button class="btn btn-secondary btn-sm" data-action="close-phone-modal">✕</button>
        </div>
        <div class="info-label">Витрина покупателя</div>
        <div class="url-box">${esc(base)}/</div>
        <div class="info-label">Администратор</div>
        <div class="url-box">${esc(base)}${sep}/admin</div>
        <div class="info-label">Сборщик</div>
        <div class="url-box">${esc(base)}${sep}/picker</div>
        <div class="info-label">Курьер (регистрация и заказы)</div>
        <div class="url-box">${esc(base)}${sep}/courier</div>
        <div style="display:flex;justify-content:space-between;margin-top:16px">
          <button class="btn btn-danger btn-sm" data-action="reset-demo">Сбросить демо-данные</button>
          <button class="btn btn-primary" data-action="close-phone-modal">Готово</button>
        </div>
      </div>
    </div>
  `;
}

// ================= 3. PICKER PORTAL =================
function renderPickerView() {
  const { store, pickers, orders } = ui.state;
  const me = pickers.find((p) => p.id === ui.selectedPickerId) || pickers[0];
  const myPickingOrders = orders.filter((o) => o.status === 'picking');

  return `
    <div class="portal-shell">
      <header class="portal-header">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div class="brand">
            <div class="brand-icon" style="background:var(--amber)">🧺</div>
            <div>
              <div class="brand-name">${esc(store.name)} • Сборщик</div>
              <div style="font-size:12px;color:#94a3b8">Заказы на сборку от администратора</div>
            </div>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.12);color:#fff" data-nav="/admin">Админ</button>
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.12);color:#fff" data-nav="/">Витрина</button>
          </div>
        </div>
        <div style="margin-top:12px;display:flex;gap:10px;align-items:center">
          <span style="font-size:12px;color:#94a3b8;font-weight:700">Сотрудник:</span>
          <select id="picker-select" class="input" style="padding:8px 10px;max-width:260px;background:#1e293b;color:#fff;border-color:#334155">
            ${pickers.map((pk) => `<option value="${esc(pk.id)}" ${pk.id === me?.id ? 'selected' : ''}>${esc(pk.name)}</option>`).join('')}
          </select>
        </div>
      </header>

      <div class="c-section">
        ${myPickingOrders.length === 0 ? `
          <div class="card empty-state">
            <div class="empty-state-icon">✅</div>
            <div style="font-weight:800;font-size:18px;color:var(--text)">Все заказы собраны!</div>
            <p style="font-size:14px">Как только администратор перекинет новый заказ на сборку, он мгновенно появится здесь со звуком.</p>
          </div>
        ` : myPickingOrders.map((o) => {
          const pickedCount = o.items.filter((i) => i.picked || i.unavailable).length;
          return `
            <div class="card">
              <div class="card-title">
                <span>Заказ ${esc(o.id)}</span>
                <span class="badge badge-picking">Собрано ${pickedCount} из ${o.items.length}</span>
              </div>
              <div style="font-size:13px;color:var(--text-muted);margin-bottom:10px">
                Клиент: <strong>${esc(o.customerName)}</strong> • Замены: <strong>${esc(REPLACEMENT_LABELS[o.replacementPolicy])}</strong>
              </div>
              ${o.comment ? `<div class="weight-notice" style="margin-bottom:12px">💬 Комментарий клиента: ${esc(o.comment)}</div>` : ''}

              ${o.items.map((it) => `
                <div class="cart-row" style="${it.picked ? 'background:#ecfdf5;padding:10px;border-radius:12px;margin-bottom:6px' : it.unavailable ? 'background:#fef2f2;padding:10px;border-radius:12px;margin-bottom:6px;opacity:0.65' : ''}">
                  <div style="display:flex;align-items:center;gap:10px">
                    <input type="checkbox" class="pick-checkbox" data-pick-order="${esc(o.id)}" data-pick-prod="${esc(it.productId)}" ${it.picked ? 'checked' : ''} ${it.unavailable ? 'disabled' : ''} />
                    <div>
                      <div style="font-weight:800;font-size:14px;${it.unavailable ? 'text-decoration:line-through' : ''}">${esc(it.emoji)} ${esc(it.name)}</div>
                      <div style="font-size:12px;color:var(--text-muted)">Заказано: ${fmtQty(it.requestedQty, it.unit, it.weighted)} • ${fmtPrice(it.lineTotal)}</div>
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end">
                    ${it.weighted && !it.unavailable ? `
                      <div class="weight-editor">
                        <button class="w-step-btn" data-w-step="-0.05" data-w-order="${esc(o.id)}" data-w-prod="${esc(it.productId)}">−</button>
                        <input class="weight-input" type="number" step="0.01" min="0.05" value="${it.actualQty}" data-w-input="${esc(it.productId)}" data-w-order="${esc(o.id)}" />
                        <button class="w-step-btn" data-w-step="0.05" data-w-order="${esc(o.id)}" data-w-prod="${esc(it.productId)}">+</button>
                      </div>
                    ` : ''}
                    <button class="btn btn-sm ${it.unavailable ? 'btn-secondary' : 'btn-danger'}" data-unavail-order="${esc(o.id)}" data-unavail-prod="${esc(it.productId)}">
                      ${it.unavailable ? 'Вернуть' : 'Нет'}
                    </button>
                  </div>
                </div>
              `).join('')}

              <div class="summary-total" style="margin-bottom:14px">
                <span>Итого после взвешивания</span>
                <span>${fmtPrice(o.finalTotal)}</span>
              </div>

              <button class="btn btn-primary btn-block" style="padding:14px;font-size:15px" data-picker-done="${esc(o.id)}">
                ✅ Заказ собран — вернуть администратору
              </button>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

// ================= 4. COURIER PORTAL (WITH SELF-REGISTRATION & PAYMENT) =================
function renderCourierView() {
  const { store, couriers, orders } = ui.state;
  const me = couriers.find((c) => c.id === ui.selectedCourierId) || null;

  if (!me) {
    return `
      <div class="portal-shell">
        <header class="portal-header">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <div class="brand">
              <div class="brand-icon" style="background:var(--blue)">🚴</div>
              <div>
                <div class="brand-name">${esc(store.name)} • Курьер</div>
                <div style="font-size:12px;color:#94a3b8">Вход или регистрация в базе курьеров</div>
              </div>
            </div>
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.12);color:#fff" data-nav="/">Витрина</button>
          </div>
        </header>

        <div class="c-section">
          <div class="card">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:16px">
              <button class="btn ${ui.courierAuthMode === 'login' ? 'btn-dark' : 'btn-secondary'}" data-c-auth="login">Войти в кабинет</button>
              <button class="btn ${ui.courierAuthMode === 'register' ? 'btn-primary' : 'btn-secondary'}" data-c-auth="register">Стать курьером</button>
            </div>

            ${ui.courierAuthMode === 'login' ? `
              <div style="font-size:13.5px;color:var(--text-muted);margin-bottom:12px">Выберите свой профиль курьера, чтобы выйти на линию и ждать назначений от администратора:</div>
              <div style="display:flex;flex-direction:column;gap:8px">
                ${couriers.map((c) => {
                  const sm = COURIER_STATUS_META[c.status] || COURIER_STATUS_META.available;
                  return `
                    <button class="order-card-item" style="margin:0;text-align:left;display:flex;justify-content:space-between;align-items:center" data-login-courier="${esc(c.id)}">
                      <div>
                        <div style="font-weight:800;font-size:15px">${esc(c.name)}</div>
                        <div style="font-size:12px;color:var(--text-muted)">${esc(c.transport)} • ${esc(c.phone)}</div>
                      </div>
                      <span class="badge ${sm.badge}">${sm.label}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            ` : `
              <form id="courier-self-register" class="form-grid">
                <div class="field"><label>Ваше имя и фамилия *</label><input name="name" class="input" placeholder="Например, Артём Новиков" required /></div>
                <div class="field"><label>Телефон для связи *</label><input name="phone" type="tel" class="input" placeholder="+7 (999) 777-88-99" required /></div>
                <div class="field">
                  <label>На чём доставляете?</label>
                  <select name="transport" class="input">
                    <option>Пеший</option><option>Велосипед</option><option>Самокат</option><option>Авто</option>
                  </select>
                </div>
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
  const myDone = orders.filter((o) => o.courierId === me.id && o.status === 'delivered').slice(0, 6);

  return `
    <div class="portal-shell">
      <header class="portal-header">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div class="brand">
            <div class="brand-icon" style="background:var(--blue)">🚴</div>
            <div>
              <div class="brand-name">${esc(me.name)}</div>
              <div style="font-size:12px;color:#94a3b8">${esc(me.transport)} • Доставлено: ${me.completedCount || 0}</div>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <span class="badge ${sm.badge}">${sm.label}</span>
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.12);color:#fff" data-action="logout-courier">Сменить</button>
          </div>
        </div>
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <button class="btn btn-sm ${me.status === 'offline' ? 'btn-primary' : 'btn-secondary'}" data-c-status="${me.status === 'offline' ? 'available' : 'offline'}" data-c-id="${esc(me.id)}">
            ${me.status === 'offline' ? '🟢 Выйти на линию' : '⚫ Уйти со смены'}
          </button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.12);color:#fff" data-nav="/admin">Админ</button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.12);color:#fff" data-nav="/">Витрина</button>
        </div>
      </header>

      <div class="c-section">
        ${myActive.length === 0 ? `
          <div class="card empty-state">
            <div class="empty-state-icon">📡</div>
            <div style="font-weight:800;font-size:17px;color:var(--text)">
              ${me.status === 'offline' ? 'Вы не на смене' : 'Вы на линии — ждём назначения'}
            </div>
            <p style="font-size:14px">Как только администратор назначит вам собранный заказ, он мгновенно появится здесь со звуком.</p>
          </div>
        ` : myActive.map((o) => {
          const meta = STATUS_META[o.status] || STATUS_META.assigned_courier;
          const payMethod = ui.courierPaySelection[o.id] || o.paymentMethod || 'card_courier';
          return `
            <div class="card">
              <div class="card-title">
                <span>Заказ ${esc(o.id)}</span>
                <span class="badge ${meta.badge}">${meta.label}</span>
              </div>
              <div style="font-size:17px;font-weight:800">${esc(o.address)}</div>
              <div style="font-size:13px;color:var(--text-muted);margin-bottom:10px">
                ${[o.apartment && `кв. ${o.apartment}`, o.entrance && `подъезд ${o.entrance}`, o.floor && `этаж ${o.floor}`].filter(Boolean).join(', ')}
              </div>

              ${o.comment ? `<div class="weight-notice" style="margin-bottom:10px">💬 ${esc(o.comment)}</div>` : ''}

              <div style="display:flex;justify-content:space-between;align-items:center;padding:12px;background:var(--surface-soft);border-radius:14px;margin-bottom:12px">
                <div>
                  <div style="font-size:12px;color:var(--text-muted)">Покупатель: ${esc(o.customerName)}</div>
                  <div style="font-size:19px;font-weight:800">${fmtPrice(o.finalTotal)}</div>
                </div>
                ${o.customerPhone ? `<a class="btn btn-dark btn-sm" href="tel:${esc(o.customerPhone)}">📞 Позвонить</a>` : ''}
              </div>

              <div style="font-size:13px;color:var(--text-muted);margin-bottom:14px">
                Состав: ${o.items.filter((i) => !i.unavailable).map((i) => `${i.name} (${fmtQty(i.actualQty, i.unit, i.weighted)})`).join(', ')}
              </div>

              ${o.status === 'assigned_courier' ? `
                <button class="btn btn-blue btn-block" style="padding:14px" data-courier-pickup="${esc(o.id)}">
                  📦 Забрал заказ в магазине — еду к клиенту
                </button>
              ` : `
                <div style="background:#f8fafc;border:1.5px solid var(--border);border-radius:16px;padding:14px;margin-bottom:12px">
                  <div style="font-size:12px;font-weight:800;color:var(--text-muted);margin-bottom:8px;text-transform:uppercase">
                    Как клиент оплатил заказ?
                  </div>
                  <div class="radio-group-4">
                    <button class="radio-pill ${payMethod === 'card_courier' ? 'active' : ''}" data-c-pay="card_courier" data-order-id="${esc(o.id)}">💳 Картой</button>
                    <button class="radio-pill ${payMethod === 'cash' ? 'active' : ''}" data-c-pay="cash" data-order-id="${esc(o.id)}">💵 Наличные</button>
                    <button class="radio-pill ${payMethod === 'transfer' ? 'active' : ''}" data-c-pay="transfer" data-order-id="${esc(o.id)}">📱 СБП</button>
                    <button class="radio-pill ${payMethod === 'online' ? 'active' : ''}" data-c-pay="online" data-order-id="${esc(o.id)}">🌐 Онлайн</button>
                  </div>
                </div>
                <button class="btn btn-primary btn-block" style="padding:14px;font-size:15px" data-courier-deliver="${esc(o.id)}">
                  ✅ Доставлен и оплачен (${fmtPrice(o.finalTotal)})
                </button>
              `}
            </div>
          `;
        }).join('')}

        ${myDone.length > 0 ? `
          <div style="font-weight:800;font-size:14px;color:var(--text-muted)">Выполненные заказы</div>
          ${myDone.map((o) => `
            <div class="card" style="padding:12px 16px;opacity:0.85">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong>${esc(o.id)} • ${esc(o.address)}</strong>
                <span class="badge badge-delivered">✅ ${fmtPrice(o.finalTotal)} (${esc((PAYMENT_LABELS[o.paidMethod || o.paymentMethod] || '').split(' ')[1] || 'Опл.')})</span>
              </div>
            </div>
          `).join('')}
        ` : ''}
      </div>
    </div>
  `;
}

// ================= EVENTS =================
function bindEvents() {
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(el.getAttribute('data-nav'));
    });
  });

  const cSearch = document.getElementById('c-search-input');
  if (cSearch) cSearch.addEventListener('input', (e) => { ui.search = e.target.value; render(); });

  const aProdSearch = document.getElementById('admin-prod-search');
  if (aProdSearch) aProdSearch.addEventListener('input', (e) => { ui.productSearch = e.target.value; render(); });

  document.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => { ui.category = b.getAttribute('data-cat'); render(); }));
  document.querySelectorAll('[data-c-tab]').forEach((b) => b.addEventListener('click', () => { ui.customerTab = b.getAttribute('data-c-tab'); window.scrollTo({ top: 0 }); render(); }));
  document.querySelectorAll('[data-a-tab]').forEach((b) => b.addEventListener('click', () => { ui.adminTab = b.getAttribute('data-a-tab'); render(); }));
  document.querySelectorAll('[data-o-filter]').forEach((b) => b.addEventListener('click', () => { ui.orderFilter = b.getAttribute('data-o-filter'); render(); }));
  document.querySelectorAll('[data-select-order]').forEach((el) => el.addEventListener('click', () => { ui.selectedOrderId = el.getAttribute('data-select-order'); render(); }));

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

  document.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const act = btn.getAttribute('data-action');
      if (act === 'go-cart') { ui.customerTab = 'cart'; window.scrollTo({ top: 0 }); render(); }
      else if (act === 'clear-cart') { ui.cart = {}; saveJSON('mp2_cart', ui.cart); render(); }
      else if (act === 'submit-order') { await submitCustomerOrder(); }
      else if (act === 'toggle-staff-menu') { ui.showStaffMenu = !ui.showStaffMenu; render(); }
      else if (act === 'toggle-sound') { ui.soundEnabled = !ui.soundEnabled; if (ui.soundEnabled) playChime(); render(); }
      else if (act === 'open-phone-modal') { ui.showPhoneModal = true; render(); }
      else if (act === 'close-phone-modal') { ui.showPhoneModal = false; render(); }
      else if (act === 'open-add-product') { ui.showAddProductModal = true; render(); }
      else if (act === 'close-add-product') { ui.showAddProductModal = false; render(); }
      else if (act === 'logout-courier') { ui.selectedCourierId = ''; localStorage.removeItem('mp2_courier_id'); render(); }
      else if (act === 'reset-demo') {
        if (confirm('Сбросить тестовые заказы и восстановить 30 исходных товаров?')) {
          await api('/api/reset-demo', 'POST');
          ui.showPhoneModal = false;
          showToast('Демо-данные сброшены', 'success');
        }
      }
    });
  });

  // Admin: Manual status override
  document.querySelectorAll('[data-manual-status]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const id = sel.getAttribute('data-manual-status');
      const status = sel.value;
      await api(`/api/orders/${encodeURIComponent(id)}`, 'PATCH', { status, actor: 'Администратор' });
      showToast(`Статус ${id} изменён: ${STATUS_META[status]?.label}`, 'success');
    });
  });

  // Admin: Send to picker
  document.querySelectorAll('[data-send-to-picker]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-send-to-picker');
      const pickerId = document.getElementById('admin-picker-select')?.value || ui.state.pickers[0]?.id;
      await api(`/api/orders/${encodeURIComponent(id)}`, 'PATCH', { pickerId, status: 'picking', actor: 'Администратор' });
      showToast(`Заказ ${id} передан сборщику!`, 'success');
    });
  });

  // Admin: Dispatch to courier
  document.querySelectorAll('[data-dispatch-courier]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-dispatch-courier');
      const courierId = document.getElementById('admin-courier-select')?.value;
      if (!courierId) {
        showToast('Сначала выберите свободного курьера из списка', 'error');
        return;
      }
      await api(`/api/orders/${encodeURIComponent(id)}`, 'PATCH', { courierId, status: 'assigned_courier', actor: 'Администратор' });
      showToast(`Курьер назначен на заказ ${id}!`, 'success');
    });
  });

  // Picking & weight controls (both Admin and Picker)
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

  // Picker done -> returns to Admin
  document.querySelectorAll('[data-picker-done]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const oid = btn.getAttribute('data-picker-done');
      await api(`/api/orders/${encodeURIComponent(oid)}`, 'PATCH', { status: 'ready', actor: 'Сборщик' });
      showToast(`Заказ ${oid} собран и возвращён администратору!`, 'success');
    });
  });

  const pickerSel = document.getElementById('picker-select');
  if (pickerSel) pickerSel.addEventListener('change', () => {
    ui.selectedPickerId = pickerSel.value;
    localStorage.setItem('mp2_picker_id', ui.selectedPickerId);
    render();
  });

  // Courier auth, self-registration, pickup, payment & delivery
  document.querySelectorAll('[data-c-auth]').forEach((b) => b.addEventListener('click', () => { ui.courierAuthMode = b.getAttribute('data-c-auth'); render(); }));
  document.querySelectorAll('[data-login-courier]').forEach((b) => b.addEventListener('click', () => {
    ui.selectedCourierId = b.getAttribute('data-login-courier');
    localStorage.setItem('mp2_courier_id', ui.selectedCourierId);
    render();
  }));
  const cSelfReg = document.getElementById('courier-self-register');
  if (cSelfReg) {
    cSelfReg.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(cSelfReg);
      const { courier } = await api('/api/couriers', 'POST', {
        name: fd.get('name'),
        phone: fd.get('phone'),
        transport: fd.get('transport'),
        selfRegistered: true
      });
      ui.selectedCourierId = courier.id;
      localStorage.setItem('mp2_courier_id', courier.id);
      showToast(`Добро пожаловать, ${courier.name}! Вы на линии.`, 'success');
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
    showToast(`Заказ ${oid} в пути к клиенту!`, 'success');
  }));
  document.querySelectorAll('[data-c-pay]').forEach((b) => b.addEventListener('click', () => {
    ui.courierPaySelection[b.getAttribute('data-order-id')] = b.getAttribute('data-c-pay');
    render();
  }));
  document.querySelectorAll('[data-courier-deliver]').forEach((b) => b.addEventListener('click', async () => {
    const oid = b.getAttribute('data-courier-deliver');
    const order = ui.state.orders.find((o) => o.id === oid);
    const paidMethod = ui.courierPaySelection[oid] || order?.paymentMethod || 'card_courier';
    await api(`/api/orders/${encodeURIComponent(oid)}`, 'PATCH', {
      status: 'delivered',
      paymentStatus: 'paid',
      paidMethod,
      actor: 'Курьер'
    });
    showToast(`🎉 Заказ ${oid} доставлен! Оплата зафиксирована.`, 'success');
  }));

  // Admin: Product & Staff CRUD
  const addProdForm = document.getElementById('add-product-form');
  if (addProdForm) {
    addProdForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(addProdForm);
      await api('/api/products', 'POST', {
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
        hit: fd.get('hit') === 'on'
      });
      ui.showAddProductModal = false;
      showToast('Новый товар добавлен на витрину!', 'success');
    });
  }
  document.querySelectorAll('[data-toggle-stock]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.getAttribute('data-toggle-stock');
    const prod = ui.state.products.find((p) => p.id === id);
    if (!prod) return;
    await api(`/api/products/${encodeURIComponent(id)}`, 'PATCH', { inStock: !prod.inStock });
  }));
  document.querySelectorAll('[data-save-price]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.getAttribute('data-save-price');
    const val = Number(document.querySelector(`[data-price-input="${id}"]`)?.value);
    if (!val || val <= 0) return;
    await api(`/api/products/${encodeURIComponent(id)}`, 'PATCH', { price: val });
    showToast('Цена обновлена', 'success');
  }));
  document.querySelectorAll('[data-delete-product]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Удалить этот товар из каталога?')) return;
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

// Bootstrap: connect directly to Firebase Cloud Firestore for real-time internet sync!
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
