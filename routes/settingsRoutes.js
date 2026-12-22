import { Router } from 'express';
import { getPmsSettings, savePmsSettings } from '../models/settingsModel.js';
import { getCache, setCache, delCache } from '../lib/redis.js';
import { emitRealtimeEvent } from '../lib/socket.js';

const router = Router();
const CACHE_KEY = 'cache:settings';

router.get('/', async (_req, res) => {
  try {
    const cached = await getCache(CACHE_KEY);
    if (cached !== null) {
      return res.json(cached);
    }
    const settings = await getPmsSettings();
    if (settings !== null) {
      await setCache(CACHE_KEY, settings, 300);
    }
    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/', async (req, res) => {
  try {
    const saved = await savePmsSettings(req.body || {});
    await delCache(CACHE_KEY);
    emitRealtimeEvent('settings', 'updated', saved);
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
