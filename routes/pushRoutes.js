import { Router } from 'express';
import {
  getVapidPublicKey,
  savePushSubscription,
  removePushSubscription,
  sendPushToAll,
} from '../lib/push.js';

const router = Router();

router.get('/vapid-public-key', async (_req, res) => {
  try {
    const publicKey = await getVapidPublicKey();
    res.json({ publicKey });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/subscribe', async (req, res) => {
  try {
    const { subscription } = req.body || {};
    const result = await savePushSubscription(subscription, req.user || {});
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/unsubscribe', async (req, res) => {
  try {
    const { endpoint } = req.body || {};
    await removePushSubscription(endpoint);
    res.json({ unsubscribed: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/test', async (_req, res) => {
  try {
    const result = await sendPushToAll({
      title: 'Hotel Delta Dream',
      body: 'Push notifications are active on this device!',
      url: '/dashboard',
      tag: 'test-push',
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
