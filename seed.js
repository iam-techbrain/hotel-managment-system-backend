import { fileURLToPath } from 'url';
import {
  getDb,
  queryOne,
  saveDatabase,
  generateUuid,
  generateSequentialId,
  hashPassword,
} from './database.js';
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
  const nowIso = new Date().toISOString();

  if (force) {
    db.run('DELETE FROM rooms');
    db.run('DELETE FROM bookings');
    db.run("DELETE FROM users WHERE account_type = 'staff'");
    db.run('DELETE FROM staff_attendance');
    db.run('DELETE FROM driver_trips');
    db.run('DELETE FROM menu_items');
    db.run('DELETE FROM restaurant_orders');
    db.run('DELETE FROM complaints');
    db.run('DELETE FROM feedbacks');
    db.run('DELETE FROM store_items');
    db.run('DELETE FROM group_payments');
  }

  const roomCount = queryOne(db, 'SELECT COUNT(*) AS count FROM rooms');
  if (!roomCount || roomCount.count === 0) {
    for (const r of SEED_ROOMS) {
      db.run(
        `INSERT INTO rooms (id, code, number, floor, type, price_per_night, status, housekeeping_note, created_at, updated_at, is_deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          generateUuid(),
          `RM-${r.number}`,
          r.number,
          r.floor,
          r.type,
          r.pricePerNight,
          r.status,
          r.housekeepingNote,
          nowIso,
          nowIso,
        ]
      );
    }
  }

  const bookingCount = queryOne(db, 'SELECT COUNT(*) AS count FROM bookings');
  if (!bookingCount || bookingCount.count === 0) {
    for (const b of SEED_BOOKINGS) {
      const isHall = b.bookingKind === 'hall' || b.roomNumber === '101';
      const prefix = isHall ? 'HALL' : 'WLK';
      const code = generateSequentialId(db, 'bookings', prefix, 'code');
      db.run(
        `INSERT INTO bookings (
          id, code, guest_name, phone, email, channel, source_label,
          room_number, room_type, booking_kind, event_name, event_type, time_slot,
          check_in, check_out, check_in_time, check_out_time, nights,
          guests_count, guest_details, base_amount, concession, amount,
          payment_status, status, payment_mode, transaction_id, created_at, updated_at, is_deleted, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Cash', '', ?, ?, 0, ?)`,
        [
          generateUuid(),
          code,
          b.guestName,
          b.phone,
          b.email || '',
          b.channel,
          b.sourceLabel,
          b.roomNumber,
          b.roomType,
          isHall ? 'hall' : 'room',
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
          nowIso,
          nowIso,
          b.notes || '',
        ]
      );
    }
  }

  const staffCount = queryOne(
    db,
    "SELECT COUNT(*) AS count FROM users WHERE account_type = 'staff'"
  );
  if (!staffCount || staffCount.count === 0) {
    const defaultStaffHash = hashPassword(
      process.env.DEFAULT_STAFF_PASSWORD || '123456'
    );
    for (const s of SEED_STAFF) {
      const slug = String(s.name || 'staff')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '.');
      db.run(
        `INSERT INTO users (
          id, code, name, email, password_hash, account_type, phone, role, shift,
          attendance_status, attendance_date, check_in_time, vehicle_assigned,
          notes, created_at, updated_at, is_deleted
        ) VALUES (?, ?, ?, ?, ?, 'staff', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          generateUuid(),
          generateSequentialId(db, 'users', 'STF', 'code'),
          s.name,
          `${slug}@hoteldeltadream.in`,
          defaultStaffHash,
          s.phone,
          s.role,
          s.shift,
          s.attendanceStatus,
          s.attendanceDate,
          s.checkInTime || '',
          s.vehicleAssigned || '',
          s.notes || '',
          nowIso,
          nowIso,
        ]
      );
    }
  }

  const tripCount = queryOne(db, 'SELECT COUNT(*) AS count FROM driver_trips');
  if (!tripCount || tripCount.count === 0) {
    for (const t of SEED_DRIVER_TRIPS) {
      db.run(
        `INSERT INTO driver_trips (
          id, code, driver_id, driver_name, vehicle_info, room_number,
          guest_name, guest_phone, trip_type, pickup_location, drop_location,
          dispatch_time, trip_date, status, notes, is_free, amount,
          payment_mode, transaction_id, created_at, updated_at, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 'Cash', '', ?, ?, 0)`,
        [
          generateUuid(),
          generateSequentialId(db, 'driver_trips', 'TRP', 'code'),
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
          nowIso,
          nowIso,
        ]
      );
    }
  }

  const menuCount = queryOne(db, 'SELECT COUNT(*) AS count FROM menu_items');
  if (!menuCount || menuCount.count === 0) {
    for (const m of SEED_MENU_ITEMS) {
      db.run(
        `INSERT INTO menu_items (id, code, name, category, price, diet_type, available, prep_time, created_at, updated_at, is_deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          generateUuid(),
          generateSequentialId(db, 'menu_items', 'MENU', 'code'),
          m.name,
          m.category,
          m.price,
          m.dietType || 'Veg',
          m.available ? 1 : 0,
          m.prepTime || '15 min',
          nowIso,
          nowIso,
        ]
      );
    }
  }

  const orderCount = queryOne(
    db,
    'SELECT COUNT(*) AS count FROM restaurant_orders'
  );
  if (!orderCount || orderCount.count === 0) {
    for (const o of SEED_RESTAURANT_ORDERS) {
      db.run(
        `INSERT INTO restaurant_orders (
          id, code, order_for, room_number, guest_name, items,
          total_amount, payment_status, status, order_date, order_time,
          notes, payment_mode, transaction_id, created_at, updated_at, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Cash', '', ?, ?, 0)`,
        [
          generateUuid(),
          generateSequentialId(db, 'restaurant_orders', 'ORD', 'code'),
          o.orderFor,
          o.roomNumber || '',
          o.guestName,
          JSON.stringify(o.items || []),
          o.totalAmount,
          o.paymentStatus,
          o.status,
          nowIso.slice(0, 10),
          o.orderTime,
          o.notes || '',
          nowIso,
          nowIso,
        ]
      );
    }
  }

  const complaintCount = queryOne(
    db,
    'SELECT COUNT(*) AS count FROM complaints'
  );
  if (!complaintCount || complaintCount.count === 0) {
    for (const c of SEED_COMPLAINTS) {
      db.run(
        `INSERT INTO complaints (
          id, code, room_number, guest_name, category, priority,
          description, assigned_to, status, created_at, updated_at, resolution_note, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          generateUuid(),
          generateSequentialId(db, 'complaints', 'CMP', 'code'),
          c.roomNumber,
          c.guestName,
          c.category,
          c.priority,
          c.description,
          c.assignedTo || '',
          c.status,
          c.createdAt || nowIso,
          nowIso,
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
          id, code, guest_name, room_number, rating, cleanliness_rating,
          staff_rating, dining_rating, highlight_tag, comment,
          submitted_date, status, created_at, updated_at, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          generateUuid(),
          generateSequentialId(db, 'feedbacks', 'FDB', 'code'),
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
          nowIso,
          nowIso,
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
          id, code, staff_id, month, present_count, half_day_count,
          absent_count, on_leave_count, attendance_json, created_at, updated_at, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          generateUuid(),
          generateSequentialId(db, 'staff_attendance', 'ATT', 'code'),
          a.staffId,
          a.month,
          a.presentCount,
          a.halfDayCount,
          a.absentCount,
          a.onLeaveCount,
          JSON.stringify(a.records || {}),
          nowIso,
          nowIso,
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
