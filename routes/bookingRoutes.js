import { Router } from 'express';
import {
  listBookings,
  getBookingById,
  createBooking,
  updateBookingFields,
  updateBooking,
  deleteBooking,
} from '../models/bookingModel.js';
import { getRoomByNumber, updateRoomStatus } from '../models/roomModel.js';
import { withTransaction } from '../database.js';
import { delCache } from '../lib/redis.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const bookings = await listBookings();
    res.json(bookings);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const payload = req.body;
    const isHall =
      payload.bookingKind === 'hall' ||
      payload.roomNumber === '101' ||
      payload.roomType === 'Hall';
    const roomNum = isHall ? payload.roomNumber || '101' : payload.roomNumber;

    if (!payload.guestName || !payload.phone || !roomNum) {
      return res.status(400).json({
        error: 'guestName, phone, and roomNumber are required',
      });
    }

    const booking = await withTransaction(async () => {
      const created = await createBooking({
        ...payload,
        roomNumber: roomNum,
        roomType: isHall ? 'Hall' : payload.roomType,
        bookingKind: isHall ? 'hall' : 'room',
        channel: payload.channel || 'DIRECT',
        status: payload.status || (isHall ? 'Confirmed' : 'Checked-In'),
      });

      if (isHall) {
        const todayIso = '2026-12-04';
        const hallRoomStatus =
          payload.checkIn === todayIso ? 'Occupied' : 'Reserved';
        await updateRoomStatus(
          roomNum,
          hallRoomStatus,
          `${payload.eventName || payload.eventType || 'Hall Event'} (${payload.timeSlot || 'Scheduled'})`
        );
      } else {
        const targetRoomStatus =
          created.status === 'Confirmed' ? 'Reserved' : 'Occupied';
        const targetNote =
          created.status === 'Confirmed'
            ? `Reserved for ${payload.guestName}`
            : `Occupied by ${payload.guestName}`;
        await updateRoomStatus(roomNum, targetRoomStatus, targetNote);
      }

      return created;
    });

    await delCache('cache:rooms', 'cache:public_availability');
    res.status(201).json(booking);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.patch('/:id/check-in', async (req, res) => {
  try {
    const existing = await getBookingById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const updated = await withTransaction(async () => {
      const next = await updateBookingFields(req.params.id, {
        status: 'Checked-In',
      });
      await updateRoomStatus(
        existing.roomNumber,
        'Occupied',
        `Checked in: ${existing.guestName}`
      );
      return next;
    });
    await delCache('cache:rooms', 'cache:public_availability');
    res.json(updated);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.patch('/:id/check-out', async (req, res) => {
  try {
    const existing = await getBookingById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const updated = await updateBookingFields(req.params.id, {
      status: 'Checked-Out',
      paymentStatus: 'Paid',
    });
    await updateRoomStatus(
      existing.roomNumber,
      'Cleaning/Maintenance',
      'Checkout complete — housekeeping queued'
    );
    await delCache('cache:rooms', 'cache:public_availability');
    res.json(updated);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.patch('/:id/cancel', async (req, res) => {
  try {
    const existing = await getBookingById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const updated = await updateBookingFields(req.params.id, {
      status: 'Cancelled',
    });
    const room = await getRoomByNumber(existing.roomNumber);
    if (room && (room.status === 'Reserved' || existing.bookingKind === 'hall')) {
      await updateRoomStatus(
        existing.roomNumber,
        'Available',
        'Released from cancelled reservation'
      );
    }
    await delCache('cache:rooms', 'cache:public_availability');
    res.json(updated);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.patch('/:id/pay', async (req, res) => {
  try {
    const existing = await getBookingById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const updated = await updateBookingFields(req.params.id, {
      paymentStatus: 'Paid',
    });
    res.json(updated);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const updated = await updateBooking(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    await delCache('cache:rooms', 'cache:public_availability');
    res.json(updated);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const deleted = await deleteBooking(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const remaining = await listBookings();
    const hasActive = remaining.some(
      (b) =>
        b.roomNumber === deleted.roomNumber &&
        (b.status === 'Checked-In' || b.status === 'Confirmed')
    );
    if (!hasActive) {
      await updateRoomStatus(
        deleted.roomNumber,
        'Available',
        'Released after booking deletion'
      );
    }
    await delCache('cache:rooms', 'cache:public_availability');
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

export default router;
