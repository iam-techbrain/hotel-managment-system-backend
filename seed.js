import { fileURLToPath } from 'url';
import { getDb, queryOne, saveDatabase } from './database.js';
import {
  SEED_ROOMS,
  SEED_BOOKINGS,
  SEED_STAFF,
  SEED_STAFF_ATTENDANCE,
  SEED_DRIVER_TRIPS,
  SEED_MENU_ITEMS,
  SEED_RESTAURANT_ORDERS,
  SEED_COMPLAINTS,
  SEED_FEEDBACKS,
} from './utils/seedData.js';

export async function ensureSeeded(force = false) {
  const db = await getDb();

  if (force) {
    db.run('DELETE FROM rooms');
    db.run('DELETE FROM bookings');
    db.run('DELETE FROM staff');
    db.run('DELETE FROM staff_attendance');
    db.run('DELETE FROM driver_trips');
    db.run('DELETE FROM menu_items');
    db.run('DELETE FROM restaurant_orders');
    db.run('DELETE FROM complaints');
    db.run('DELETE FROM feedbacks');
  }

  const roomCount = queryOne(db, 'SELECT COUNT(*) AS count FROM rooms');
  if (!roomCount || roomCount.count === 0) {
    for (const r of SEED_ROOMS) {
      db.run(
        `INSERT INTO rooms (id, number, floor, type, price_per_night, status, housekeeping_note)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [r.id, r.number, r.floor, r.type, r.pricePerNight, r.status, r.housekeepingNote]
      );
    }
  }

  const bookingCount = queryOne(db, 'SELECT COUNT(*) AS count FROM bookings');
  if (!bookingCount || bookingCount.count === 0) {
    for (const b of SEED_BOOKINGS) {
      db.run(
        `INSERT INTO bookings (
          id, guest_name, phone, email, channel, source_label,
          room_number, room_type, booking_kind, event_name, event_type, time_slot,
          check_in, check_out, check_in_time, check_out_time, nights,
          guests_count, guest_details, base_amount, concession, amount,
          payment_status, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          b.id,
          b.guestName,
          b.phone,
          b.email || '',
          b.channel,
          b.sourceLabel,
          b.roomNumber,
          b.roomType,
          b.bookingKind || (b.roomNumber === '101' ? 'hall' : 'room'),
          b.eventName || '',
          b.eventType || '',
          b.timeSlot || '',
          b.checkIn,
          b.checkOut,
          b.checkInTime || '12:00 PM',
          b.checkOutTime || '11:00 AM',
          b.nights,
          b.guestsCount || 1,
          JSON.stringify(b.guestDetails || []),
          b.baseAmount ?? b.amount,
          b.concession ?? 0,
          b.amount,
          b.paymentStatus,
          b.status,
          b.notes || '',
        ]
      );
    }
  }

  const staffCount = queryOne(db, 'SELECT COUNT(*) AS count FROM staff');
  if (!staffCount || staffCount.count === 0) {
    for (const s of SEED_STAFF) {
      db.run(
        `INSERT INTO staff (
          id, name, phone, role, shift, attendance_status,
          attendance_date, check_in_time, vehicle_assigned, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          s.id,
          s.name,
          s.phone,
          s.role,
          s.shift,
          s.attendanceStatus,
          s.attendanceDate,
          s.checkInTime || '',
          s.vehicleAssigned || '',
          s.notes || '',
        ]
      );
    }
  }

  const tripCount = queryOne(db, 'SELECT COUNT(*) AS count FROM driver_trips');
  if (!tripCount || tripCount.count === 0) {
    for (const t of SEED_DRIVER_TRIPS) {
      db.run(
        `INSERT INTO driver_trips (
          id, driver_id, driver_name, vehicle_info, room_number,
          guest_name, guest_phone, trip_type, pickup_location, drop_location,
          dispatch_time, trip_date, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          t.id,
          t.driverId,
          t.driverName,
          t.vehicleInfo,
          t.roomNumber,
          t.guestName,
          t.guestPhone || '',
          t.tripType,
          t.pickupLocation,
          t.dropLocation,
          t.dispatchTime,
          t.tripDate,
          t.status,
          t.notes || '',
        ]
      );
    }
  }

  const menuCount = queryOne(db, 'SELECT COUNT(*) AS count FROM menu_items');
  if (!menuCount || menuCount.count === 0) {
    for (const m of SEED_MENU_ITEMS) {
      db.run(
        `INSERT INTO menu_items (id, name, category, price, diet_type, available, prep_time)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          m.id,
          m.name,
          m.category,
          m.price,
          m.dietType || 'Veg',
          m.available ? 1 : 0,
          m.prepTime || '15 min',
        ]
      );
    }
  }

  const orderCount = queryOne(db, 'SELECT COUNT(*) AS count FROM restaurant_orders');
  if (!orderCount || orderCount.count === 0) {
    for (const o of SEED_RESTAURANT_ORDERS) {
      db.run(
        `INSERT INTO restaurant_orders (
          id, order_for, room_number, guest_name, items,
          total_amount, payment_status, status, order_time, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          o.id,
          o.orderFor,
          o.roomNumber || '',
          o.guestName,
          JSON.stringify(o.items || []),
          o.totalAmount,
          o.paymentStatus,
          o.status,
          o.orderTime,
          o.notes || '',
        ]
      );
    }
  }

  const complaintCount = queryOne(db, 'SELECT COUNT(*) AS count FROM complaints');
  if (!complaintCount || complaintCount.count === 0) {
    for (const c of SEED_COMPLAINTS) {
      db.run(
        `INSERT INTO complaints (
          id, room_number, guest_name, category, priority,
          description, assigned_to, status, created_at, resolution_note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          c.id,
          c.roomNumber,
          c.guestName,
          c.category,
          c.priority,
          c.description,
          c.assignedTo || '',
          c.status,
          c.createdAt,
          c.resolutionNote || '',
        ]
      );
    }
  }

  const feedbackCount = queryOne(db, 'SELECT COUNT(*) AS count FROM feedbacks');
  if (!feedbackCount || feedbackCount.count === 0) {
    for (const f of SEED_FEEDBACKS) {
      db.run(
        `INSERT INTO feedbacks (
          id, guest_name, room_number, rating, cleanliness_rating,
          staff_rating, dining_rating, highlight_tag, comment,
          submitted_date, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          f.id,
          f.guestName,
          f.roomNumber,
          f.rating,
          f.cleanlinessRating ?? f.rating,
          f.staffRating ?? f.rating,
          f.diningRating ?? f.rating,
          f.highlightTag || 'Overall Stay',
          f.comment,
          f.submittedDate,
          f.status || 'New',
        ]
      );
    }
  }

  const attendanceCount = queryOne(
    db,
    'SELECT COUNT(*) AS count FROM staff_attendance'
  );
  if (!attendanceCount || attendanceCount.count === 0) {
    for (const a of SEED_STAFF_ATTENDANCE) {
      db.run(
        `INSERT INTO staff_attendance (
          id, staff_id, month, present_count, half_day_count,
          absent_count, on_leave_count, attendance_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          a.id,
          a.staffId,
          a.month,
          a.presentCount,
          a.halfDayCount,
          a.absentCount,
          a.onLeaveCount,
          JSON.stringify(a.records || {}),
        ]
      );
    }
  }

  saveDatabase();
}

const isCli =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isCli) {
  ensureSeeded(true)
    .then(() => {
      console.log('SQLite database seeded successfully.');
    })
    .catch((err) => {
      console.error('Failed to seed database:', err);
      process.exitCode = 1;
    });
}
