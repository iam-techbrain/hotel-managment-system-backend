import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import initSqlJs from 'sql.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = process.env.DB_PATH
  ? path.resolve(__dirname, process.env.DB_PATH)
  : path.join(DATA_DIR, 'hotel.db');

let dbInstance = null;

export function saveDatabase() {
  if (!dbInstance) return;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const data = dbInstance.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

export async function getDb() {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    dbInstance = new SQL.Database(fileBuffer);
  } else {
    dbInstance = new SQL.Database();
  }

  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      number TEXT UNIQUE NOT NULL,
      floor TEXT NOT NULL,
      type TEXT NOT NULL,
      price_per_night INTEGER NOT NULL,
      status TEXT NOT NULL,
      housekeeping_note TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      guest_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      channel TEXT NOT NULL,
      source_label TEXT NOT NULL,
      room_number TEXT NOT NULL,
      room_type TEXT NOT NULL,
      check_in TEXT NOT NULL,
      check_out TEXT NOT NULL,
      check_in_time TEXT DEFAULT '12:00 PM',
      check_out_time TEXT DEFAULT '11:00 AM',
      nights INTEGER NOT NULL,
      guests_count INTEGER NOT NULL DEFAULT 1,
      guest_details TEXT DEFAULT '[]',
      booking_kind TEXT NOT NULL DEFAULT 'room',
      event_name TEXT DEFAULT '',
      event_type TEXT DEFAULT '',
      time_slot TEXT DEFAULT '',
      base_amount INTEGER NOT NULL DEFAULT 0,
      concession INTEGER NOT NULL DEFAULT 0,
      amount INTEGER NOT NULL,
      payment_status TEXT NOT NULL,
      status TEXT NOT NULL,
      notes TEXT DEFAULT ''
    );

    DROP TABLE IF EXISTS hall_bookings;

    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      role TEXT NOT NULL,
      shift TEXT NOT NULL,
      attendance_status TEXT NOT NULL DEFAULT 'Present',
      attendance_date TEXT NOT NULL,
      check_in_time TEXT DEFAULT '',
      vehicle_assigned TEXT DEFAULT '',
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS staff_attendance (
      id TEXT PRIMARY KEY,
      staff_id TEXT NOT NULL,
      month TEXT NOT NULL,
      present_count INTEGER NOT NULL DEFAULT 0,
      half_day_count INTEGER NOT NULL DEFAULT 0,
      absent_count INTEGER NOT NULL DEFAULT 0,
      on_leave_count INTEGER NOT NULL DEFAULT 0,
      attendance_json TEXT NOT NULL DEFAULT '{}',
      UNIQUE(staff_id, month)
    );

    CREATE TABLE IF NOT EXISTS driver_trips (
      id TEXT PRIMARY KEY,
      driver_id TEXT NOT NULL,
      driver_name TEXT NOT NULL,
      vehicle_info TEXT NOT NULL,
      room_number TEXT NOT NULL,
      guest_name TEXT NOT NULL,
      guest_phone TEXT DEFAULT '',
      trip_type TEXT NOT NULL,
      pickup_location TEXT NOT NULL,
      drop_location TEXT NOT NULL,
      dispatch_time TEXT NOT NULL,
      trip_date TEXT NOT NULL,
      status TEXT NOT NULL,
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price INTEGER NOT NULL,
      diet_type TEXT NOT NULL DEFAULT 'Veg',
      available INTEGER NOT NULL DEFAULT 1,
      prep_time TEXT DEFAULT '15 min'
    );

    CREATE TABLE IF NOT EXISTS restaurant_orders (
      id TEXT PRIMARY KEY,
      order_for TEXT NOT NULL,
      room_number TEXT DEFAULT '',
      guest_name TEXT NOT NULL,
      items TEXT NOT NULL,
      total_amount INTEGER NOT NULL,
      payment_status TEXT NOT NULL,
      status TEXT NOT NULL,
      order_time TEXT NOT NULL,
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      room_number TEXT NOT NULL,
      guest_name TEXT NOT NULL,
      category TEXT NOT NULL,
      priority TEXT NOT NULL,
      description TEXT NOT NULL,
      assigned_to TEXT DEFAULT '',
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      resolution_note TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS feedbacks (
      id TEXT PRIMARY KEY,
      guest_name TEXT NOT NULL,
      room_number TEXT NOT NULL,
      rating INTEGER NOT NULL,
      cleanliness_rating INTEGER NOT NULL DEFAULT 5,
      staff_rating INTEGER NOT NULL DEFAULT 5,
      dining_rating INTEGER NOT NULL DEFAULT 5,
      highlight_tag TEXT DEFAULT 'Overall Stay',
      comment TEXT NOT NULL,
      submitted_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'New'
    );

    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      commission_rate REAL NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '#4f46e5',
      api_base_url TEXT DEFAULT '',
      api_key TEXT DEFAULT '',
      webhook_url TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      is_custom INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const alterStatements = [
    "ALTER TABLE bookings ADD COLUMN check_in_time TEXT DEFAULT '12:00 PM'",
    "ALTER TABLE bookings ADD COLUMN check_out_time TEXT DEFAULT '11:00 AM'",
    "ALTER TABLE bookings ADD COLUMN booking_kind TEXT NOT NULL DEFAULT 'room'",
    "ALTER TABLE bookings ADD COLUMN event_name TEXT DEFAULT ''",
    "ALTER TABLE bookings ADD COLUMN event_type TEXT DEFAULT ''",
    "ALTER TABLE bookings ADD COLUMN time_slot TEXT DEFAULT ''",
  ];
  for (const sql of alterStatements) {
    try {
      dbInstance.run(sql);
    } catch {
      // Column already exists
    }
  }

  saveDatabase();
  return dbInstance;
}

export function queryAll(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

export function queryOne(db, sql, params = []) {
  const rows = queryAll(db, sql, params);
  return rows[0] || null;
}

export function runQuery(db, sql, params = []) {
  db.run(sql, params);
  saveDatabase();
}
