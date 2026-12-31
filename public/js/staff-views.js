// Dedicated Protected Staff Portal (/staff), Pro Picker App (/picker), Pro Courier App (/courier)
import { icon } from './icons.js';
import { CUSTOMER_STATUS_META } from './customer-view.js';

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
        <div>
          <div style="font-size:11.5px;color:var(--lime);font-weight:700">СБОРЩИК · МИРА И ПАПА</div>
          <div style="font-size:17px;font-weight:800">${esc(picker?.name || 'Сборщик')}</div>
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
          <div class="card" style="text-align:center;padding:32px 18px">
            <div style="font-weight:800;font-size:18px;margin-bottom:8px">Смена не начата</div>
            <div style="color:var(--text-muted);margin-bottom:16px">Нажмите «Начать смену», чтобы принимать заказы на сборку</div>
            <button class="btn btn-primary" data-action="toggle-picker-shift">Начать смену</button>
          </div>
        ` : !activeOrder ? `
          <div class="card" style="text-align:center;padding:32px 18px">
            <div style="color:var(--green);margin-bottom:10px">${icon('checkCircle', 40)}</div>
            <div style="font-weight:800;font-size:18px">Нет заказов в очереди</div>
            <div style="color:var(--text-muted);font-size:13.5px;margin-top:6px">Новые заказы появятся автоматически со звуковым и вибросигналом</div>
          </div>
        ` : (() => {
          const items = [...(activeOrder.items || [])].sort((a, b) => {
            const pa = state.products.find((x) => x.id === a.productId);
            const pb = state.products.find((x) => x.id === b.productId);
            return (pa?.shelf || 'Я').localeCompare(pb?.shelf || 'Я');
          });
          const handledCount = items.filter((i) => i.picked || i.unavailable).length;
          const pct = Math.round((handledCount / Math.max(1, items.length)) * 100);
          const allHandled = handledCount === items.length;
          const mins = minutesSince(activeOrder.createdAt);

          return `
            <div class="chip-row">
              ${myOrders.map((o) => `
                <button class="chip ${o.id === activeOrder.id ? 'active' : ''}" data-action="select-picker-order" data-id="${esc(o.id)}">
                  ${esc(o.id)} · ${(CUSTOMER_STATUS_META[o.status] || {}).short || o.status}
                </button>
              `).join('')}
            </div>

            <div class="card" style="margin-bottom:12px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <div>
                  <strong style="font-size:19px">${esc(activeOrder.id)}</strong>
                  <span class="badge ${(CUSTOMER_STATUS_META[activeOrder.status] || {}).badge}" style="margin-left:8px">${esc((CUSTOMER_STATUS_META[activeOrder.status] || {}).label)}</span>
                </div>
                <span class="badge ${mins > 20 ? 'badge-cancelled' : 'badge-picking'}">${icon('clock', 13)} ${mins} мин</span>
              </div>
              <div style="font-size:13px;color:var(--text-muted);margin:6px 0 10px">
                Покупатель: <strong>${esc(activeOrder.customerName)}</strong> · Замены: <strong>${esc(activeOrder.replacementPolicy)}</strong>
                ${activeOrder.comment ? `<div style="margin-top:4px;color:var(--text)">Комментарий: ${esc(activeOrder.comment)}</div>` : ''}
              </div>
              <div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;margin-bottom:4px">
                <span>Прогресс сборки</span><span class="tabular">${handledCount} из ${items.length} (${pct}%)</span>
              </div>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>

              ${activeOrder.status === 'new' || activeOrder.status === 'confirmed' ? `
                <button class="btn btn-primary btn-block" style="margin-top:12px" data-action="picker-accept-order" data-id="${esc(activeOrder.id)}">
                  Принять заказ в сборку
                </button>
              ` : ''}
            </div>

            <!-- Barcode Scan / Quick Find -->
            <div class="card" style="margin-bottom:12px;padding:10px 12px;display:flex;gap:8px;align-items:center">
              <span style="color:var(--green)">${icon('barcode', 20)}</span>
              <input class="input" style="min-height:38px" id="picker-barcode-input" placeholder="Сканировать / ввести штрихкод..." />
              <button class="btn btn-dark btn-sm" data-action="picker-scan-barcode" data-order="${esc(activeOrder.id)}">Найти</button>
            </div>

            <!-- Sorted by Shelf Location -->
            ${items.map((item) => {
              const prod = state.products.find((x) => x.id === item.productId);
              return `
                <div class="pick-item-card ${item.picked ? 'picked' : (item.unavailable ? 'unavailable' : '')}">
                  <img class="pick-item-img" src="${esc(prod?.image || item.image || './assets/brand/icon-192.png')}" alt="${esc(item.name)}" />
                  <div style="flex:1;min-width:0">
                    <div style="display:flex;justify-content:space-between;gap:6px">
                      <span class="badge badge-ready" style="font-size:11px">Полка ${esc(prod?.shelf || 'А-01')}</span>
                      <strong class="tabular">${fmtPrice(item.lineTotal)}</strong>
                    </div>
                    <div style="font-weight:800;font-size:14.5px;margin:4px 0">${esc(item.name)}</div>
                    <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:8px">
                      Заказано: <strong>${fmtQty(item.requestedQty, item.unit, item.weighted)}</strong>
                    </div>

                    ${item.weighted ? `
                      <div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">
                        <label style="font-size:12px;font-weight:700">Факт (кг):</label>
                        <input class="input tabular" style="width:96px;min-height:36px;padding:4px 8px" type="number" step="0.05" min="0.05"
                               value="${item.actualQty ?? item.requestedQty}"
                               data-action="picker-weight-change" data-order="${esc(activeOrder.id)}" data-product="${esc(item.productId)}" />
                      </div>
                    ` : ''}

                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                      <button class="btn btn-sm ${item.picked ? 'btn-primary' : 'btn-dark'}" style="flex:1"
                              data-action="picker-toggle-picked" data-order="${esc(activeOrder.id)}" data-product="${esc(item.productId)}">
                        ${icon('check', 15)} ${item.picked ? 'Собрано' : 'Подтвердить'}
                      </button>
                      <button class="btn btn-sm ${item.unavailable ? 'btn-danger' : 'btn-soft'}"
                              data-action="picker-toggle-unavail" data-order="${esc(activeOrder.id)}" data-product="${esc(item.productId)}">
                        Нет
                      </button>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}

            ${activeOrder.status === 'picking' ? `
              <button class="btn btn-primary btn-block" style="margin-top:12px;min-height:52px;font-size:16px"
                      data-action="picker-finish-order" data-id="${esc(activeOrder.id)}" ${allHandled ? '' : 'disabled'}>
                ${allHandled ? `${icon('checkCircle', 20)} Заказ собран — передать на выдачу` : `Обработайте все позиции (${handledCount}/${items.length})`}
              </button>
            ` : ''}
          `;
        })()}
      </main>
    </div>
  `;
}

// =========================================================================
// 3. PRO COURIER MOBILE APP (/courier)
// =========================================================================
export function renderCourierView(state, ui) {
  const courier = state.couriers.find((c) => c.id === ui.selectedCourierId) || state.couriers[0];
  const assigned = state.orders.filter((o) =>
    o.courierId === courier?.id && ['assigned_courier', 'delivering'].includes(o.status)
  );
  const completed = state.orders.filter((o) => o.courierId === courier?.id && o.status === 'delivered');

  return `
    <div class="staff-shell">
      <header class="staff-header">
        <div>
          <div style="font-size:11.5px;color:var(--lime);font-weight:700">КУРЬЕР · МИРА И ПАПА</div>
          <div style="font-size:17px;font-weight:800">${esc(courier?.name || 'Курьер')}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <select class="select" style="width:auto;min-height:36px;padding:4px 10px;background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.25);font-size:13px" data-action="courier-status-select" data-id="${esc(courier?.id || '')}">
            <option value="available" ${courier?.status === 'available' ? 'selected' : ''}>Свободен</option>
            <option value="busy" ${courier?.status === 'busy' ? 'selected' : ''}>Занят</option>
            <option value="offline" ${courier?.status === 'offline' ? 'selected' : ''}>Смена закрыта</option>
          </select>
          <button class="icon-btn" style="background:rgba(255,255,255,0.14);color:#fff" data-action="staff-logout" aria-label="Выйти">${icon('logout', 18)}</button>
        </div>
      </header>

      <main class="container" style="padding-top:14px">
        <div class="kpi-grid tabular" style="margin-bottom:14px">
          <div class="kpi-card"><div class="kpi-label">Активных доставок</div><div class="kpi-val">${assigned.length}</div></div>
          <div class="kpi-card"><div class="kpi-label">Выполнено за смену</div><div class="kpi-val" style="color:var(--green)">${completed.length}</div></div>
        </div>

        ${!assigned.length ? `
          <div class="card" style="text-align:center;padding:30px 18px">
            <div style="color:var(--green);margin-bottom:8px">${icon('truck', 38)}</div>
            <div style="font-weight:800;font-size:17px">Ожидаем назначение заказа</div>
            <div style="color:var(--text-muted);font-size:13.5px;margin-top:4px">Когда администратор назначит вам собранный заказ, он сразу появится здесь</div>
          </div>
        ` : assigned.map((o) => {
          const mapUrl = `https://yandex.ru/maps/?text=${encodeURIComponent(o.address || '')}`;
          return `
            <div class="card" style="margin-bottom:12px">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                <strong style="font-size:19px">${esc(o.id)}</strong>
                <span class="badge ${(CUSTOMER_STATUS_META[o.status] || {}).badge}">${esc((CUSTOMER_STATUS_META[o.status] || {}).label)}</span>
              </div>
              <div style="font-size:15px;font-weight:800;margin-bottom:4px">${esc(o.address)}${o.apartment ? `, кв. ${esc(o.apartment)}` : ''}</div>
              <div style="font-size:13px;color:var(--text-muted);margin-bottom:10px">
                ${o.entrance ? `Подъезд ${esc(o.entrance)}` : ''} ${o.floor ? `· Этаж ${esc(o.floor)}` : ''}<br/>
                Клиент: <strong>${esc(o.customerName)}</strong> · ${esc(o.customerPhone)}
                ${o.comment ? `<div style="margin-top:4px;color:var(--text)">${esc(o.comment)}</div>` : ''}
              </div>

              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
                ${o.customerPhone ? `<a class="btn btn-soft btn-sm" href="tel:${esc(o.customerPhone)}">${icon('phone', 15)} Позвонить</a>` : ''}
                <a class="btn btn-soft btn-sm" href="${mapUrl}" target="_blank" rel="noopener">${icon('map', 15)} Яндекс Карты</a>
                ${o.status === 'delivering' ? `
                  <button class="btn btn-soft btn-sm" data-action="courier-share-geo" data-id="${esc(o.id)}">
                    ${icon('nav', 15)} ${ui.geoSharingOrderId === o.id ? 'Геолокация вкл.' : 'Поделиться гео'}
                  </button>
                ` : ''}
              </div>

              <div style="padding:12px;border-radius:14px;background:var(--bg);margin-bottom:12px">
                <div style="font-size:12px;color:var(--text-muted);font-weight:700">Сумма к получению</div>
                <div class="tabular" style="font-size:24px;font-weight:800;color:var(--green-dark)">${fmtPrice(o.finalTotal)}</div>
                <div style="font-size:12.5px;margin-top:2px">Способ: <strong>${esc(o.paymentMethod)}</strong></div>
              </div>

              ${o.status === 'assigned_courier' ? `
                <button class="btn btn-primary btn-block" data-action="courier-pickup" data-id="${esc(o.id)}">
                  ${icon('package', 18)} Забрал у сборщика — выехал к клиенту
                </button>
              ` : `
                <form data-action="courier-complete" data-id="${esc(o.id)}">
                  <div class="grid-2">
                    <div class="field">
                      <label>Факт оплаты</label>
                      <select class="select" name="paidMethod">
                        <option value="card_courier" ${o.paymentMethod === 'card_courier' ? 'selected' : ''}>Картой курьеру</option>
                        <option value="cash" ${o.paymentMethod === 'cash' ? 'selected' : ''}>Наличными</option>
                        <option value="transfer" ${o.paymentMethod === 'transfer' ? 'selected' : ''}>Перевод СБП</option>
                      </select>
                    </div>
                    <div class="field">
                      <label>Код выдачи (если есть)</label>
                      <input class="input" name="deliveryCode" placeholder="4 цифры" maxlength="6" />
                    </div>
                  </div>
                  <button class="btn btn-primary btn-block" type="submit" style="min-height:50px">
                    ${icon('checkCircle', 18)} Подтвердить доставку и оплату
                  </button>
                </form>
              `}
            </div>
          `;
        }).join('')}

        ${completed.length ? `
          <div class="card">
            <div style="font-weight:800;margin-bottom:8px">История доставок (${completed.length})</div>
            ${completed.slice(0, 10).map((o) => `
              <div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0;border-bottom:1px solid var(--border)">
                <span><strong>${esc(o.id)}</strong> · ${esc(o.address)}</span>
                <strong class="tabular">${fmtPrice(o.finalTotal)}</strong>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </main>
    </div>
  `;
}
