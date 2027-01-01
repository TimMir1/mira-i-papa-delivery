// Main SPA Controller for «Мира и Папа» V5
import {
  initStoreEngine, getState, subscribe, loginStaff, logoutStaff,
  createOrder, updateOrder, saveProduct, deleteProduct, adjustStock,
  saveCategory, saveBanner, savePromoCode, updateStoreSettings,
  saveCourier, updateCourierStatus, savePicker, settlementInfo
} from './store-engine.js';
import { renderCustomerView, renderProductDetailModal } from './customer-view.js';
import { renderAdminView, renderAdminOrderModal, renderAdminProductModal } from './admin-view.js';
import { renderStaffLoginView, renderPickerView, renderCourierView } from './staff-views.js';
import { addSearchHistory, clearSearchHistory } from './search-engine.js';
import { icon } from './icons.js';

function loadJSON(key, fallback) {
  try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : fallback; } catch { return fallback; }
}
function saveJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

const STAFF_PORTAL_SLUG = '/mp-ops-94';
const STAFF_KEY_HASH = '3faf9eeb0ebe7f3132a7b1cce930e6e2a736eb9e1d2e8ecb36692fbba5cf644b';

const ui = {
  route: getRoute(),
  customerTab: 'home', // home | catalog | favorites | cart | profile | tracking
  selectedCategory: 'Все',
  selectedSubcategory: '',
  sortBy: 'popular',
  filterOnlyPromo: false,
  filterOnlyInStock: false,
  filterSupplier: '',
  filterMaxPrice: '',
  catalogLimit: 24,
  searchQuery: '',
  searchOpen: false,

  cart: loadJSON('mp5_cart', {}),
  lastRemovedItem: null,
  favorites: loadJSON('mp5_favorites', []),
  promoCodeInput: '',
  useBonuses: false,
  myOrderIds: loadJSON('mp5_my_orders', []),
  trackingOrderId: null,
  profileSection: 'hub',
  submittingOrder: false,

  profile: loadJSON('mp5_profile', {
    customerName: '',
    customerPhone: '',
    address: '',
    apartment: '',
    entrance: '',
    floor: '',
    intercom: '',
    comment: '',
    leaveAtDoor: false,
    dontRing: false,
    replacementPolicy: 'call',
    paymentMethod: 'online',
    savedAddresses: [],
    demoWelcomeBonus: 150
  }),

  // Modals
  modal: null, // { type: 'product'|'address'|'notifications'|'admin-order'|'admin-product'|'stock-op', data }

  // Admin
  adminTab: 'overview',
  adminPeriod: 'all',
  adminOrderView: 'table',
  adminOrderFilter: 'active',
  adminOrderSearch: '',
  adminProdSearch: '',
  adminSidebarOpen: false,

  // Picker & Courier
  selectedPickerId: localStorage.getItem('mp5_picker_id') || 'pk1',
  pickerOnShift: true,
  activePickerOrderId: null,
  selectedCourierId: localStorage.getItem('mp5_courier_id') || 'c1',
  geoSharingOrderId: null,
  geoWatchId: null,

  // PWA
  swUpdateReady: false,
  swWaiting: null
};

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function getRoute() {
  const hash = window.location.hash.replace(/^#/, '');
  const path = hash || window.location.pathname;
  if (path.includes(STAFF_PORTAL_SLUG)) return 'staff';
  if (path.includes('/admin') || path.includes('/store')) return 'admin';
  if (path.includes('/picker')) return 'picker';
  if (path.includes('/courier')) return 'courier';
  return 'customer';
}

function navigate(target) {
  const clean = target.startsWith('/') ? target : `/${target}`;
  window.location.hash = `#${clean}`;
  ui.route = getRoute();
  ui.modal = null;
  ui.adminSidebarOpen = false;
  window.scrollTo({ top: 0 });
  render();
}

window.addEventListener('hashchange', () => { ui.route = getRoute(); render(); });
window.addEventListener('popstate', () => { ui.route = getRoute(); render(); });

function toast(message, { type = 'info', actionLabel = '', onAction = null, duration = 3200 } = {}) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'error' : (type === 'warn' ? 'warn' : '')}`;
  el.innerHTML = `<span>${message}</span>${actionLabel ? `<button class="toast-action">${actionLabel}</button>` : ''}`;
  if (actionLabel && onAction) {
    el.querySelector('.toast-action').addEventListener('click', () => {
      onAction();
      el.remove();
    });
  }
  container.appendChild(el);
  setTimeout(() => el.remove(), duration);
}

function playFeedback(hapticMs = 25) {
  try { if (navigator.vibrate) navigator.vibrate(hapticMs); } catch {}
}

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const webp = canvas.toDataURL('image/webp', 0.8);
        resolve(webp.startsWith('data:image/webp') && webp.length < 150000 ? webp : canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function exportOrdersCsv(orders) {
  const header = ['Номер', 'Дата', 'Статус', 'Клиент', 'Телефон', 'Адрес', 'Сумма', 'Оплата'];
  const rows = orders.map((o) => [
    o.id, o.createdAt, o.status, o.customerName, o.customerPhone, o.address, o.finalTotal, o.paymentStatus
  ].map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','));
  const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `mira-i-papa-orders-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function renderModal(state) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  if (!ui.modal) { root.innerHTML = ''; return; }

  if (ui.modal.type === 'product') {
    const p = state.products.find((x) => x.id === ui.modal.id);
    root.innerHTML = renderProductDetailModal(p, state, ui);
  } else if (ui.modal.type === 'admin-order') {
    const o = state.orders.find((x) => x.id === ui.modal.id);
    root.innerHTML = renderAdminOrderModal(o, state);
  } else if (ui.modal.type === 'admin-product') {
    const p = ui.modal.id ? state.products.find((x) => x.id === ui.modal.id) : null;
    root.innerHTML = renderAdminProductModal(p, state);
  } else if (ui.modal.type === 'address') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-sheet" onclick="event.stopPropagation()">
          <div class="modal-head">
            <h3 class="modal-title">Адрес доставки</h3>
            <button class="icon-btn" data-action="close-modal">${icon('x', 20)}</button>
          </div>
          <form data-action="save-address-modal">
            <div class="field"><label>Улица и дом *</label><input class="input" name="address" required value="${ui.profile.address || ''}" placeholder="ул. Мира, д. 5" /></div>
            <div class="grid-3">
              <div class="field"><label>Кв.</label><input class="input" name="apartment" value="${ui.profile.apartment || ''}" /></div>
              <div class="field"><label>Подъезд</label><input class="input" name="entrance" value="${ui.profile.entrance || ''}" /></div>
              <div class="field"><label>Этаж</label><input class="input" name="floor" value="${ui.profile.floor || ''}" /></div>
            </div>
            <button class="btn btn-primary btn-block" type="submit">Сохранить адрес</button>
          </form>
        </div>
      </div>
    `;
  } else if (ui.modal.type === 'notifications') {
    const myOrders = state.orders.filter((o) => ui.myOrderIds.includes(o.id));
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-sheet" onclick="event.stopPropagation()">
          <div class="modal-head">
            <h3 class="modal-title">Уведомления</h3>
            <button class="icon-btn" data-action="close-modal">${icon('x', 20)}</button>
          </div>
          ${myOrders.length
            ? myOrders.slice(0, 5).map((o) => `<div style="padding:10px 0;border-bottom:1px solid var(--border);font-size:13.5px"><strong>Заказ ${o.id}</strong> — статус обновлён (${o.status})</div>`).join('')
            : `<div style="color:var(--text-muted);font-size:14px">Новых уведомлений пока нет. Мы сообщим здесь о сборке и выезде курьера.</div>`}
        </div>
      </div>
    `;
  } else if (ui.modal.type === 'stock-op') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal">
        <div class="modal-sheet" onclick="event.stopPropagation()">
          <div class="modal-head">
            <h3 class="modal-title">Операция по складу</h3>
            <button class="icon-btn" data-action="close-modal">${icon('x', 20)}</button>
          </div>
          <form data-action="admin-stock-op-submit">
            <div class="field">
              <label>Товар</label>
              <select class="select" name="productId">
                ${state.products.map((p) => `<option value="${p.id}">${p.name} (остаток: ${p.stock} ${p.unit})</option>`).join('')}
              </select>
            </div>
            <div class="grid-2">
              <div class="field">
                <label>Тип операции</label>
                <select class="select" name="type">
                  <option value="receive">Приёмка (+)</option>
                  <option value="stocktake">Инвентаризация (новый остаток)</option>
                  <option value="writeoff">Списание (−)</option>
                  <option value="return">Возврат (+)</option>
                </select>
              </div>
              <div class="field"><label>Количество</label><input class="input" name="qty" type="number" step="0.1" required value="10" /></div>
            </div>
            <div class="field"><label>Причина / Партия</label><input class="input" name="reason" placeholder="Поставка от поставщика" /></div>
            <button class="btn btn-primary btn-block" type="submit">Провести операцию</button>
          </form>
        </div>
      </div>
    `;
  }
}

function render() {
  const state = getState();
  const root = document.getElementById('app');
  if (!root) return;

  // Preserve active search input focus/cursor
  const activeEl = document.activeElement;
  const preserveSearch = activeEl && activeEl.id === 'smart-search-input';
  const cursorPos = preserveSearch ? activeEl.selectionStart : null;

  if (ui.route === 'staff') {
    root.innerHTML = renderStaffLoginView(state);
  } else if (ui.route === 'admin') {
    if (!state.staffSession || !['admin', 'owner'].includes(state.staffSession.role)) {
      window.location.hash = '#/';
      ui.route = 'customer';
      root.innerHTML = renderCustomerView(state, ui);
    } else {
      root.innerHTML = renderAdminView(state, ui);
    }
  } else if (ui.route === 'picker') {
    if (!state.staffSession || !['picker', 'admin', 'owner'].includes(state.staffSession.role)) {
      window.location.hash = '#/';
      ui.route = 'customer';
      root.innerHTML = renderCustomerView(state, ui);
    } else {
      root.innerHTML = renderPickerView(state, ui);
    }
  } else if (ui.route === 'courier') {
    if (!state.staffSession || !['courier', 'admin', 'owner'].includes(state.staffSession.role)) {
      window.location.hash = '#/';
      ui.route = 'customer';
      root.innerHTML = renderCustomerView(state, ui);
    } else {
      root.innerHTML = renderCourierView(state, ui);
    }
  } else {
    root.innerHTML = renderCustomerView(state, ui);
  }

  renderModal(state);

  if (preserveSearch) {
    const el = document.getElementById('smart-search-input');
    if (el) {
      el.focus();
      if (cursorPos !== null) el.setSelectionRange(cursorPos, cursorPos);
    }
  }
}

// =========================================================================
// Global Event Delegation
// =========================================================================
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  const state = getState();

  try {
    if (action === 'go-tab') {
      ui.customerTab = el.dataset.tab;
      if (el.dataset.tab === 'profile') ui.profileSection = 'hub';
      ui.searchOpen = false;
      ui.searchQuery = '';
      window.scrollTo({ top: 0 });
      render();
    } else if (action === 'nav-route') {
      navigate(el.dataset.route);
    } else if (action === 'select-category') {
      ui.selectedCategory = el.dataset.cat;
      ui.selectedSubcategory = '';
      ui.customerTab = 'catalog';
      ui.searchOpen = false;
      ui.searchQuery = '';
      ui.catalogLimit = 24;
      window.scrollTo({ top: 0 });
      render();
    } else if (action === 'select-subcat') {
      ui.selectedSubcategory = el.dataset.sub;
      render();
    } else if (action === 'banner-click') {
      const t = el.dataset.type;
      const target = el.dataset.target;
      ui.customerTab = 'catalog';
      if (t === 'category') { ui.selectedCategory = target; }
      else if (t === 'filter' && target === 'promo') { ui.selectedCategory = 'Акции'; ui.filterOnlyPromo = true; }
      else { ui.selectedCategory = 'Все'; ui.filterOnlyPromo = false; }
      window.scrollTo({ top: 0 });
      render();
    } else if (action === 'filter-promo') {
      ui.customerTab = 'catalog';
      ui.selectedCategory = el.dataset.mode === 'promo' ? 'Акции' : 'Все';
      ui.filterOnlyPromo = el.dataset.mode === 'promo';
      window.scrollTo({ top: 0 });
      render();
    } else if (action === 'toggle-filter-promo') {
      ui.filterOnlyPromo = !ui.filterOnlyPromo; render();
    } else if (action === 'toggle-filter-stock') {
      ui.filterOnlyInStock = !ui.filterOnlyInStock; render();
    } else if (action === 'reset-filters') {
      ui.selectedCategory = 'Все'; ui.selectedSubcategory = ''; ui.filterOnlyPromo = false; ui.filterOnlyInStock = false; ui.filterSupplier = '';
      render();
    } else if (action === 'load-more-catalog') {
      ui.catalogLimit += 24; render();
    } else if (action === 'apply-search') {
      ui.searchQuery = el.dataset.q;
      addSearchHistory(ui.searchQuery);
      render();
    } else if (action === 'clear-search') {
      ui.searchQuery = ''; ui.searchOpen = false; render();
    } else if (action === 'clear-search-history') {
      clearSearchHistory(); render();
    } else if (action === 'open-product') {
      ui.modal = { type: 'product', id: el.dataset.id }; render();
    } else if (action === 'open-address-modal') {
      ui.modal = { type: 'address' }; render();
    } else if (action === 'open-notifications') {
      ui.modal = { type: 'notifications' }; render();
    } else if (action === 'close-modal') {
      ui.modal = null; render();
    } else if (action === 'toggle-fav') {
      const id = el.dataset.id;
      if (ui.favorites.includes(id)) ui.favorites = ui.favorites.filter((x) => x !== id);
      else { ui.favorites.push(id); playFeedback(15); }
      saveJSON('mp5_favorites', ui.favorites);
      render();
    } else if (action === 'cart-add' || action === 'cart-inc') {
      const p = state.products.find((x) => x.id === el.dataset.id);
      if (!p) return;
      const step = p.weighted ? (p.step || 0.5) : 1;
      const cur = Number(ui.cart[p.id] || 0);
      const next = cur === 0 ? (p.minQty || step) : Math.round((cur + step) * 100) / 100;
      const avail = p.availableStock ?? p.stock ?? 999;
      if (next > avail) { toast(`На складе доступно только ${avail} ${p.unit}`, { type: 'warn' }); return; }
      ui.cart[p.id] = next;
      saveJSON('mp5_cart', ui.cart);
      playFeedback(18);
      render();
    } else if (action === 'cart-dec') {
      const p = state.products.find((x) => x.id === el.dataset.id);
      if (!p) return;
      const step = p.weighted ? (p.step || 0.5) : 1;
      const cur = Number(ui.cart[p.id] || 0);
      const next = Math.round((cur - step) * 100) / 100;
      if (next < (p.minQty || step)) {
        ui.lastRemovedItem = { id: p.id, qty: cur, name: p.name };
        delete ui.cart[p.id];
        toast(`«${p.name}» удалён из корзины`, {
          actionLabel: 'Восстановить',
          onAction: () => { ui.cart[p.id] = cur; saveJSON('mp5_cart', ui.cart); render(); }
        });
      } else {
        ui.cart[p.id] = next;
      }
      saveJSON('mp5_cart', ui.cart);
      render();
    } else if (action === 'cart-remove') {
      const p = state.products.find((x) => x.id === el.dataset.id);
      const prevQty = ui.cart[el.dataset.id];
      delete ui.cart[el.dataset.id];
      saveJSON('mp5_cart', ui.cart);
      toast(`«${p?.name || 'Товар'}» удалён`, {
        actionLabel: 'Восстановить',
        onAction: () => { ui.cart[el.dataset.id] = prevQty; saveJSON('mp5_cart', ui.cart); render(); }
      });
      render();
    } else if (action === 'confirm-clear-cart') {
      if (confirm('Очистить всю корзину?')) {
        ui.cart = {}; saveJSON('mp5_cart', ui.cart); render();
      }
    } else if (action === 'apply-promo') {
      const inp = document.getElementById('promo-input');
      ui.promoCodeInput = (inp?.value || '').trim().toUpperCase();
      render();
    } else if (action === 'save-profile') {
      ui.profile.customerName = document.getElementById('prof-name')?.value.trim() || '';
      ui.profile.customerPhone = document.getElementById('prof-phone')?.value.trim() || '';
      ui.profile.address = document.getElementById('prof-address')?.value.trim() || '';
      saveJSON('mp5_profile', ui.profile);
      toast('Профиль сохранён');
      render();
    } else if (action === 'track-order') {
      ui.trackingOrderId = el.dataset.id;
      ui.customerTab = 'tracking';
      window.scrollTo({ top: 0 });
      render();
    } else if (action === 'reorder') {
      const ord = state.orders.find((o) => o.id === el.dataset.id);
      if (ord) {
        for (const i of ord.items || []) ui.cart[i.productId] = i.requestedQty;
        saveJSON('mp5_cart', ui.cart);
        ui.customerTab = 'cart';
        toast('Товары из заказа добавлены в корзину');
        render();
      }
    } else if (action === 'apply-sw-update') {
      if (ui.swWaiting) ui.swWaiting.postMessage({ type: 'SKIP_WAITING' });
      window.location.reload();
    }

    else if (action === 'profile-section') {
      ui.profileSection = el.dataset.section; window.scrollTo({ top: 0 }); render();
    } else if (action === 'go-tab-profile') {
      ui.customerTab = 'profile'; ui.profileSection = el.dataset.section || 'hub'; window.scrollTo({ top: 0 }); render();
    } else if (action === 'use-promo-code') {
      ui.promoCodeInput = el.dataset.code; ui.customerTab = 'cart'; toast(`Промокод ${el.dataset.code} применён в корзине`); window.scrollTo({ top: 0 }); render();
    } else if (action === 'use-saved-address') {
      const a = (ui.profile.savedAddresses || []).find((x) => x.id === el.dataset.id);
      if (a) {
        Object.assign(ui.profile, { address: a.address, apartment: a.apartment || '', entrance: a.entrance || '', floor: a.floor || '' });
        saveJSON('mp5_profile', ui.profile); toast('Адрес выбран'); render();
      }
    } else if (action === 'remove-saved-address') {
      ui.profile.savedAddresses = (ui.profile.savedAddresses || []).filter((x) => x.id !== el.dataset.id);
      saveJSON('mp5_profile', ui.profile); render();
    }

    // ADMIN ACTIONS
    else if (action === 'admin-tab') {
      ui.adminTab = el.dataset.tab; ui.adminSidebarOpen = false; window.scrollTo({ top: 0 }); render();
    } else if (action === 'toggle-admin-sidebar') {
      ui.adminSidebarOpen = !ui.adminSidebarOpen; render();
    } else if (action === 'admin-period') {
      ui.adminPeriod = el.dataset.period; render();
    } else if (action === 'admin-order-view') {
      ui.adminOrderView = el.dataset.mode; render();
    } else if (action === 'admin-order-filter') {
      ui.adminOrderFilter = el.dataset.filter; render();
    } else if (action === 'admin-open-order') {
      ui.modal = { type: 'admin-order', id: el.dataset.id }; render();
    } else if (action === 'admin-new-product') {
      ui.modal = { type: 'admin-product', id: null }; render();
    } else if (action === 'admin-edit-product') {
      ui.modal = { type: 'admin-product', id: el.dataset.id }; render();
    } else if (action === 'admin-delete-product') {
      if (confirm('Удалить товар из каталога?')) {
        await deleteProduct(el.dataset.id);
        toast('Товар удалён');
        render();
      }
    } else if (action === 'admin-toggle-cat') {
      const c = state.categories.find((x) => x.id === el.dataset.id);
      if (c) { saveCategory({ ...c, active: !c.active }); render(); }
    } else if (action === 'admin-new-category') {
      const name = prompt('Название новой категории:');
      if (name && name.trim()) { saveCategory({ name: name.trim() }); toast('Категория создана'); render(); }
    } else if (action === 'admin-toggle-banner') {
      const b = state.banners.find((x) => x.id === el.dataset.id);
      if (b) { saveBanner({ ...b, active: !b.active }); render(); }
    } else if (action === 'admin-stock-op-open') {
      ui.modal = { type: 'stock-op' }; render();
    } else if (action === 'admin-quick-receive') {
      adjustStock(el.dataset.id, { type: 'receive', qty: 10, reason: 'Быстрая приёмка из закупок' });
      toast('Принято +10 на склад');
      render();
    } else if (action === 'export-orders-csv') {
      exportOrdersCsv(state.orders);
      toast('Отчёт CSV выгружен');
    } else if (action === 'staff-logout') {
      await logoutStaff();
      navigate(STAFF_PORTAL_SLUG);
    }

    // PICKER ACTIONS
    else if (action === 'toggle-picker-shift') {
      ui.pickerOnShift = !ui.pickerOnShift; render();
    } else if (action === 'select-picker-order') {
      ui.activePickerOrderId = el.dataset.id; render();
    } else if (action === 'picker-accept-order') {
      await updateOrder(el.dataset.id, { status: 'picking', pickerId: ui.selectedPickerId, actor: 'Сборщик' });
      playFeedback(35); toast('Заказ принят в сборку'); render();
    } else if (action === 'picker-toggle-picked') {
      const ord = state.orders.find((o) => o.id === el.dataset.order);
      const item = ord?.items.find((i) => i.productId === el.dataset.product);
      if (item) {
        await updateOrder(ord.id, { items: [{ productId: item.productId, picked: !item.picked, unavailable: false }], actor: 'Сборщик' });
        playFeedback(20); render();
      }
    } else if (action === 'picker-toggle-unavail') {
      const ord = state.orders.find((o) => o.id === el.dataset.order);
      const item = ord?.items.find((i) => i.productId === el.dataset.product);
      if (item) {
        await updateOrder(ord.id, { items: [{ productId: item.productId, unavailable: !item.unavailable, picked: false }], actor: 'Сборщик' });
        render();
      }
    } else if (action === 'picker-scan-barcode') {
      const code = document.getElementById('picker-barcode-input')?.value.trim();
      if (!code) return;
      const prod = state.products.find((p) => p.barcode === code || p.sku.toLowerCase() === code.toLowerCase());
      if (!prod) { toast('Товар с таким штрихкодом не найден', { type: 'warn' }); return; }
      await updateOrder(el.dataset.order, { items: [{ productId: prod.id, picked: true, unavailable: false }], actor: 'Сборщик (сканер)' });
      playFeedback(30); toast(`Подтверждено: ${prod.name}`); render();
    } else if (action === 'picker-weight-step' || action === 'picker-qty-step') {
      const ord = state.orders.find((o) => o.id === el.dataset.order);
      const item = ord?.items.find((i) => i.productId === el.dataset.product);
      if (item) {
        const cur = Number(item.actualQty ?? item.requestedQty) || 0;
        let next = Math.max(0, Math.round((cur + Number(el.dataset.delta)) * 100) / 100);
        if (action === 'picker-qty-step') next = Math.min(Number(item.requestedQty), Math.round(next));
        await updateOrder(ord.id, { items: [{ productId: item.productId, actualQty: next }], actor: 'Сборщик' });
        playFeedback(12); render();
      }
    } else if (action === 'picker-finish-order') {
      await updateOrder(el.dataset.id, { status: 'ready', actor: 'Сборщик' });
      playFeedback(50); toast('Заказ собран и передан на выдачу!'); render();
    }

    // COURIER ACTIONS
    else if (action === 'courier-pickup') {
      await updateOrder(el.dataset.id, { status: 'delivering', actor: 'Курьер' });
      toast('Заказ в пути к клиенту'); render();
    } else if (action === 'courier-share-geo') {
      if (!navigator.geolocation) { toast('Геолокация не поддерживается устройством', { type: 'warn' }); return; }
      if (ui.geoSharingOrderId === el.dataset.id) {
        if (ui.geoWatchId) navigator.geolocation.clearWatch(ui.geoWatchId);
        ui.geoSharingOrderId = null; ui.geoWatchId = null;
        toast('Передача геолокации остановлена'); render();
      } else {
        ui.geoSharingOrderId = el.dataset.id;
        ui.geoWatchId = navigator.geolocation.watchPosition(
          (pos) => {
            const ord = state.orders.find((o) => o.id === el.dataset.id);
            if (ord) ord.courierGeo = { lat: pos.coords.latitude, lng: pos.coords.longitude, at: new Date().toISOString() };
          },
          () => { toast('Доступ к геолокации отклонён', { type: 'warn' }); ui.geoSharingOrderId = null; render(); },
          { enableHighAccuracy: true }
        );
        toast('Геолокация включена на время активной доставки'); render();
      }
    }
  } catch (err) {
    toast(err.message || 'Ошибка операции', { type: 'error', duration: 4800 });
  }
});

// Input / Change events
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'smart-search-input') {
    ui.searchQuery = t.value;
    ui.searchOpen = true;
    render();
  } else if (t.dataset.action === 'admin-order-search') {
    ui.adminOrderSearch = t.value; render();
  } else if (t.dataset.action === 'admin-prod-search') {
    ui.adminProdSearch = t.value; render();
  }
});

document.addEventListener('focusin', (e) => {
  if (e.target.id === 'smart-search-input' && !ui.searchOpen) {
    ui.searchOpen = true; render();
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  const action = t.dataset.action;
  try {
    if (action === 'change-sort') { ui.sortBy = t.value; render(); }
    else if (action === 'change-supplier') { ui.filterSupplier = t.value; render(); }
    else if (action === 'select-picker') { ui.selectedPickerId = t.value; localStorage.setItem('mp5_picker_id', t.value); ui.activePickerOrderId = null; render(); }
    else if (action === 'select-courier') { ui.selectedCourierId = t.value; localStorage.setItem('mp5_courier_id', t.value); render(); }
    else if (action === 'picker-substitute' && t.value) {
      const st = getState();
      const ord = st.orders.find((o) => o.id === t.dataset.order);
      const orig = ord?.items.find((i) => i.productId === t.dataset.product);
      const sub = st.products.find((p) => p.id === t.value);
      if (orig && sub) {
        const qty = sub.weighted ? (orig.weighted ? orig.requestedQty : (sub.minQty || 0.3)) : Math.max(1, Math.round(orig.requestedQty));
        await updateOrder(ord.id, { addItem: { productId: sub.id, qty, substituteFor: orig.productId }, actor: 'Сборщик (замена)' });
        toast(`Добавлена замена: ${sub.name}`); render();
      }
    }
    else if (action === 'toggle-use-bonuses') { ui.useBonuses = t.checked; render(); }
    else if (action === 'courier-status-select') {
      await updateCourierStatus(t.dataset.id, t.value);
      toast('Статус курьера обновлён'); render();
    } else if (action === 'picker-weight-change') {
      await updateOrder(t.dataset.order, {
        items: [{ productId: t.dataset.product, actualQty: Number(t.value) }],
        actor: 'Сборщик'
      });
      render();
    } else if (action === 'admin-photo-file' && t.files?.[0]) {
      const dataUrl = await compressImageFile(t.files[0]);
      const inp = document.getElementById('admin-prod-image-input');
      if (inp) inp.value = dataUrl;
      toast('Фотография сжата и готова к сохранению');
    }
  } catch (err) {
    toast(err.message || 'Ошибка', { type: 'error' });
  }
});

// Form submissions
document.addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-action]');
  if (!form) return;
  e.preventDefault();
  const fd = new FormData(form);
  const data = Object.fromEntries(fd.entries());
  const action = form.dataset.action;

  try {
    if (action === 'submit-order') {
      if (ui.submittingOrder) return;
      ui.submittingOrder = true; render();
      ui.profile = {
        ...ui.profile,
        customerName: data.customerName,
        customerPhone: data.customerPhone,
        address: data.address,
        apartment: data.apartment || '',
        entrance: data.entrance || '',
        floor: data.floor || '',
        intercom: data.intercom || '',
        comment: data.comment || '',
        leaveAtDoor: fd.has('leaveAtDoor'),
        dontRing: fd.has('dontRing'),
        replacementPolicy: data.replacementPolicy,
        paymentMethod: data.paymentMethod
      };
      saveJSON('mp5_profile', ui.profile);

      const items = Object.entries(ui.cart).map(([productId, qty]) => ({ productId, qty: Number(qty) }));
      const { order } = await createOrder({
        ...ui.profile,
        deliverySlot: data.deliverySlot,
        promoCode: ui.promoCodeInput,
        useBonuses: ui.useBonuses ? (ui.profile.demoWelcomeBonus || 0) : 0,
        customerBonusBalance: ui.profile.demoWelcomeBonus || 0,
        items
      });
      ui.cart = {}; saveJSON('mp5_cart', ui.cart);
      ui.myOrderIds = [order.id, ...ui.myOrderIds.filter((x) => x !== order.id)].slice(0, 30);
      saveJSON('mp5_my_orders', ui.myOrderIds);
      ui.trackingOrderId = order.id;
      ui.customerTab = 'tracking';
      ui.submittingOrder = false;
      toast(`Заказ ${order.id} успешно оформлен!`);
      render();
    } else if (action === 'add-saved-address') {
      ui.profile.savedAddresses = [...(ui.profile.savedAddresses || []), {
        id: `a_${Date.now()}`, label: data.label || 'Адрес', address: data.address,
        apartment: data.apartment || '', entrance: data.entrance || '', floor: data.floor || ''
      }];
      saveJSON('mp5_profile', ui.profile); form.reset(); toast('Адрес сохранён'); render();
    } else if (action === 'save-address-modal') {
      ui.profile.address = data.address;
      ui.profile.apartment = data.apartment || '';
      ui.profile.entrance = data.entrance || '';
      ui.profile.floor = data.floor || '';
      saveJSON('mp5_profile', ui.profile);
      ui.modal = null;
      toast('Адрес доставки сохранён');
      render();
    } else if (action === 'staff-login-submit') {
      const role = data.role;
      const email = String(data.email || '').trim();
      const password = String(data.password || '').trim();
      const hash = await sha256Hex(password);
      if (hash === STAFF_KEY_HASH) {
        await loginStaff({ role, name: email || 'Сотрудник', email });
      } else if (email.includes('@') && password.length >= 6) {
        await loginStaff({ role, email, password, name: email.split('@')[0] });
      } else {
        throw new Error('Неверный ключ доступа или пароль сотрудника');
      }
      if (role === 'picker') navigate('/picker');
      else if (role === 'courier') navigate('/courier');
      else navigate('/admin');
    } else if (action === 'admin-update-order') {
      let nextStatus = data.status;
      const curOrd = getState().orders.find((o) => o.id === form.dataset.id);
      if (data.courierId && nextStatus === 'ready') nextStatus = 'assigned_courier';
      if (data.pickerId && nextStatus === 'new' && curOrd?.status === 'new') nextStatus = 'picking';
      await updateOrder(form.dataset.id, {
        pickerId: data.pickerId || null,
        courierId: data.courierId || null,
        status: nextStatus,
        overrideReason: data.overrideReason || '',
        actor: 'Администратор'
      });
      ui.modal = null;
      toast('Заказ обновлён');
      render();
    } else if (action === 'admin-save-product') {
      await saveProduct({
        ...data,
        id: form.dataset.id || undefined,
        weighted: fd.has('weighted'),
        inStock: fd.has('inStock'),
        hit: fd.has('hit'),
        isNew: fd.has('isNew')
      }, form.dataset.edit === '1');
      ui.modal = null;
      toast('Товар сохранён');
      render();
    } else if (action === 'admin-stock-op-submit') {
      adjustStock(data.productId, { type: data.type, qty: Number(data.qty), reason: data.reason });
      ui.modal = null;
      toast('Складская операция проведена');
      render();
    } else if (action === 'admin-add-picker') {
      await savePicker({ name: data.name, phone: data.phone });
      form.reset(); toast('Сборщик добавлен'); render();
    } else if (action === 'admin-add-courier') {
      await saveCourier({ name: data.name, phone: data.phone, transport: data.transport });
      form.reset(); toast('Курьер добавлен'); render();
    } else if (action === 'admin-add-promo') {
      savePromoCode(data); form.reset(); toast('Промокод сохранён'); render();
    } else if (action === 'admin-add-banner') {
      saveBanner(data); form.reset(); toast('Баннер добавлен'); render();
    } else if (action === 'admin-save-loyalty') {
      await updateStoreSettings({
        loyalty: {
          enabled: fd.has('enabled'),
          cashbackPct: Number(data.cashbackPct || 3),
          maxRedeemPct: Number(data.maxRedeemPct || 30),
          favoriteProductDiscountPct: Number(data.favoriteProductDiscountPct || 10),
          birthdayBonus: Number(data.birthdayBonus || 300)
        }
      });
      toast('Параметры программы лояльности сохранены'); render();
    } else if (action === 'admin-save-settings') {
      await updateStoreSettings({
        name: data.name, phone: data.phone, address: data.address,
        workingHours: data.workingHours,
        freeDeliveryFrom: Number(data.freeDeliveryFrom || 1000),
        deliveryFee: Number(data.deliveryFee || 99),
        serviceFee: Number(data.serviceFee || 0),
        overweightTolerancePct: Number(data.overweightTolerancePct || 15)
      });
      toast('Настройки магазина сохранены'); render();
    } else if (action === 'courier-complete') {
      const ord = getState().orders.find((o) => o.id === form.dataset.id);
      const sett = settlementInfo(ord || {});
      const codeMatch = /Код выдачи:\s*(\d{4})/.exec(ord?.comment || '');
      if (data.deliveryCode && codeMatch && data.deliveryCode.trim() !== codeMatch[1]) {
        throw new Error('Неверный код получения. Попросите клиента назвать код из приложения.');
      }
      await updateOrder(form.dataset.id, sett.prepaid
        ? { status: 'delivered', actor: 'Курьер' }
        : { status: 'delivered', paymentStatus: 'paid', paidMethod: data.paidMethod, actor: 'Курьер' });
      if (ui.geoWatchId) { navigator.geolocation.clearWatch(ui.geoWatchId); ui.geoWatchId = null; ui.geoSharingOrderId = null; }
      toast('Доставка и оплата подтверждены!');
      render();
    }
  } catch (err) {
    ui.submittingOrder = false;
    toast(err.message || 'Ошибка сохранения', { type: 'error', duration: 5000 });
    render();
  }
});

// Register Service Worker with Update Detection
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            ui.swUpdateReady = true;
            ui.swWaiting = nw;
            render();
          }
        });
      });
    }).catch(() => {});
  });
}

// Subscribe & Boot
subscribe((ev) => {
  if (ev.event === 'new_order' && ['admin', 'picker'].includes(ui.route)) {
    playFeedback(60);
    toast(`Поступил новый заказ ${ev.orderId}!`);
  }
  render();
});

render();
initStoreEngine().then(() => render()).catch(() => render());
