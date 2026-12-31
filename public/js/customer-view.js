// Customer Storefront View for «Мира и Папа» V5
import { icon } from './icons.js';
import { smartSearchProducts, POPULAR_QUERIES, getSearchHistory } from './search-engine.js';
import { calculateCartPricing } from './store-engine.js';

export const CUSTOMER_STATUS_META = {
  new: { label: 'Заказ получен', short: 'Получен', step: 1, pct: 14, badge: 'badge-new' },
  confirmed: { label: 'Заказ подтверждён', short: 'Подтверждён', step: 2, pct: 28, badge: 'badge-confirmed' },
  picking: { label: 'Собираем продукты', short: 'Собираем', step: 3, pct: 45, badge: 'badge-picking' },
  ready: { label: 'Заказ собран', short: 'Собран', step: 4, pct: 60, badge: 'badge-ready' },
  assigned_courier: { label: 'Курьер назначен', short: 'Курьер назначен', step: 5, pct: 74, badge: 'badge-assigned_courier' },
  delivering: { label: 'Курьер в пути', short: 'В пути', step: 6, pct: 88, badge: 'badge-delivering' },
  delivered: { label: 'Заказ доставлен', short: 'Доставлен', step: 7, pct: 100, badge: 'badge-delivered' },
  cancelled: { label: 'Заказ отменён', short: 'Отменён', step: 0, pct: 0, badge: 'badge-cancelled' }
};

function esc(s) {
  return String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
function fmtPrice(n) { return `${Math.round(Number(n) || 0).toLocaleString('ru-RU')} ₽`; }
function fmtQty(qty, unit, weighted) {
  if (weighted) {
    const n = Number(qty) || 0;
    return n < 1 ? `${Math.round(n * 1000)} г` : `${Number(n.toFixed(2))} кг`;
  }
  return `${Math.round(Number(qty) || 0)} ${unit || 'шт'}`;
}

// Deterministic crisp QR-like matrix SVG for Loyalty Card & Delivery Code
export function renderQrSvg(codeText, size = 84) {
  const str = String(codeText || 'MP-CLUB');
  let seed = 0;
  for (let i = 0; i < str.length; i++) seed = ((seed << 5) - seed + str.charCodeAt(i)) | 0;
  const n = 11;
  const cell = size / n;
  let rects = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const isFinder = (x < 3 && y < 3) || (x >= n - 3 && y < 3) || (x < 3 && y >= n - 3);
      const bit = isFinder ? 1 : (((seed ^ (x * 31 + y * 17)) >>> ((x + y) % 13)) & 1);
      if (bit) rects += `<rect x="${(x * cell).toFixed(1)}" y="${(y * cell).toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" fill="#17231F" rx="1"/>`;
    }
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-label="QR код ${esc(str)}">${rects}</svg>`;
}

function renderProductCard(p, ui) {
  const inCart = Number(ui.cart[p.id] || 0);
  const isFav = ui.favorites.includes(p.id);
  const discountPct = p.oldPrice && p.oldPrice > p.price
    ? Math.round((1 - p.price / p.oldPrice) * 100)
    : 0;
  const avail = p.inStock && (p.availableStock ?? p.stock ?? 1) > 0;

  return `
    <article class="prod-card ${avail ? '' : 'out-of-stock'}" data-product-id="${esc(p.id)}">
      <div class="prod-media" data-action="open-product" data-id="${esc(p.id)}">
        <img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" decoding="async"
             onerror="this.onerror=null;this.src='./assets/brand/icon-192.png';" />
        <div class="prod-badges">
          ${discountPct > 0 ? `<span class="p-badge p-badge-sale">−${discountPct}%</span>` : ''}
          ${p.hit ? `<span class="p-badge p-badge-hit">Хит</span>` : ''}
          ${p.isNew ? `<span class="p-badge p-badge-new">Новинка</span>` : ''}
          ${discountPct >= 15 ? `<span class="p-badge p-badge-val">Выгодно</span>` : ''}
        </div>
        <button class="fav-btn ${isFav ? 'active' : ''}" data-action="toggle-fav" data-id="${esc(p.id)}" aria-label="В избранное">
          ${icon(isFav ? 'heartFill' : 'heart', 18)}
        </button>
      </div>

      <div class="prod-price-row tabular">
        <span class="prod-price ${discountPct > 0 ? 'sale' : ''}">${fmtPrice(p.price)}</span>
        ${p.oldPrice && p.oldPrice > p.price ? `<span class="prod-old-price">${fmtPrice(p.oldPrice)}</span>` : ''}
      </div>

      <div class="prod-name" data-action="open-product" data-id="${esc(p.id)}">${esc(p.name)}</div>
      <div class="prod-meta">${esc(p.weightLabel || p.unit)} · ${fmtPrice(p.price)}/${esc(p.unit)}</div>

      ${!avail
        ? `<button class="add-btn" disabled>Нет в наличии</button>`
        : inCart > 0
          ? `<div class="qty-stepper tabular">
               <button class="qty-step-btn" data-action="cart-dec" data-id="${esc(p.id)}" aria-label="Уменьшить">${icon('minus', 16)}</button>
               <span class="qty-step-val">${fmtQty(inCart, p.unit, p.weighted)}</span>
               <button class="qty-step-btn" data-action="cart-inc" data-id="${esc(p.id)}" aria-label="Увеличить">${icon('plus', 16)}</button>
             </div>`
          : `<button class="add-btn" data-action="cart-add" data-id="${esc(p.id)}">
               ${icon('plus', 16)} В корзину
             </button>`}
    </article>
  `;
}

function renderShelf(title, items, ui, linkAction = '') {
  if (!items.length) return '';
  return `
    <section class="section-block">
      <div class="section-head">
        <h2 class="section-title">${esc(title)}</h2>
        ${linkAction ? `<button class="section-link" ${linkAction}>Все ${icon('chevronRight', 16)}</button>` : ''}
      </div>
      <div class="h-shelf">
        ${items.slice(0, 10).map((p) => renderProductCard(p, ui)).join('')}
      </div>
    </section>
  `;
}

function getCustomerBonusBalance(state, ui) {
  const phone = (ui.profile.customerPhone || '').trim();
  const base = state.loyaltyLedger
    .filter((l) => !phone || l.customerPhone === phone)
    .reduce((acc, l) => acc + (l.type === 'accrual' ? l.amount : -l.amount), 0);
  return Math.max(0, base + (ui.profile.demoWelcomeBonus || 0));
}

export function renderCustomerView(state, ui) {
  const store = state.store;
  const products = state.products;
  const activeCategories = state.categories.filter((c) => c.active).sort((a, b) => a.sortOrder - b.sortOrder);
  const activeBanners = state.banners.filter((b) => b.active).sort((a, b) => a.sortOrder - b.sortOrder);

  // Cart summary
  const cartItems = Object.entries(ui.cart)
    .map(([pid, qty]) => {
      const p = products.find((x) => x.id === pid);
      return p ? { ...p, qty: Number(qty) } : null;
    })
    .filter(Boolean);
  const cartCount = cartItems.length;

  const promoObj = ui.promoCodeInput
    ? state.promocodes.find((p) => p.active && p.code.toUpperCase() === ui.promoCodeInput.trim().toUpperCase())
    : null;
  const bonusBalance = getCustomerBonusBalance(state, ui);
  const pricing = calculateCartPricing(cartItems, store, {
    promoCode: promoObj,
    useBonuses: ui.useBonuses ? bonusBalance : 0,
    customerBonusBalance: bonusBalance
  });

  // Active customer orders
  const myOrders = state.orders.filter((o) =>
    ui.myOrderIds.includes(o.id) || (ui.profile.customerPhone && o.customerPhone === ui.profile.customerPhone)
  );
  const activeOrder = myOrders.find((o) => !['delivered', 'cancelled'].includes(o.status));

  // Previously bought products
  const prevBoughtIds = new Set();
  myOrders.forEach((o) => (o.items || []).forEach((i) => prevBoughtIds.add(i.productId)));
  const prevBoughtProducts = products.filter((p) => prevBoughtIds.has(p.id));

  let bodyHtml = '';

  if (ui.searchOpen || ui.searchQuery.trim()) {
    const { results, correctedQuery } = smartSearchProducts(products, ui.searchQuery);
    const history = getSearchHistory();
    bodyHtml = `
      <section class="section-block anim-fade">
        ${!ui.searchQuery.trim() ? `
          ${history.length ? `
            <div class="section-head">
              <h2 class="section-title">Недавние запросы</h2>
              <button class="section-link" data-action="clear-search-history">Очистить</button>
            </div>
            <div class="chip-row">
              ${history.map((h) => `<button class="chip" data-action="apply-search" data-q="${esc(h)}">${icon('clock', 14)} ${esc(h)}</button>`).join('')}
            </div>
          ` : ''}
          <div class="section-head" style="margin-top:14px">
            <h2 class="section-title">Популярные запросы</h2>
          </div>
          <div class="chip-row">
            ${POPULAR_QUERIES.map((q) => `<button class="chip" data-action="apply-search" data-q="${esc(q)}">${icon('search', 14)} ${esc(q)}</button>`).join('')}
          </div>
        ` : `
          <div class="section-head">
            <h2 class="section-title">Найдено: ${results.length}</h2>
            <button class="section-link" data-action="clear-search">Сбросить</button>
          </div>
          ${correctedQuery ? `<div class="card" style="margin-bottom:12px;padding:10px 14px;background:var(--green-soft);border-color:var(--green)">Показаны результаты для «<strong>${esc(correctedQuery)}</strong>» (исправлена раскладка)</div>` : ''}
          ${results.length
            ? `<div class="prod-grid">${results.slice(0, ui.catalogLimit).map((p) => renderProductCard(p, ui)).join('')}</div>`
            : `<div class="card" style="text-align:center;padding:28px 18px">
                 <div style="color:var(--text-muted);margin-bottom:10px">${icon('search', 36)}</div>
                 <div style="font-weight:800;font-size:16px;margin-bottom:6px">По запросу «${esc(ui.searchQuery)}» ничего не нашлось</div>
                 <div style="color:var(--text-muted);font-size:13.5px;margin-bottom:14px">Попробуйте популярные товары:</div>
                 <div class="chip-row" style="justify-content:center">
                   ${POPULAR_QUERIES.slice(0, 5).map((q) => `<button class="chip" data-action="apply-search" data-q="${esc(q)}">${esc(q)}</button>`).join('')}
                 </div>
               </div>`}
        `}
      </section>
    `;
  } else if (ui.customerTab === 'home') {
    const hits = products.filter((p) => p.hit && p.inStock);
    const promos = products.filter((p) => p.oldPrice && p.oldPrice > p.price && p.inStock);
    const newArrivals = products.filter((p) => p.isNew && p.inStock);
    const personal = products.filter((p) => p.inStock).slice(0, 6);
    const frequent = products.filter((p) => ['p1', 'p4', 'p7', 'p10', 'p13', 'p17', 'p24'].includes(p.id));
    const recommended = products.filter((p) => p.inStock && !p.hit).slice(0, 8);

    bodyHtml = `
      <!-- 1. Promo Banner Carousel -->
      <section class="section-block" style="margin-top:12px">
        <div class="banner-carousel">
          ${activeBanners.map((b) => `
            <button class="banner-card" style="background:${esc(b.bgGradient)}"
                    data-action="banner-click" data-type="${esc(b.actionType)}" data-target="${esc(b.actionTarget)}">
              <div class="banner-content">
                <span class="banner-badge">${esc(b.badge)}</span>
                <div class="banner-title">${esc(b.title)}</div>
                <div class="banner-sub">${esc(b.subtitle)}</div>
                <span class="banner-cta">${esc(b.cta)} ${icon('chevronRight', 14)}</span>
              </div>
              <img class="banner-img" src="${esc(b.image)}" alt="${esc(b.title)}" loading="eager" />
            </button>
          `).join('')}
        </div>
      </section>

      <!-- 2. Categories Photo Tiles -->
      <section class="section-block">
        <div class="section-head">
          <h2 class="section-title">Категории</h2>
          <button class="section-link" data-action="go-tab" data-tab="catalog">Весь каталог ${icon('chevronRight', 16)}</button>
        </div>
        <div class="cat-grid">
          ${activeCategories.map((c) => `
            <button class="cat-tile" style="background:${esc(c.color)}" data-action="select-category" data-cat="${esc(c.name)}">
              <span class="cat-tile-name">${esc(c.name)}</span>
              <img class="cat-tile-img" src="${esc(c.image)}" alt="${esc(c.name)}" loading="lazy" />
            </button>
          `).join('')}
        </div>
      </section>

      <!-- 3..9 Merchandising Shelves -->
      ${renderShelf('Персональные предложения', personal, ui, 'data-action="go-tab" data-tab="catalog"')}
      ${renderShelf('Хиты продаж', hits, ui, 'data-action="filter-promo" data-mode="hit"')}
      ${renderShelf('Скидки дня', promos, ui, 'data-action="filter-promo" data-mode="promo"')}
      ${renderShelf('Часто покупают', frequent, ui)}
      ${renderShelf('Новинки', newArrivals, ui)}
      ${renderShelf('Рекомендуем попробовать', recommended, ui)}
      ${prevBoughtProducts.length ? renderShelf('Ранее вы покупали', prevBoughtProducts, ui) : ''}
    `;
  } else if (ui.customerTab === 'catalog') {
    let list = [...products];
    if (ui.selectedCategory && ui.selectedCategory !== 'Все') {
      if (ui.selectedCategory === 'Акции') {
        list = list.filter((p) => p.oldPrice && p.oldPrice > p.price);
      } else {
        list = list.filter((p) => p.category === ui.selectedCategory);
      }
    }
    if (ui.selectedSubcategory) {
      list = list.filter((p) => p.subcategory === ui.selectedSubcategory);
    }
    if (ui.filterOnlyPromo) list = list.filter((p) => p.oldPrice && p.oldPrice > p.price);
    if (ui.filterOnlyInStock) list = list.filter((p) => p.inStock && (p.availableStock ?? 1) > 0);
    if (ui.filterSupplier) list = list.filter((p) => p.supplier === ui.filterSupplier);
    if (ui.filterMaxPrice) list = list.filter((p) => p.price <= Number(ui.filterMaxPrice));

    if (ui.sortBy === 'price_asc') list.sort((a, b) => a.price - b.price);
    else if (ui.sortBy === 'price_desc') list.sort((a, b) => b.price - a.price);
    else if (ui.sortBy === 'discount') list.sort((a, b) => ((b.oldPrice || b.price) - b.price) - ((a.oldPrice || a.price) - a.price));
    else list.sort((a, b) => Number(b.hit) - Number(a.hit));

    const currentCatObj = activeCategories.find((c) => c.name === ui.selectedCategory);
    const suppliers = [...new Set(products.map((p) => p.supplier).filter(Boolean))];
    const visible = list.slice(0, ui.catalogLimit);

    bodyHtml = `
      <section class="section-block anim-fade" style="margin-top:12px">
        <div class="chip-row">
          <button class="chip ${ui.selectedCategory === 'Все' ? 'active' : ''}" data-action="select-category" data-cat="Все">Все товары</button>
          ${activeCategories.map((c) => `
            <button class="chip ${ui.selectedCategory === c.name ? 'active' : ''}" data-action="select-category" data-cat="${esc(c.name)}">${esc(c.name)}</button>
          `).join('')}
        </div>

        ${currentCatObj && currentCatObj.subcategories?.length ? `
          <div class="chip-row" style="padding-top:0">
            <button class="chip ${!ui.selectedSubcategory ? 'active' : ''}" data-action="select-subcat" data-sub="">Все в разделе</button>
            ${currentCatObj.subcategories.map((s) => `
              <button class="chip ${ui.selectedSubcategory === s ? 'active' : ''}" data-action="select-subcat" data-sub="${esc(s)}">${esc(s)}</button>
            `).join('')}
          </div>
        ` : ''}

        <!-- Filters & Sort Bar -->
        <div class="chip-row" style="align-items:center">
          <select class="select" style="width:auto;min-height:38px;padding:6px 12px;border-radius:999px;font-size:13px;font-weight:700" data-action="change-sort" aria-label="Сортировка">
            <option value="popular" ${ui.sortBy === 'popular' ? 'selected' : ''}>По популярности</option>
            <option value="price_asc" ${ui.sortBy === 'price_asc' ? 'selected' : ''}>Сначала дешевле</option>
            <option value="price_desc" ${ui.sortBy === 'price_desc' ? 'selected' : ''}>Сначала дороже</option>
            <option value="discount" ${ui.sortBy === 'discount' ? 'selected' : ''}>По скидке</option>
          </select>
          <button class="chip ${ui.filterOnlyPromo ? 'active' : ''}" data-action="toggle-filter-promo">${icon('tag', 14)} Со скидкой</button>
          <button class="chip ${ui.filterOnlyInStock ? 'active' : ''}" data-action="toggle-filter-stock">${icon('check', 14)} В наличии</button>
          ${suppliers.length ? `
            <select class="select" style="width:auto;min-height:38px;padding:6px 12px;border-radius:999px;font-size:13px;font-weight:700" data-action="change-supplier" aria-label="Поставщик">
              <option value="">Все производители</option>
              ${suppliers.map((s) => `<option value="${esc(s)}" ${ui.filterSupplier === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
            </select>
          ` : ''}
        </div>

        <div class="section-head" style="margin-top:8px">
          <h2 class="section-title">${esc(ui.selectedCategory)} <span style="color:var(--text-muted);font-weight:600;font-size:15px">(${list.length})</span></h2>
        </div>

        ${visible.length
          ? `<div class="prod-grid">${visible.map((p) => renderProductCard(p, ui)).join('')}</div>
             ${list.length > visible.length ? `<button class="btn btn-soft btn-block" style="margin-top:14px" data-action="load-more-catalog">Показать ещё (${list.length - visible.length})</button>` : ''}`
          : `<div class="card" style="text-align:center;padding:28px">
               <div style="font-weight:800;margin-bottom:6px">Товары по заданным фильтрам не найдены</div>
               <button class="btn btn-primary btn-sm" data-action="reset-filters">Сбросить фильтры</button>
             </div>`}
      </section>
    `;
  } else if (ui.customerTab === 'favorites') {
    const favProducts = products.filter((p) => ui.favorites.includes(p.id));
    bodyHtml = `
      <section class="section-block anim-fade" style="margin-top:12px">
        <div class="section-head">
          <h2 class="section-title">Избранное (${favProducts.length})</h2>
        </div>
        ${favProducts.length
          ? `<div class="prod-grid">${favProducts.map((p) => renderProductCard(p, ui)).join('')}</div>`
          : `<div class="card" style="text-align:center;padding:34px 18px">
               <div style="color:var(--text-muted);margin-bottom:10px">${icon('heart', 38)}</div>
               <div style="font-weight:800;font-size:16px;margin-bottom:6px">В избранном пока пусто</div>
               <div style="color:var(--text-muted);font-size:13.5px;margin-bottom:16px">Нажимайте на сердечко на карточках товаров, чтобы быстро находить любимые продукты</div>
               <button class="btn btn-primary" data-action="go-tab" data-tab="catalog">Перейти в каталог</button>
             </div>`}
      </section>
    `;
  } else if (ui.customerTab === 'cart') {
    const freePct = Math.min(100, Math.round((pricing.itemsSubtotal / Math.max(1, pricing.freeDeliveryFrom)) * 100));
    const upsells = products.filter((p) => p.inStock && !ui.cart[p.id] && p.hit).slice(0, 6);

    bodyHtml = `
      <section class="section-block anim-fade" style="margin-top:12px">
        <div class="section-head">
          <h2 class="section-title">Корзина ${cartCount ? `(${cartCount})` : ''}</h2>
          ${cartCount ? `<button class="section-link" style="color:var(--danger)" data-action="confirm-clear-cart">${icon('trash', 15)} Очистить</button>` : ''}
        </div>

        ${!cartCount ? `
          <div class="card" style="text-align:center;padding:34px 18px">
            <div style="color:var(--text-muted);margin-bottom:10px">${icon('bag', 40)}</div>
            <div style="font-weight:800;font-size:17px;margin-bottom:6px">Корзина пока пустая</div>
            <div style="color:var(--text-muted);font-size:13.5px;margin-bottom:16px">Соберём свежие продукты и доставим за ${store.etaMinutesMin}–${store.etaMinutesMax} минут</div>
            <button class="btn btn-primary" data-action="go-tab" data-tab="catalog">Выбрать продукты</button>
          </div>
        ` : `
          <!-- Unambiguous Free Delivery Progress Card -->
          <div class="card" style="margin-bottom:12px;background:${pricing.missingForFreeDelivery === 0 ? 'var(--green-soft)' : 'var(--surface)'}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
              <div style="font-size:13.5px;font-weight:800;color:${pricing.missingForFreeDelivery === 0 ? 'var(--green-dark)' : 'var(--text)'}">
                ${pricing.missingForFreeDelivery === 0
                  ? `${icon('checkCircle', 16)} Бесплатная доставка активирована!`
                  : `До бесплатной доставки: ещё ${fmtPrice(pricing.missingForFreeDelivery)}`}
              </div>
              <span class="tabular" style="font-size:12px;font-weight:700;color:var(--text-muted)">${fmtPrice(pricing.itemsSubtotal)} / ${fmtPrice(pricing.freeDeliveryFrom)}</span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${freePct}%"></div></div>
            <div style="font-size:11.5px;color:var(--text-muted);margin-top:6px">
              Порог бесплатной доставки (${fmtPrice(pricing.freeDeliveryFrom)}) рассчитывается строго по сумме товаров без учёта стоимости доставки.
            </div>
          </div>

          <!-- Cart Items -->
          <div class="card" style="padding:8px 14px">
            ${cartItems.map((item) => `
              <div class="cart-row" data-cart-item="${esc(item.id)}" style="display:flex;gap:12px;padding:12px 0;border-bottom:1px solid var(--border);align-items:center">
                <img src="${esc(item.image)}" alt="${esc(item.name)}" style="width:64px;height:64px;border-radius:14px;object-fit:cover;background:var(--bg);flex-shrink:0" />
                <div style="flex:1;min-width:0">
                  <div style="font-size:14px;font-weight:700;line-height:1.25">${esc(item.name)}</div>
                  <div style="font-size:12px;color:var(--text-muted);margin-top:2px">
                    ${fmtPrice(item.price)}/${esc(item.unit)} ${item.weighted ? '· весовой (итог по весам)' : ''}
                  </div>
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px">
                    <div class="qty-stepper tabular" style="width:124px;min-height:34px">
                      <button class="qty-step-btn" style="width:32px;height:32px" data-action="cart-dec" data-id="${esc(item.id)}">${icon('minus', 15)}</button>
                      <span class="qty-step-val" style="font-size:12px">${fmtQty(item.qty, item.unit, item.weighted)}</span>
                      <button class="qty-step-btn" style="width:32px;height:32px" data-action="cart-inc" data-id="${esc(item.id)}">${icon('plus', 15)}</button>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px">
                      <strong class="tabular">${fmtPrice(Math.round(item.price * item.qty))}</strong>
                      <button class="icon-btn" style="width:34px;height:34px;color:var(--text-muted)" data-action="cart-remove" data-id="${esc(item.id)}" aria-label="Удалить">${icon('trash', 16)}</button>
                    </div>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>

          <!-- Promo Code & Bonuses -->
          <div class="card">
            <div style="display:flex;gap:8px">
              <input class="input" id="promo-input" placeholder="Промокод (напр. MIRA100)" value="${esc(ui.promoCodeInput)}" style="text-transform:uppercase" />
              <button class="btn btn-dark btn-sm" data-action="apply-promo">Применить</button>
            </div>
            ${pricing.appliedPromo
              ? `<div style="margin-top:8px;font-size:12.5px;color:var(--green);font-weight:700">${icon('checkCircle', 15)} Промокод ${esc(pricing.appliedPromo.code)} применён: −${fmtPrice(pricing.promoDiscount)}</div>`
              : (ui.promoCodeInput ? `<div style="margin-top:8px;font-size:12px;color:var(--danger)">Промокод не найден или не выполнена минимальная сумма заказа</div>` : '')}

            ${bonusBalance > 0 ? `
              <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;padding-top:12px;border-top:1px solid var(--border);cursor:pointer">
                <div>
                  <div style="font-size:13.5px;font-weight:700">Списать бонусы «Мира и Папа Клуб»</div>
                  <div style="font-size:12px;color:var(--text-muted)">Доступно ${bonusBalance} Б (до ${store.loyalty?.maxRedeemPct || 30}% от товаров)</div>
                </div>
                <input type="checkbox" ${ui.useBonuses ? 'checked' : ''} data-action="toggle-use-bonuses" style="width:20px;height:20px;accent-color:var(--green)" />
              </label>
            ` : ''}
          </div>

          <!-- Detailed Price Breakdown -->
          <div class="card tabular">
            <div style="font-weight:800;font-size:16px;margin-bottom:10px">Расчёт стоимости</div>
            <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:14px">
              <span style="color:var(--text-muted)">Товары (${cartCount})</span>
              <span>${fmtPrice(pricing.itemsSubtotal)}</span>
            </div>
            ${pricing.itemDiscounts > 0 ? `
              <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:14px;color:var(--danger)">
                <span>Скидки по акциям</span>
                <span>−${fmtPrice(pricing.itemDiscounts)}</span>
              </div>` : ''}
            ${pricing.promoDiscount > 0 ? `
              <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:14px;color:var(--green)">
                <span>Промокод ${esc(pricing.appliedPromo?.code)}</span>
                <span>−${fmtPrice(pricing.promoDiscount)}</span>
              </div>` : ''}
            ${pricing.bonusDiscount > 0 ? `
              <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:14px;color:var(--green)">
                <span>Списано бонусов</span>
                <span>−${fmtPrice(pricing.bonusDiscount)}</span>
              </div>` : ''}
            <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:14px">
              <span style="color:var(--text-muted)">Доставка</span>
              <span style="font-weight:700;color:${pricing.deliveryFee === 0 ? 'var(--green)' : 'var(--text)'}">${pricing.deliveryFee === 0 ? 'Бесплатно' : fmtPrice(pricing.deliveryFee)}</span>
            </div>
            ${pricing.serviceFee > 0 ? `
              <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:14px">
                <span style="color:var(--text-muted)">Сервисный сбор</span>
                <span>${fmtPrice(pricing.serviceFee)}</span>
              </div>` : ''}
            <div style="display:flex;justify-content:space-between;padding-top:10px;margin-top:8px;border-top:1px solid var(--border);font-size:18px;font-weight:800">
              <span>Итого к оплате</span>
              <span>${fmtPrice(pricing.finalTotal)}</span>
            </div>
          </div>

          <!-- Checkout Form -->
          <form class="card" id="checkout-form" data-action="submit-order">
            <div style="font-weight:800;font-size:16px;margin-bottom:12px">Оформление доставки</div>
            <div class="grid-2">
              <div class="field"><label>Имя *</label><input class="input" name="customerName" required value="${esc(ui.profile.customerName)}" placeholder="Анна" /></div>
              <div class="field"><label>Телефон *</label><input class="input" name="customerPhone" type="tel" required value="${esc(ui.profile.customerPhone)}" placeholder="+7 999 000-00-00" /></div>
            </div>
            <div class="field"><label>Адрес доставки *</label><input class="input" name="address" required value="${esc(ui.profile.address)}" placeholder="ул. Мира, д. 5" /></div>
            <div class="grid-3">
              <div class="field"><label>Квартира</label><input class="input" name="apartment" value="${esc(ui.profile.apartment)}" placeholder="12" /></div>
              <div class="field"><label>Подъезд</label><input class="input" name="entrance" value="${esc(ui.profile.entrance)}" placeholder="2" /></div>
              <div class="field"><label>Этаж</label><input class="input" name="floor" value="${esc(ui.profile.floor)}" placeholder="5" /></div>
            </div>
            <div class="grid-2">
              <div class="field"><label>Домофон</label><input class="input" name="intercom" value="${esc(ui.profile.intercom || '')}" placeholder="12К" /></div>
              <div class="field">
                <label>Время доставки</label>
                <select class="select" name="deliverySlot">
                  <option value="asap">Как можно скорее (${store.etaMinutesMin}–${store.etaMinutesMax} мин)</option>
                  <option value="Сегодня 14:00–16:00">Сегодня 14:00–16:00</option>
                  <option value="Сегодня 16:00–18:00">Сегодня 16:00–18:00</option>
                  <option value="Сегодня 18:00–20:00">Сегодня 18:00–20:00</option>
                  <option value="Сегодня 20:00–22:00">Сегодня 20:00–22:00</option>
                </select>
              </div>
            </div>
            <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:12px">
              <label style="display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:600;cursor:pointer">
                <input type="checkbox" name="leaveAtDoor" ${ui.profile.leaveAtDoor ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--green)" /> Оставить у двери
              </label>
              <label style="display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:600;cursor:pointer">
                <input type="checkbox" name="dontRing" ${ui.profile.dontRing ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--green)" /> Не звонить в дверь
              </label>
            </div>
            <div class="field">
              <label>Если товара нет в наличии</label>
              <select class="select" name="replacementPolicy">
                <option value="call" ${ui.profile.replacementPolicy === 'call' ? 'selected' : ''}>Позвонить и согласовать замену</option>
                <option value="replace" ${ui.profile.replacementPolicy === 'replace' ? 'selected' : ''}>Заменить аналогичным товаром</option>
                <option value="remove" ${ui.profile.replacementPolicy === 'remove' ? 'selected' : ''}>Убрать отсутствующий товар</option>
              </select>
            </div>
            <div class="field">
              <label>Способ оплаты</label>
              <select class="select" name="paymentMethod">
                <option value="card_courier" ${ui.profile.paymentMethod === 'card_courier' ? 'selected' : ''}>Картой курьеру при получении</option>
                <option value="cash" ${ui.profile.paymentMethod === 'cash' ? 'selected' : ''}>Наличными курьеру</option>
                <option value="transfer" ${ui.profile.paymentMethod === 'transfer' ? 'selected' : ''}>СБП при получении</option>
              </select>
              <div style="font-size:11.5px;color:var(--text-muted);margin-top:4px">
                Онлайн-эквайринг подключается после активации банковских реквизитов магазина.
              </div>
            </div>
            <div class="field"><label>Комментарий сборщику или курьеру</label><textarea class="textarea" name="comment" placeholder="Например: помидоры помягче, бананы чуть зелёные">${esc(ui.profile.comment)}</textarea></div>

            <button class="btn btn-primary btn-block" type="submit" ${ui.submittingOrder || !state.online ? 'disabled' : ''}>
              ${!state.online ? 'Нет интернета — оформление недоступно' : (ui.submittingOrder ? 'Оформляем заказ...' : `Оформить заказ · ${fmtPrice(pricing.finalTotal)}`)}
            </button>
          </form>

          ${renderShelf('Часто добавляют к заказу', upsells, ui)}
        `}
      </section>
    `;
  } else if (ui.customerTab === 'profile') {
    const loyCfg = store.loyalty || {};
    const cardNumber = `MP-${(ui.profile.customerPhone || '0000').replace(/\D/g, '').slice(-4) || '7742'}`;

    bodyHtml = `
      <section class="section-block anim-fade" style="margin-top:12px">
        <!-- Virtual Loyalty Card «Мира и Папа Клуб» -->
        <div class="loyalty-card">
          <div class="loyalty-card-top">
            <div>
              <div style="font-size:12px;font-weight:700;opacity:0.85">Мира и Папа Клуб</div>
              <div class="loyalty-balance tabular">${bonusBalance} Б</div>
              <div style="font-size:12px;opacity:0.9">1 бонус = ${loyCfg.bonusRateRub || 1} ₽ · Кешбэк ${loyCfg.cashbackPct || 3}% · Списание до ${loyCfg.maxRedeemPct || 30}%</div>
              ${!loyCfg.enabled ? `<div style="margin-top:6px;display:inline-block;background:rgba(255,255,255,0.2);padding:3px 8px;border-radius:8px;font-size:11px;font-weight:700">Тестовый режим программы лояльности</div>` : ''}
            </div>
            <div class="loyalty-qr-box">
              ${renderQrSvg(cardNumber, 72)}
              <span style="font-size:10px;font-weight:800">${esc(cardNumber)}</span>
            </div>
          </div>
        </div>

        <!-- Profile Quick Actions -->
        <div class="card" style="margin-top:12px">
          <div style="font-weight:800;font-size:16px;margin-bottom:10px">Профиль покупателя</div>
          <div class="grid-2">
            <div class="field"><label>Ваше имя</label><input class="input" id="prof-name" value="${esc(ui.profile.customerName)}" placeholder="Анна" /></div>
            <div class="field"><label>Телефон</label><input class="input" id="prof-phone" value="${esc(ui.profile.customerPhone)}" placeholder="+7 999 000-00-00" /></div>
          </div>
          <div class="field"><label>Основной адрес доставки</label><input class="input" id="prof-address" value="${esc(ui.profile.address)}" placeholder="ул. Мира, д. 5" /></div>
          <button class="btn btn-primary btn-sm" data-action="save-profile">${icon('check', 16)} Сохранить профиль</button>
        </div>

        <!-- Active & Past Orders -->
        <div class="card">
          <div class="section-head" style="margin-bottom:10px">
            <div style="font-weight:800;font-size:16px">Мои заказы (${myOrders.length})</div>
          </div>
          ${!myOrders.length
            ? `<div style="color:var(--text-muted);font-size:13.5px">У вас пока нет оформленных заказов.</div>`
            : myOrders.map((o) => {
                const st = CUSTOMER_STATUS_META[o.status] || CUSTOMER_STATUS_META.new;
                return `
                  <div style="padding:12px 0;border-bottom:1px solid var(--border)">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                      <strong>${esc(o.id)}</strong>
                      <span class="badge ${st.badge}">${esc(st.label)}</span>
                    </div>
                    <div style="font-size:12.5px;color:var(--text-muted);margin:4px 0 8px">
                      ${new Date(o.createdAt).toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${(o.items || []).length} поз. · <strong>${fmtPrice(o.finalTotal)}</strong>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                      <button class="btn btn-soft btn-sm" data-action="track-order" data-id="${esc(o.id)}">Отследить</button>
                      <button class="btn btn-primary btn-sm" data-action="reorder" data-id="${esc(o.id)}">${icon('refresh', 14)} Повторить</button>
                    </div>
                  </div>
                `;
              }).join('')}
        </div>

        <!-- Support & Legal -->
        <div class="card" style="font-size:13px;color:var(--text-muted)">
          <div style="font-weight:800;color:var(--text);margin-bottom:6px">Магазин «${esc(store.name)}»</div>
          <div>${esc(store.address)} · ${esc(store.workingHours)}</div>
          <div style="margin-top:4px">Телефон поддержки: <a href="tel:${esc(store.phone)}" style="color:var(--green);font-weight:700">${esc(store.phone)}</a></div>
        </div>
      </section>
    `;
  } else if (ui.customerTab === 'tracking') {
    const order = state.orders.find((o) => o.id === ui.trackingOrderId) || activeOrder || myOrders[0];
    if (!order) {
      bodyHtml = `<div class="card" style="margin-top:16px;text-align:center">Заказ не найден. <button class="btn btn-primary btn-sm" data-action="go-tab" data-tab="home">На главную</button></div>`;
    } else {
      const st = CUSTOMER_STATUS_META[order.status] || CUSTOMER_STATUS_META.new;
      const pickedCount = (order.items || []).filter((i) => i.picked || i.unavailable).length;
      const totalCount = (order.items || []).length;
      const steps = [
        { key: 'new', title: 'Заказ получен' },
        { key: 'confirmed', title: 'Заказ подтверждён' },
        { key: 'picking', title: `Собираем продукты (${pickedCount} из ${totalCount})` },
        { key: 'ready', title: 'Заказ собран и проверен' },
        { key: 'assigned_courier', title: 'Курьер назначен' },
        { key: 'delivering', title: 'Курьер в пути к вам' },
        { key: 'delivered', title: 'Заказ доставлен' }
      ];
      bodyHtml = `
        <section class="section-block anim-fade" style="margin-top:12px">
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <div>
                <div style="font-size:12px;color:var(--text-muted);font-weight:700">Отслеживание заказа</div>
                <h2 style="margin:2px 0 0;font-size:20px;font-weight:800">${esc(order.id)}</h2>
              </div>
              <span class="badge ${st.badge}">${esc(st.label)}</span>
            </div>

            <div class="progress-track" style="margin:14px 0 6px"><div class="progress-fill" style="width:${st.pct}%"></div></div>
            <div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--text-muted)">
              <span>Ожидаемое время: ${store.etaMinutesMin}–${store.etaMinutesMax} мин</span>
              <strong class="tabular" style="color:var(--text)">Итого: ${fmtPrice(order.finalTotal)}</strong>
            </div>

            <div class="timeline">
              ${steps.map((s, idx) => {
                const stepNum = idx + 1;
                const cls = order.status === 'cancelled' ? '' : (st.step > stepNum ? 'done' : (st.step === stepNum ? 'current' : ''));
                return `<div class="tl-step ${cls}"><span class="tl-dot">${cls === 'done' ? icon('check', 13) : stepNum}</span><span>${esc(s.title)}</span></div>`;
              }).join('')}
            </div>

            ${order.courierName ? `
              <div style="padding:12px;border-radius:14px;background:var(--bg);display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:10px">
                <div>
                  <div style="font-size:11.5px;color:var(--text-muted);font-weight:700">Ваш курьер</div>
                  <div style="font-weight:800">${esc(order.courierName)}</div>
                </div>
                ${order.courierPhone ? `<a class="btn btn-primary btn-sm" href="tel:${esc(order.courierPhone)}">${icon('phone', 15)} Позвонить</a>` : ''}
              </div>
            ` : ''}

            ${order.courierGeo && order.status === 'delivering' ? `
              <div style="margin-top:10px;padding:12px;border-radius:14px;background:var(--green-soft);font-size:13px">
                <strong>Геолокация курьера активна:</strong>
                <a href="https://yandex.ru/maps/?pt=${order.courierGeo.lng},${order.courierGeo.lat}&z=16" target="_blank" rel="noopener" style="color:var(--green);font-weight:800;text-decoration:underline;margin-left:6px">Открыть на Яндекс Картах</a>
              </div>
            ` : ''}

            <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
              <div style="font-weight:800;margin-bottom:8px">Состав заказа</div>
              ${(order.items || []).map((i) => `
                <div style="display:flex;justify-content:space-between;font-size:13.5px;padding:4px 0;${i.unavailable ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">
                  <span>${esc(i.name)} (${fmtQty(i.actualQty ?? i.requestedQty, i.unit, i.weighted)})</span>
                  <strong class="tabular">${i.unavailable ? 'Нет' : fmtPrice(i.lineTotal)}</strong>
                </div>
              `).join('')}
            </div>

            <div style="margin-top:14px;display:flex;gap:8px">
              <button class="btn btn-soft btn-sm" data-action="go-tab" data-tab="profile">Все заказы</button>
              <button class="btn btn-primary btn-sm" data-action="go-tab" data-tab="home">В магазин</button>
            </div>
          </div>
        </section>
      `;
    }
  }

  return `
    <div class="shop-shell ${activeOrder ? 'has-active-order' : ''}">
      ${!state.online ? `<div class="top-alert-bar offline">${icon('wifiOff', 15)} Нет подключения к интернету — доступен просмотр каталога, оформление заказов временно недоступно</div>` : ''}
      ${state.mode === 'sandbox' ? `<div class="top-alert-bar sandbox">${icon('shield', 15)} Изолированная тестовая среда (прод-данные не затрагиваются)</div>` : ''}
      ${ui.swUpdateReady ? `<div class="top-alert-bar update">Доступна новая версия приложения <button class="top-alert-btn" data-action="apply-sw-update">Обновить</button></div>` : ''}

      <header class="shop-header">
        <div class="container">
          <div class="header-top">
            <button class="brand-compact" data-action="go-tab" data-tab="home" aria-label="Мира и Папа на главную">
              <img src="./assets/brand/icon-192.png" alt="Мира и Папа" width="38" height="38" />
              <div class="brand-compact-text">
                <div class="brand-compact-name">Мира и Папа</div>
                <div class="brand-compact-slogan">С заботой о вашей семье</div>
              </div>
            </button>

            <button class="address-pill" data-action="open-address-modal">
              <span class="address-pill-icon">${icon('pin', 18)}</span>
              <span class="address-pill-body">
                <span class="address-pill-label" style="display:block">${esc(ui.profile.address || 'Укажите адрес доставки')}</span>
                <span class="address-pill-eta">${icon('clock', 12)} ${store.etaMinutesMin}–${store.etaMinutesMax} мин · от ${fmtPrice(store.freeDeliveryFrom)} бесплатно</span>
              </span>
              ${icon('chevronDown', 16)}
            </button>

            <button class="icon-btn" data-action="open-notifications" aria-label="Уведомления">
              ${icon('bell', 20)}
              ${activeOrder ? '<span class="dot-badge"></span>' : ''}
            </button>
            <button class="icon-btn" data-action="go-tab" data-tab="profile" aria-label="Профиль">
              ${icon('user', 20)}
            </button>
          </div>

          <div class="search-row">
            <div class="search-box">
              <span style="color:var(--text-muted)">${icon('search', 18)}</span>
              <input id="smart-search-input" type="search" placeholder="Найти молоко, помидоры, хлеб..."
                     value="${esc(ui.searchQuery)}" autocomplete="off" />
              ${ui.searchQuery ? `<button data-action="clear-search" aria-label="Очистить поиск" style="color:var(--text-muted)">${icon('x', 18)}</button>` : ''}
            </div>
          </div>
        </div>
      </header>

      <main class="container">
        ${bodyHtml}
      </main>

      ${activeOrder && ui.customerTab !== 'tracking' ? `
        <div class="active-order-bar" data-action="track-order" data-id="${esc(activeOrder.id)}">
          <div>
            <div class="active-order-bar-title">Заказ ${esc(activeOrder.id)} · ${esc((CUSTOMER_STATUS_META[activeOrder.status] || CUSTOMER_STATUS_META.new).label)}</div>
            <div class="active-order-bar-sub">Ожидаемое время: ${store.etaMinutesMin}–${store.etaMinutesMax} мин · ${fmtPrice(activeOrder.finalTotal)}</div>
          </div>
          ${icon('chevronRight', 20)}
        </div>
      ` : ''}

      <nav class="bottom-nav" aria-label="Основная навигация">
        <div class="bottom-nav-inner">
          <button class="nav-item ${ui.customerTab === 'home' && !ui.searchOpen ? 'active' : ''}" data-action="go-tab" data-tab="home">
            ${icon('home', 22)}<span>Главная</span>
          </button>
          <button class="nav-item ${ui.customerTab === 'catalog' ? 'active' : ''}" data-action="go-tab" data-tab="catalog">
            ${icon('grid', 22)}<span>Каталог</span>
          </button>
          <button class="nav-item ${ui.customerTab === 'favorites' ? 'active' : ''}" data-action="go-tab" data-tab="favorites">
            ${icon('heart', 22)}<span>Избранное</span>
            ${ui.favorites.length ? `<span class="nav-badge" style="background:var(--green)">${ui.favorites.length}</span>` : ''}
          </button>
          <button class="nav-item ${ui.customerTab === 'cart' ? 'active' : ''}" data-action="go-tab" data-tab="cart">
            ${icon('bag', 22)}<span>Корзина</span>
            ${cartCount ? `<span class="nav-badge">${cartCount}</span>` : ''}
          </button>
          <button class="nav-item ${ui.customerTab === 'profile' ? 'active' : ''}" data-action="go-tab" data-tab="profile">
            ${icon('user', 22)}<span>Профиль</span>
          </button>
        </div>
      </nav>
    </div>
  `;
}

export function renderProductDetailModal(product, state, ui) {
  if (!product) return '';
  const inCart = Number(ui.cart[product.id] || 0);
  const similar = state.products.filter((p) => p.category === product.category && p.id !== product.id).slice(0, 4);
  const store = state.store;

  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-sheet" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3 class="modal-title">${esc(product.name)}</h3>
          <button class="icon-btn" data-action="close-modal" aria-label="Закрыть">${icon('x', 20)}</button>
        </div>
        <img src="${esc(product.image)}" alt="${esc(product.name)}" style="width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:18px;background:var(--bg);margin-bottom:14px" />
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:10px">
          <div class="tabular">
            <span style="font-size:24px;font-weight:800;color:${product.oldPrice ? 'var(--danger)' : 'var(--text)'}">${fmtPrice(product.price)}</span>
            ${product.oldPrice ? `<span class="prod-old-price" style="font-size:15px;margin-left:6px">${fmtPrice(product.oldPrice)}</span>` : ''}
            <span style="font-size:13px;color:var(--text-muted);margin-left:4px">/ ${esc(product.unit)}</span>
          </div>
          <span class="badge badge-delivered">${product.inStock ? 'В наличии' : 'Нет в наличии'}</span>
        </div>

        ${product.weighted ? `
          <div class="card" style="background:var(--green-soft);border-color:var(--green);padding:10px 12px;margin-bottom:12px;font-size:12.5px">
            <strong>Весовой товар:</strong> шаг выбора ${fmtQty(product.step, product.unit, true)}. После взвешивания сборщиком итоговая сумма пересчитывается по фактическому весу (допустимое отклонение ±${store.overweightTolerancePct || 15}%).
          </div>
        ` : ''}

        <p style="margin:0 0 14px;font-size:14px;color:var(--text)">${esc(product.description || 'Свежий продукт из магазина «Мира и Папа».')}</p>

        <div class="card" style="background:var(--bg);padding:12px;font-size:13px;margin-bottom:14px">
          <div style="font-weight:800;margin-bottom:6px">Характеристики</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            <div><span style="color:var(--text-muted)">Категория:</span> ${esc(product.category)}</div>
            <div><span style="color:var(--text-muted)">Фасовка:</span> ${esc(product.weightLabel || product.unit)}</div>
            <div><span style="color:var(--text-muted)">Артикул:</span> ${esc(product.sku || '—')}</div>
            <div><span style="color:var(--text-muted)">Поставщик:</span> ${esc(product.supplier || 'Уточняется')}</div>
            ${product.composition ? `<div style="grid-column:1/-1"><span style="color:var(--text-muted)">Состав:</span> ${esc(product.composition)}</div>` : ''}
            ${product.kbju ? `<div style="grid-column:1/-1"><span style="color:var(--text-muted)">КБЖУ:</span> ${esc(product.kbju)}</div>` : ''}
            ${product.storage ? `<div style="grid-column:1/-1"><span style="color:var(--text-muted)">Хранение:</span> ${esc(product.storage)}</div>` : ''}
          </div>
        </div>

        ${inCart > 0
          ? `<div class="qty-stepper tabular" style="min-height:48px">
               <button class="qty-step-btn" data-action="cart-dec" data-id="${esc(product.id)}">${icon('minus', 18)}</button>
               <span class="qty-step-val" style="font-size:15px">${fmtQty(inCart, product.unit, product.weighted)} · ${fmtPrice(Math.round(product.price * inCart))}</span>
               <button class="qty-step-btn" data-action="cart-inc" data-id="${esc(product.id)}">${icon('plus', 18)}</button>
             </div>`
          : `<button class="btn btn-primary btn-block" data-action="cart-add" data-id="${esc(product.id)}" ${product.inStock ? '' : 'disabled'}>
               ${icon('bag', 18)} Добавить в корзину · ${fmtPrice(Math.round(product.price * (product.minQty || 1)))}
             </button>`}

        ${similar.length ? `
          <div style="margin-top:16px">
            <div style="font-weight:800;margin-bottom:8px">Похожие товары</div>
            <div class="h-shelf">${similar.map((s) => renderProductCard(s, ui)).join('')}</div>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}
