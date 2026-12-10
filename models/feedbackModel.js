import { getDb, queryAll, queryOne, runQuery } from '../database.js';

function mapFeedback(row) {
  if (!row) return null;
  return {
    id: row.id,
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
  };
}

export async function listFeedbacks() {
  const db = await getDb();
  const rows = queryAll(db, 'SELECT * FROM feedbacks ORDER BY rowid DESC');
  return rows.map(mapFeedback);
}

export async function createFeedback(data) {
  const db = await getDb();
  const id = data.id || `FDB-${Math.floor(610 + Math.random() * 380)}`;
  const rating = Math.min(5, Math.max(1, Number(data.rating) || 5));

  runQuery(
    db,
    `INSERT INTO feedbacks (
      id, guest_name, room_number, rating, cleanliness_rating,
      staff_rating, dining_rating, highlight_tag, comment,
      submitted_date, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      data.guestName,
      data.roomNumber,
      rating,
      Number(data.cleanlinessRating) || rating,
      Number(data.staffRating) || rating,
      Number(data.diningRating) || rating,
      data.highlightTag || 'Overall Stay',
      data.comment,
      data.submittedDate || '2026-12-04',
      data.status || 'New',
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
