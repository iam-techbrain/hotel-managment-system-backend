import { Router } from 'express';
import {
  listStoreItems,
  createStoreItem,
  updateStoreItem,
  adjustStoreStock,
  deleteStoreItem,
} from '../models/storeModel.js';
import { emitRealtimeEvent } from '../lib/socket.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const items = await listStoreItems();
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { name } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Item name is required' });
    }
    const created = await createStoreItem(req.body);
    emitRealtimeEvent('store', 'created', created);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id/adjust', async (req, res) => {
  try {
    const { delta } = req.body || {};
    const updated = await adjustStoreStock(req.params.id, delta);
    if (!updated) {
      return res.status(404).json({ error: 'Store item not found' });
    }
    emitRealtimeEvent('store', 'adjusted', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const updated = await updateStoreItem(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Store item not found' });
    }
    emitRealtimeEvent('store', 'updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const removed = await deleteStoreItem(req.params.id);
    if (!removed) {
      return res.status(404).json({ error: 'Store item not found' });
    }
    emitRealtimeEvent('store', 'deleted', { id: req.params.id });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
