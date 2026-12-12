import { getDb, queryAll, queryOne, runQuery, generateUid } from '../database.js';
import {
  findActiveBookingIdForRoom,
  syncBookingServices,
} from './bookingModel.js';

function mapTrip(row) {
  if (!row) return null;
  return {
    id: row.id,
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
  };
}

export async function listDriverTrips() {
  const db = await getDb();
  const rows = queryAll(db, 'SELECT * FROM driver_trips ORDER BY rowid DESC');
  return rows.map(mapTrip);
}

export async function createDriverTrip(data) {
  const db = await getDb();
  const id = data.id || generateUid('TRP');
  const bookingId =
    (data.bookingId || '').trim() ||
    (await findActiveBookingIdForRoom(data.roomNumber));
  runQuery(
    db,
    `INSERT INTO driver_trips (
      id, booking_id, driver_id, driver_name, vehicle_info, room_number,
      guest_name, guest_phone, trip_type, pickup_location, drop_location,
      dispatch_time, trip_date, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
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
    ]
  );
  if (bookingId) await syncBookingServices(bookingId);
  return mapTrip(queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]));
}

export async function updateDriverTripStatus(id, status) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(db, 'UPDATE driver_trips SET status = ? WHERE id = ?', [status, id]);
  if (existing.booking_id) await syncBookingServices(existing.booking_id);
  return mapTrip(queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]));
}

export async function updateDriverTrip(id, patch) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(
    db,
    `UPDATE driver_trips
     SET driver_id = ?, driver_name = ?, vehicle_info = ?, room_number = ?,
         guest_name = ?, guest_phone = ?, trip_type = ?,
         pickup_location = ?, drop_location = ?, dispatch_time = ?,
         trip_date = ?, status = ?, notes = ?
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
      id,
    ]
  );

  return mapTrip(queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]));
}

export async function deleteDriverTrip(id) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]);
  if (!existing) return null;
  runQuery(db, 'DELETE FROM driver_trips WHERE id = ?', [id]);
  if (existing.booking_id) await syncBookingServices(existing.booking_id);
  return { deleted: true, id };
}
