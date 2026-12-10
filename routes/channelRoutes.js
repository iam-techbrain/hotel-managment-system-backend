import { Router } from 'express';
import {
  listChannels,
  createChannel,
  updateChannel,
  toggleChannel,
  deleteChannel,
} from '../models/channelModel.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const channels = await listChannels();
    res.json(channels);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const created = await createChannel(req.body || {});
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
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
