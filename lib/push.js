import { createRequire } from 'module';
import {
  getDb,
  queryAll,
  queryOne,
  runQuery,
  generateUuid,
  generateSequentialId,
} from '../database.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

let configured = false;
let cachedVapidKeys = null;

async function ensureVapidConfigured() {
  if (configured && cachedVapidKeys) return cachedVapidKeys;

  const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject =
    process.env.VAPID_SUBJECT || 'mailto:admin@hoteldeltadream.in';

  if (envPub && envPriv) {
    cachedVapidKeys = { publicKey: envPub, privateKey: envPriv };
  } else {
    const db = await getDb();
    const row = queryOne(db, 'SELECT value FROM app_settings WHERE key = ?', [
      'vapid_keys',
    ]);
    if (row?.value) {
      try {
        const parsed = JSON.parse(row.value);
        if (parsed?.publicKey && parsed?.privateKey) {
          cachedVapidKeys = parsed;
        }
      } catch {
        // Regenerate if malformed
      }
    }

    if (!cachedVapidKeys) {
      const keys = webpush.generateVAPIDKeys();
      cachedVapidKeys = {
        publicKey: keys.publicKey,
        privateKey: keys.privateKey,
      };
      const existing = queryOne(
        db,
        'SELECT key FROM app_settings WHERE key = ?',
        ['vapid_keys']
      );
      if (existing) {
        runQuery(db, 'UPDATE app_settings SET value = ? WHERE key = ?', [
          JSON.stringify(cachedVapidKeys),
          'vapid_keys',
        ]);
      } else {
        runQuery(
          db,
          'INSERT INTO app_settings (key, value) VALUES (?, ?)',
          ['vapid_keys', JSON.stringify(cachedVapidKeys)]
        );
      }
    }
  }

  webpush.setVapidDetails(
    subject,
    cachedVapidKeys.publicKey,
    cachedVapidKeys.privateKey
  );
  configured = true;
  return cachedVapidKeys;
}

export async function getVapidPublicKey() {
  const keys = await ensureVapidConfigured();
  return keys.publicKey;
}

export async function savePushSubscription(subscription, user = {}) {
  if (!subscription?.endpoint) {
    throw new Error('Invalid push subscription');
  }
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const existing = queryOne(
    db,
    'SELECT id FROM push_subscriptions WHERE endpoint = ?',
    [subscription.endpoint]
  );

  if (existing) {
    runQuery(
      db,
      `UPDATE push_subscriptions
       SET user_id = ?, role = ?, subscription_json = ?, updated_at = ?, is_deleted = 0, deleted_at = ''
       WHERE id = ?`,
      [
        String(user.sub || user.staffId || ''),
        String(user.role || ''),
        JSON.stringify(subscription),
        nowIso,
        existing.id,
      ]
    );
    return { id: existing.id, subscribed: true };
  }

  const id = generateUuid();
  const code = generateSequentialId(db, 'push_subscriptions', 'PSH', 'code');
  runQuery(
    db,
    `INSERT INTO push_subscriptions (
      id, code, user_id, role, endpoint, subscription_json, created_at, updated_at, is_deleted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      code,
      String(user.sub || user.staffId || ''),
      String(user.role || ''),
      subscription.endpoint,
      JSON.stringify(subscription),
      nowIso,
      nowIso,
    ]
  );
  return { id, code, subscribed: true };
}

export async function removePushSubscription(endpoint) {
  if (!endpoint) return false;
  const db = await getDb();
  const nowIso = new Date().toISOString();
  runQuery(
    db,
    'UPDATE push_subscriptions SET is_deleted = 1, deleted_at = ?, updated_at = ? WHERE endpoint = ?',
    [nowIso, nowIso, endpoint]
  );
  return true;
}

export async function sendPushToAll({
  title = 'Hotel Delta Dream',
  body = '',
  url = '/',
  tag = 'hotel-delta-dream',
}) {
  try {
    await ensureVapidConfigured();
    const db = await getDb();
    const rows = queryAll(
      db,
      'SELECT id, endpoint, subscription_json FROM push_subscriptions WHERE COALESCE(is_deleted, 0) = 0'
    );
    if (!rows.length) return { sent: 0 };

    const payload = JSON.stringify({ title, body, url, tag });
    let sent = 0;

    await Promise.all(
      rows.map(async (row) => {
        try {
          const sub = JSON.parse(row.subscription_json);
          await webpush.sendNotification(sub, payload);
          sent += 1;
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await removePushSubscription(row.endpoint);
          }
        }
      })
    );
    return { sent };
  } catch {
    return { sent: 0 };
  }
}
