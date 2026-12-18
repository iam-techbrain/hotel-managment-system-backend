import {
  getDb,
  queryAll,
  queryOne,
  runQuery,
  generateSequentialId,
  generateUuid,
  assertTableUnlocked,
} from '../database.js';
import {
  findActiveBookingIdForRoom,
  syncBookingServices,
} from './bookingModel.js';

function mapMenuItem(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    price: row.price,
    dietType: row.diet_type,
    available: Boolean(row.available),
    prepTime: row.prep_time,
  };
}

function mapOrder(row) {
  if (!row) return null;
  let items = [];
  try {
    items = row.items ? JSON.parse(row.items) : [];
  } catch {
    items = [];
  }
  return {
    id: row.id,
    code: row.code || row.id,
    bookingId: row.booking_id || '',
    orderFor: row.order_for,
    roomNumber: row.room_number,
    guestName: row.guest_name,
    items,
    totalAmount: row.total_amount,
    paymentStatus: row.payment_status,
    status: row.status,
    orderDate: row.order_date || '',
    orderTime: row.order_time,
    notes: row.notes,
    paymentMode: row.payment_mode || 'Cash',
    transactionId: row.transaction_id || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  };
}

export async function listMenuItems() {
  const db = await getDb();
  const rows = queryAll(
    db,
    'SELECT * FROM menu_items WHERE COALESCE(is_deleted, 0) = 0 ORDER BY category ASC, name ASC'
  );
  return rows.map(mapMenuItem);
}

export async function createMenuItem(data) {
  await assertTableUnlocked('menu_items');
  const db = await getDb();
  const id = generateUuid();
  const code = data.code || generateSequentialId(db, 'menu_items', 'MENU', 'code');
  const nowIso = new Date().toISOString();
  runQuery(
    db,
    `INSERT INTO menu_items (id, code, name, category, price, diet_type, available, prep_time, created_at, updated_at, is_deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      code,
      data.name,
      data.category || 'Main Course',
      Number(data.price) || 0,
      data.dietType || 'Veg',
      data.available === false ? 0 : 1,
      data.prepTime || '15 min',
      nowIso,
      nowIso,
    ]
  );
  return mapMenuItem(queryOne(db, 'SELECT * FROM menu_items WHERE id = ?', [id]));
}

export async function toggleMenuItemAvailability(id) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM menu_items WHERE id = ?', [id]);
  if (!existing) return null;

  const nextAvailable = existing.available ? 0 : 1;
  runQuery(db, 'UPDATE menu_items SET available = ? WHERE id = ?', [
    nextAvailable,
    id,
  ]);
  return mapMenuItem(queryOne(db, 'SELECT * FROM menu_items WHERE id = ?', [id]));
}

export async function listRestaurantOrders() {
  const db = await getDb();
  const rows = queryAll(
    db,
    'SELECT * FROM restaurant_orders WHERE COALESCE(is_deleted, 0) = 0 ORDER BY rowid DESC'
  );
  return rows.map(mapOrder);
}

export async function createRestaurantOrder(data) {
  await assertTableUnlocked('restaurant_orders');
  const db = await getDb();
  const id = generateUuid();
  const code = data.code || generateSequentialId(db, 'restaurant_orders', 'ORD', 'code');
  const nowIso = new Date().toISOString();
  const items = Array.isArray(data.items) ? data.items : [];
  const totalAmount =
    Number(data.totalAmount) ||
    items.reduce((sum, it) => sum + Number(it.price || 0) * Number(it.qty || 1), 0);
  const bookingId =
    (data.bookingId || '').trim() ||
    (data.orderFor === 'Room' && data.roomNumber
      ? await findActiveBookingIdForRoom(data.roomNumber)
      : '');
  const orderDate = data.orderDate || new Date().toISOString().slice(0, 10);

  runQuery(
    db,
    `INSERT INTO restaurant_orders (
      id, code, booking_id, order_for, room_number, guest_name, items,
      total_amount, payment_status, status, order_date, order_time, notes,
      payment_mode, transaction_id, created_at, updated_at, is_deleted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      code,
      bookingId,
      data.orderFor,
      data.roomNumber || '',
      data.guestName,
      JSON.stringify(items),
      totalAmount,
      data.paymentStatus || (data.roomNumber ? 'Room Bill' : 'Pending'),
      data.status || 'Pending',
      orderDate,
      data.orderTime ||
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      data.notes || '',
      data.paymentMode || 'Cash',
      data.transactionId || '',
      nowIso,
      nowIso,
    ]
  );
  if (bookingId) await syncBookingServices(bookingId);
  return mapOrder(
    queryOne(db, 'SELECT * FROM restaurant_orders WHERE id = ?', [id])
  );
}

export async function updateRestaurantOrderStatus(
  id,
  status,
  paymentStatus,
  paymentMode,
  transactionId
) {
  const db = await getDb();
  const existing = queryOne(
    db,
    'SELECT * FROM restaurant_orders WHERE id = ?',
    [id]
  );
  if (!existing) return null;

  const nextStatus = status || existing.status;
  const nextPayment = paymentStatus || existing.payment_status;
  const nextMode =
    paymentMode !== undefined ? paymentMode : existing.payment_mode || 'Cash';
  const nextTxn =
    transactionId !== undefined
      ? transactionId
      : existing.transaction_id || '';
  runQuery(
    db,
    'UPDATE restaurant_orders SET status = ?, payment_status = ?, payment_mode = ?, transaction_id = ? WHERE id = ?',
    [nextStatus, nextPayment, nextMode, nextTxn, id]
  );
  if (existing.booking_id) await syncBookingServices(existing.booking_id);
  return mapOrder(
    queryOne(db, 'SELECT * FROM restaurant_orders WHERE id = ?', [id])
  );
}

export async function updateMenuItem(id, patch) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM menu_items WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(
    db,
    `UPDATE menu_items
     SET name = ?, category = ?, price = ?, diet_type = ?, prep_time = ?, available = ?
     WHERE id = ?`,
    [
      patch.name !== undefined ? patch.name : existing.name,
      patch.category !== undefined ? patch.category : existing.category,
      patch.price !== undefined ? Number(patch.price) || 0 : existing.price,
      patch.dietType !== undefined ? patch.dietType : existing.diet_type,
      patch.prepTime !== undefined ? patch.prepTime : existing.prep_time,
      patch.available !== undefined ? (patch.available ? 1 : 0) : existing.available,
      id,
    ]
  );
  return mapMenuItem(queryOne(db, 'SELECT * FROM menu_items WHERE id = ?', [id]));
}

export async function deleteMenuItem(id) {
  await assertTableUnlocked('menu_items');
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM menu_items WHERE id = ?', [id]);
  if (!existing) return null;
  const nowIso = new Date().toISOString();
  runQuery(
    db,
    'UPDATE menu_items SET is_deleted = 1, deleted_at = ?, updated_at = ? WHERE id = ?',
    [nowIso, nowIso, id]
  );
  return { deleted: true, id };
}

export async function updateRestaurantOrder(id, patch) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM restaurant_orders WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(
    db,
    `UPDATE restaurant_orders
     SET order_for = ?, room_number = ?, guest_name = ?, total_amount = ?,
         payment_status = ?, status = ?, notes = ?, payment_mode = ?, transaction_id = ?
     WHERE id = ?`,
    [
      patch.orderFor !== undefined ? patch.orderFor : existing.order_for,
      patch.roomNumber !== undefined ? patch.roomNumber : existing.room_number,
      patch.guestName !== undefined ? patch.guestName : existing.guest_name,
      patch.totalAmount !== undefined
        ? Number(patch.totalAmount) || 0
        : existing.total_amount,
      patch.paymentStatus !== undefined
        ? patch.paymentStatus
        : existing.payment_status,
      patch.status !== undefined ? patch.status : existing.status,
      patch.notes !== undefined ? patch.notes : existing.notes,
      patch.paymentMode !== undefined ? patch.paymentMode : (existing.payment_mode || 'Cash'),
      patch.transactionId !== undefined ? patch.transactionId : (existing.transaction_id || ''),
      id,
    ]
  );
  return mapOrder(queryOne(db, 'SELECT * FROM restaurant_orders WHERE id = ?', [id]));
}

export async function deleteRestaurantOrder(id) {
  await assertTableUnlocked('restaurant_orders');
  const db = await getDb();
  const existing = queryOne(
    db,
    'SELECT * FROM restaurant_orders WHERE id = ?',
    [id]
  );
  if (!existing) return null;
  const nowIso = new Date().toISOString();
  runQuery(
    db,
    'UPDATE restaurant_orders SET is_deleted = 1, deleted_at = ?, updated_at = ? WHERE id = ?',
    [nowIso, nowIso, id]
  );
  if (existing.booking_id) await syncBookingServices(existing.booking_id);
  return { deleted: true, id };
}
