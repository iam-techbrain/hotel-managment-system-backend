import { getDb, queryAll, queryOne, runQuery } from '../database.js';

function mapTrip(row) {
  if (!row) return null;
  return {
    id: row.id,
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
  const id = data.id || `TRP-${Math.floor(310 + Math.random() * 680)}`;
  runQuery(
    db,
    `INSERT INTO driver_trips (
      id, driver_id, driver_name, vehicle_info, room_number,
      guest_name, guest_phone, trip_type, pickup_location, drop_location,
      dispatch_time, trip_date, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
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
      data.tripDate || '2026-12-04',
      data.status || 'En Route',
      data.notes || '',
    ]
  );
  return mapTrip(queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]));
}

export async function updateDriverTripStatus(id, status) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(db, 'UPDATE driver_trips SET status = ? WHERE id = ?', [status, id]);
  return mapTrip(queryOne(db, 'SELECT * FROM driver_trips WHERE id = ?', [id]));
}
