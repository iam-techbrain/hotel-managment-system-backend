import { Router } from 'express';
import {
  listStaff,
  listMonthlyAttendance,
  createStaffMember,
  updateStaffAttendance,
  updateStaff,
  deleteStaff,
} from '../models/staffModel.js';
import { emitRealtimeEvent } from '../lib/socket.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const staff = await listStaff();
    res.json(staff);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/attendance', async (req, res) => {
  try {
    const month = typeof req.query.month === 'string' ? req.query.month : '';
    const records = await listMonthlyAttendance(month);
    res.json(records);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { name, phone, role } = req.body;
    if (!name || !phone || !role) {
      return res.status(400).json({ error: 'name, phone, and role are required' });
    }
    const created = await createStaffMember(req.body);
    emitRealtimeEvent('staff', 'created', created);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id/attendance', async (req, res) => {
  try {
    const { attendanceStatus, checkInTime, date } = req.body;
    if (!attendanceStatus) {
      return res.status(400).json({ error: 'attendanceStatus is required' });
    }
    const updated = await updateStaffAttendance(
      req.params.id,
      attendanceStatus,
      checkInTime,
      date
    );
    if (!updated) {
      return res.status(404).json({ error: 'Staff member not found' });
    }
    emitRealtimeEvent('staff', 'attendance-updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const updated = await updateStaff(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Staff member not found' });
    }
    emitRealtimeEvent('staff', 'updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const deleted = await deleteStaff(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'User not found' });
    }
    emitRealtimeEvent('staff', 'deleted', { id: req.params.id });
    res.json(deleted);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

export default router;
