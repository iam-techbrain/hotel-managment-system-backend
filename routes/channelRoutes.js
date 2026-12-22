import { Router } from 'express';
import {
  listChannels,
  createChannel,
  updateChannel,
  toggleChannel,
  deleteChannel,
} from '../models/channelModel.js';
import { getCache, setCache, delCache } from '../lib/redis.js';
import { emitRealtimeEvent } from '../lib/socket.js';

const router = Router();
const CACHE_KEY = 'cache:channels';

router.get('/', async (_req, res) => {
  try {
    const cached = await getCache(CACHE_KEY);
    if (cached) return res.json(cached);
    const channels = await listChannels();
    await setCache(CACHE_KEY, channels, 180);
    res.json(channels);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const created = await createChannel(req.body || {});
    await delCache(CACHE_KEY);
    emitRealtimeEvent('channels', 'created', created);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const updated = await updateChannel(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Channel not found' });
    }
    await delCache(CACHE_KEY);
    emitRealtimeEvent('channels', 'updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id/toggle', async (req, res) => {
  try {
    const updated = await toggleChannel(req.params.id);
    if (!updated) {
      return res.status(404).json({ error: 'Channel not found' });
    }
    await delCache(CACHE_KEY);
    emitRealtimeEvent('channels', 'toggled', updated);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const deleted = await deleteChannel(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Channel not found' });
    }
    await delCache(CACHE_KEY);
    emitRealtimeEvent('channels', 'deleted', { id: req.params.id });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
