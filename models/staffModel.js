import { getDb, queryAll, queryOne, runQuery } from '../database.js';

const DEFAULT_TODAY = '2026-12-04';

function mapStaff(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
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
  const rows = queryAll(db, 'SELECT * FROM staff ORDER BY id ASC');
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
  const id = data.id || `STF-${Math.floor(110 + Math.random() * 880)}`;
  const dateStr = data.attendanceDate || DEFAULT_TODAY;
  const status = data.attendanceStatus || 'Present';
  const checkIn = data.checkInTime || '';

  runQuery(
    db,
    `INSERT INTO staff (
      id, name, phone, role, shift, attendance_status,
      attendance_date, check_in_time, vehicle_assigned, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      data.name,
      data.phone,
      data.role,
      data.shift || 'Morning A (6AM–2PM)',
      status,
      dateStr,
      checkIn,
      data.vehicleAssigned || '',
      data.notes || '',
    ]
  );

  const monthlyRecord = upsertMonthlyRecord(db, id, dateStr, status, checkIn);
  return {
    ...mapStaff(queryOne(db, 'SELECT * FROM staff WHERE id = ?', [id])),
    monthlyRecord,
  };
}

export async function updateStaffAttendance(
  id,
  attendanceStatus,
  checkInTime,
  date = DEFAULT_TODAY
) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM staff WHERE id = ?', [id]);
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
      `UPDATE staff
       SET attendance_status = ?, attendance_date = ?, check_in_time = ?
       WHERE id = ?`,
      [attendanceStatus, safeDate, nextTime, id]
    );
  }

  return {
    staffMember: mapStaff(queryOne(db, 'SELECT * FROM staff WHERE id = ?', [id])),
    monthlyRecord,
  };
}

export async function updateStaff(id, patch) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM staff WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(
    db,
    `UPDATE staff
     SET name = ?, phone = ?, role = ?, shift = ?, vehicle_assigned = ?, notes = ?
     WHERE id = ?`,
    [
      patch.name !== undefined ? patch.name : existing.name,
      patch.phone !== undefined ? patch.phone : existing.phone,
      patch.role !== undefined ? patch.role : existing.role,
      patch.shift !== undefined ? patch.shift : existing.shift,
      patch.vehicleAssigned !== undefined
        ? patch.vehicleAssigned
        : existing.vehicle_assigned,
      patch.notes !== undefined ? patch.notes : existing.notes,
      id,
    ]
  );

  return mapStaff(queryOne(db, 'SELECT * FROM staff WHERE id = ?', [id]));
}
