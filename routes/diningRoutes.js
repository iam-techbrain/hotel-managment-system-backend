import { Router } from 'express';
import {
  listMenuItems,
  createMenuItem,
  toggleMenuItemAvailability,
  updateMenuItem,
  listRestaurantOrders,
  createRestaurantOrder,
  updateRestaurantOrderStatus,
  updateRestaurantOrder,
} from '../models/diningModel.js';

const router = Router();

router.get('/menu', async (_req, res) => {
  try {
    const menu = await listMenuItems();
    res.json(menu);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/menu', async (req, res) => {
  try {
    const { name, price } = req.body;
    if (!name || price === undefined) {
      return res.status(400).json({ error: 'name and price are required' });
    }
    const created = await createMenuItem(req.body);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/menu/:id/toggle', async (req, res) => {
  try {
    const updated = await toggleMenuItemAvailability(req.params.id);
    if (!updated) {
      return res.status(404).json({ error: 'Menu item not found' });
    }
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/menu/:id', async (req, res) => {
  try {
    const updated = await updateMenuItem(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Menu item not found' });
    }
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/orders', async (_req, res) => {
  try {
    const orders = await listRestaurantOrders();
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/orders', async (req, res) => {
  try {
    const { orderFor, guestName, items } = req.body;
    if (!orderFor || !guestName || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        error: 'orderFor, guestName, and non-empty items array are required',
      });
    }
    const created = await createRestaurantOrder(req.body);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/orders/:id/status', async (req, res) => {
  try {
    const { status, paymentStatus } = req.body;
    const updated = await updateRestaurantOrderStatus(
      req.params.id,
      status,
      paymentStatus
    );
    if (!updated) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/orders/:id', async (req, res) => {
  try {
    const updated = await updateRestaurantOrder(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
