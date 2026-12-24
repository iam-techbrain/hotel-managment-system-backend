import {
  getDb,
  queryAll,
  queryOne,
  runQuery,
  generateSequentialId,
  generateUuid,
  assertTableUnlocked,
} from '../database.js';

function parseGuestDetails(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapBooking(row) {
  if (!row) return null;
  const bookingKind =
    row.booking_kind || (row.room_type === 'Hall' ? 'hall' : 'room');
  return {
    id: row.id,
    code: row.code || row.id,
    guestName: row.guest_name,
    phone: row.phone,
    email: row.email,
    channel: row.channel,
    sourceLabel: row.source_label,
    roomNumber: row.room_number,
    roomType: row.room_type,
    bookingKind,
    eventName: row.event_name || '',
    eventType: row.event_type || '',
    timeSlot: row.time_slot || '',
    checkIn: row.check_in,
    checkOut: row.check_out,
    checkInTime: row.check_in_time || '12:00 PM',
    checkOutTime: row.check_out_time || '11:00 AM',
    nights: row.nights,
    guestsCount: row.guests_count,
    guestDetails: parseGuestDetails(row.guest_details),
    baseAmount: row.base_amount,
    concession: row.concession,
    amount: row.amount,
    paymentStatus: row.payment_status,
    status: row.status,
    hasDriver: Boolean(row.has_driver),
    driverServices: parseGuestDetails(row.driver_services_json),
    hasCanteen: Boolean(row.has_canteen),
    canteenOrders: parseGuestDetails(row.canteen_orders_json),
    groupId: row.group_id || '',
    groupName: row.group_name || '',
    paymentMode: row.payment_mode || 'Cash',
    transactionId: row.transaction_id || '',
    advanceAmount: Number(row.advance_amount || 0),
    companyName: row.company_name || '',
    companyGstin: row.company_gstin || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
    notes: row.notes,
  };
}

export async function findActiveBookingIdForRoom(roomNumber) {
  if (!roomNumber) return '';
  const db = await getDb();
  const row = queryOne(
    db,
    `SELECT id FROM bookings
     WHERE room_number = ? AND status IN ('Checked-In', 'Confirmed')
     ORDER BY CASE WHEN status = 'Checked-In' THEN 0 ELSE 1 END, rowid DESC
     LIMIT 1`,
    [String(roomNumber).trim()]
  );
  return row?.id || '';
}

export async function syncBookingServices(bookingId) {
  if (!bookingId) return;
  const db = await getDb();
  const trips = queryAll(
    db,
    'SELECT * FROM driver_trips WHERE booking_id = ? ORDER BY rowid DESC',
    [bookingId]
  ).map((t) => ({
    id: t.id,
    driverId: t.driver_id,
    driverName: t.driver_name,
    tripType: t.trip_type,
    pickupLocation: t.pickup_location,
    dropLocation: t.drop_location,
    tripDate: t.trip_date,
    dispatchTime: t.dispatch_time,
    status: t.status,
    isFree: t.is_free === undefined ? true : Boolean(t.is_free),
    amount: Number(t.amount || 0),
  }));

  const orders = queryAll(
    db,
    'SELECT * FROM restaurant_orders WHERE booking_id = ? ORDER BY rowid DESC',
    [bookingId]
  ).map((o) => {
    let items = [];
    try {
      items = o.items ? JSON.parse(o.items) : [];
    } catch {
      items = [];
    }
    return {
      id: o.id,
      items,
      totalAmount: o.total_amount,
      paymentStatus: o.payment_status,
      status: o.status,
      orderDate: o.order_date || '',
      orderTime: o.order_time,
      notes: o.notes || '',
    };
  });

  runQuery(
    db,
    `UPDATE bookings
     SET has_driver = ?, driver_services_json = ?, has_canteen = ?, canteen_orders_json = ?
     WHERE id = ?`,
    [
      trips.length > 0 ? 1 : 0,
      JSON.stringify(trips),
      orders.length > 0 ? 1 : 0,
      JSON.stringify(orders),
      bookingId,
    ]
  );
}

export async function listBookings() {
  const db = await getDb();
  const rows = queryAll(
    db,
    'SELECT * FROM bookings WHERE COALESCE(is_deleted, 0) = 0 ORDER BY check_in DESC, rowid DESC'
  );
  return rows.map(mapBooking);
}

export async function getBookingById(id) {
  const db = await getDb();
  return mapBooking(
    queryOne(
      db,
      'SELECT * FROM bookings WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      [id]
    )
  );
}

export async function createBooking(payload) {
  await assertTableUnlocked('bookings');
  const db = await getDb();
  const isHall =
    payload.bookingKind === 'hall' ||
    payload.roomType === 'Hall';
  const prefix = isHall ? 'HALL' : 'WLK';
  const id = generateUuid();
  const code = payload.code || generateSequentialId(db, 'bookings', prefix, 'code');
  const nowIso = new Date().toISOString();

  runQuery(
    db,
    `INSERT INTO bookings (
      id, code, guest_name, phone, email, channel, source_label,
      room_number, room_type, booking_kind, event_name, event_type, time_slot,
      check_in, check_out, check_in_time, check_out_time, nights,
      guests_count, guest_details, base_amount, concession, amount,
      payment_status, status, group_id, group_name, payment_mode, transaction_id,
      advance_amount, company_name, company_gstin, created_at, updated_at, is_deleted, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      id,
      code,
      payload.guestName,
      payload.phone,
      payload.email || '',
      payload.channel || 'DIRECT',
      payload.sourceLabel || 'Walk-in',
      isHall ? payload.roomNumber || '101' : payload.roomNumber,
      isHall ? 'Hall' : payload.roomType,
      isHall ? 'hall' : 'room',
      payload.eventName || '',
      payload.eventType || '',
      payload.timeSlot || '',
      payload.checkIn,
      payload.checkOut || payload.checkIn,
      payload.checkInTime || '12:00 PM',
      payload.checkOutTime || '11:00 AM',
      Number(payload.nights) || 1,
      Number(payload.guestsCount) || 1,
      JSON.stringify(payload.guestDetails || []),
      Number(payload.baseAmount ?? payload.amount) || 0,
      Number(payload.concession) || 0,
      Number(payload.amount) || 0,
      payload.paymentStatus || 'Paid',
      payload.status || (isHall ? 'Confirmed' : 'Checked-In'),
      payload.groupId || '',
      payload.groupName || '',
      payload.paymentMode || 'Cash',
      payload.transactionId || '',
      Number(payload.advanceAmount) || 0,
      payload.companyName ? String(payload.companyName).trim() : '',
      payload.companyGstin ? String(payload.companyGstin).trim().toUpperCase() : '',
      nowIso,
      nowIso,
      payload.notes || '',
    ]
  );

  return getBookingById(id);
}

export async function updateBookingFields(id, fields) {
  const db = await getDb();
  const existing = await getBookingById(id);
  if (!existing) return null;

  const status = fields.status ?? existing.status;
  const paymentStatus = fields.paymentStatus ?? existing.paymentStatus;
  const paymentMode = fields.paymentMode ?? existing.paymentMode ?? 'Cash';
  const transactionId = fields.transactionId ?? existing.transactionId ?? '';

  runQuery(
    db,
    'UPDATE bookings SET status = ?, payment_status = ?, payment_mode = ?, transaction_id = ? WHERE id = ?',
    [status, paymentStatus, paymentMode, transactionId, id]
  );

  return getBookingById(id);
}

export async function updateBooking(id, patch) {
  const db = await getDb();
  const existing = await getBookingById(id);
  if (!existing) return null;

  runQuery(
    db,
    `UPDATE bookings
     SET guest_name = ?, phone = ?, source_label = ?, channel = ?,
         room_number = ?, room_type = ?, check_in = ?, check_out = ?,
         nights = ?, guests_count = ?, base_amount = ?, concession = ?,
         amount = ?, payment_status = ?, status = ?,
         event_name = ?, event_type = ?, time_slot = ?,
         payment_mode = ?, transaction_id = ?,
         company_name = ?, company_gstin = ?, notes = ?
     WHERE id = ?`,
    [
      patch.guestName !== undefined ? patch.guestName : existing.guestName,
      patch.phone !== undefined ? patch.phone : existing.phone,
      patch.sourceLabel !== undefined ? patch.sourceLabel : existing.sourceLabel,
      patch.channel !== undefined ? patch.channel : existing.channel,
      patch.roomNumber !== undefined ? patch.roomNumber : existing.roomNumber,
      patch.roomType !== undefined ? patch.roomType : existing.roomType,
      patch.checkIn !== undefined ? patch.checkIn : existing.checkIn,
      patch.checkOut !== undefined ? patch.checkOut : existing.checkOut,
      patch.nights !== undefined ? Number(patch.nights) || 1 : existing.nights,
      patch.guestsCount !== undefined
        ? Number(patch.guestsCount) || 1
        : existing.guestsCount,
      patch.baseAmount !== undefined
        ? Number(patch.baseAmount) || 0
        : existing.baseAmount,
      patch.concession !== undefined
        ? Number(patch.concession) || 0
        : existing.concession,
      patch.amount !== undefined ? Number(patch.amount) || 0 : existing.amount,
      patch.paymentStatus !== undefined
        ? patch.paymentStatus
        : existing.paymentStatus,
      patch.status !== undefined ? patch.status : existing.status,
      patch.eventName !== undefined ? patch.eventName : existing.eventName,
      patch.eventType !== undefined ? patch.eventType : existing.eventType,
      patch.timeSlot !== undefined ? patch.timeSlot : existing.timeSlot,
      patch.paymentMode !== undefined
        ? patch.paymentMode
        : existing.paymentMode || 'Cash',
      patch.transactionId !== undefined
        ? patch.transactionId
        : existing.transactionId || '',
      patch.companyName !== undefined
        ? String(patch.companyName || '').trim()
        : existing.companyName || '',
      patch.companyGstin !== undefined
        ? String(patch.companyGstin || '').trim().toUpperCase()
        : existing.companyGstin || '',
      patch.notes !== undefined ? patch.notes : existing.notes,
      id,
    ]
  );

  return getBookingById(id);
}

export async function deleteBooking(id) {
  await assertTableUnlocked('bookings');
  const db = await getDb();
  const existing = await getBookingById(id);
  if (!existing) return null;

  const tripCount = queryOne(
    db,
    'SELECT COUNT(*) as cnt FROM driver_trips WHERE booking_id = ? AND COALESCE(is_deleted, 0) = 0',
    [id]
  );
  const orderCount = queryOne(
    db,
    'SELECT COUNT(*) as cnt FROM restaurant_orders WHERE booking_id = ? AND COALESCE(is_deleted, 0) = 0',
    [id]
  );

  if (
    existing.hasDriver ||
    existing.hasCanteen ||
    (tripCount?.cnt || 0) > 0 ||
    (orderCount?.cnt || 0) > 0
  ) {
    const err = new Error(
      `Cannot delete Booking #${id}: it has linked driver trips or cafeteria orders. Delete them first.`
    );
    err.status = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();
  runQuery(
    db,
    'UPDATE bookings SET is_deleted = 1, deleted_at = ?, updated_at = ? WHERE id = ?',
    [nowIso, nowIso, id]
  );
  return existing;
}

function mapGroupPayment(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code || row.id,
    groupId: row.group_id,
    groupName: row.group_name || '',
    amount: Number(row.amount || 0),
    paymentMode: row.payment_mode || 'Cash',
    transactionId: row.transaction_id || '',
    paymentDate: row.payment_date || '',
    note: row.note || '',
    createdAt: row.created_at || '',
  };
}

export async function listGroupPayments(groupId = '') {
  const db = await getDb();
  const rows = groupId
    ? queryAll(
        db,
        'SELECT * FROM group_payments WHERE group_id = ? ORDER BY rowid DESC',
        [groupId]
      )
    : queryAll(db, 'SELECT * FROM group_payments ORDER BY rowid DESC');
  return rows.map(mapGroupPayment);
}

export async function addGroupPayment(payload) {
  await assertTableUnlocked('group_payments');
  const db = await getDb();
  const id = generateUuid();
  const code = payload.code || generateSequentialId(db, 'group_payments', 'GPAY', 'code');
  const createdAt = new Date().toISOString();
  const paymentDate = payload.paymentDate || createdAt.slice(0, 10);

  runQuery(
    db,
    `INSERT INTO group_payments (
      id, code, group_id, group_name, amount, payment_mode,
      transaction_id, payment_date, note, created_at, updated_at, is_deleted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      code,
      payload.groupId,
      payload.groupName || '',
      Math.max(0, Number(payload.amount) || 0),
      payload.paymentMode || 'Cash',
      payload.transactionId || '',
      paymentDate,
      payload.note || '',
      createdAt,
      createdAt,
    ]
  );

  return mapGroupPayment(
    queryOne(db, 'SELECT * FROM group_payments WHERE id = ?', [id])
  );
}

export async function checkRoomOverlap(roomNumber, checkIn, checkOut) {
  const db = await getDb();
  const existing = queryAll(
    db,
    `SELECT id, guest_name, check_in, check_out FROM bookings
     WHERE room_number = ?
       AND COALESCE(is_deleted, 0) = 0
       AND status IN ('Confirmed', 'Checked-In')
       AND check_in < ?
       AND check_out > ?`,
    [String(roomNumber), checkOut, checkIn]
  );
  return existing;
}

export async function listBookingsByGroupId(groupId) {
  const db = await getDb();
  const rows = queryAll(
    db,
    'SELECT * FROM bookings WHERE group_id = ? ORDER BY room_number ASC',
    [groupId]
  );
  return rows.map(mapBooking);
}
