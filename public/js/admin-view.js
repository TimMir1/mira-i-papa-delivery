// Full 17-Section Commercial Admin CRM for «Мира и Папа» V5
import { icon } from './icons.js';
import { CUSTOMER_STATUS_META } from './customer-view.js';

function esc(s) {
  return String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
function fmtPrice(n) { return `${Math.round(Number(n) || 0).toLocaleString('ru-RU')} ₽`; }
function fmtTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function minutesSince(iso) {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

const NAV_GROUPS = [
  {
    label: 'Операции',
    items: [
      { id: 'overview', label: 'Обзор', ico: 'chart' },
      { id: 'orders', label: 'Заказы', ico: 'bag' },
      { id: 'products', label: 'Каталог', ico: 'package' },
      { id: 'categories', label: 'Категории', ico: 'grid' },
      { id: 'warehouse', label: 'Склад', ico: 'warehouse' },
      { id: 'procurement', label: 'Закупки', ico: 'truck' }
    ]
  },
  {
    label: 'Люди',
    items: [
      { id: 'customers', label: 'Клиенты', ico: 'users' },
      { id: 'pickers', label: 'Сборщики', ico: 'checkCircle' },
      { id: 'couriers', label: 'Курьеры', ico: 'nav' }
    ]
  },
  {
    label: 'Маркетинг',
    items: [
      { id: 'promos', label: 'Акции', ico: 'tag' },
      { id: 'promocodes', label: 'Промокоды', ico: 'gift' },
      { id: 'loyalty', label: 'Бонусы', ico: 'star' },
      { id: 'banners', label: 'Баннеры', ico: 'sparkles' }
    ]
  },
  {
    label: 'Управление',
    items: [
      { id: 'analytics', label: 'Аналитика', ico: 'chart' },
      { id: 'finance', label: 'Финансы', ico: 'wallet' },
      { id: 'settings', label: 'Настройки', ico: 'settings' },
      { id: 'audit', label: 'Журнал действий', ico: 'fileText' }
    ]
  }
];

function filterOrdersByPeriod(orders, period) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return orders.filter((o) => {
    const t = new Date(o.createdAt || 0).getTime();
    if (period === 'today') return t >= startOfToday;
    if (period === 'yesterday') return t >= startOfToday - 86400000 && t < startOfToday;
    if (period === 'week') return t >= now.getTime() - 7 * 86400000;
    if (period === 'month') return t >= now.getTime() - 30 * 86400000;
    if (period === 'year') return t >= now.getTime() - 365 * 86400000;
    return true;
  });
}

function computeKPIs(state, period) {
  const allOrders = state.orders || [];
  const periodOrders = filterOrdersByPeriod(allOrders, period);
  const validOrders = periodOrders.filter((o) => o.status !== 'cancelled');
  const revenue = validOrders.reduce((s, o) => s + (o.finalTotal || 0), 0);
  const avgCheck = validOrders.length ? Math.round(revenue / validOrders.length) : 0;

  let cogs = 0;
  let discounts = 0;
  for (const o of validOrders) {
    discounts += (o.promoDiscount || 0) + (o.bonusUsed || 0);
    for (const item of o.items || []) {
      if (item.unavailable) continue;
      const p = state.products.find((x) => x.id === item.productId);
      const unitCost = p?.costPrice ?? Math.round((item.price || 0) * 0.68);
      cogs += Math.round(unitCost * (item.actualQty ?? item.requestedQty ?? 1));
    }
  }
  const grossProfit = Math.max(0, revenue - cogs);
  const activeOrders = allOrders.filter((o) => !['delivered', 'cancelled'].includes(o.status));
  const overdueOrders = activeOrders.filter((o) => minutesSince(o.createdAt) > 45);
  const freeCouriers = state.couriers.filter((c) => c.status === 'available').length;
  const staffOnShift = state.pickers.filter((p) => p.active).length + state.couriers.filter((c) => c.status !== 'offline').length;
  const lowStock = state.products.filter((p) => (p.availableStock ?? p.stock ?? 0) <= (p.minStock ?? 5));
  const soonExpiring = state.products.filter((p) => {
    if (!p.expiryDate) return false;
    const days = (new Date(p.expiryDate).getTime() - Date.now()) / 86400000;
    return days <= (state.store.autoMarkdownDays || 3);
  });

  return {
    revenue, ordersCount: validOrders.length, avgCheck, cogs, grossProfit, discounts,
    activeOrders, overdueOrders, freeCouriers, staffOnShift, lowStock, soonExpiring, periodOrders
  };
}

function renderSvgBarChart(orders) {
  const buckets = new Map();
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    const day = (o.createdAt || '').slice(0, 10) || 'Сегодня';
    buckets.set(day, (buckets.get(day) || 0) + (o.finalTotal || 0));
  }
  const entries = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-7);
  if (!entries.length) {
    return `<div style="padding:28px;text-align:center;color:var(--text-muted);font-size:13.5px">Нет данных за выбранный период для построения графика</div>`;
  }
  const maxVal = Math.max(...entries.map((e) => e[1]), 100);
  const w = 520, h = 160, barW = Math.min(48, Math.floor((w - 40) / entries.length) - 12);
  return `
    <svg viewBox="0 0 ${w} ${h + 28}" style="width:100%;height:auto;display:block">
      ${entries.map(([day, val], i) => {
        const bh = Math.max(8, Math.round((val / maxVal) * (h - 26)));
        const x = 24 + i * ((w - 48) / entries.length);
        const y = h - bh;
        return `
          <g>
            <rect x="${x.toFixed(1)}" y="${y}" width="${barW}" height="${bh}" rx="8" fill="#00875A"/>
            <text x="${(x + barW / 2).toFixed(1)}" y="${y - 6}" text-anchor="middle" font-size="11" font-weight="700" fill="#17231F">${Math.round(val)}₽</text>
            <text x="${(x + barW / 2).toFixed(1)}" y="${h + 18}" text-anchor="middle" font-size="10.5" fill="#74817C">${esc(day.slice(5))}</text>
          </g>
        `;
      }).join('')}
    </svg>
  `;
}

export function renderAdminView(state, ui) {
  const tab = ui.adminTab || 'overview';
  const kpi = computeKPIs(state, ui.adminPeriod || 'all');
  const activeCount = kpi.activeOrders.length;

  let content = '';

  if (tab === 'overview') {
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
        <h2 style="margin:0;font-size:22px;font-weight:800">Обзор магазина</h2>
        <div class="chip-row" style="padding:0">
          ${[
            ['today', 'Сегодня'], ['yesterday', 'Вчера'], ['week', 'Неделя'],
            ['month', 'Месяц'], ['year', 'Год'], ['all', 'Всё время']
          ].map(([k, l]) => `<button class="chip ${(ui.adminPeriod || 'all') === k ? 'active' : ''}" data-action="admin-period" data-period="${k}">${l}</button>`).join('')}
        </div>
      </div>

      <div class="kpi-grid tabular">
        <div class="kpi-card"><div class="kpi-label">Выручка</div><div class="kpi-val">${fmtPrice(kpi.revenue)}</div><div class="kpi-sub">Заказов: ${kpi.ordersCount}</div></div>
        <div class="kpi-card"><div class="kpi-label">Средний чек</div><div class="kpi-val">${fmtPrice(kpi.avgCheck)}</div><div class="kpi-sub">Скидки: ${fmtPrice(kpi.discounts)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Валовая прибыль</div><div class="kpi-val" style="color:var(--green)">${fmtPrice(kpi.grossProfit)}</div><div class="kpi-sub">Себестоимость: ${fmtPrice(kpi.cogs)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Активные заказы</div><div class="kpi-val">${kpi.activeOrders.length}</div><div class="kpi-sub" style="color:${kpi.overdueOrders.length ? 'var(--danger)' : 'var(--green)'}">Просрочено (>45м): ${kpi.overdueOrders.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Свободные курьеры</div><div class="kpi-val">${kpi.freeCouriers} / ${state.couriers.length}</div><div class="kpi-sub">На смене всего: ${kpi.staffOnShift}</div></div>
        <div class="kpi-card"><div class="kpi-label">Низкий остаток</div><div class="kpi-val" style="color:${kpi.lowStock.length ? 'var(--orange)' : 'var(--text)'}">${kpi.lowStock.length}</div><div class="kpi-sub">Позиций ниже минимума</div></div>
        <div class="kpi-card"><div class="kpi-label">Истекает срок</div><div class="kpi-val" style="color:${kpi.soonExpiring.length ? 'var(--danger)' : 'var(--text)'}">${kpi.soonExpiring.length}</div><div class="kpi-sub">В ближайшие ${state.store.autoMarkdownDays || 3} дн.</div></div>
        <div class="kpi-card"><div class="kpi-label">Синхронизация</div><div class="kpi-val" style="font-size:16px;color:var(--green)">${state.mode === 'sandbox' ? 'Тест-песочница' : 'Firebase Cloud'}</div><div class="kpi-sub">${state.connected ? 'Онлайн в реальном времени' : 'Локальный кэш'}</div></div>
      </div>

      <div class="card" style="margin-top:14px">
        <div style="font-weight:800;font-size:16px;margin-bottom:8px">Динамика выручки по дням (реальные заказы)</div>
        ${renderSvgBarChart(kpi.periodOrders)}
      </div>
    `;
  } else if (tab === 'orders') {
    let list = [...state.orders];
    if (ui.adminOrderSearch) {
      const q = ui.adminOrderSearch.toLowerCase();
      list = list.filter((o) =>
        (o.id || '').toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.customerPhone || '').toLowerCase().includes(q) ||
        (o.address || '').toLowerCase().includes(q)
      );
    }
    if (ui.adminOrderFilter === 'active') list = list.filter((o) => !['delivered', 'cancelled'].includes(o.status));
    else if (ui.adminOrderFilter !== 'all') list = list.filter((o) => o.status === ui.adminOrderFilter);

    const viewMode = ui.adminOrderView || 'table';
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
        <h2 style="margin:0;font-size:22px;font-weight:800">Управление заказами (${list.length})</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-soft btn-sm ${viewMode === 'table' ? 'active' : ''}" data-action="admin-order-view" data-mode="table">${icon('table', 15)} Таблица</button>
          <button class="btn btn-soft btn-sm ${viewMode === 'kanban' ? 'active' : ''}" data-action="admin-order-view" data-mode="kanban">${icon('kanban', 15)} Канбан</button>
          <button class="btn btn-soft btn-sm" data-action="export-orders-csv">${icon('download', 15)} CSV</button>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <input class="input" style="max-width:280px" placeholder="Поиск по №, имени, телефону, адресу..." value="${esc(ui.adminOrderSearch || '')}" data-action="admin-order-search" />
        <div class="chip-row" style="padding:0">
          ${[
            ['active', 'Активные'], ['all', 'Все'], ['new', 'Новые'], ['picking', 'Сборка'],
            ['ready', 'Собраны'], ['delivering', 'В пути'], ['delivered', 'Доставлены']
          ].map(([k, l]) => `<button class="chip ${(ui.adminOrderFilter || 'active') === k ? 'active' : ''}" data-action="admin-order-filter" data-filter="${k}">${l}</button>`).join('')}
        </div>
      </div>

      ${viewMode === 'kanban' ? `
        <div class="kanban-board">
          ${['new', 'confirmed', 'picking', 'ready', 'assigned_courier', 'delivering', 'delivered'].map((stKey) => {
            const st = CUSTOMER_STATUS_META[stKey];
            const colOrders = list.filter((o) => o.status === stKey);
            return `
              <div class="kanban-col">
                <div class="kanban-col-head"><span>${esc(st.label)}</span><span class="badge ${st.badge}">${colOrders.length}</span></div>
                ${colOrders.map((o) => {
                  const picked = (o.items || []).filter((i) => i.picked || i.unavailable).length;
                  const total = (o.items || []).length;
                  const mins = minutesSince(o.createdAt);
                  const delayed = !['delivered', 'cancelled'].includes(o.status) && mins > 45;
                  return `
                    <div class="card" style="padding:12px;cursor:pointer;${delayed ? 'border-color:var(--danger)' : ''}" data-action="admin-open-order" data-id="${esc(o.id)}">
                      <div style="display:flex;justify-content:space-between;align-items:center">
                        <strong>${esc(o.id)}</strong>
                        <span class="tabular" style="font-weight:800">${fmtPrice(o.finalTotal)}</span>
                      </div>
                      <div style="font-size:12.5px;margin-top:4px">${esc(o.customerName)} · ${esc(o.address)}</div>
                      <div style="font-size:11.5px;color:${delayed ? 'var(--danger)' : 'var(--text-muted)'};margin-top:6px">
                        Собрано: ${picked}/${total} · ${mins} мин назад
                      </div>
                    </div>
                  `;
                }).join('') || `<div style="font-size:12.5px;color:var(--text-muted);padding:8px">Пусто</div>`}
              </div>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table tabular">
            <thead>
              <tr><th>Заказ</th><th>Статус</th><th>Клиент / Адрес</th><th>Сборка</th><th>Персонал</th><th>Сумма</th><th>Действия</th></tr>
            </thead>
            <tbody>
              ${list.map((o) => {
                const st = CUSTOMER_STATUS_META[o.status] || CUSTOMER_STATUS_META.new;
                const picked = (o.items || []).filter((i) => i.picked || i.unavailable).length;
                const total = (o.items || []).length;
                const mins = minutesSince(o.createdAt);
                const delayed = !['delivered', 'cancelled'].includes(o.status) && mins > 45;
                return `
                  <tr>
                    <td>
                      <strong>${esc(o.id)}</strong>
                      <div style="font-size:11.5px;color:${delayed ? 'var(--danger)' : 'var(--text-muted)'}">${fmtTime(o.createdAt)} (${mins}м)</div>
                    </td>
                    <td><span class="badge ${st.badge}">${esc(st.label)}</span></td>
                    <td>
                      <strong>${esc(o.customerName)}</strong> · ${esc(o.customerPhone)}
                      <div style="font-size:12px;color:var(--text-muted)">${esc(o.address)}</div>
                    </td>
                    <td>
                      <strong style="color:${picked === total ? 'var(--green)' : 'var(--orange)'}">${picked} / ${total}</strong>
                    </td>
                    <td style="font-size:12px">
                      Сборщик: ${esc(o.pickerName || '—')}<br/>
                      Курьер: ${esc(o.courierName || '—')}
                    </td>
                    <td><strong>${fmtPrice(o.finalTotal)}</strong><div style="font-size:11.5px;color:var(--text-muted)">${o.paymentStatus === 'paid' ? 'Оплачен' : 'Ожидает оплаты'}</div></td>
                    <td>
                      <button class="btn btn-primary btn-sm" data-action="admin-open-order" data-id="${esc(o.id)}">Открыть</button>
                    </td>
                  </tr>
                `;
              }).join('') || `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:24px">Заказов нет</td></tr>`}
            </tbody>
          </table>
        </div>
      `}
    `;
  } else if (tab === 'products') {
    let prods = [...state.products];
    if (ui.adminProdSearch) {
      const q = ui.adminProdSearch.toLowerCase();
      prods = prods.filter((p) => (p.name || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q));
    }
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
        <h2 style="margin:0;font-size:22px;font-weight:800">Каталог товаров (${prods.length})</h2>
        <button class="btn btn-primary btn-sm" data-action="admin-new-product">${icon('plus', 16)} Добавить товар</button>
      </div>
      <div style="margin-bottom:12px">
        <input class="input" style="max-width:340px" placeholder="Поиск по названию или артикулу..." value="${esc(ui.adminProdSearch || '')}" data-action="admin-prod-search" />
      </div>
      <div class="table-wrap">
        <table class="data-table tabular">
          <thead><tr><th>Товар</th><th>Категория</th><th>Цена / Себест.</th><th>Остаток / Полка</th><th>Статус</th><th></th></tr></thead>
          <tbody>
            ${prods.map((p) => `
              <tr>
                <td>
                  <div style="display:flex;align-items:center;gap:10px">
                    <img src="${esc(p.image)}" alt="" style="width:44px;height:44px;border-radius:10px;object-fit:cover;background:var(--bg)" />
                    <div>
                      <strong>${esc(p.name)}</strong>
                      <div style="font-size:11.5px;color:var(--text-muted)">${esc(p.sku)} · ${esc(p.weightLabel || p.unit)}</div>
                    </div>
                  </div>
                </td>
                <td>${esc(p.category)}</td>
                <td><strong>${fmtPrice(p.price)}</strong>${p.oldPrice ? ` <span style="text-decoration:line-through;color:var(--text-muted);font-size:12px">${fmtPrice(p.oldPrice)}</span>` : ''}<div style="font-size:11.5px;color:var(--text-muted)">Закуп: ${fmtPrice(p.costPrice)}</div></td>
                <td><strong>${p.availableStock ?? p.stock}</strong> ${esc(p.unit)} (резерв ${p.reserved || 0})<div style="font-size:11.5px;color:var(--text-muted)">Полка ${esc(p.shelf)}</div></td>
                <td><span class="badge ${p.inStock ? 'badge-delivered' : 'badge-cancelled'}">${p.inStock ? 'В наличии' : 'Скрыт'}</span></td>
                <td>
                  <div style="display:flex;gap:6px">
                    <button class="btn btn-soft btn-sm" data-action="admin-edit-product" data-id="${esc(p.id)}">${icon('edit', 14)} Ред.</button>
                    <button class="btn btn-soft btn-sm" style="color:var(--danger)" data-action="admin-delete-product" data-id="${esc(p.id)}">${icon('trash', 14)}</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'categories') {
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <h2 style="margin:0;font-size:22px;font-weight:800">Категории (${state.categories.length})</h2>
        <button class="btn btn-primary btn-sm" data-action="admin-new-category">${icon('plus', 16)} Новая категория</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Порядок</th><th>Категория</th><th>Подкатегории</th><th>Статус</th><th></th></tr></thead>
          <tbody>
            ${state.categories.map((c) => `
              <tr>
                <td>#${c.sortOrder}</td>
                <td><div style="display:flex;align-items:center;gap:10px"><img src="${esc(c.image)}" style="width:36px;height:36px;border-radius:8px;object-fit:cover" /><strong>${esc(c.name)}</strong></div></td>
                <td style="font-size:12.5px;color:var(--text-muted)">${esc((c.subcategories || []).join(', ') || '—')}</td>
                <td><span class="badge ${c.active ? 'badge-delivered' : 'badge-cancelled'}">${c.active ? 'Активна' : 'Отключена'}</span></td>
                <td><button class="btn btn-soft btn-sm" data-action="admin-toggle-cat" data-id="${esc(c.id)}">${c.active ? 'Отключить' : 'Включить'}</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'warehouse') {
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
        <h2 style="margin:0;font-size:22px;font-weight:800">Складской учёт</h2>
        <button class="btn btn-primary btn-sm" data-action="admin-stock-op-open">${icon('plus', 16)} Операция по складу</button>
      </div>
      <div class="table-wrap" style="margin-bottom:16px">
        <table class="data-table tabular">
          <thead><tr><th>Артикул / Товар</th><th>Полка</th><th>Остаток</th><th>Резерв</th><th>Доступно</th><th>Мин.</th><th>Срок годности</th></tr></thead>
          <tbody>
            ${state.products.map((p) => {
              const low = (p.availableStock ?? p.stock) <= (p.minStock ?? 5);
              return `
                <tr>
                  <td><strong>${esc(p.name)}</strong><div style="font-size:11.5px;color:var(--text-muted)">${esc(p.sku)} · ШК ${esc(p.barcode || '—')}</div></td>
                  <td>${esc(p.shelf)}</td>
                  <td>${p.stock} ${esc(p.unit)}</td>
                  <td>${p.reserved || 0}</td>
                  <td><strong style="color:${low ? 'var(--danger)' : 'var(--green)'}">${p.availableStock ?? p.stock}</strong></td>
                  <td>${p.minStock ?? 5}</td>
                  <td>${esc(p.expiryDate || '—')}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
      <div class="card">
        <div style="font-weight:800;margin-bottom:8px">История движения товаров (${state.stockMovements.length})</div>
        ${state.stockMovements.slice(0, 20).map((m) => `
          <div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0;border-bottom:1px solid var(--border)">
            <span><strong>${esc(m.productName)}</strong> · ${esc(m.type)} (${esc(m.reason || '—')})</span>
            <span class="tabular" style="font-weight:800;color:${m.qtyDelta >= 0 ? 'var(--green)' : 'var(--danger)'}">${m.qtyDelta >= 0 ? '+' : ''}${m.qtyDelta} · ${fmtTime(m.at)}</span>
          </div>
        `).join('') || `<div style="color:var(--text-muted);font-size:13px">Движений пока нет</div>`}
      </div>
    `;
  } else if (tab === 'procurement') {
    const needRestock = state.products.filter((p) => (p.availableStock ?? p.stock) <= (p.minStock ?? 5) * 1.5);
    content = `
      <h2 style="margin:0 0 12px;font-size:22px;font-weight:800">Закупки и пополнение (${needRestock.length})</h2>
      <div class="table-wrap">
        <table class="data-table tabular">
          <thead><tr><th>Товар</th><th>Поставщик</th><th>Остаток / Мин.</th><th>Закупочная</th><th>Быстрая приёмка</th></tr></thead>
          <tbody>
            ${needRestock.map((p) => `
              <tr>
                <td><strong>${esc(p.name)}</strong></td>
                <td>${esc(p.supplier || 'Не указан')}</td>
                <td>${p.availableStock ?? p.stock} / ${p.minStock ?? 5} ${esc(p.unit)}</td>
                <td>${fmtPrice(p.costPrice)}</td>
                <td><button class="btn btn-primary btn-sm" data-action="admin-quick-receive" data-id="${esc(p.id)}">+10 ${esc(p.unit)}</button></td>
              </tr>
            `).join('') || `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:20px">Все остатки выше минимального порога</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'customers') {
    const byPhone = new Map();
    for (const o of state.orders) {
      const key = o.customerPhone || o.customerName || 'Гость';
      const rec = byPhone.get(key) || { name: o.customerName, phone: o.customerPhone, count: 0, spent: 0, lastAt: o.createdAt };
      rec.count += 1;
      if (o.status !== 'cancelled') rec.spent += (o.finalTotal || 0);
      byPhone.set(key, rec);
    }
    const custs = [...byPhone.values()];
    content = `
      <h2 style="margin:0 0 12px;font-size:22px;font-weight:800">База клиентов (${custs.length})</h2>
      <div class="table-wrap">
        <table class="data-table tabular">
          <thead><tr><th>Клиент</th><th>Телефон</th><th>Заказов</th><th>Сумма покупок</th><th>Последний заказ</th></tr></thead>
          <tbody>
            ${custs.map((c) => `
              <tr><td><strong>${esc(c.name)}</strong></td><td>${esc(c.phone || '—')}</td><td>${c.count}</td><td><strong>${fmtPrice(c.spent)}</strong></td><td>${fmtTime(c.lastAt)}</td></tr>
            `).join('') || `<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--text-muted)">Клиентов пока нет</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'pickers') {
    content = `
      <h2 style="margin:0 0 12px;font-size:22px;font-weight:800">Сборщики (${state.pickers.length})</h2>
      <form class="card" style="margin-bottom:14px" data-action="admin-add-picker">
        <div style="font-weight:800;margin-bottom:10px">Добавить сборщика</div>
        <div class="grid-3">
          <input class="input" name="name" required placeholder="ФИО сборщика" />
          <input class="input" name="phone" required placeholder="+7 999 000-00-00" />
          <button class="btn btn-primary" type="submit">Добавить</button>
        </div>
      </form>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Имя</th><th>Телефон</th><th>Статус</th></tr></thead>
          <tbody>
            ${state.pickers.map((p) => `<tr><td><strong>${esc(p.name)}</strong></td><td>${esc(p.phone)}</td><td><span class="badge ${p.active ? 'badge-delivered' : 'badge-cancelled'}">${p.active ? 'Активен' : 'Не на смене'}</span></td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'couriers') {
    content = `
      <h2 style="margin:0 0 12px;font-size:22px;font-weight:800">Курьеры (${state.couriers.length})</h2>
      <form class="card" style="margin-bottom:14px" data-action="admin-add-courier">
        <div style="font-weight:800;margin-bottom:10px">Добавить курьера</div>
        <div class="grid-3">
          <input class="input" name="name" required placeholder="ФИО курьера" />
          <input class="input" name="phone" required placeholder="+7 999 000-00-00" />
          <select class="select" name="transport"><option>Велосипед</option><option>Авто</option><option>Самокат</option><option>Пеший</option></select>
        </div>
        <button class="btn btn-primary btn-sm" style="margin-top:10px" type="submit">Добавить курьера</button>
      </form>
      <div class="table-wrap">
        <table class="data-table tabular">
          <thead><tr><th>Курьер</th><th>Транспорт</th><th>Статус</th><th>Доставок</th><th>Касса</th></tr></thead>
          <tbody>
            ${state.couriers.map((c) => `
              <tr>
                <td><strong>${esc(c.name)}</strong><div style="font-size:12px;color:var(--text-muted)">${esc(c.phone)}</div></td>
                <td>${esc(c.transport)}</td>
                <td><span class="badge ${c.status === 'available' ? 'badge-delivered' : (c.status === 'busy' ? 'badge-delivering' : 'badge-cancelled')}">${esc(c.status)}</span></td>
                <td>${c.completedCount || 0}</td>
                <td><strong>${fmtPrice(c.totalCollected || 0)}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'promos') {
    const promoProds = state.products.filter((p) => p.oldPrice && p.oldPrice > p.price);
    content = `
      <h2 style="margin:0 0 12px;font-size:22px;font-weight:800">Акции и скидки (${promoProds.length} товаров)</h2>
      <div class="table-wrap">
        <table class="data-table tabular">
          <thead><tr><th>Товар</th><th>Старая цена</th><th>Цена по акции</th><th>Скидка</th></tr></thead>
          <tbody>
            ${promoProds.map((p) => `
              <tr>
                <td><strong>${esc(p.name)}</strong></td>
                <td style="text-decoration:line-through;color:var(--text-muted)">${fmtPrice(p.oldPrice)}</td>
                <td><strong style="color:var(--danger)">${fmtPrice(p.price)}</strong></td>
                <td><span class="p-badge p-badge-sale">−${Math.round((1 - p.price / p.oldPrice) * 100)}%</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'promocodes') {
    content = `
      <h2 style="margin:0 0 12px;font-size:22px;font-weight:800">Промокоды (${state.promocodes.length})</h2>
      <form class="card" style="margin-bottom:14px" data-action="admin-add-promo">
        <div style="font-weight:800;margin-bottom:10px">Создать промокод</div>
        <div class="grid-3">
          <input class="input" name="code" required placeholder="Код (напр. FAMILY150)" />
          <select class="select" name="type"><option value="fixed">Скидка ₽</option><option value="percent">Скидка %</option></select>
          <input class="input" name="value" type="number" required placeholder="Размер скидки" />
        </div>
        <div class="grid-2" style="margin-top:10px">
          <input class="input" name="minOrder" type="number" placeholder="Мин. заказ ₽" value="1000" />
          <input class="input" name="description" placeholder="Описание акции" />
        </div>
        <button class="btn btn-primary btn-sm" style="margin-top:10px" type="submit">Сохранить промокод</button>
      </form>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Код</th><th>Скидка</th><th>Мин. сумма</th><th>Статус</th></tr></thead>
          <tbody>
            ${state.promocodes.map((p) => `<tr><td><strong>${esc(p.code)}</strong></td><td>${p.type === 'percent' ? `${p.value}%` : fmtPrice(p.value)}</td><td>${fmtPrice(p.minOrder)}</td><td><span class="badge ${p.active ? 'badge-delivered' : 'badge-cancelled'}">${p.active ? 'Активен' : 'Выкл'}</span></td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'loyalty') {
    const l = state.store.loyalty || {};
    content = `
      <h2 style="margin:0 0 12px;font-size:22px;font-weight:800">Программа лояльности «Мира и Папа Клуб»</h2>
      <form class="card" data-action="admin-save-loyalty">
        <label style="display:flex;align-items:center;gap:10px;font-weight:800;margin-bottom:14px;cursor:pointer">
          <input type="checkbox" name="enabled" ${l.enabled ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--green)" />
          Активировать начисление реальных бонусов (включается только по решению владельца)
        </label>
        <div class="grid-2">
          <div class="field"><label>Кешбэк (%)</label><input class="input" name="cashbackPct" type="number" value="${l.cashbackPct ?? 3}" /></div>
          <div class="field"><label>Макс. списание от чека (%)</label><input class="input" name="maxRedeemPct" type="number" value="${l.maxRedeemPct ?? 30}" /></div>
          <div class="field"><label>Скидка на любимый продукт (%)</label><input class="input" name="favoriteProductDiscountPct" type="number" value="${l.favoriteProductDiscountPct ?? 10}" /></div>
          <div class="field"><label>Бонус ко дню рождения (Б)</label><input class="input" name="birthdayBonus" type="number" value="${l.birthdayBonus ?? 300}" /></div>
        </div>
        <button class="btn btn-primary" type="submit">Сохранить параметры клуба</button>
      </form>
    `;
  } else if (tab === 'banners') {
    content = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <h2 style="margin:0;font-size:22px;font-weight:800">Рекламные баннеры (${state.banners.length})</h2>
      </div>
      <form class="card" style="margin-bottom:14px" data-action="admin-add-banner">
        <div style="font-weight:800;margin-bottom:10px">Добавить баннер на витрину</div>
        <div class="grid-2">
          <input class="input" name="title" required placeholder="Заголовок баннера" />
          <input class="input" name="badge" placeholder="Бейдж (напр. Выгодно)" value="Акция" />
          <input class="input" name="subtitle" required placeholder="Подзаголовок" />
          <input class="input" name="cta" placeholder="Текст кнопки" value="Смотреть" />
        </div>
        <button class="btn btn-primary btn-sm" style="margin-top:10px" type="submit">Добавить баннер</button>
      </form>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Баннер</th><th>Подзаголовок</th><th>Статус</th><th></th></tr></thead>
          <tbody>
            ${state.banners.map((b) => `
              <tr>
                <td><strong>${esc(b.title)}</strong></td>
                <td style="font-size:12.5px;color:var(--text-muted)">${esc(b.subtitle)}</td>
                <td><span class="badge ${b.active ? 'badge-delivered' : 'badge-cancelled'}">${b.active ? 'Показан' : 'Скрыт'}</span></td>
                <td><button class="btn btn-soft btn-sm" data-action="admin-toggle-banner" data-id="${esc(b.id)}">${b.active ? 'Скрыть' : 'Показать'}</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'analytics' || tab === 'finance') {
    const marginPct = kpi.revenue ? Math.round((kpi.grossProfit / kpi.revenue) * 100) : 0;
    const byPay = {};
    for (const o of kpi.periodOrders) {
      if (o.status === 'cancelled') continue;
      const m = o.paidMethod || o.paymentMethod || 'card_courier';
      byPay[m] = (byPay[m] || 0) + (o.finalTotal || 0);
    }
    content = `
      <h2 style="margin:0 0 12px;font-size:22px;font-weight:800">${tab === 'analytics' ? 'Аналитика продаж' : 'Финансы и маржинальность'}</h2>
      <div class="kpi-grid tabular" style="margin-bottom:14px">
        <div class="kpi-card"><div class="kpi-label">Выручка</div><div class="kpi-val">${fmtPrice(kpi.revenue)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Себестоимость (COGS)</div><div class="kpi-val">${fmtPrice(kpi.cogs)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Валовая прибыль</div><div class="kpi-val" style="color:var(--green)">${fmtPrice(kpi.grossProfit)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Валовая маржа</div><div class="kpi-val">${marginPct}%</div></div>
      </div>
      <div class="card">
        <div style="font-weight:800;margin-bottom:8px">Разбивка по способам оплаты</div>
        ${Object.entries(byPay).map(([m, sum]) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border)"><span>${esc(m)}</span><strong class="tabular">${fmtPrice(sum)}</strong></div>`).join('') || '<div style="color:var(--text-muted)">Нет оплаченных заказов</div>'}
      </div>
      <div class="card" style="margin-top:12px">
        <div style="font-weight:800;margin-bottom:8px">График выручки</div>
        ${renderSvgBarChart(kpi.periodOrders)}
      </div>
    `;
  } else if (tab === 'settings') {
    const s = state.store;
    content = `
      <h2 style="margin:0 0 12px;font-size:22px;font-weight:800">Настройки магазина</h2>
      <form class="card" data-action="admin-save-settings">
        <div class="grid-2">
          <div class="field"><label>Название магазина</label><input class="input" name="name" value="${esc(s.name)}" /></div>
          <div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(s.phone)}" /></div>
          <div class="field"><label>Адрес магазина</label><input class="input" name="address" value="${esc(s.address)}" /></div>
          <div class="field"><label>Часы работы</label><input class="input" name="workingHours" value="${esc(s.workingHours)}" /></div>
          <div class="field"><label>Бесплатная доставка от (₽)</label><input class="input" name="freeDeliveryFrom" type="number" value="${s.freeDeliveryFrom}" /></div>
          <div class="field"><label>Стоимость доставки (₽)</label><input class="input" name="deliveryFee" type="number" value="${s.deliveryFee}" /></div>
          <div class="field"><label>Сервисный сбор (₽)</label><input class="input" name="serviceFee" type="number" value="${s.serviceFee || 0}" /></div>
          <div class="field"><label>Допустимый перевес (%)</label><input class="input" name="overweightTolerancePct" type="number" value="${s.overweightTolerancePct || 15}" /></div>
        </div>
        <button class="btn btn-primary" type="submit">Сохранить настройки</button>
      </form>
    `;
  } else if (tab === 'audit') {
    content = `
      <h2 style="margin:0 0 12px;font-size:22px;font-weight:800">Журнал действий (${state.auditLogs.length})</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Время</th><th>Сотрудник</th><th>Действие</th><th>Объект</th><th>Подробности</th></tr></thead>
          <tbody>
            ${state.auditLogs.map((a) => `
              <tr>
                <td style="white-space:nowrap">${fmtTime(a.at)}</td>
                <td><strong>${esc(a.actor)}</strong></td>
                <td>${esc(a.action)}</td>
                <td>${esc(a.target)}</td>
                <td style="color:var(--text-muted)">${esc(a.details)}</td>
              </tr>
            `).join('') || `<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--text-muted)">Записей пока нет</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  }

  return `
    <div class="admin-shell">
      <aside class="admin-sidebar ${ui.adminSidebarOpen ? 'open' : ''}">
        <div class="admin-brand">
          <img src="./assets/brand/icon-192.png" alt="Мира и Папа" />
          <div>
            <div class="admin-brand-title">Мира и Папа</div>
            <div class="admin-brand-sub">CRM Панель управления</div>
          </div>
        </div>
        ${NAV_GROUPS.map((g) => `
          <div class="admin-nav-group">${esc(g.label)}</div>
          ${g.items.map((item) => `
            <button class="admin-nav-btn ${tab === item.id ? 'active' : ''}" data-action="admin-tab" data-tab="${item.id}">
              ${icon(item.ico, 18)}
              <span>${esc(item.label)}</span>
              ${item.id === 'orders' && activeCount ? `<span class="admin-nav-count">${activeCount}</span>` : ''}
            </button>
          `).join('')}
        `).join('')}
        <div style="margin-top:auto;padding-top:14px;border-top:1px solid rgba(255,255,255,0.12);display:flex;flex-direction:column;gap:6px">
          <button class="admin-nav-btn" data-action="nav-route" data-route="/picker">${icon('package', 17)} Приложение сборщика</button>
          <button class="admin-nav-btn" data-action="nav-route" data-route="/courier">${icon('truck', 17)} Приложение курьера</button>
          <button class="admin-nav-btn" data-action="nav-route" data-route="/">${icon('home', 17)} Витрина покупателя</button>
          <button class="admin-nav-btn" data-action="staff-logout" style="color:#FCA5A5">${icon('logout', 17)} Выйти</button>
        </div>
      </aside>

      <div class="admin-main">
        <header class="admin-topbar">
          <div style="display:flex;align-items:center;gap:10px">
            <button class="icon-btn admin-mobile-toggle" data-action="toggle-admin-sidebar" aria-label="Меню">${icon('menu', 20)}</button>
            <strong style="font-size:15px">${esc(state.staffSession?.name || 'Администратор')}</strong>
            <span class="badge badge-delivered">${state.mode === 'sandbox' ? 'Тест-среда' : 'Cloud Live'}</span>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-soft btn-sm" data-action="nav-route" data-route="/">Витрина</button>
          </div>
        </header>
        <div class="admin-body anim-fade">
          ${content}
        </div>
      </div>
    </div>
  `;
}

export function renderAdminOrderModal(order, state) {
  if (!order) return '';
  const st = CUSTOMER_STATUS_META[order.status] || CUSTOMER_STATUS_META.new;
  const unhandled = (order.items || []).filter((i) => !i.picked && !i.unavailable).length;
  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-sheet" style="max-width:640px" onclick="event.stopPropagation()">
        <div class="modal-head">
          <div>
            <h3 class="modal-title">Заказ ${esc(order.id)}</h3>
            <span class="badge ${st.badge}" style="margin-top:4px">${esc(st.label)}</span>
          </div>
          <div style="display:flex;gap:6px">
            <button class="btn btn-soft btn-sm no-print" onclick="window.print()">${icon('printer', 15)} Лист сборки</button>
            <button class="icon-btn no-print" data-action="close-modal">${icon('x', 20)}</button>
          </div>
        </div>

        <div class="card" style="background:var(--bg);margin-bottom:12px;font-size:13.5px">
          <div><strong>${esc(order.customerName)}</strong> · <a href="tel:${esc(order.customerPhone)}" style="color:var(--green);font-weight:700">${esc(order.customerPhone)}</a></div>
          <div style="margin-top:4px">${esc(order.address)}${order.apartment ? `, кв. ${esc(order.apartment)}` : ''}${order.entrance ? `, под. ${esc(order.entrance)}` : ''}${order.floor ? `, эт. ${esc(order.floor)}` : ''}</div>
          ${order.comment ? `<div style="margin-top:4px;color:var(--text-muted)">${esc(order.comment)}</div>` : ''}
        </div>

        <div style="margin-bottom:12px">
          <div style="font-weight:800;margin-bottom:6px">Позиции (не собрано: ${unhandled})</div>
          ${(order.items || []).map((i) => `
            <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:13.5px">
              <span>${i.picked ? '✓ ' : (i.unavailable ? '✕ ' : '○ ')}${esc(i.name)} (${i.actualQty ?? i.requestedQty} ${esc(i.unit)})</span>
              <strong class="tabular">${fmtPrice(i.lineTotal)}</strong>
            </div>
          `).join('')}
          <div style="display:flex;justify-content:space-between;padding-top:8px;font-weight:800;font-size:16px">
            <span>Итого</span><span class="tabular">${fmtPrice(order.finalTotal)}</span>
          </div>
        </div>

        <form class="no-print" data-action="admin-update-order" data-id="${esc(order.id)}">
          <div class="grid-2">
            <div class="field">
              <label>Назначить сборщика</label>
              <select class="select" name="pickerId">
                <option value="">Не назначен</option>
                ${state.pickers.map((p) => `<option value="${esc(p.id)}" ${order.pickerId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Назначить курьера</label>
              <select class="select" name="courierId">
                <option value="">Не назначен</option>
                ${state.couriers.map((c) => `<option value="${esc(c.id)}" ${order.courierId === c.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.status)})</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field">
            <label>Статус заказа</label>
            <select class="select" name="status">
              ${Object.entries(CUSTOMER_STATUS_META).map(([k, v]) => `<option value="${k}" ${order.status === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
            </select>
          </div>
          ${unhandled > 0 ? `
            <div class="field">
              <label style="color:var(--danger)">Причина ручного обхода сборки (обязательна при отправке с несобранными позициями)</label>
              <input class="input" name="overrideReason" placeholder="Например: согласовано с покупателем по телефону" />
            </div>
          ` : ''}
          <button class="btn btn-primary btn-block" type="submit">Сохранить изменения</button>
        </form>
      </div>
    </div>
  `;
}

export function renderAdminProductModal(product, state) {
  const isEdit = Boolean(product && product.id);
  const p = product || { name: '', category: 'Овощи и фрукты', price: 100, oldPrice: '', costPrice: 70, unit: 'шт', weighted: false, step: 1, stock: 20, minStock: 5, shelf: 'А-01', supplier: '', description: '', image: '' };
  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="modal-sheet" style="max-width:600px" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3 class="modal-title">${isEdit ? 'Редактировать товар' : 'Новый товар'}</h3>
          <button class="icon-btn" data-action="close-modal">${icon('x', 20)}</button>
        </div>
        <form data-action="admin-save-product" data-edit="${isEdit ? '1' : '0'}" data-id="${esc(p.id || '')}">
          <div class="field"><label>Название *</label><input class="input" name="name" required value="${esc(p.name)}" /></div>
          <div class="grid-2">
            <div class="field">
              <label>Категория</label>
              <select class="select" name="category">
                ${state.categories.map((c) => `<option value="${esc(c.name)}" ${p.category === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Фасовка / вес</label><input class="input" name="weightLabel" value="${esc(p.weightLabel || '')}" placeholder="500 г / 1 л" /></div>
          </div>
          <div class="grid-3">
            <div class="field"><label>Цена ₽ *</label><input class="input" name="price" type="number" required value="${p.price}" /></div>
            <div class="field"><label>Старая цена ₽</label><input class="input" name="oldPrice" type="number" value="${p.oldPrice || ''}" /></div>
            <div class="field"><label>Закупочная ₽</label><input class="input" name="costPrice" type="number" value="${p.costPrice || ''}" /></div>
          </div>
          <div class="grid-3">
            <div class="field"><label>Остаток</label><input class="input" name="stock" type="number" step="0.1" value="${p.stock ?? 20}" /></div>
            <div class="field"><label>Полка</label><input class="input" name="shelf" value="${esc(p.shelf || 'А-01')}" /></div>
            <div class="field"><label>Поставщик</label><input class="input" name="supplier" value="${esc(p.supplier || '')}" /></div>
          </div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:12px">
            <label style="display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:700"><input type="checkbox" name="weighted" ${p.weighted ? 'checked' : ''} /> Весовой (кг)</label>
            <label style="display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:700"><input type="checkbox" name="inStock" ${p.inStock !== false ? 'checked' : ''} /> В наличии</label>
            <label style="display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:700"><input type="checkbox" name="hit" ${p.hit ? 'checked' : ''} /> Хит</label>
            <label style="display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:700"><input type="checkbox" name="isNew" ${p.isNew ? 'checked' : ''} /> Новинка</label>
          </div>
          <div class="field">
            <label>Фотография (загрузить с устройства или указать URL)</label>
            <input class="input" type="file" accept="image/*" data-action="admin-photo-file" style="padding:8px" />
            <input class="input" name="image" id="admin-prod-image-input" value="${esc(p.image || '')}" placeholder="./assets/products/p1.webp или data:image/..." style="margin-top:6px" />
          </div>
          <div class="field"><label>Описание</label><textarea class="textarea" name="description">${esc(p.description || '')}</textarea></div>
          <button class="btn btn-primary btn-block" type="submit">Сохранить товар</button>
        </form>
      </div>
    </div>
  `;
}
