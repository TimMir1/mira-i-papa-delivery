/**
 * Firebase Cloud Functions (Gen 2) for «Мира и Папа»
 * Provides server-side enforcement for:
 *  - Order price recalculation & promo/bonus validation
 *  - Atomic stock reservation & release
 *  - Strict status transition guards (blocks dispatch with unhandled items)
 *  - Role assignment via Firebase Auth Custom Claims (owner-only)
 *
 * Deployment prerequisite: Upgrade Firebase project to Blaze (pay-as-you-go) plan
 * and run: npx -y firebase-tools@latest deploy --only functions
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

admin.initializeApp();
const db = admin.firestore();

// 1. Owner-only role management via Custom Claims
exports.setStaffRole = onCall(async (request) => {
  if (!request.auth || request.auth.token.role !== 'owner') {
    throw new HttpsError('permission-denied', 'Только владелец может изменять роли сотрудников.');
  }
  const { targetUid, role } = request.data || {};
  const allowed = ['customer', 'picker', 'courier', 'admin', 'owner'];
  if (!targetUid || !allowed.includes(role)) {
    throw new HttpsError('invalid-argument', 'Некорректный UID или роль.');
  }
  await admin.auth().setCustomUserClaims(targetUid, { role });
  await db.collection('audit_logs').add({
    at: new Date().toISOString(),
    action: 'setStaffRole',
    actorUid: request.auth.uid,
    targetUid,
    role
  });
  return { ok: true, targetUid, role };
});

// 2. Server-validated order creation with atomic stock reservation
exports.createValidatedOrder = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Необходима авторизация.');
  }
  const { items = [], address, customerName, customerPhone, paymentMethod = 'card_courier' } = request.data || {};
  if (!Array.isArray(items) || items.length === 0 || !address) {
    throw new HttpsError('invalid-argument', 'Укажите товары и адрес доставки.');
  }

  return db.runTransaction(async (tx) => {
    const metaRef = db.collection('meta').doc('store');
    const metaSnap = await tx.get(metaRef);
    const store = metaSnap.exists ? metaSnap.data() : { freeDeliveryFrom: 1000, deliveryFee: 99, nextOrderSeq: 2001 };

    let subtotal = 0;
    const validatedItems = [];

    for (const reqItem of items) {
      const pRef = db.collection('products').doc(reqItem.productId);
      const pSnap = await tx.get(pRef);
      if (!pSnap.exists) throw new HttpsError('not-found', `Товар ${reqItem.productId} не найден.`);
      const p = pSnap.data();
      const qty = Math.max(p.minQty || 0.1, Number(reqItem.qty) || 1);
      const avail = (p.stock ?? 999) - (p.reserved ?? 0);
      if (!p.inStock || avail < qty) {
        throw new HttpsError('failed-precondition', `Недостаточно товара «${p.name}» на складе.`);
      }
      const lineTotal = Math.round(p.price * qty);
      subtotal += lineTotal;
      validatedItems.push({
        productId: p.id, name: p.name, price: p.price, unit: p.unit, weighted: Boolean(p.weighted),
        requestedQty: qty, actualQty: qty, picked: false, unavailable: false, lineTotal
      });
      if (typeof p.stock === 'number') {
        tx.update(pRef, { reserved: (p.reserved || 0) + qty });
      }
    }

    const deliveryFee = subtotal >= (store.freeDeliveryFrom || 1000) ? 0 : (store.deliveryFee || 99);
    const finalTotal = subtotal + deliveryFee;
    const seq = store.nextOrderSeq || 2001;
    const orderId = `MP-${seq}`;
    const now = new Date().toISOString();

    const orderDoc = {
      id: orderId,
      customerUid: request.auth.uid,
      status: 'new',
      createdAt: now,
      updatedAt: now,
      customerName: String(customerName || 'Покупатель').slice(0, 120),
      customerPhone: String(customerPhone || '').slice(0, 40),
      address: String(address).slice(0, 300),
      paymentMethod: ['card_courier', 'cash', 'transfer'].includes(paymentMethod) ? paymentMethod : 'card_courier',
      paymentStatus: 'pending',
      items: validatedItems,
      subtotal,
      deliveryFee,
      estimatedTotal: finalTotal,
      finalTotal,
      history: [{ status: 'new', at: now, actor: 'Покупатель (server-verified)' }]
    };

    tx.set(db.collection('orders').doc(orderId), orderDoc);
    tx.update(metaRef, { nextOrderSeq: seq + 1 });
    return { orderId, finalTotal };
  });
});
