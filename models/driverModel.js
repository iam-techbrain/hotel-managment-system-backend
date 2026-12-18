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

function mapTrip(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code || row.id,
    bookingId: row.booking_id || '',
    driverId: row.driver_id,
    driverName: row.driver_name,
    vehicleInfo: row.vehicle_info,
    roomNumber: row.room_number,
    guestName: row.guest_name,
    guestPhone: row.guest_phone,
    tripType: row.trip_type,
    pickupLocation: row.pickup_location,
    dropLocation: row.drop_location,
    dispatchTime: row.dispatch_time,
    tripDate: row.trip_date,
    status: row.status,
    notes: row.notes,
    isFree: row.is_free === undefined ? true : Boolean(row.is_free),
    amount: Number(row.amount || 0),
    paymentMode: row.payment_mode || 'Cash',
    transactionId: row.transaction_id || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  };
}

export async function listDriverTrips() {
  const db = await getDb();
  const rows = queryAll(
    db,
    'SELECT * FROM driver_trips WHERE COALESCE(is_deleted, 0) = 0 ORDER BY rowid DESC'
  );
  return rows.map(mapTrip);
}

export async function createDriverTrip(data) {
  await assertTableUnlocked('driver_trips');
  const db = await getDb();
  const id = generateUuid();
  const code = data.code || generateSequentialId(db, 'driver_trips', 'TRP', 'code');
  const nowIso = new Date().toISOString();
  const bookingId =
    (data.bookingId || '').trim() ||
    (await findActiveBookingIdForRoom(data.roomNumber));
  const isFree = data.isFree !== undefined ? Boolean(data.isFree) : true;
  const amount = isFree ? 0 : Math.max(0, Number(data.amount) || 0);
  runQuery(
    db,
    `INSERT INTO driver_trips (
      id, code, booking_id, driver_id, driver_name, vehicle_info, room_number,
      guest_name, guest_phone, trip_type, pickup_location, drop_location,
      dispatch_time, trip_date, status, notes, is_free, amount,
      payment_mode, transaction_id, created_at, updated_at, is_deleted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      code,
      bookingId,
      data.driverId,
      data.driverName,
      data.vehicleInfo || '',
      data.roomNumber,
      data.guestName,
      data.guestPhone || '',
      data.tripType || 'Airport Pickup',
      data.pickupLocation,
      data.dropLocation,
      data.dispatchTime ||
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      data.tripDate || new Date().toISOString().slice(0, 10),
      data.status || 'En Route',
      data.notes || '',
      isFree ? 1 : 0,
      amount,
      data.paymentMode || 'Cash',
      data.transactionId || '',
      nowIso,
      nowIso,
    ]
  );
  if (bookingId) await syncBookingServices(bookingId);
  return mapTrip(queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]));
}

export async function updateDriverTripStatus(id, status) {
  await assertTableUnlocked('driver_trips');
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(db, 'UPDATE driver_trips SET status = ?, updated_at = ? WHERE id = ?', [
    status,
    new Date().toISOString(),
    id,
  ]);
  if (existing.booking_id) await syncBookingServices(existing.booking_id);
  return mapTrip(queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]));
}

export async function updateDriverTrip(id, patch) {
  await assertTableUnlocked('driver_trips');
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]);
  if (!existing) return null;

  const nextIsFree =
    patch.isFree !== undefined
      ? Boolean(patch.isFree)
      : existing.is_free === undefined
        ? true
        : Boolean(existing.is_free);
  const nextAmount = nextIsFree
    ? 0
    : Math.max(
        0,
        Number(patch.amount !== undefined ? patch.amount : existing.amount) || 0
      );

  runQuery(
    db,
    `UPDATE driver_trips
     SET driver_id = ?, driver_name = ?, vehicle_info = ?, room_number = ?,
         guest_name = ?, guest_phone = ?, trip_type = ?,
         pickup_location = ?, drop_location = ?, dispatch_time = ?,
         trip_date = ?, status = ?, notes = ?, is_free = ?, amount = ?,
         payment_mode = ?, transaction_id = ?
     WHERE id = ?`,
    [
      patch.driverId !== undefined ? patch.driverId : existing.driver_id,
      patch.driverName !== undefined ? patch.driverName : existing.driver_name,
      patch.vehicleInfo !== undefined ? patch.vehicleInfo : existing.vehicle_info,
      patch.roomNumber !== undefined ? patch.roomNumber : existing.room_number,
      patch.guestName !== undefined ? patch.guestName : existing.guest_name,
      patch.guestPhone !== undefined ? patch.guestPhone : existing.guest_phone,
      patch.tripType !== undefined ? patch.tripType : existing.trip_type,
      patch.pickupLocation !== undefined
        ? patch.pickupLocation
        : existing.pickup_location,
      patch.dropLocation !== undefined
        ? patch.dropLocation
        : existing.drop_location,
      patch.dispatchTime !== undefined
        ? patch.dispatchTime
        : existing.dispatch_time,
      patch.tripDate !== undefined ? patch.tripDate : existing.trip_date,
      patch.status !== undefined ? patch.status : existing.status,
      patch.notes !== undefined ? patch.notes : existing.notes,
      nextIsFree ? 1 : 0,
      nextAmount,
      patch.paymentMode !== undefined ? patch.paymentMode : (existing.payment_mode || 'Cash'),
      patch.transactionId !== undefined ? patch.transactionId : (existing.transaction_id || ''),
      id,
    ]
  );
  if (existing.booking_id) await syncBookingServices(existing.booking_id);

  return mapTrip(queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]));
}

export async function deleteDriverTrip(id) {
  await assertTableUnlocked('driver_trips');
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]);
  if (!existing) return null;
  const nowIso = new Date().toISOString();
  runQuery(
    db,
    'UPDATE driver_trips SET is_deleted = 1, deleted_at = ?, updated_at = ? WHERE id = ?',
    [nowIso, nowIso, id]
  );
  if (existing.booking_id) await syncBookingServices(existing.booking_id);
  return { deleted: true, id };
}
