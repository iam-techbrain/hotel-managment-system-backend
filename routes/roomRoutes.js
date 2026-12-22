import { Router } from 'express';
import {
  listRooms,
  getRoomByNumber,
  createRoom,
  updateRoomStatus,
  updateRoom,
  deleteRoom,
} from '../models/roomModel.js';
import { getCache, setCache, delCache } from '../lib/redis.js';
import { emitRealtimeEvent } from '../lib/socket.js';

const router = Router();
const CACHE_KEY = 'cache:rooms';
const PUBLIC_CACHE_KEY = 'cache:public_availability';

router.get('/', async (_req, res) => {
  try {
    const cached = await getCache(CACHE_KEY);
    if (cached) return res.json(cached);
    const rooms = await listRooms();
    await setCache(CACHE_KEY, rooms, 120);
    res.json(rooms);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { number, floor, type, pricePerNight } = req.body;
    if (!number || !floor || !type) {
      return res.status(400).json({
        error: 'number, floor, and type are required',
      });
    }
    const created = await createRoom({
      number,
      floor,
      type,
      pricePerNight,
      status: req.body.status,
      housekeepingNote: req.body.housekeepingNote,
      amenities: req.body.amenities,
      imageUrl: req.body.imageUrl,
    });
    await delCache(CACHE_KEY, PUBLIC_CACHE_KEY);
    emitRealtimeEvent('rooms', 'created', created);
    res.status(201).json(created);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.get('/:number', async (req, res) => {
  try {
    const room = await getRoomByNumber(req.params.number);
    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }
    res.json(room);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:number/status', async (req, res) => {
  try {
    const { status, housekeepingNote } = req.body;
    if (!status) {
      return res.status(400).json({ error: 'status is required' });
    }
    const updated = await updateRoomStatus(
      req.params.number,
      status,
      housekeepingNote
    );
    if (!updated) {
      return res.status(404).json({ error: 'Room not found' });
    }
    await delCache(CACHE_KEY, PUBLIC_CACHE_KEY);
    emitRealtimeEvent('rooms', 'status-updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:number', async (req, res) => {
  try {
    const updated = await updateRoom(req.params.number, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Room not found' });
    }
    await delCache(CACHE_KEY, PUBLIC_CACHE_KEY);
    emitRealtimeEvent('rooms', 'updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:number', async (req, res) => {
  try {
    const result = await deleteRoom(req.params.number);
    if (!result) {
      return res.status(404).json({ error: 'Room not found' });
    }
    await delCache(CACHE_KEY, PUBLIC_CACHE_KEY);
    emitRealtimeEvent('rooms', 'deleted', { number: req.params.number });
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

export default router;
