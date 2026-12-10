import { Router } from 'express';
import {
  listFeedbacks,
  createFeedback,
  updateFeedbackStatus,
  updateFeedback,
} from '../models/feedbackModel.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const feedbacks = await listFeedbacks();
    res.json(feedbacks);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { guestName, roomNumber, rating, comment } = req.body;
    if (!guestName || !roomNumber || !rating || !comment) {
      return res.status(400).json({
        error: 'guestName, roomNumber, rating, and comment are required',
      });
    }
    const created = await createFeedback(req.body);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!status) {
      return res.status(400).json({ error: 'status is required' });
    }
    const updated = await updateFeedbackStatus(req.params.id, status);
    if (!updated) {
      return res.status(404).json({ error: 'Feedback not found' });
    }
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const updated = await updateFeedback(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Feedback not found' });
    }
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
