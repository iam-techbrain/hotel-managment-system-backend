import { getDb, queryAll, queryOne, runQuery } from '../database.js';

function mapComplaint(row) {
  if (!row) return null;
  return {
    id: row.id,
    roomNumber: row.room_number,
    guestName: row.guest_name,
    category: row.category,
    priority: row.priority,
    description: row.description,
    assignedTo: row.assigned_to,
    status: row.status,
    createdAt: row.created_at,
    resolutionNote: row.resolution_note,
  };
}

export async function listComplaints() {
  const db = await getDb();
  const rows = queryAll(db, 'SELECT * FROM complaints ORDER BY rowid DESC');
  return rows.map(mapComplaint);
}

export async function createComplaint(data) {
  const db = await getDb();
  const id = data.id || `CMP-${Math.floor(410 + Math.random() * 580)}`;
  const nowStr =
    data.createdAt ||
    `2026-12-04 ${new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;

  runQuery(
    db,
    `INSERT INTO complaints (
      id, room_number, guest_name, category, priority,
      description, assigned_to, status, created_at, resolution_note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      data.roomNumber,
      data.guestName,
      data.category || 'Housekeeping',
      data.priority || 'Medium',
      data.description,
      data.assignedTo || '',
      data.status || 'Open',
      nowStr,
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
