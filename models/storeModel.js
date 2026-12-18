import {
  getDb,
  queryAll,
  queryOne,
  runQuery,
  generateSequentialId,
  generateUuid,
  assertTableUnlocked,
} from '../database.js';

function mapStoreItem(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code || row.id,
    name: row.name,
    category: row.category,
    quantity: Number(row.quantity) || 0,
    unit: row.unit || 'pcs',
    minStock: Number(row.min_stock) || 0,
    unitPrice: Number(row.unit_price) || 0,
    location: row.location || '',
    supplier: row.supplier || '',
    notes: row.notes || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  };
}

async function migrateLegacyStoreItemsFromSettings(db) {
  try {
    const row = queryOne(db, 'SELECT value FROM app_settings WHERE key = ?', [
      'pms_settings',
    ]);
    if (!row?.value) return;
    const parsed = JSON.parse(row.value);
    if (!parsed || !Array.isArray(parsed.storeItems)) return;

    for (const it of parsed.storeItems) {
      if (!it?.name) continue;
      const id = it.id || generateUid('STR');
      const exists = queryOne(db, 'SELECT id FROM store_items WHERE id = ?', [
        id,
      ]);
      if (!exists) {
        runQuery(
          db,
          `INSERT INTO store_items (
            id, name, category, quantity, unit, min_stock,
            unit_price, location, supplier, notes, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            String(it.name).trim(),
            it.category || 'General Store',
            Math.max(0, Number(it.quantity) || 0),
            it.unit || 'pcs',
            Math.max(0, Number(it.minStock) || 0),
            Math.max(0, Number(it.unitPrice) || 0),
            it.location || '',
            it.supplier || '',
            it.notes || '',
            it.updatedAt || new Date().toISOString(),
          ]
        );
      }
    }

    const { storeItems: _removed, ...cleanSettings } = parsed;
    runQuery(db, 'UPDATE app_settings SET value = ? WHERE key = ?', [
      JSON.stringify(cleanSettings),
      'pms_settings',
    ]);
  } catch {
    // Ignore migration errors on malformed JSON
  }
}

export async function listStoreItems() {
  const db = await getDb();
  await migrateLegacyStoreItemsFromSettings(db);
  const rows = queryAll(
    db,
    'SELECT * FROM store_items WHERE COALESCE(is_deleted, 0) = 0 ORDER BY rowid DESC'
  );
  return rows.map(mapStoreItem);
}

export async function createStoreItem(data) {
  await assertTableUnlocked('store_items');
  const db = await getDb();
  const id = generateUuid();
  const code = data.code || generateSequentialId(db, 'store_items', 'STR', 'code');
  const nowIso = new Date().toISOString();
  const updatedAt = data.updatedAt || nowIso;

  runQuery(
    db,
    `INSERT INTO store_items (
      id, code, name, category, quantity, unit, min_stock,
      unit_price, location, supplier, notes, created_at, updated_at, is_deleted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      code,
      String(data.name || '').trim(),
      data.category || 'General Store',
      Math.max(0, Number(data.quantity) || 0),
      data.unit || 'pcs',
      Math.max(0, Number(data.minStock) || 0),
      Math.max(0, Number(data.unitPrice) || 0),
      data.location || '',
      data.supplier || '',
      data.notes || '',
      nowIso,
      updatedAt,
    ]
  );

  return mapStoreItem(queryOne(db, 'SELECT * FROM store_items WHERE id = ?', [id]));
}

export async function updateStoreItem(id, updates) {
  await assertTableUnlocked('store_items');
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM store_items WHERE id = ?', [id]);
  if (!existing) return null;

  const updatedAt = new Date().toISOString();
  runQuery(
    db,
    `UPDATE store_items SET
      name = ?, category = ?, quantity = ?, unit = ?, min_stock = ?,
      unit_price = ?, location = ?, supplier = ?, notes = ?, updated_at = ?
     WHERE id = ?`,
    [
      updates.name !== undefined ? String(updates.name).trim() : existing.name,
      updates.category !== undefined ? updates.category : existing.category,
      updates.quantity !== undefined
        ? Math.max(0, Number(updates.quantity) || 0)
        : existing.quantity,
      updates.unit !== undefined ? updates.unit : existing.unit,
      updates.minStock !== undefined
        ? Math.max(0, Number(updates.minStock) || 0)
        : existing.min_stock,
      updates.unitPrice !== undefined
        ? Math.max(0, Number(updates.unitPrice) || 0)
        : existing.unit_price,
      updates.location !== undefined ? updates.location : existing.location,
      updates.supplier !== undefined ? updates.supplier : existing.supplier,
      updates.notes !== undefined ? updates.notes : existing.notes,
      updatedAt,
      id,
    ]
  );

  return mapStoreItem(queryOne(db, 'SELECT * FROM store_items WHERE id = ?', [id]));
}

export async function adjustStoreStock(id, delta) {
  await assertTableUnlocked('store_items');
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM store_items WHERE id = ?', [id]);
  if (!existing) return null;

  const nextQty = Math.max(0, (Number(existing.quantity) || 0) + (Number(delta) || 0));
  const updatedAt = new Date().toISOString();

  runQuery(
    db,
    'UPDATE store_items SET quantity = ?, updated_at = ? WHERE id = ?',
    [nextQty, updatedAt, id]
  );

  return mapStoreItem(queryOne(db, 'SELECT * FROM store_items WHERE id = ?', [id]));
}

export async function deleteStoreItem(id) {
  await assertTableUnlocked('store_items');
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM store_items WHERE id = ?', [id]);
  if (!existing) return false;
  const nowIso = new Date().toISOString();
  runQuery(
    db,
    'UPDATE store_items SET is_deleted = 1, deleted_at = ?, updated_at = ? WHERE id = ?',
    [nowIso, nowIso, id]
  );
  return true;
}
