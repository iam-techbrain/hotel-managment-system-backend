import { Router } from 'express';
import {
  listMenuItems,
  createMenuItem,
  toggleMenuItemAvailability,
  updateMenuItem,
  deleteMenuItem,
  listRestaurantOrders,
  createRestaurantOrder,
  updateRestaurantOrderStatus,
  updateRestaurantOrder,
  deleteRestaurantOrder,
} from '../models/diningModel.js';
import { getCache, setCache, delCache } from '../lib/redis.js';
import { sendPushToAll } from '../lib/push.js';
import { emitRealtimeEvent } from '../lib/socket.js';

const router = Router();
const MENU_CACHE_KEY = 'cache:menu';

router.get('/menu', async (_req, res) => {
  try {
    const cached = await getCache(MENU_CACHE_KEY);
    if (cached) return res.json(cached);
    const menu = await listMenuItems();
    await setCache(MENU_CACHE_KEY, menu, 180);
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
    await delCache(MENU_CACHE_KEY);
    emitRealtimeEvent('menu', 'created', created);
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
    await delCache(MENU_CACHE_KEY);
    emitRealtimeEvent('menu', 'toggled', updated);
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
    await delCache(MENU_CACHE_KEY);
    emitRealtimeEvent('menu', 'updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/menu/:id', async (req, res) => {
  try {
    const deleted = await deleteMenuItem(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Menu item not found' });
    }
    await delCache(MENU_CACHE_KEY);
    emitRealtimeEvent('menu', 'deleted', { id: req.params.id });
    res.json(deleted);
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
    sendPushToAll({
      title: 'New Restaurant Order',
      body: `${created.code || created.id} • ${created.orderFor} (${created.guestName})`,
      url: '/dining',
      tag: `order-${created.id}`,
    }).catch(() => {});
    emitRealtimeEvent('dining', 'created', created);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/orders/:id/status', async (req, res) => {
  try {
    const { status, paymentStatus, paymentMode, transactionId } = req.body;
    const updated = await updateRestaurantOrderStatus(
      req.params.id,
      status,
      paymentStatus,
      paymentMode,
      transactionId
    );
    if (!updated) {
      return res.status(404).json({ error: 'Order not found' });
    }
    emitRealtimeEvent('dining', 'status-updated', updated);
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
    emitRealtimeEvent('dining', 'updated', updated);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/orders/:id', async (req, res) => {
  try {
    const deleted = await deleteRestaurantOrder(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Order not found' });
    }
    emitRealtimeEvent('dining', 'deleted', { id: req.params.id });
    res.json(deleted);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
