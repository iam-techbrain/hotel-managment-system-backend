import { Router } from 'express';
import { getPublicRoomAvailability } from '../models/roomModel.js';
import { getCache, setCache } from '../lib/redis.js';

const router = Router();
const CACHE_KEY = 'cache:public_availability';

router.get('/availability', async (_req, res) => {
  try {
    const cached = await getCache(CACHE_KEY);
    if (cached) {
      return res.json(cached);
    }
    const summary = await getPublicRoomAvailability();
    await setCache(CACHE_KEY, summary, 60);
    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
