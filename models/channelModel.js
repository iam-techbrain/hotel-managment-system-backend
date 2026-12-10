import { getDb, queryAll, queryOne, runQuery } from '../database.js';

function mapChannelRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    label: row.label,
    commissionRate: Number(row.commission_rate) || 0,
    color: row.color || '#4f46e5',
    apiBaseUrl: row.api_base_url || '',
    apiKey: row.api_key || '',
    webhookUrl: row.webhook_url || '',
    notes: row.notes || '',
    active: row.active === 1,
    isCustom: row.is_custom === 1,
  };
}

export async function listChannels() {
  const db = await getDb();
  const rows = queryAll(db, 'SELECT * FROM channels ORDER BY label ASC');
  return rows.map(mapChannelRow);
}

export async function createChannel(payload) {
  const db = await getDb();
  const label = String(payload.label || payload.name || '').trim();
  const id =
    payload.id ||
    label
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '') ||
    `CH_${Date.now()}`;

  runQuery(
    db,
    `INSERT INTO channels (
      id, label, commission_rate, color, api_base_url, api_key, webhook_url, notes, active, is_custom
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      label,
      Number(payload.commissionRate) || 0,
      payload.color || '#4f46e5',
      payload.apiBaseUrl || '',
      payload.apiKey || '',
      payload.webhookUrl || '',
      payload.notes || '',
      payload.active === false ? 0 : 1,
      1,
    ]
  );

  const created = queryOne(db, 'SELECT * FROM channels WHERE id = ?', [id]);
  return mapChannelRow(created);
}

export async function updateChannel(id, patch) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM channels WHERE id = ?', [id]);
  if (!existing) return null;

  runQuery(
    db,
    `UPDATE channels
     SET label = ?, commission_rate = ?, color = ?, api_base_url = ?, api_key = ?, webhook_url = ?, notes = ?
     WHERE id = ?`,
    [
      patch.label !== undefined ? String(patch.label).trim() : existing.label,
      patch.commissionRate !== undefined
        ? Number(patch.commissionRate) || 0
        : existing.commission_rate,
      patch.color !== undefined ? patch.color : existing.color,
      patch.apiBaseUrl !== undefined ? patch.apiBaseUrl : existing.api_base_url,
      patch.apiKey !== undefined ? patch.apiKey : existing.api_key,
      patch.webhookUrl !== undefined ? patch.webhookUrl : existing.webhook_url,
      patch.notes !== undefined ? patch.notes : existing.notes,
      id,
    ]
  );

  const updated = queryOne(db, 'SELECT * FROM channels WHERE id = ?', [id]);
  return mapChannelRow(updated);
}

export async function toggleChannel(id) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM channels WHERE id = ?', [id]);
  if (!existing) return null;

  const nextActive = existing.active === 1 ? 0 : 1;
  runQuery(db, 'UPDATE channels SET active = ? WHERE id = ?', [nextActive, id]);
  const updated = queryOne(db, 'SELECT * FROM channels WHERE id = ?', [id]);
  return mapChannelRow(updated);
}

export async function deleteChannel(id) {
  const db = await getDb();
  const existing = queryOne(db, 'SELECT * FROM channels WHERE id = ?', [id]);
  if (!existing) return false;

  runQuery(db, 'DELETE FROM channels WHERE id = ?', [id]);
  return true;
}
