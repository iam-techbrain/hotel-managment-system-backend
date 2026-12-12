import {
  getDb,
  queryAll,
  queryOne,
  runQuery,
  generateUid,
  hashPassword,
  verifyPassword,
  normalizeRoleSlug,
} from '../database.js';

const DEFAULT_TODAY = '2026-12-04';

function mapStaff(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email || '',
    accountType: row.account_type || 'staff',
    hasPassword: Boolean(row.password_hash),
    phone: row.phone,
    role: row.role,
    shift: row.shift,
    attendanceStatus: row.attendance_status,
    attendanceDate: row.attendance_date,
    checkInTime: row.check_in_time,
    vehicleAssigned: row.vehicle_assigned,
    notes: row.notes,
  };
}

function mapMonthlyAttendance(row) {
  if (!row) return null;
  let records = {};
  try {
    records = row.attendance_json ? JSON.parse(row.attendance_json) : {};
  } catch {
    records = {};
  }
  return {
    id: row.id,
    staffId: row.staff_id,
    month: row.month,
    presentCount: row.present_count,
    halfDayCount: row.half_day_count,
    absentCount: row.absent_count,
    onLeaveCount: row.on_leave_count,
    records,
  };
}

function countMonthlyStatuses(records) {
  let presentCount = 0;
  let halfDayCount = 0;
  let absentCount = 0;
  let onLeaveCount = 0;
  Object.values(records || {}).forEach((entry) => {
    if (entry.status === 'Present') presentCount += 1;
    else if (entry.status === 'Half-Day') halfDayCount += 1;
    else if (entry.status === 'Absent') absentCount += 1;
    else if (entry.status === 'On Leave') onLeaveCount += 1;
  });
  return { presentCount, halfDayCount, absentCount, onLeaveCount };
}

function upsertMonthlyRecord(db, staffId, dateStr, attendanceStatus, checkInTime) {
  const safeDate =
    typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? dateStr
      : DEFAULT_TODAY;
  const month = safeDate.slice(0, 7);
  const day = safeDate.slice(8, 10);
  const rowId = `ATT-${staffId}-${month}`;

  const existingMonthRow = queryOne(
    db,
    'SELECT * FROM staff_attendance WHERE staff_id = ? AND month = ?',
    [staffId, month]
  );

  let records = {};
  if (existingMonthRow?.attendance_json) {
    try {
      records = JSON.parse(existingMonthRow.attendance_json);
    } catch {
      records = {};
    }
  }

  records[day] = {
    status: attendanceStatus,
    checkInTime: checkInTime || '',
  };

  const counts = countMonthlyStatuses(records);
  const jsonText = JSON.stringify(records);

  if (existingMonthRow) {
    runQuery(
      db,
      `UPDATE staff_attendance
       SET present_count = ?, half_day_count = ?, absent_count = ?,
           on_leave_count = ?, attendance_json = ?
       WHERE id = ?`,
      [
        counts.presentCount,
        counts.halfDayCount,
        counts.absentCount,
        counts.onLeaveCount,
        jsonText,
        existingMonthRow.id,
      ]
    );
  } else {
    runQuery(
      db,
      `INSERT INTO staff_attendance (
        id, staff_id, month, present_count, half_day_count,
        absent_count, on_leave_count, attendance_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rowId,
        staffId,
        month,
        counts.presentCount,
        counts.halfDayCount,
        counts.absentCount,
        counts.onLeaveCount,
        jsonText,
      ]
    );
  }

  return mapMonthlyAttendance(
    queryOne(
      db,
      'SELECT * FROM staff_attendance WHERE staff_id = ? AND month = ?',
      [staffId, month]
    )
  );
}

export async function listStaff() {
  const db = await getDb();
  const rows = queryAll(db, 'SELECT * FROM users ORDER BY id ASC');
  return rows.map(mapStaff);
}

export async function listMonthlyAttendance(month) {
  const db = await getDb();
  const rows = month
    ? queryAll(
        db,
        'SELECT * FROM staff_attendance WHERE month = ? ORDER BY staff_id ASC',
        [month]
      )
    : queryAll(
        db,
        'SELECT * FROM staff_attendance ORDER BY month DESC, staff_id ASC'
      );
  return rows.map(mapMonthlyAttendance);
}

export async function createStaffMember(data) {
  const db = await getDb();
  const normalizedRole = normalizeRoleSlug(data.role);
  const accountType =
    data.accountType === 'admin' || normalizedRole === 'admin'
      ? 'admin'
      : 'staff';
  const id =
    data.id ||
    generateUid(accountType === 'admin' ? 'ADM' : 'STF');
  const dateStr = data.attendanceDate || DEFAULT_TODAY;
  const status = data.attendanceStatus || 'Present';
  const checkIn = data.checkInTime || '';
  const slug = String(data.name || 'user').toLowerCase().trim().replace(/\s+/g, '.');
  const cleanEmail = (data.email || `${slug}@hoteldeltadream.in`).trim().toLowerCase();
  const passwordHash = hashPassword(data.password || '123456');

  runQuery(
    db,
    `INSERT INTO users (
      id, name, email, password_hash, account_type, phone, role, shift,
      attendance_status, attendance_date, check_in_time, vehicle_assigned, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      data.name,
      cleanEmail,
      passwordHash,
      accountType,
      data.phone,
      normalizedRole,
      data.shift || 'Full Day',
      status,
      dateStr,
      checkIn,
      data.vehicleAssigned || '',
      data.notes || '',
    ]
  );

  const monthlyRecord = upsertMonthlyRecord(db, id, dateStr, status, checkIn);
  return {
    ...mapStaff(queryOne(db, 'SELECT * FROM users WHERE id = ?', [id])),
    monthlyRecord,
  };
}

export async function authenticateUser({ email, staffId, accountType, password }) {
  const db = await getDb();
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanId = typeof staffId === 'string' ? staffId.trim() : '';

  let userRow = null;
  if (cleanId && cleanId !== 'FD-STAFF') {
    userRow = queryOne(db, 'SELECT * FROM users WHERE id = ?', [cleanId]);
  }
  if (!userRow && cleanEmail) {
    userRow = queryOne(db, 'SELECT * FROM users WHERE LOWER(email) = ?', [cleanEmail]);
  }
  if (!userRow && accountType === 'admin') {
    userRow = queryOne(
      db,
      "SELECT * FROM users WHERE account_type = 'admin' ORDER BY id ASC LIMIT 1"
    );
  }
  if (!userRow && accountType === 'staff') {
    userRow = queryOne(
      db,
      "SELECT * FROM users WHERE account_type != 'admin' ORDER BY id ASC LIMIT 1"
    );
  }

  if (!userRow) {
    return { ok: false, error: 'User account not found.' };
  }
  if (!password || !verifyPassword(password, userRow.password_hash)) {
    return { ok: false, error: 'Invalid password. Please enter the correct password.' };
  }

  return { ok: true, user: mapStaff(userRow) };
}

export async function updateStaffAttendance(
  id,
  attendanceStatus,
  checkInTime,
  date = DEFAULT_TODAY
) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM users WHERE id = ?', [id]);
  if (!existing) return null;

  const nextTime =
    typeof checkInTime === 'string'
      ? checkInTime
      : attendanceStatus === 'Absent' || attendanceStatus === 'On Leave'
        ? ''
        : existing.check_in_time ||
          new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          });

  const safeDate =
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? date
      : DEFAULT_TODAY;

  const monthlyRecord = upsertMonthlyRecord(
    db,
    id,
    safeDate,
    attendanceStatus,
    nextTime
  );

  if (safeDate >= (existing.attendance_date || DEFAULT_TODAY)) {
    runQuery(
      db,
      `UPDATE users
       SET attendance_status = ?, attendance_date = ?, check_in_time = ?
       WHERE id = ?`,
      [attendanceStatus, safeDate, nextTime, id]
    );
  }

  return {
    staffMember: mapStaff(queryOne(db, 'SELECT * FROM users WHERE id = ?', [id])),
    monthlyRecord,
  };
}

export async function updateStaff(id, patch) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM users WHERE id = ?', [id]);
  if (!existing) return null;

  const nextPasswordHash =
    typeof patch.password === 'string' && patch.password.trim()
      ? hashPassword(patch.password.trim())
      : existing.password_hash;

  const nextRole =
    patch.role !== undefined ? normalizeRoleSlug(patch.role) : existing.role;
  const nextAccountType =
    patch.accountType !== undefined
      ? patch.accountType
      : nextRole === 'admin'
        ? 'admin'
        : existing.account_type || 'staff';

  runQuery(
    db,
    `UPDATE users
     SET name = ?, email = ?, password_hash = ?, account_type = ?, phone = ?, role = ?, shift = ?, vehicle_assigned = ?, notes = ?
     WHERE id = ?`,
    [
      patch.name !== undefined ? patch.name : existing.name,
      patch.email !== undefined ? String(patch.email).trim().toLowerCase() : existing.email,
      nextPasswordHash,
      nextAccountType,
      patch.phone !== undefined ? patch.phone : existing.phone,
      nextRole,
      patch.shift !== undefined ? patch.shift : existing.shift,
      patch.vehicleAssigned !== undefined
        ? patch.vehicleAssigned
        : existing.vehicle_assigned,
      patch.notes !== undefined ? patch.notes : existing.notes,
      id,
    ]
  );

  return mapStaff(queryOne(db, 'SELECT * FROM users WHERE id = ?', [id]));
}

export async function deleteStaff(id) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM users WHERE id = ?', [id]);
  if (!existing) return null;

  if (existing.id === 'ADMIN-01' || existing.account_type === 'admin') {
    const adminCount = queryOne(
      db,
      "SELECT COUNT(*) as cnt FROM users WHERE account_type = 'admin'"
    );
    if (existing.id === 'ADMIN-01' || (adminCount?.cnt || 0) <= 1) {
      const err = new Error('Primary Admin account cannot be deleted.');
      err.status = 400;
      throw err;
    }
  }

  const activeTrip = queryOne(
    db,
    "SELECT COUNT(*) as cnt FROM driver_trips WHERE driver_id = ? AND status IN ('En Route', 'Picked Up')",
    [id]
  );
  if ((activeTrip?.cnt || 0) > 0) {
    const err = new Error(
      'Cannot delete user while they have an active En Route or Picked Up trip.'
    );
    err.status = 400;
    throw err;
  }

  runQuery(db, 'DELETE FROM staff_attendance WHERE staff_id = ?', [id]);
  runQuery(db, 'DELETE FROM users WHERE id = ?', [id]);
  return { deleted: true, id };
}
