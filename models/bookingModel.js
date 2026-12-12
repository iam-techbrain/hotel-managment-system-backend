import { getDb, queryAll, queryOne, runQuery, generateUid } from '../database.js';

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
    row.booking_kind || (row.room_number === '101' || row.room_type === 'Hall' ? 'hall' : 'room');
  return {
    id: row.id,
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
  const rows = queryAll(db, 'SELECT * FROM bookings ORDER BY check_in DESC, rowid DESC');
  return rows.map(mapBooking);
}

export async function getBookingById(id) {
  const db = await getDb();
  return mapBooking(queryOne(db, 'SELECT * FROM bookings WHERE id = ?', [id]));
}

export async function createBooking(payload) {
  const db = await getDb();
  const isHall =
    payload.bookingKind === 'hall' ||
    payload.roomNumber === '101' ||
    payload.roomType === 'Hall';
  const id = payload.id || generateUid(isHall ? 'HALL' : 'WLK');

  runQuery(
    db,
    `INSERT INTO bookings (
      id, guest_name, phone, email, channel, source_label,
      room_number, room_type, booking_kind, event_name, event_type, time_slot,
      check_in, check_out, check_in_time, check_out_time, nights,
      guests_count, guest_details, base_amount, concession, amount,
      payment_status, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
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

  runQuery(
    db,
    'UPDATE bookings SET status = ?, payment_status = ? WHERE id = ?',
    [status, paymentStatus, id]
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
         event_name = ?, event_type = ?, time_slot = ?, notes = ?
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
      patch.notes !== undefined ? patch.notes : existing.notes,
      id,
    ]
  );

  return getBookingById(id);
}

export async function deleteBooking(id) {
  const db = await getDb();
  const existing = await getBookingById(id);
  if (!existing) return null;

  const tripCount = queryOne(
    db,
    'SELECT COUNT(*) as cnt FROM driver_trips WHERE booking_id = ?',
    [id]
  );
  const orderCount = queryOne(
    db,
    'SELECT COUNT(*) as cnt FROM restaurant_orders WHERE booking_id = ?',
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

  runQuery(db, 'DELETE FROM bookings WHERE id = ?', [id]);
  return existing;
}
