import { Router } from 'express';
import {
  listComplaints,
  createComplaint,
  updateComplaintStatus,
  updateComplaint,
} from '../models/complaintModel.js';
import { sendPushToAll } from '../lib/push.js';
import { emitRealtimeEvent } from '../lib/socket.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const complaints = await listComplaints();
    res.json(complaints);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { roomNumber, guestName, description } = req.body;
    if (!roomNumber || !guestName || !description) {
      return res.status(400).json({
        error: 'roomNumber, guestName, and description are required',
      });
    }
    const created = await createComplaint(req.body);
    sendPushToAll({
      title: 'New Guest Complaint',
      body: `Room ${created.roomNumber} • ${created.category} (${created.priority})`,
      url: '/complaints',
      tag: `complaint-${created.id}`,
    }).catch(() => {});
    emitRealtimeEvent('complaints', 'created', created);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id/status', async (req, res) => {
  try {
    const { status, resolutionNote, assignedTo } = req.body;
    const updated = await updateComplaintStatus(
      req.params.id,
      status,
      resolutionNote,
      assignedTo
    );
    if (!updated) {
      return res.status(404).json({ error: 'Complaint not found' });
    }
    emitRealtimeEvent('complaints', 'status-updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const updated = await updateComplaint(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Complaint not found' });
    }
    emitRealtimeEvent('complaints', 'updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
