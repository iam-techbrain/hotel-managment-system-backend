import { getDb, queryOne, runQuery } from '../database.js';

const SETTINGS_KEY = 'pms_settings';

export async function getPmsSettings() {
  const db = await getDb();
  const row = queryOne(db, 'SELECT value FROM app_settings WHERE key = ?', [
    SETTINGS_KEY,
  ]);
  return row ? JSON.parse(row.value) : null;
}

export async function savePmsSettings(payload = {}) {
  const db = await getDb();
  const { storeItems: _ignoredStoreItems, ...cleanPayload } = payload || {};
  const existing = queryOne(
    db,
    'SELECT key FROM app_settings WHERE key = ?',
    [SETTINGS_KEY]
  );
  const jsonVal = JSON.stringify(cleanPayload);
  if (existing) {
    runQuery(db, 'UPDATE app_settings SET value = ? WHERE key = ?', [
      jsonVal,
      SETTINGS_KEY,
    ]);
  } else {
    runQuery(db, 'INSERT INTO app_settings (key, value) VALUES (?, ?)', [
      SETTINGS_KEY,
      jsonVal,
    ]);
  }
  return payload;
}
