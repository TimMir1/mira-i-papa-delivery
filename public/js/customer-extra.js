// Customer profile hub + order tracking (split out of customer-view.js)
import { icon } from './icons.js';
import { CUSTOMER_STATUS_META, renderProductCard, renderQrSvg } from './customer-view.js';
import { settlementInfo } from './store-engine.js';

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

const PAY_LABEL = {
  online: 'Онлайн (предоплата картой)',
  card_courier: 'Картой курьеру',
  cash: 'Наличными курьеру',
  transfer: 'СБП при получении'
};

function backRow(title) {
  return `
    <div style="display:flex;align-items:center;gap:8px;margin:4px 0 12px">
      <button class="icon-btn" data-action="profile-section" data-section="hub" aria-label="Назад">${icon('chevronLeft', 20)}</button>
      <h2 class="section-title" style="margin:0">${esc(title)}</h2>
    </div>`;
}

function row(ico, title, sub, section, badge = '') {
  return `
    <button class="profile-row" data-action="profile-section" data-section="${section}">
      <span class="profile-row-ico">${icon(ico, 20)}</span>
      <span class="profile-row-body">
        <span class="profile-row-title">${title}</span>
        <span class="profile-row-sub">${sub}</span>
      </span>
      ${badge ? `<span class="profile-row-badge">${badge}</span>` : ''}
      ${icon('chevronRight', 18)}
    </button>`;
}

export function renderProfile(state, ui, { myOrders, bonusBalance }) {
  const store = state.store;
  const loy = store.loyalty || {};
  const sec = ui.profileSection || 'hub';
  const favs = state.products.filter((p) => ui.favorites.includes(p.id));
  const saved = ui.profile.savedAddresses || [];
  const phoneDigits = (ui.profile.customerPhone || '').replace(/\D/g, '');
  const cardNumber = `MP-${phoneDigits.slice(-4) || '7742'}`;
  const name = ui.profile.customerName || 'Гость';

  if (sec === 'favorites') {
    return `<section class="section-block anim-fade">${backRow(`Избранное (${favs.length})`)}
      ${favs.length
        ? `<div class="prod-grid">${favs.map((p) => renderProductCard(p, ui)).join('')}</div>`
        : `<div class="card empty-card">${icon('heart', 38)}<b>Пока пусто</b><span>Нажимайте на сердечко на карточках — товары появятся здесь</span>
            <button class="btn btn-primary" data-action="go-tab" data-tab="catalog">В каталог</button></div>`}
    </section>`;
  }

  if (sec === 'orders') {
    return `<section class="section-block anim-fade">${backRow(`Мои заказы (${myOrders.length})`)}
      ${myOrders.length ? myOrders.map((o) => {
        const st = CUSTOMER_STATUS_META[o.status] || CUSTOMER_STATUS_META.new;
        return `<div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <strong>${esc(o.id)}</strong><span class="badge ${st.badge}">${esc(st.label)}</span>
          </div>
          <div style="font-size:12.5px;color:var(--text-muted);margin:6px 0 10px">
            ${new Date(o.createdAt).toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
            · ${(o.items || []).length} поз. · <strong style="color:var(--text)">${fmtPrice(o.finalTotal)}</strong>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-soft btn-sm" data-action="track-order" data-id="${esc(o.id)}">Отследить</button>
            <button class="btn btn-primary btn-sm" data-action="reorder" data-id="${esc(o.id)}">${icon('refresh', 14)} Повторить</button>
          </div>
        </div>`;
      }).join('') : `<div class="card empty-card">${icon('bag', 38)}<b>Заказов пока нет</b><span>Первый заказ приедет за ${store.etaMinutesMin}–${store.etaMinutesMax} минут</span>
          <button class="btn btn-primary" data-action="go-tab" data-tab="catalog">Выбрать продукты</button></div>`}
    </section>`;
  }

  if (sec === 'bonuses') {
    const ledger = state.loyaltyLedger.filter((l) => !phoneDigits || (l.customerPhone || '').replace(/\D/g, '') === phoneDigits);
    return `<section class="section-block anim-fade">${backRow('Бонусы и карта')}
      <div class="loyalty-card">
        <div class="loyalty-card-top">
          <div>
            <div style="font-size:12px;font-weight:700;opacity:.85">Мира и Папа Клуб</div>
            <div class="loyalty-balance tabular">${bonusBalance} Б</div>
            <div style="font-size:12px;opacity:.9">1 бонус = ${loy.bonusRateRub || 1} ₽</div>
          </div>
          <div class="loyalty-qr-box">${renderQrSvg(cardNumber, 84)}<span style="font-size:10px;font-weight:800">${esc(cardNumber)}</span></div>
        </div>
      </div>
      <div class="card" style="margin-top:12px">
        <div style="font-weight:800;margin-bottom:8px">Как работает клуб</div>
        <ul class="plain-list">
          <li>Кешбэк <b>${loy.cashbackPct || 3}%</b> бонусами с каждого доставленного заказа</li>
          <li>Бонусами можно оплатить до <b>${loy.maxRedeemPct || 30}%</b> суммы товаров</li>
          <li>Любимый продукт — скидка <b>${loy.favoriteProductDiscountPct || 10}%</b></li>
          <li>Подарок ко дню рождения — <b>${loy.birthdayBonus || 300} Б</b></li>
        </ul>
        ${loy.enabled ? '' : `<div class="note-box">Программа в тестовом режиме: реальные начисления включит владелец магазина.</div>`}
      </div>
      <div class="card">
        <div style="font-weight:800;margin-bottom:8px">История операций</div>
        ${ledger.length ? ledger.slice(0, 20).map((l) => `
          <div class="ledger-row"><span>${esc(l.note || l.type)}<small>${new Date(l.at).toLocaleDateString('ru-RU')}</small></span>
          <b style="color:${l.type === 'accrual' ? 'var(--green)' : 'var(--danger)'}">${l.type === 'accrual' ? '+' : '−'}${l.amount} Б</b></div>`).join('')
          : `<div style="color:var(--text-muted);font-size:13.5px">Операций пока нет</div>`}
      </div>
    </section>`;
  }

  if (sec === 'offers') {
    const promos = state.promocodes.filter((p) => p.active);
    const deals = state.products.filter((p) => p.oldPrice && p.oldPrice > p.price && p.inStock);
    return `<section class="section-block anim-fade">${backRow('Акции для вас')}
      <div class="section-head"><h2 class="section-title" style="font-size:17px">Промокоды</h2></div>
      ${promos.length ? promos.map((p) => `
        <div class="promo-ticket">
          <div>
            <div class="promo-code">${esc(p.code)}</div>
            <div class="promo-desc">${esc(p.description || '')}</div>
            <div class="promo-min">${p.type === 'percent' ? `−${p.value}%` : `−${fmtPrice(p.value)}`} · от ${fmtPrice(p.minOrder)}</div>
          </div>
          <button class="btn btn-primary btn-sm" data-action="use-promo-code" data-code="${esc(p.code)}">Применить</button>
        </div>`).join('') : `<div class="card" style="color:var(--text-muted)">Активных промокодов сейчас нет</div>`}
      <div class="section-head" style="margin-top:16px"><h2 class="section-title" style="font-size:17px">Скидки на товары</h2></div>
      ${deals.length ? `<div class="prod-grid">${deals.map((p) => renderProductCard(p, ui)).join('')}</div>` : `<div class="card" style="color:var(--text-muted)">Скидок пока нет</div>`}
    </section>`;
  }

  if (sec === 'addresses') {
    return `<section class="section-block anim-fade">${backRow('Мои адреса')}
      ${saved.map((a) => `
        <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div style="min-width:0">
            <div style="font-weight:800">${esc(a.label || 'Адрес')}</div>
            <div style="font-size:13px;color:var(--text-muted)">${esc(a.address)}${a.apartment ? `, кв. ${esc(a.apartment)}` : ''}</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            <button class="btn btn-soft btn-sm" data-action="use-saved-address" data-id="${esc(a.id)}">Выбрать</button>
            <button class="icon-btn" style="width:36px;height:36px" data-action="remove-saved-address" data-id="${esc(a.id)}" aria-label="Удалить">${icon('trash', 16)}</button>
          </div>
        </div>`).join('') || `<div class="card" style="color:var(--text-muted)">Сохранённых адресов пока нет</div>`}
      <form class="card" data-action="add-saved-address">
        <div style="font-weight:800;margin-bottom:10px">Добавить адрес</div>
        <div class="field"><label>Название</label><input class="input" name="label" placeholder="Дом / Работа" /></div>
        <div class="field"><label>Улица и дом *</label><input class="input" name="address" required placeholder="ул. Мира, д. 5" /></div>
        <div class="grid-3">
          <div class="field"><label>Кв.</label><input class="input" name="apartment" /></div>
          <div class="field"><label>Подъезд</label><input class="input" name="entrance" /></div>
          <div class="field"><label>Этаж</label><input class="input" name="floor" /></div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Сохранить адрес</button>
      </form>
    </section>`;
  }

  if (sec === 'data') {
    return `<section class="section-block anim-fade">${backRow('Личные данные')}
      <div class="card">
        <div class="field"><label>Ваше имя</label><input class="input" id="prof-name" value="${esc(ui.profile.customerName)}" placeholder="Анна" /></div>
        <div class="field"><label>Телефон</label><input class="input" id="prof-phone" type="tel" value="${esc(ui.profile.customerPhone)}" placeholder="+7 999 000-00-00" /></div>
        <div class="field"><label>Основной адрес</label><input class="input" id="prof-address" value="${esc(ui.profile.address)}" placeholder="ул. Мира, д. 5" /></div>
        <button class="btn btn-primary btn-block" data-action="save-profile">${icon('check', 16)} Сохранить</button>
      </div>
    </section>`;
  }

  // HUB
  const activeCount = myOrders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length;
  return `<section class="section-block anim-fade" style="margin-top:12px">
    <div class="profile-head">
      <div class="profile-avatar">${esc(name.trim().charAt(0).toUpperCase() || 'Г')}</div>
      <div style="min-width:0">
        <div style="font-size:19px;font-weight:800">${esc(name)}</div>
        <div style="font-size:13px;color:var(--text-muted)">${esc(ui.profile.customerPhone || 'Добавьте телефон в личных данных')}</div>
      </div>
    </div>

    <button class="loyalty-mini" data-action="profile-section" data-section="bonuses">
      <div>
        <div style="font-size:12px;opacity:.85;font-weight:700">Мира и Папа Клуб</div>
        <div class="tabular" style="font-size:26px;font-weight:800">${bonusBalance} Б</div>
      </div>
      <div class="loyalty-qr-box" style="padding:6px">${renderQrSvg(cardNumber, 54)}</div>
    </button>

    <div class="profile-list">
      ${row('bag', 'Мои заказы', activeCount ? `Активных: ${activeCount}` : 'История и повтор заказа', 'orders', myOrders.length || '')}
      ${row('heart', 'Избранное', 'Товары, которые вам нравятся', 'favorites', favs.length || '')}
      ${row('star', 'Бонусы и карта', 'Баланс, QR-карта, история', 'bonuses')}
      ${row('tag', 'Акции для вас', 'Промокоды и скидки на товары', 'offers')}
      ${row('pin', 'Мои адреса', saved.length ? `Сохранено: ${saved.length}` : 'Быстрый выбор при заказе', 'addresses')}
      ${row('user', 'Личные данные', 'Имя, телефон, адрес', 'data')}
    </div>

    <div class="card" style="font-size:13px;color:var(--text-muted)">
      <div style="font-weight:800;color:var(--text);margin-bottom:6px">Поддержка и магазин</div>
      <div>${esc(store.address)} · ${esc(store.workingHours)}</div>
      <a class="btn btn-soft btn-sm" style="margin-top:10px" href="tel:${esc(store.phone)}">${icon('phone', 15)} ${esc(store.phone)}</a>
    </div>
  </section>`;
}

export function renderTracking(state, ui, { myOrders, activeOrder }) {
  const store = state.store;
  const order = state.orders.find((o) => o.id === ui.trackingOrderId) || activeOrder || myOrders[0];
  if (!order) {
    return `<div class="card empty-card" style="margin-top:16px"><b>Заказ не найден</b><button class="btn btn-primary btn-sm" data-action="go-tab" data-tab="home">На главную</button></div>`;
  }
  const st = CUSTOMER_STATUS_META[order.status] || CUSTOMER_STATUS_META.new;
  const items = order.items || [];
  const handled = items.filter((i) => i.picked || i.unavailable).length;
  const sett = settlementInfo(order);
  const codeMatch = /Код выдачи:\s*(\d{4})/.exec(order.comment || '');
  const steps = [
    ['Заказ получен'],
    ['Заказ подтверждён'],
    [`Собираем продукты (${handled} из ${items.length})`],
    ['Заказ собран и проверен'],
    ['Курьер назначен'],
    ['Курьер в пути к вам'],
    ['Заказ доставлен']
  ];

  return `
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
          <span>Доставка ${store.etaMinutesMin}–${store.etaMinutesMax} мин</span>
          <span>${order.status === 'picking' ? `Собрано ${handled} из ${items.length}` : ''}</span>
        </div>
        <div class="timeline">
          ${steps.map(([t], idx) => {
            const n = idx + 1;
            const cls = order.status === 'cancelled' ? '' : (st.step > n ? 'done' : (st.step === n ? 'current' : ''));
            return `<div class="tl-step ${cls}"><span class="tl-dot">${cls === 'done' ? icon('check', 13) : n}</span><span>${esc(t)}</span></div>`;
          }).join('')}
        </div>

        ${codeMatch && !['delivered', 'cancelled'].includes(order.status) ? `
          <div class="code-box"><span>Код получения для курьера</span><b>${codeMatch[1]}</b></div>` : ''}

        ${order.courierName ? `
          <div class="info-row">
            <div><div class="info-label">Ваш курьер</div><b>${esc(order.courierName)}</b></div>
            ${order.courierPhone ? `<a class="btn btn-primary btn-sm" href="tel:${esc(order.courierPhone)}">${icon('phone', 15)} Позвонить</a>` : ''}
          </div>` : ''}

        ${order.courierGeo && order.status === 'delivering' ? `
          <div class="note-box" style="background:var(--green-soft)"><b>Геолокация курьера активна.</b>
            <a href="https://yandex.ru/maps/?pt=${order.courierGeo.lng},${order.courierGeo.lat}&z=16" target="_blank" rel="noopener" style="color:var(--green);font-weight:800;text-decoration:underline">Открыть на Яндекс Картах</a></div>` : ''}

        <div class="pay-box ${sett.prepaid ? 'paid' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <b>${sett.prepaid ? 'Оплачено онлайн' : 'Оплата'}</b>
            <span class="badge ${order.paymentStatus === 'paid' ? 'badge-delivered' : 'badge-picking'}">${order.paymentStatus === 'paid' ? 'Оплачен' : 'Ожидает оплаты'}</span>
          </div>
          <div style="font-size:13px;color:var(--text-muted);margin-top:4px">${esc(PAY_LABEL[order.paymentMethod] || order.paymentMethod)}</div>
          ${sett.prepaid ? `
            <div class="ledger-row"><span>${sett.settled ? 'Списано по факту' : 'Предоплата (удержано)'}</span><b class="tabular">${fmtPrice(sett.held)}</b></div>
            ${!sett.settled ? `
              <div class="ledger-row"><span>Итог по факту сборки</span><b class="tabular">${fmtPrice(sett.final)}</b></div>
              ${sett.diff !== 0 ? `<div class="ledger-row"><span>${sett.diff > 0 ? 'Будет списано дополнительно' : 'Будет возвращено'}</span>
                <b class="tabular" style="color:${sett.diff > 0 ? 'var(--orange)' : 'var(--green)'}">${sett.diff > 0 ? '+' : '−'}${fmtPrice(Math.abs(sett.diff))}</b></div>` : ''}
              <div style="font-size:11.5px;color:var(--text-muted);margin-top:6px">Вес весовых товаров уточняется при сборке: спишем ровно по фактическому весу.</div>` : ''}
          ` : ''}
        </div>

        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
          <div style="font-weight:800;margin-bottom:8px">Состав заказа</div>
          ${items.map((i) => {
            const changed = i.weighted && i.actualQty !== i.requestedQty && !i.unavailable;
            return `<div class="ledger-row" style="${i.unavailable ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">
              <span>${esc(i.name)}
                <small>${changed ? `заказано ${fmtQty(i.requestedQty, i.unit, true)} → факт ${fmtQty(i.actualQty, i.unit, true)}` : fmtQty(i.actualQty ?? i.requestedQty, i.unit, i.weighted)}${i.substituteFor ? ' · замена' : ''}</small>
              </span>
              <b class="tabular">${i.unavailable ? 'Нет в наличии' : fmtPrice(i.lineTotal)}</b>
            </div>`;
          }).join('')}
          <div class="ledger-row" style="font-size:15px"><span><b>Доставка</b></span><b class="tabular">${order.deliveryFee ? fmtPrice(order.deliveryFee) : 'Бесплатно'}</b></div>
          <div class="ledger-row" style="font-size:17px"><span><b>Итого</b></span><b class="tabular">${fmtPrice(order.finalTotal)}</b></div>
        </div>

        <div style="margin-top:14px;display:flex;gap:8px">
          <button class="btn btn-soft btn-sm" data-action="go-tab-profile" data-section="orders">Все заказы</button>
          <button class="btn btn-primary btn-sm" data-action="go-tab" data-tab="home">В магазин</button>
        </div>
      </div>
    </section>`;
}
