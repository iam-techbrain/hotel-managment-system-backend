import { Router } from 'express';
import {
  getDb,
  queryAll,
  queryOne,
  runQuery,
  getLockedTables,
  setTableLocked,
} from '../database.js';
import { getRedisClient, isRedisReady, delCache } from '../lib/redis.js';
import {
  safeEqual,
  signAuthToken,
  requireDeveloperAuth,
} from '../middleware/security.js';

const router = Router();

const ALLOWED_TABLES = [
  'users',
  'rooms',
  'bookings',
  'staff_attendance',
  'driver_trips',
  'menu_items',
  'restaurant_orders',
  'complaints',
  'feedbacks',
  'channels',
  'store_items',
  'group_payments',
  'push_subscriptions',
  'app_settings',
];

function getDevCredentials() {
  return {
    email: (process.env.DEV_EMAIL || 'dev@hoteldeltadream.in').trim().toLowerCase(),
    password: process.env.DEV_PASSWORD || 'dev@delta2026',
  };
}

function assertValidTable(table) {
  return ALLOWED_TABLES.includes(table);
}

router.post('/login', (req, res) => {
  const { email = '', password = '' } = req.body || {};
  const creds = getDevCredentials();

  if (!password) {
    return res.status(400).json({ error: 'Developer password is required.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  if (normalizedEmail && normalizedEmail !== creds.email) {
    return res.status(401).json({ error: 'Invalid developer credentials.' });
  }

  if (!safeEqual(String(password), creds.password)) {
    return res.status(401).json({ error: 'Invalid developer credentials.' });
  }

  const user = {
    id: 'DEV-01',
    name: 'Developer Console',
    email: creds.email,
    role: 'developer',
    accountType: 'developer',
    shift: '24/7',
  };

  const token = signAuthToken(
    {
      sub: user.id,
      email: user.email,
      role: 'developer',
      accountType: 'developer',
    },
    12 * 60 * 60 * 1000
  );

  return res.json({ token, user });
});

router.use(requireDeveloperAuth);

router.get('/overview', async (_req, res) => {
  try {
    const db = await getDb();
    const tables = ALLOWED_TABLES.map((name) => {
      const row = queryOne(db, `SELECT COUNT(*) AS count FROM ${name}`);
      return { name, count: Number(row?.count || 0) };
    });

    const redis = getRedisClient();
    const ready = isRedisReady();
    let dbSize = 0;
    let usedMemory = 'N/A';

    if (ready && redis) {
      try {
        dbSize = await redis.dbsize();
        const memInfo = await redis.info('memory');
        const match = memInfo.match(/used_memory_human:([^\r\n]+)/);
        if (match) usedMemory = match[1].trim();
      } catch {
        // Ignore Redis stats errors
      }
    }

    const lockedTables = await getLockedTables();
    const mem = process.memoryUsage();
    res.json({
      server: {
        uptimeSeconds: Math.floor(process.uptime()),
        nodeVersion: process.version,
        rssMB: Math.round(mem.rss / 1024 / 1024),
        heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024),
        env: process.env.NODE_ENV || 'development',
      },
      redis: {
        ready,
        dbSize,
        usedMemory,
      },
      tables,
      lockedTables,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/redis', async (_req, res) => {
  try {
    const redis = getRedisClient();
    const ready = isRedisReady();
    if (!ready || !redis) {
      return res.json({ ready: false, keys: [] });
    }

    const allKeys = await redis.keys('*');
    const limited = allKeys.slice(0, 200);
    const entries = await Promise.all(
      limited.map(async (key) => {
        try {
          const [type, ttl] = await Promise.all([
            redis.type(key),
            redis.ttl(key),
          ]);
          let valuePreview = '';
          if (type === 'string') {
            const raw = await redis.get(key);
            valuePreview = raw && raw.length > 4000 ? `${raw.slice(0, 4000)}…` : raw || '';
          } else if (type === 'hash') {
            valuePreview = JSON.stringify(await redis.hgetall(key));
          } else if (type === 'list') {
            valuePreview = JSON.stringify(await redis.lrange(key, 0, 20));
          } else if (type === 'set') {
            valuePreview = JSON.stringify(await redis.smembers(key));
          } else {
            valuePreview = `[${type}]`;
          }
          return { key, type, ttl, value: valuePreview };
        } catch {
          return { key, type: 'unknown', ttl: -1, value: '' };
        }
      })
    );

    res.json({ ready: true, total: allKeys.length, keys: entries });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/redis/:key', async (req, res) => {
  try {
    const redis = getRedisClient();
    if (!isRedisReady() || !redis) {
      return res.status(503).json({ error: 'Redis is not connected' });
    }
    const key = decodeURIComponent(req.params.key || '');
    if (!key) {
      return res.status(400).json({ error: 'Key is required' });
    }
    const deleted = await redis.del(key);
    res.json({ deleted, key });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/redis/flush', async (_req, res) => {
  try {
    const redis = getRedisClient();
    if (!isRedisReady() || !redis) {
      return res.status(503).json({ error: 'Redis is not connected' });
    }
    await redis.flushdb();
    res.json({ flushed: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/tables/:table', async (req, res) => {
  try {
    const { table } = req.params;
    if (!assertValidTable(table)) {
      return res.status(400).json({ error: 'Invalid table name' });
    }
    const db = await getDb();
    const columns = queryAll(db, `PRAGMA table_info(${table})`).map((c) => ({
      name: c.name,
      type: c.type || 'TEXT',
      pk: Boolean(c.pk),
      notnull: Boolean(c.notnull),
    }));
    const countRow = queryOne(db, `SELECT COUNT(*) AS count FROM ${table}`);
    const rows = queryAll(
      db,
      `SELECT rowid AS _rowid, * FROM ${table} ORDER BY rowid DESC LIMIT 1000`
    );
    res.json({
      table,
      totalCount: Number(countRow?.count || rows.length),
      columns,
      rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/tables/:table/:rowid', async (req, res) => {
  try {
    const { table, rowid } = req.params;
    if (!assertValidTable(table)) {
      return res.status(400).json({ error: 'Invalid table name' });
    }
    const rowIdNum = Number(rowid);
    if (!Number.isInteger(rowIdNum) || rowIdNum <= 0) {
      return res.status(400).json({ error: 'Invalid rowid' });
    }

    const db = await getDb();
    const existing = queryOne(
      db,
      `SELECT rowid AS _rowid, * FROM ${table} WHERE rowid = ?`,
      [rowIdNum]
    );
    if (!existing) {
      return res.status(404).json({ error: 'Row not found' });
    }

    const validCols = new Set(
      queryAll(db, `PRAGMA table_info(${table})`).map((c) => c.name)
    );
    const patch = req.body || {};
    const updates = [];
    const values = [];

    for (const [col, val] of Object.entries(patch)) {
      if (col === '_rowid' || !validCols.has(col)) continue;
      updates.push(`${col} = ?`);
      values.push(val === undefined ? null : val);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid columns provided to update' });
    }

    values.push(rowIdNum);
    runQuery(db, `UPDATE ${table} SET ${updates.join(', ')} WHERE rowid = ?`, values);
    await delCache('cache:rooms', 'cache:settings', 'cache:channels');

    const updated = queryOne(
      db,
      `SELECT rowid AS _rowid, * FROM ${table} WHERE rowid = ?`,
      [rowIdNum]
    );
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/tables/:table/:rowid', async (req, res) => {
  try {
    const { table, rowid } = req.params;
    if (!assertValidTable(table)) {
      return res.status(400).json({ error: 'Invalid table name' });
    }
    const rowIdNum = Number(rowid);
    if (!Number.isInteger(rowIdNum) || rowIdNum <= 0) {
      return res.status(400).json({ error: 'Invalid rowid' });
    }

    const db = await getDb();
    const existing = queryOne(
      db,
      `SELECT rowid AS _rowid FROM ${table} WHERE rowid = ?`,
      [rowIdNum]
    );
    if (!existing) {
      return res.status(404).json({ error: 'Row not found' });
    }

    runQuery(db, `DELETE FROM ${table} WHERE rowid = ?`, [rowIdNum]);
    await delCache('cache:rooms', 'cache:settings', 'cache:channels');
    res.json({ deleted: true, table, rowid: rowIdNum });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/tables/:table/lock', async (req, res) => {
  try {
    const { table } = req.params;
    if (!assertValidTable(table)) {
      return res.status(400).json({ error: 'Invalid table name' });
    }
    const { locked } = req.body || {};
    const lockedTables = await setTableLocked(table, Boolean(locked));
    res.json({ table, locked: Boolean(locked), lockedTables });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/tables/:table/format', async (req, res) => {
  try {
    const { table } = req.params;
    if (!assertValidTable(table)) {
      return res.status(400).json({ error: 'Invalid table name' });
    }
    const db = await getDb();
    runQuery(db, `DELETE FROM ${table}`);
    await delCache(
      'cache:rooms',
      'cache:settings',
      'cache:channels',
      'cache:public_availability',
      'cache:menu'
    );
    res.json({ formatted: true, table });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
