import { getDb, queryAll, queryOne, runQuery } from '../database.js';

function mapRoom(row) {
  if (!row) return null;
  return {
    id: row.id,
    number: row.number,
    floor: row.floor,
    type: row.type,
    pricePerNight: row.price_per_night,
    status: row.status,
    housekeepingNote: row.housekeeping_note,
  };
}

export async function listRooms() {
  const db = await getDb();
  const rows = queryAll(db, 'SELECT * FROM rooms ORDER BY number ASC');
  return rows.map(mapRoom);
}

export async function getRoomByNumber(number) {
  const db = await getDb();
  return mapRoom(queryOne(db, 'SELECT * FROM rooms WHERE number = ?', [number]));
}

export async function createRoom(data) {
  const db = await getDb();
  const number = String(data.number || '').trim();
  const existing = await getRoomByNumber(number);
  if (existing) {
    const err = new Error(`Room ${number} already exists`);
    err.status = 409;
    throw err;
  }

  runQuery(
    db,
    `INSERT INTO rooms (id, number, floor, type, price_per_night, status, housekeeping_note)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      number,
      number,
      String(data.floor || '').trim(),
      String(data.type || 'Deluxe').trim(),
      Number(data.pricePerNight) || 1000,
      data.status || 'Available',
      String(data.housekeepingNote || '').trim(),
    ]
  );

  return getRoomByNumber(number);
}

export async function updateRoomStatus(number, status, housekeepingNote) {
  const db = await getDb();
  const existing = await getRoomByNumber(number);
  if (!existing) return null;

  const note =
    typeof housekeepingNote === 'string'
      ? housekeepingNote
      : existing.housekeepingNote;

  runQuery(
    db,
    'UPDATE rooms SET status = ?, housekeeping_note = ? WHERE number = ?',
    [status, note, number]
  );

  return getRoomByNumber(number);
}

export async function updateRoom(number, patch) {
  const db = await getDb();
  const existing = await getRoomByNumber(number);
  if (!existing) return null;

  runQuery(
    db,
    `UPDATE rooms
     SET floor = ?, type = ?, price_per_night = ?, status = ?, housekeeping_note = ?
     WHERE number = ?`,
    [
      patch.floor !== undefined ? String(patch.floor).trim() : existing.floor,
      patch.type !== undefined ? String(patch.type).trim() : existing.type,
      patch.pricePerNight !== undefined
        ? Number(patch.pricePerNight) || existing.pricePerNight
        : existing.pricePerNight,
      patch.status !== undefined ? patch.status : existing.status,
      patch.housekeepingNote !== undefined
        ? String(patch.housekeepingNote).trim()
        : existing.housekeepingNote,
      number,
    ]
  );

  return getRoomByNumber(number);
}
