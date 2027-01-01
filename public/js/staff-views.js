// Dedicated Protected Staff Portal (/staff), Pro Picker App (/picker), Pro Courier App (/courier)
import { icon } from './icons.js';
import { CUSTOMER_STATUS_META } from './customer-view.js';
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
function minutesSince(iso) {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

// =========================================================================
// 1. DEDICATED PROTECTED STAFF LOGIN PORTAL (/staff)
// =========================================================================
export function renderStaffLoginView(state) {
  return `
    <div style="min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:20px;background:linear-gradient(160deg,#073D30 0%,#00875A 100%)">
      <div class="card" style="width:100%;max-width:420px;padding:24px;border-radius:24px">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:18px">
          <img src="./assets/brand/icon-192.png" alt="Мира и Папа" style="width:48px;height:48px;border-radius:14px" />
          <div>
            <h1 style="margin:0;font-size:20px;font-weight:800;color:var(--green-dark)">Вход для сотрудников</h1>
            <div style="font-size:12.5px;color:var(--text-muted)">Мира и Папа · Защищённый портал</div>
          </div>
        </div>

        <form data-action="staff-login-submit">
          <div class="field">
            <label>Роль сотрудника</label>
            <select class="select" name="role" id="staff-role-select">
              <option value="owner">Владелец / Администратор (CRM)</option>
              <option value="picker">Сборщик заказов</option>
              <option value="courier">Курьер доставки</option>
            </select>
          </div>
          <div class="field">
            <label>Имя сотрудника или Email (Firebase Auth)</label>
            <input class="input" name="email" placeholder="admin@miraipapa.ru или имя" required />
          </div>
          <div class="field">
            <label>Пароль / Код смены</label>
            <input class="input" name="password" type="password" placeholder="••••••" required />
          </div>
          <button class="btn btn-primary btn-block" type="submit">${icon('lock', 17)} Войти в систему</button>
        </form>

        <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);font-size:12px;color:var(--text-muted)">
          В тестовом / пилотном режиме введите код смены <strong>2026</strong> (или реальные учётные данные Firebase Auth). На витрине покупателя меню персонала полностью скрыто.
        </div>
        <button class="btn btn-soft btn-block btn-sm" style="margin-top:10px" data-action="nav-route" data-route="/">Вернуться на витрину</button>
      </div>
    </div>
  `;
}

// =========================================================================
// 2. PRO PICKER MOBILE APP (/picker)
// =========================================================================
const POLICY_LABEL = { call: 'Позвонить и согласовать', replace: 'Заменить аналогом', remove: 'Убрать отсутствующее' };

function personSelect(action, list, selectedId) {
  return `<select class="select person-select" data-action="${action}" aria-label="Сотрудник">
    ${list.map((x) => `<option value="${esc(x.id)}" ${x.id === selectedId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}
  </select>`;
}

function renderPickItem(item, order, state) {
  const prod = state.products.find((x) => x.id === item.productId);
  const tol = Number(state.store.overweightTolerancePct || 15);
  const req = Number(item.requestedQty) || 0;
  const act = Number(item.actualQty ?? item.requestedQty) || 0;
  const dev = req ? Math.round(((act - req) / req) * 100) : 0;
  const over = item.weighted && Math.abs(dev) > tol;
  const cls = item.picked ? 'picked' : (item.unavailable ? 'unavailable' : '');
  const oid = esc(order.id);
  const pid = esc(item.productId);
  const editable = order.status === 'picking';
  const subs = state.products.filter((x) => x.category === prod?.category && x.id !== item.productId && x.inStock);

  return `
    <div class="pick-item-card ${cls}">
      <img class="pick-item-img" src="${esc(prod?.image || item.image || './assets/brand/icon-192.png')}" alt="${esc(item.name)}" />
      <div style="flex:1;min-width:0">
        <div style="display:flex;justify-content:space-between;gap:6px;align-items:center">
          <span class="badge badge-ready" style="font-size:11px">Полка ${esc(prod?.shelf || 'А-01')}</span>
          <strong class="tabular">${item.unavailable ? '—' : fmtPrice(item.lineTotal)}</strong>
        </div>
        <div style="font-weight:800;font-size:15px;margin:4px 0 2px">${esc(item.name)}</div>
        <div style="font-size:12.5px;color:var(--text-muted)">
          Заказано: <b style="color:var(--text)">${fmtQty(item.requestedQty, item.unit, item.weighted)}</b>
          ${item.substituteFor ? ' · <b style="color:var(--orange)">замена</b>' : ''}
        </div>
        ${prod?.barcode ? `<div style="font-size:11.5px;color:var(--text-muted)">ШК ${esc(prod.barcode)}</div>` : ''}

        ${editable && !item.unavailable ? (item.weighted ? `
          <div class="weigh-box">
            <div class="weigh-label">Фактический вес</div>
            <div class="weigh-row">
              <button class="weigh-btn" data-action="picker-weight-step" data-order="${oid}" data-product="${pid}" data-delta="-0.1" aria-label="Минус 100 г">−100 г</button>
              <div class="weigh-input-wrap">
                <input class="weigh-input tabular" type="number" inputmode="decimal" step="0.01" min="0" value="${act}"
                       data-action="picker-weight-change" data-order="${oid}" data-product="${pid}" aria-label="Вес в кг" />
                <span>кг</span>
              </div>
              <button class="weigh-btn" data-action="picker-weight-step" data-order="${oid}" data-product="${pid}" data-delta="0.1" aria-label="Плюс 100 г">+100 г</button>
            </div>
            <div class="weigh-dev ${over ? 'warn' : ''}">
              ${act === req ? 'Вес совпадает с заказом' : `${dev > 0 ? 'Больше' : 'Меньше'} заказанного на ${fmtQty(Math.abs(act - req), item.unit, true)} (${dev > 0 ? '+' : ''}${dev}%)`}
              · к оплате ${fmtPrice(item.lineTotal)}
              ${over ? `<br/>Отклонение больше допустимых ±${tol}% — согласуйте с покупателем` : ''}
            </div>
          </div>
        ` : `
          <div class="weigh-box">
            <div class="weigh-label">Фактическое количество</div>
            <div class="weigh-row">
              <button class="weigh-btn" data-action="picker-qty-step" data-order="${oid}" data-product="${pid}" data-delta="-1">−1</button>
              <div class="weigh-input-wrap"><b class="tabular" style="font-size:20px">${act}</b><span>из ${req} ${esc(item.unit)}</span></div>
              <button class="weigh-btn" data-action="picker-qty-step" data-order="${oid}" data-product="${pid}" data-delta="1">+1</button>
            </div>
            ${act < req ? `<div class="weigh-dev warn">Собрано меньше, чем заказано — недостающее не оплачивается</div>` : ''}
          </div>
        `) : ''}

        ${editable ? `
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            <button class="btn btn-sm ${item.picked ? 'btn-primary' : 'btn-dark'}" style="flex:1;min-height:44px"
                    data-action="picker-toggle-picked" data-order="${oid}" data-product="${pid}">
              ${icon('check', 16)} ${item.picked ? 'Собрано' : 'Подтвердить'}
            </button>
            <button class="btn btn-sm ${item.unavailable ? 'btn-danger' : 'btn-soft'}" style="min-height:44px"
                    data-action="picker-toggle-unavail" data-order="${oid}" data-product="${pid}">
              ${item.unavailable ? 'Вернуть' : 'Нет в наличии'}
            </button>
          </div>
          ${item.unavailable && subs.length ? `
            <select class="select" style="margin-top:8px" data-action="picker-substitute" data-order="${oid}" data-product="${pid}">
              <option value="">Предложить замену…</option>
              ${subs.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} — ${fmtPrice(x.price)}/${esc(x.unit)}</option>`).join('')}
            </select>` : ''}
        ` : ''}
      </div>
    </div>`;
}

export function renderPickerView(state, ui) {
  const picker = state.pickers.find((p) => p.id === ui.selectedPickerId) || state.pickers[0];
  const myOrders = state.orders.filter((o) =>
    ['new', 'confirmed', 'picking', 'ready'].includes(o.status) &&
    (!o.pickerId || o.pickerId === picker?.id)
  );
  const activeOrder = myOrders.find((o) => o.id === ui.activePickerOrderId) || myOrders.find((o) => o.status === 'picking') || myOrders[0];

  return `
    <div class="staff-shell">
      <header class="staff-header">
        <div style="min-width:0;flex:1">
          <div style="font-size:11px;color:var(--lime);font-weight:800;letter-spacing:.04em">СБОРЩИК</div>
          ${personSelect('select-picker', state.pickers, picker?.id)}
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <button class="btn btn-sm ${ui.pickerOnShift ? 'btn-primary' : 'btn-orange'}" data-action="toggle-picker-shift">
            ${ui.pickerOnShift ? 'На смене' : 'Начать смену'}
          </button>
          <button class="icon-btn" style="background:rgba(255,255,255,0.14);color:#fff" data-action="staff-logout" aria-label="Выйти">${icon('logout', 18)}</button>
        </div>
      </header>

      <main class="container" style="padding-top:14px">
        ${!ui.pickerOnShift ? `
          <div class="card empty-card"><b>Смена не начата</b><span>Нажмите «Начать смену», чтобы получать заказы на сборку</span>
            <button class="btn btn-primary" data-action="toggle-picker-shift">Начать смену</button></div>
        ` : !activeOrder ? `
          <div class="card empty-card">${icon('checkCircle', 40)}<b>Нет заказов в очереди</b><span>Новые заказы появятся автоматически со звуком и вибрацией</span></div>
        ` : (() => {
          const items = [...(activeOrder.items || [])].sort((a, b) => {
            const pa = state.products.find((x) => x.id === a.productId);
            const pb = state.products.find((x) => x.id === b.productId);
            return (pa?.shelf || 'Я').localeCompare(pb?.shelf || 'Я');
          });
          const handled = items.filter((i) => i.picked || i.unavailable).length;
          const pct = Math.round((handled / Math.max(1, items.length)) * 100);
          const allHandled = handled === items.length;
          const mins = minutesSince(activeOrder.createdAt);
          const st = CUSTOMER_STATUS_META[activeOrder.status] || {};
          const sett = settlementInfo(activeOrder);

          return `
            <div class="chip-row">
              ${myOrders.map((o) => `<button class="chip ${o.id === activeOrder.id ? 'active' : ''}" data-action="select-picker-order" data-id="${esc(o.id)}">${esc(o.id)} · ${(CUSTOMER_STATUS_META[o.status] || {}).short || o.status}</button>`).join('')}
            </div>

            <div class="card" style="margin-bottom:12px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <div><strong style="font-size:20px">${esc(activeOrder.id)}</strong>
                  <span class="badge ${st.badge}" style="margin-left:8px">${esc(st.short || '')}</span></div>
                <span class="badge ${mins > 20 ? 'badge-cancelled' : 'badge-picking'}">${icon('clock', 13)} ${mins} мин</span>
              </div>
              <div style="font-size:13px;color:var(--text-muted);margin:8px 0">
                Покупатель: <b style="color:var(--text)">${esc(activeOrder.customerName)}</b><br/>
                Если нет товара: <b style="color:var(--text)">${esc(POLICY_LABEL[activeOrder.replacementPolicy] || activeOrder.replacementPolicy)}</b><br/>
                Оплата: <b style="color:var(--text)">${sett.prepaid ? 'оплачено онлайн, итог спишем по факту' : 'при получении'}</b>
                ${activeOrder.comment ? `<div class="note-box" style="margin-top:8px">${esc(activeOrder.comment.replace(/Код выдачи: \d{4}\s*•?\s*/, ''))}</div>` : ''}
              </div>
              <div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;margin-bottom:4px">
                <span>Прогресс сборки</span><span class="tabular">${handled} из ${items.length} (${pct}%)</span>
              </div>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
              <div style="display:flex;justify-content:space-between;margin-top:10px;font-size:14px">
                <span style="color:var(--text-muted)">Сумма по факту сборки</span><b class="tabular">${fmtPrice(activeOrder.finalTotal)}</b>
              </div>
              ${activeOrder.status === 'new' || activeOrder.status === 'confirmed' ? `
                <button class="btn btn-primary btn-block" style="margin-top:12px;min-height:50px" data-action="picker-accept-order" data-id="${esc(activeOrder.id)}">Принять заказ в сборку</button>` : ''}
            </div>

            ${activeOrder.status === 'picking' ? `
              <div class="card" style="margin-bottom:12px;padding:10px 12px;display:flex;gap:8px;align-items:center">
                <span style="color:var(--green)">${icon('barcode', 20)}</span>
                <input class="input" style="min-height:40px" id="picker-barcode-input" inputmode="numeric" placeholder="Штрихкод или артикул" />
                <button class="btn btn-dark btn-sm" data-action="picker-scan-barcode" data-order="${esc(activeOrder.id)}">Найти</button>
              </div>` : ''}

            ${items.map((item) => renderPickItem(item, activeOrder, state)).join('')}

            ${activeOrder.status === 'picking' ? `
              <button class="btn btn-primary btn-block" style="margin-top:12px;min-height:54px;font-size:16px"
                      data-action="picker-finish-order" data-id="${esc(activeOrder.id)}" ${allHandled ? '' : 'disabled'}>
                ${allHandled ? `${icon('checkCircle', 20)} Заказ собран — передать курьеру` : `Обработайте все позиции (${handled}/${items.length})`}
              </button>` : ''}
            ${activeOrder.status === 'ready' ? `
              <div class="card empty-card">${icon('package', 34)}<b>Заказ собран и ждёт курьера</b>
                <span>${activeOrder.courierName ? `Назначен курьер: ${esc(activeOrder.courierName)}` : 'Администратор назначит курьера'}</span></div>` : ''}
          `;
        })()}
      </main>
    </div>
  `;
}

// =========================================================================
// 3. PRO COURIER MOBILE APP (/courier)
// =========================================================================
function courierStepper(status) {
  const steps = [['assigned_courier', 'Назначен'], ['delivering', 'В пути'], ['delivered', 'Доставлен']];
  const idx = Math.max(0, steps.findIndex((x) => x[0] === status));
  return `<div class="cstepper">${steps.map(([, label], i) => `
    <div class="cstep ${i < idx ? 'done' : (i === idx ? 'current' : '')}"><span class="cdot">${i < idx ? icon('check', 12) : i + 1}</span><span>${label}</span></div>`).join('<div class="cline"></div>')}</div>`;
}

export function renderCourierView(state, ui) {
  const courier = state.couriers.find((c) => c.id === ui.selectedCourierId) || state.couriers[0];
  const assigned = state.orders.filter((o) => o.courierId === courier?.id && ['assigned_courier', 'delivering'].includes(o.status));
  const completed = state.orders.filter((o) => o.courierId === courier?.id && o.status === 'delivered');
  const cashOnHand = completed.filter((o) => o.paidMethod === 'cash').reduce((s, o) => s + (o.finalTotal || 0), 0);

  return `
    <div class="staff-shell">
      <header class="staff-header">
        <div style="min-width:0;flex:1">
          <div style="font-size:11px;color:var(--lime);font-weight:800;letter-spacing:.04em">КУРЬЕР</div>
          ${personSelect('select-courier', state.couriers, courier?.id)}
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <select class="select" style="width:auto;min-height:40px;padding:4px 10px;background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.25);font-size:13px" data-action="courier-status-select" data-id="${esc(courier?.id || '')}">
            <option value="available" ${courier?.status === 'available' ? 'selected' : ''} style="color:#000">Свободен</option>
            <option value="busy" ${courier?.status === 'busy' ? 'selected' : ''} style="color:#000">Занят</option>
            <option value="offline" ${courier?.status === 'offline' ? 'selected' : ''} style="color:#000">Смена закрыта</option>
          </select>
          <button class="icon-btn" style="background:rgba(255,255,255,0.14);color:#fff" data-action="staff-logout" aria-label="Выйти">${icon('logout', 18)}</button>
        </div>
      </header>

      <main class="container" style="padding-top:14px">
        <div class="kpi-grid tabular" style="margin-bottom:14px;grid-template-columns:repeat(3,minmax(0,1fr))">
          <div class="kpi-card"><div class="kpi-label">Активных</div><div class="kpi-val">${assigned.length}</div></div>
          <div class="kpi-card"><div class="kpi-label">Доставлено</div><div class="kpi-val" style="color:var(--green)">${completed.length}</div></div>
          <div class="kpi-card"><div class="kpi-label">Наличные</div><div class="kpi-val" style="font-size:18px">${fmtPrice(cashOnHand)}</div></div>
        </div>

        ${!assigned.length ? `
          <div class="card empty-card">${icon('truck', 38)}<b>Ожидаем назначение заказа</b>
            <span>Когда администратор назначит вам собранный заказ, он появится здесь</span></div>
        ` : assigned.map((o) => {
          const mapUrl = `https://yandex.ru/maps/?text=${encodeURIComponent(o.address || '')}`;
          const sett = settlementInfo(o);
          const st = CUSTOMER_STATUS_META[o.status] || {};
          return `
            <div class="card" style="margin-bottom:12px">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                <strong style="font-size:20px">${esc(o.id)}</strong>
                <span class="badge ${st.badge}">${esc(st.label)}</span>
              </div>
              ${courierStepper(o.status)}

              <div style="font-size:16px;font-weight:800;margin:12px 0 4px">${esc(o.address)}${o.apartment ? `, кв. ${esc(o.apartment)}` : ''}</div>
              <div style="font-size:13px;color:var(--text-muted);margin-bottom:10px">
                ${o.entrance ? `Подъезд ${esc(o.entrance)}` : ''} ${o.floor ? `· Этаж ${esc(o.floor)}` : ''}<br/>
                Клиент: <b style="color:var(--text)">${esc(o.customerName)}</b> · ${esc(o.customerPhone)}
                ${o.comment ? `<div class="note-box" style="margin-top:8px">${esc(o.comment.replace(/Код выдачи: \d{4}\s*•?\s*/, ''))}</div>` : ''}
              </div>

              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
                ${o.customerPhone ? `<a class="btn btn-soft btn-sm" href="tel:${esc(o.customerPhone)}">${icon('phone', 15)} Позвонить</a>` : ''}
                <a class="btn btn-soft btn-sm" href="${mapUrl}" target="_blank" rel="noopener">${icon('map', 15)} Яндекс Карты</a>
                ${o.status === 'delivering' ? `<button class="btn btn-soft btn-sm" data-action="courier-share-geo" data-id="${esc(o.id)}">${icon('nav', 15)} ${ui.geoSharingOrderId === o.id ? 'Гео включено' : 'Поделиться гео'}</button>` : ''}
              </div>

              <div class="pay-box ${sett.prepaid ? 'paid' : ''}" style="margin-bottom:12px">
                ${sett.prepaid ? `
                  <b style="color:var(--green-dark)">${icon('checkCircle', 17)} Заказ оплачен онлайн — деньги брать не нужно</b>
                  <div style="font-size:12.5px;color:var(--text-muted);margin-top:4px">Итог по факту сборки ${fmtPrice(sett.final)}${sett.diff ? `, разница ${sett.diff > 0 ? '+' : '−'}${fmtPrice(Math.abs(sett.diff))} урегулируется автоматически` : ''}</div>
                ` : `
                  <div style="font-size:12px;color:var(--text-muted);font-weight:700">Сумма к получению</div>
                  <div class="tabular" style="font-size:26px;font-weight:800;color:var(--green-dark)">${fmtPrice(o.finalTotal)}</div>
                  <div style="font-size:12.5px">Клиент выбрал: <b>${esc({ card_courier: 'картой курьеру', cash: 'наличными', transfer: 'СБП' }[o.paymentMethod] || o.paymentMethod)}</b></div>
                `}
              </div>

              ${o.status === 'assigned_courier' ? `
                <button class="btn btn-primary btn-block" style="min-height:56px;font-size:16px" data-action="courier-pickup" data-id="${esc(o.id)}">
                  ${icon('nav', 20)} Еду к заказчику
                </button>
                <div style="font-size:12px;color:var(--text-muted);text-align:center;margin-top:6px">Нажмите после того, как забрали заказ у сборщика</div>
              ` : `
                <form data-action="courier-complete" data-id="${esc(o.id)}">
                  ${sett.prepaid ? '' : `
                    <div class="field">
                      <label>Как клиент оплатил</label>
                      <select class="select" name="paidMethod">
                        <option value="card_courier" ${o.paymentMethod === 'card_courier' ? 'selected' : ''}>Картой курьеру</option>
                        <option value="cash" ${o.paymentMethod === 'cash' ? 'selected' : ''}>Наличными</option>
                        <option value="transfer" ${o.paymentMethod === 'transfer' ? 'selected' : ''}>Перевод СБП</option>
                      </select>
                    </div>`}
                  <div class="field">
                    <label>Код получения (назовёт клиент)</label>
                    <input class="input" name="deliveryCode" inputmode="numeric" placeholder="4 цифры" maxlength="4" />
                  </div>
                  ${sett.prepaid ? '' : `
                    <label class="check-line"><input type="checkbox" name="paidConfirm" required /> Оплату ${fmtPrice(o.finalTotal)} получил</label>`}
                  <button class="btn btn-primary btn-block" type="submit" style="min-height:56px;font-size:16px">
                    ${icon('checkCircle', 20)} ${sett.prepaid ? 'Заказ доставлен' : 'Доставлен, оплата получена'}
                  </button>
                </form>
              `}
            </div>`;
        }).join('')}

        ${completed.length ? `
          <div class="card">
            <div style="font-weight:800;margin-bottom:8px">История доставок (${completed.length})</div>
            ${completed.slice(0, 10).map((o) => `
              <div class="ledger-row"><span><b>${esc(o.id)}</b><small>${esc(o.address)}</small></span><b class="tabular">${fmtPrice(o.finalTotal)}</b></div>`).join('')}
          </div>` : ''}
      </main>
    </div>
  `;
}
