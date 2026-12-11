import { Router } from 'express';
import { getDb, queryOne, runQuery } from '../database.js';
import { getCache, setCache, delCache } from '../lib/redis.js';

const router = Router();
const SETTINGS_KEY = 'pms_settings';
const CACHE_KEY = 'cache:settings';

router.get('/', async (_req, res) => {
  try {
    const cached = await getCache(CACHE_KEY);
    if (cached !== null) {
      return res.json(cached);
    }
    const db = await getDb();
    const row = queryOne(db, 'SELECT value FROM app_settings WHERE key = ?', [
      SETTINGS_KEY,
    ]);
    const parsed = row ? JSON.parse(row.value) : null;
    if (parsed !== null) {
      await setCache(CACHE_KEY, parsed, 300);
    }
    res.json(parsed);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/', async (req, res) => {
  try {
    const db = await getDb();
    const payload = req.body || {};
    const existing = queryOne(
      db,
      'SELECT key FROM app_settings WHERE key = ?',
      [SETTINGS_KEY]
    );
    const jsonVal = JSON.stringify(payload);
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
    await delCache(CACHE_KEY);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
