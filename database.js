import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import initSqlJs from 'sql.js';

export function generateUuid() {
  return crypto.randomUUID();
}

export function generateUid(prefix = '') {
  const shortUuid = crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
  return prefix ? `${prefix}-${shortUuid}` : crypto.randomUUID();
}

export function formatDateDDMMYYYY(dateInput = null) {
  const d = dateInput ? new Date(dateInput) : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const dd = String(safe.getDate()).padStart(2, '0');
  const mm = String(safe.getMonth() + 1).padStart(2, '0');
  const yyyy = String(safe.getFullYear());
  return `${dd}${mm}${yyyy}`;
}

export function generateSequentialId(db, table, prefix, col = 'code', dateInput = null) {
  const datePart = formatDateDDMMYYYY(dateInput);
  const countSql =
    col === 'group_id'
      ? `SELECT COUNT(DISTINCT group_id) AS cnt FROM ${table} WHERE group_id LIKE ?`
      : `SELECT COUNT(*) AS cnt FROM ${table} WHERE ${col} LIKE ?`;
  const row = queryOne(db, countSql, [`${prefix}-%`]);
  let seq = Number(row?.cnt || 0);
  let candidate = `${prefix}-${datePart}-${String(seq).padStart(4, '0')}`;
  while (queryOne(db, `SELECT ${col} FROM ${table} WHERE ${col} = ? LIMIT 1`, [candidate])) {
    seq += 1;
    candidate = `${prefix}-${datePart}-${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}

export function normalizeRoleSlug(role) {
  const raw = String(role || '').trim();
  if (!raw) return 'front-desk';
  if (/admin|owner/i.test(raw)) return 'admin';
  if (/front[\s_-]*desk/i.test(raw)) return 'front-desk';
  return raw.toLowerCase().replace(/\s+/g, '-');
}

export function hashPassword(password) {
  const plain = String(password || '');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password || ''), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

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
      company_name TEXT DEFAULT '',
      company_gstin TEXT DEFAULT '',
      notes TEXT DEFAULT ''
    );

    DROP TABLE IF EXISTS hall_bookings;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      account_type TEXT NOT NULL DEFAULT 'staff',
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
      notes TEXT DEFAULT '',
      is_free INTEGER NOT NULL DEFAULT 1,
      amount INTEGER NOT NULL DEFAULT 0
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

    CREATE TABLE IF NOT EXISTS store_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General Store',
      quantity REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'pcs',
      min_stock REAL NOT NULL DEFAULT 5,
      unit_price REAL NOT NULL DEFAULT 0,
      location TEXT DEFAULT '',
      supplier TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS group_payments (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      group_name TEXT DEFAULT '',
      amount REAL NOT NULL DEFAULT 0,
      payment_mode TEXT NOT NULL DEFAULT 'Cash',
      transaction_id TEXT DEFAULT '',
      payment_date TEXT NOT NULL,
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      code TEXT DEFAULT '',
      user_id TEXT DEFAULT '',
      role TEXT DEFAULT '',
      endpoint TEXT UNIQUE NOT NULL,
      subscription_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT DEFAULT '',
      is_deleted INTEGER NOT NULL DEFAULT 0
    );
  `);

  const alterStatements = [
    "ALTER TABLE rooms ADD COLUMN amenities_json TEXT DEFAULT ''",
    "ALTER TABLE rooms ADD COLUMN image_url TEXT DEFAULT ''",
    "ALTER TABLE bookings ADD COLUMN check_in_time TEXT DEFAULT '12:00 PM'",
    "ALTER TABLE bookings ADD COLUMN check_out_time TEXT DEFAULT '11:00 AM'",
    "ALTER TABLE bookings ADD COLUMN booking_kind TEXT NOT NULL DEFAULT 'room'",
    "ALTER TABLE bookings ADD COLUMN event_name TEXT DEFAULT ''",
    "ALTER TABLE bookings ADD COLUMN event_type TEXT DEFAULT ''",
    "ALTER TABLE bookings ADD COLUMN time_slot TEXT DEFAULT ''",
    "ALTER TABLE bookings ADD COLUMN has_driver INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE bookings ADD COLUMN driver_services_json TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE bookings ADD COLUMN has_canteen INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE bookings ADD COLUMN canteen_orders_json TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE bookings ADD COLUMN group_id TEXT DEFAULT ''",
    "ALTER TABLE bookings ADD COLUMN group_name TEXT DEFAULT ''",
    "ALTER TABLE bookings ADD COLUMN payment_mode TEXT DEFAULT 'Cash'",
    "ALTER TABLE bookings ADD COLUMN transaction_id TEXT DEFAULT ''",
    "ALTER TABLE bookings ADD COLUMN advance_amount REAL NOT NULL DEFAULT 0",
    "ALTER TABLE bookings ADD COLUMN company_name TEXT DEFAULT ''",
    "ALTER TABLE bookings ADD COLUMN company_gstin TEXT DEFAULT ''",
    "ALTER TABLE driver_trips ADD COLUMN booking_id TEXT DEFAULT ''",
    "ALTER TABLE driver_trips ADD COLUMN is_free INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE driver_trips ADD COLUMN amount INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE driver_trips ADD COLUMN payment_mode TEXT DEFAULT 'Cash'",
    "ALTER TABLE driver_trips ADD COLUMN transaction_id TEXT DEFAULT ''",
    "ALTER TABLE restaurant_orders ADD COLUMN booking_id TEXT DEFAULT ''",
    "ALTER TABLE restaurant_orders ADD COLUMN order_date TEXT DEFAULT ''",
    "ALTER TABLE restaurant_orders ADD COLUMN payment_mode TEXT DEFAULT 'Cash'",
    "ALTER TABLE restaurant_orders ADD COLUMN transaction_id TEXT DEFAULT ''",
    "ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE users ADD COLUMN account_type TEXT NOT NULL DEFAULT 'staff'",
    ...['rooms', 'bookings', 'users', 'staff_attendance', 'driver_trips', 'menu_items', 'restaurant_orders', 'complaints', 'feedbacks', 'channels', 'store_items', 'group_payments'].flatMap((tbl) => [
      `ALTER TABLE ${tbl} ADD COLUMN code TEXT DEFAULT ''`,
      `ALTER TABLE ${tbl} ADD COLUMN created_at TEXT DEFAULT ''`,
      `ALTER TABLE ${tbl} ADD COLUMN updated_at TEXT DEFAULT ''`,
      `ALTER TABLE ${tbl} ADD COLUMN deleted_at TEXT DEFAULT ''`,
      `ALTER TABLE ${tbl} ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0`,
    ]),
  ];
  for (const sql of alterStatements) {
    try {
      dbInstance.run(sql);
    } catch {
      // Column already exists
    }
  }

  // Backfill missing created_at / updated_at on existing rows
  const nowIso = new Date().toISOString();
  for (const tbl of ['rooms', 'bookings', 'users', 'staff_attendance', 'driver_trips', 'menu_items', 'restaurant_orders', 'complaints', 'feedbacks', 'channels', 'store_items', 'group_payments']) {
    try {
      dbInstance.run(`UPDATE ${tbl} SET created_at = CASE WHEN created_at IS NULL OR created_at = '' THEN ? ELSE created_at END, updated_at = CASE WHEN updated_at IS NULL OR updated_at = '' THEN ? ELSE updated_at END`, [nowIso, nowIso]);
    } catch {
      // Ignore backfill errors
    }
  }

  // Migrate legacy staff table into users table if present
  try {
    const legacyStaff = queryAll(
      dbInstance,
      "SELECT name FROM sqlite_master WHERE type='table' AND name='staff'"
    );
    if (legacyStaff.length > 0) {
      const oldRows = queryAll(dbInstance, 'SELECT * FROM staff');
      const defaultStaffHash = hashPassword(process.env.DEFAULT_STAFF_PASSWORD || '123456');
      for (const r of oldRows) {
        const slug = String(r.name || 'staff').toLowerCase().trim().replace(/\s+/g, '.');
        dbInstance.run(
          `INSERT OR IGNORE INTO users (
            id, name, email, password_hash, account_type, phone, role, shift,
            attendance_status, attendance_date, check_in_time, vehicle_assigned, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            r.id,
            r.name,
            `${slug}@hoteldeltadream.in`,
            defaultStaffHash,
            'staff',
            r.phone || '',
            r.role || 'Staff',
            r.shift || 'Full Day',
            r.attendance_status || 'Present',
            r.attendance_date || '2026-12-04',
            r.check_in_time || '',
            r.vehicle_assigned || '',
            r.notes || '',
          ]
        );
      }
      dbInstance.run('DROP TABLE IF EXISTS staff');
    }
  } catch {
    // Ignore migration errors
  }

  // Seed default Admin user in users table if none exists
  try {
    const existingAdmin = queryOne(
      dbInstance,
      "SELECT id FROM users WHERE account_type = 'admin' LIMIT 1"
    );
    if (!existingAdmin) {
      const adminPass = process.env.DEFAULT_ADMIN_PASSWORD || 'admin123';
      dbInstance.run(
        `INSERT INTO users (
          id, name, email, password_hash, account_type, phone, role, shift,
          attendance_status, attendance_date, check_in_time, vehicle_assigned, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'ADMIN-01',
          'Hotel Admin',
          'admin@hoteldeltadream.in',
          hashPassword(adminPass),
          'admin',
          '+91 74884 63288',
          'admin',
          'Full Day',
          'Present',
          '2026-12-04',
          '09:00 AM',
          '',
          'Primary system administrator',
        ]
      );
    }
  } catch {
    // Ignore admin seed error
  }

  // Seed default Chef user in users table if none exists
  try {
    const existingChef = queryOne(
      dbInstance,
      "SELECT id FROM users WHERE LOWER(role) = 'chef' LIMIT 1"
    );
    if (!existingChef) {
      const chefPass = process.env.DEFAULT_CHEF_PASSWORD || 'chef123';
      dbInstance.run(
        `INSERT INTO users (
          id, name, email, password_hash, account_type, phone, role, shift,
          attendance_status, attendance_date, check_in_time, vehicle_assigned, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'CHEF-01',
          'Head Chef',
          'chef@hoteldeltadream.in',
          hashPassword(chefPass),
          'staff',
          '+91 79923 54654',
          'chef',
          'Full Day',
          'Present',
          '2026-12-04',
          '08:00 AM',
          '',
          'Kitchen & Cafeteria Head',
        ]
      );
    }
  } catch {
    // Ignore chef seed error
  }

  // Normalize existing users.role values to lowercase slugs (admin, front-desk, etc.)
  try {
    const allUsers = queryAll(dbInstance, 'SELECT id, role FROM users');
    for (const u of allUsers) {
      const slug = normalizeRoleSlug(u.role);
      if (slug && slug !== u.role) {
        dbInstance.run('UPDATE users SET role = ? WHERE id = ?', [slug, u.id]);
      }
    }
  } catch {
    // Ignore role normalization errors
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

let transactionDepth = 0;

export function runQuery(db, sql, params = []) {
  db.run(sql, params);
  if (transactionDepth === 0) {
    saveDatabase();
  }
}

export async function withTransaction(fn) {
  const db = await getDb();
  const isOuter = transactionDepth === 0;
  if (isOuter) {
    db.run('BEGIN TRANSACTION');
  }
  transactionDepth += 1;
  try {
    const result = await fn(db);
    transactionDepth -= 1;
    if (isOuter) {
      db.run('COMMIT');
      saveDatabase();
    }
    return result;
  } catch (err) {
    transactionDepth = Math.max(0, transactionDepth - 1);
    if (isOuter) {
      try {
        db.run('ROLLBACK');
      } catch {
        // Ignore rollback error if transaction was not active
      }
    }
    throw err;
  }
}

export async function getLockedTables() {
  const db = await getDb();
  const row = queryOne(db, 'SELECT value FROM app_settings WHERE key = ?', [
    'locked_tables',
  ]);
  if (!row?.value) return [];
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function setTableLocked(tableName, locked) {
  const db = await getDb();
  const current = await getLockedTables();
  const next = locked
    ? Array.from(new Set([...current, tableName]))
    : current.filter((t) => t !== tableName);
  const exists = queryOne(db, 'SELECT key FROM app_settings WHERE key = ?', [
    'locked_tables',
  ]);
  if (exists) {
    runQuery(db, 'UPDATE app_settings SET value = ? WHERE key = ?', [
      JSON.stringify(next),
      'locked_tables',
    ]);
  } else {
    runQuery(db, 'INSERT INTO app_settings (key, value) VALUES (?, ?)', [
      'locked_tables',
      JSON.stringify(next),
    ]);
  }
  return next;
}

export async function assertTableUnlocked(tableName) {
  const locked = await getLockedTables();
  if (locked.includes(tableName)) {
    const err = new Error(
      `Table "${tableName}" is currently locked by Developer.`
    );
    err.status = 423;
    throw err;
  }
}

export function closeDatabase() {
  if (dbInstance) {
    try {
      saveDatabase();
      dbInstance.close();
    } catch {
      // Ignore close errors during shutdown
    }
    dbInstance = null;
  }
}
