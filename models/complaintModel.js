import {
  getDb,
  queryAll,
  queryOne,
  runQuery,
  generateSequentialId,
  generateUuid,
  assertTableUnlocked,
} from '../database.js';

function mapComplaint(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code || row.id,
    roomNumber: row.room_number,
    guestName: row.guest_name,
    category: row.category,
    priority: row.priority,
    description: row.description,
    assignedTo: row.assigned_to,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at || '',
    resolutionNote: row.resolution_note,
  };
}

export async function listComplaints() {
  const db = await getDb();
  const rows = queryAll(
    db,
    'SELECT * FROM complaints WHERE COALESCE(is_deleted, 0) = 0 ORDER BY rowid DESC'
  );
  return rows.map(mapComplaint);
}

export async function createComplaint(data) {
  await assertTableUnlocked('complaints');
  const db = await getDb();
  const id = generateUuid();
  const code = data.code || generateSequentialId(db, 'complaints', 'CMP', 'code');
  const nowIso = new Date().toISOString();
  const nowStr =
    data.createdAt ||
    `${nowIso.slice(0, 10)} ${new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;

  runQuery(
    db,
    `INSERT INTO complaints (
      id, code, room_number, guest_name, category, priority,
      description, assigned_to, status, created_at, updated_at, resolution_note, is_deleted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      code,
      data.roomNumber,
      data.guestName,
      data.category || 'Housekeeping',
      data.priority || 'Medium',
      data.description,
      data.assignedTo || '',
      data.status || 'Open',
      nowStr,
      nowIso,
      data.resolutionNote || '',
    ]
  );
  return mapComplaint(queryOne(db, 'SELECT * FROM complaints WHERE id = ?', [id]));
}

export async function updateComplaintStatus(id, status, resolutionNote, assignedTo) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM complaints WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(
    db,
    'UPDATE complaints SET status = ?, resolution_note = ?, assigned_to = ? WHERE id = ?',
    [
      status || existing.status,
      typeof resolutionNote === 'string'
        ? resolutionNote
        : existing.resolution_note,
      typeof assignedTo === 'string' ? assignedTo : existing.assigned_to,
      id,
    ]
  );
  return mapComplaint(queryOne(db, 'SELECT * FROM complaints WHERE id = ?', [id]));
}

export async function updateComplaint(id, patch) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM complaints WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(
    db,
    `UPDATE complaints
     SET room_number = ?, guest_name = ?, category = ?, priority = ?,
         description = ?, assigned_to = ?, status = ?, resolution_note = ?
     WHERE id = ?`,
    [
      patch.roomNumber !== undefined ? patch.roomNumber : existing.room_number,
      patch.guestName !== undefined ? patch.guestName : existing.guest_name,
      patch.category !== undefined ? patch.category : existing.category,
      patch.priority !== undefined ? patch.priority : existing.priority,
      patch.description !== undefined ? patch.description : existing.description,
      patch.assignedTo !== undefined ? patch.assignedTo : existing.assigned_to,
      patch.status !== undefined ? patch.status : existing.status,
      patch.resolutionNote !== undefined
        ? patch.resolutionNote
        : existing.resolution_note,
      id,
    ]
  );

  return mapComplaint(queryOne(db, 'SELECT * FROM complaints WHERE id = ?', [id]));
}
