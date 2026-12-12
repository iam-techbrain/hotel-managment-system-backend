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

export async function deleteRoom(number) {
  const db = await getDb();
  const existing = await getRoomByNumber(number);
  if (!existing) return null;

  const bookingCount = queryOne(
    db,
    'SELECT COUNT(*) as cnt FROM bookings WHERE room_number = ?',
    [number]
  );
  const orderCount = queryOne(
    db,
    'SELECT COUNT(*) as cnt FROM restaurant_orders WHERE room_number = ?',
    [number]
  );

  if ((bookingCount?.cnt || 0) > 0 || (orderCount?.cnt || 0) > 0) {
    const err = new Error(
      `Cannot delete Room ${number}: it has existing bookings or cafeteria orders.`
    );
    err.status = 400;
    throw err;
  }

  runQuery(db, 'DELETE FROM rooms WHERE number = ?', [number]);
  return { deleted: true, number };
}

export async function getPublicRoomAvailability() {
  const rooms = await listRooms();
  const guestRooms = rooms.filter(
    (r) => String(r.type || '').toLowerCase() !== 'hall'
  );
  const halls = rooms.filter(
    (r) => String(r.type || '').toLowerCase() === 'hall'
  );

  const byType = new Map();
  for (const r of rooms) {
    const key = r.type || 'Room';
    const isHall = key.toLowerCase() === 'hall';
    if (!byType.has(key)) {
      byType.set(key, {
        type: key,
        isHall,
        total: 0,
        available: 0,
        minPrice: Number(r.pricePerNight) || 0,
      });
    }
    const entry = byType.get(key);
    entry.total += 1;
    if (r.status === 'Available') {
      entry.available += 1;
    }
    const price = Number(r.pricePerNight) || 0;
    if (price > 0 && (entry.minPrice === 0 || price < entry.minPrice)) {
      entry.minPrice = price;
    }
  }

  return {
    totalRooms: guestRooms.length,
    availableRooms: guestRooms.filter((r) => r.status === 'Available').length,
    occupiedRooms: guestRooms.filter((r) => r.status === 'Occupied').length,
    reservedRooms: guestRooms.filter((r) => r.status === 'Reserved').length,
    hallsTotal: halls.length,
    hallsAvailable: halls.filter((r) => r.status === 'Available').length,
    categories: Array.from(byType.values()),
    updatedAt: new Date().toISOString(),
  };
}
