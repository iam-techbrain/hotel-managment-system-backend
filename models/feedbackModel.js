import {
  getDb,
  queryAll,
  queryOne,
  runQuery,
  generateSequentialId,
  generateUuid,
  assertTableUnlocked,
} from '../database.js';

function mapFeedback(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code || row.id,
    guestName: row.guest_name,
    roomNumber: row.room_number,
    rating: row.rating,
    cleanlinessRating: row.cleanliness_rating,
    staffRating: row.staff_rating,
    diningRating: row.dining_rating,
    highlightTag: row.highlight_tag,
    comment: row.comment,
    submittedDate: row.submitted_date,
    status: row.status,
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  };
}

export async function listFeedbacks() {
  const db = await getDb();
  const rows = queryAll(
    db,
    'SELECT * FROM feedbacks WHERE COALESCE(is_deleted, 0) = 0 ORDER BY rowid DESC'
  );
  return rows.map(mapFeedback);
}

export async function createFeedback(data) {
  await assertTableUnlocked('feedbacks');
  const db = await getDb();
  const id = generateUuid();
  const code = data.code || generateSequentialId(db, 'feedbacks', 'FDB', 'code');
  const nowIso = new Date().toISOString();
  const rating = Math.min(5, Math.max(1, Number(data.rating) || 5));

  runQuery(
    db,
    `INSERT INTO feedbacks (
      id, code, guest_name, room_number, rating, cleanliness_rating,
      staff_rating, dining_rating, highlight_tag, comment,
      submitted_date, status, created_at, updated_at, is_deleted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      code,
      data.guestName,
      data.roomNumber,
      rating,
      Number(data.cleanlinessRating) || rating,
      Number(data.staffRating) || rating,
      Number(data.diningRating) || rating,
      data.highlightTag || 'Overall Stay',
      data.comment,
      data.submittedDate || nowIso.slice(0, 10),
      data.status || 'New',
      nowIso,
      nowIso,
    ]
  );
  return mapFeedback(queryOne(db, 'SELECT * FROM feedbacks WHERE id = ?', [id]));
}

export async function updateFeedbackStatus(id, status) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM feedbacks WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(db, 'UPDATE feedbacks SET status = ? WHERE id = ?', [status, id]);
  return mapFeedback(queryOne(db, 'SELECT * FROM feedbacks WHERE id = ?', [id]));
}

export async function updateFeedback(id, patch) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM feedbacks WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(
    db,
    `UPDATE feedbacks
     SET guest_name = ?, room_number = ?, rating = ?, cleanliness_rating = ?,
         staff_rating = ?, dining_rating = ?, highlight_tag = ?, comment = ?, status = ?
     WHERE id = ?`,
    [
      patch.guestName !== undefined ? patch.guestName : existing.guest_name,
      patch.roomNumber !== undefined ? patch.roomNumber : existing.room_number,
      patch.rating !== undefined ? Number(patch.rating) || 5 : existing.rating,
      patch.cleanlinessRating !== undefined
        ? Number(patch.cleanlinessRating) || 5
        : existing.cleanliness_rating,
      patch.staffRating !== undefined
        ? Number(patch.staffRating) || 5
        : existing.staff_rating,
      patch.diningRating !== undefined
        ? Number(patch.diningRating) || 5
        : existing.dining_rating,
      patch.highlightTag !== undefined
        ? patch.highlightTag
        : existing.highlight_tag,
      patch.comment !== undefined ? patch.comment : existing.comment,
      patch.status !== undefined ? patch.status : existing.status,
      id,
    ]
  );

  return mapFeedback(queryOne(db, 'SELECT * FROM feedbacks WHERE id = ?', [id]));
}
