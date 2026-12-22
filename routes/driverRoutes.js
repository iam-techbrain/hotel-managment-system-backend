import { Router } from 'express';
import {
  listDriverTrips,
  createDriverTrip,
  updateDriverTripStatus,
  updateDriverTrip,
  deleteDriverTrip,
} from '../models/driverModel.js';
import { sendPushToAll } from '../lib/push.js';
import { emitRealtimeEvent } from '../lib/socket.js';

const router = Router();

router.get('/trips', async (_req, res) => {
  try {
    const trips = await listDriverTrips();
    res.json(trips);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/trips', async (req, res) => {
  try {
    const { driverId, driverName, roomNumber, guestName, pickupLocation, dropLocation } = req.body;
    if (!driverId || !driverName || !roomNumber || !guestName || !pickupLocation || !dropLocation) {
      return res.status(400).json({
        error: 'driverId, driverName, roomNumber, guestName, pickupLocation, and dropLocation are required',
      });
    }
    const created = await createDriverTrip(req.body);
    sendPushToAll({
      title: 'Driver Dispatched',
      body: `${created.driverName} • Room ${created.roomNumber} (${created.guestName})`,
      url: '/drivers',
      tag: `trip-${created.id}`,
    }).catch(() => {});
    emitRealtimeEvent('drivers', 'created', created);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/trips/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!status) {
      return res.status(400).json({ error: 'status is required' });
    }
    const updated = await updateDriverTripStatus(req.params.id, status);
    if (!updated) {
      return res.status(404).json({ error: 'Trip not found' });
    }
    emitRealtimeEvent('drivers', 'status-updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/trips/:id', async (req, res) => {
  try {
    const updated = await updateDriverTrip(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Trip not found' });
    }
    emitRealtimeEvent('drivers', 'updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/trips/:id', async (req, res) => {
  try {
    const deleted = await deleteDriverTrip(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Trip not found' });
    }
    emitRealtimeEvent('drivers', 'deleted', { id: req.params.id });
    res.json(deleted);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
