import { Router } from 'express';
import {
  listBookings,
  getBookingById,
  createBooking,
  updateBookingFields,
  updateBooking,
  deleteBooking,
  listGroupPayments,
  addGroupPayment,
  checkRoomOverlap,
  listBookingsByGroupId,
} from '../models/bookingModel.js';
import { getRoomByNumber, updateRoomStatus } from '../models/roomModel.js';
import { withTransaction, getDb, generateSequentialId } from '../database.js';
import { delCache } from '../lib/redis.js';
import { sendPushToAll } from '../lib/push.js';
import { emitRealtimeEvent } from '../lib/socket.js';
import { notifyGuest } from '../lib/notifications.js';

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
      payload.roomType === 'Hall';
    const roomNum = isHall ? payload.roomNumber || '101' : payload.roomNumber;

    if (!payload.guestName || !payload.phone || !roomNum) {
      return res.status(400).json({
        error: 'guestName, phone, and roomNumber are required',
      });
    }

    const reqCheckIn = payload.checkIn || new Date().toISOString().slice(0, 10);
    const reqCheckOut = payload.checkOut || reqCheckIn;
    const overlaps = await checkRoomOverlap(roomNum, reqCheckIn, reqCheckOut);
    if (overlaps.length > 0) {
      return res.status(409).json({
        error: `Room ${roomNum} is already booked from ${overlaps[0].check_in} to ${overlaps[0].check_out} (${overlaps[0].guest_name}).`,
      });
    }

    const todayIso = new Date().toISOString().slice(0, 10);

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
        if (payload.checkIn <= todayIso) {
          const hallRoomStatus =
            payload.checkIn === todayIso ? 'Occupied' : 'Reserved';
          await updateRoomStatus(
            roomNum,
            hallRoomStatus,
            `${payload.eventName || payload.eventType || 'Hall Event'} (${payload.timeSlot || 'Scheduled'})`
          );
        }
      } else if (created.status === 'Checked-In') {
        await updateRoomStatus(
          roomNum,
          'Occupied',
          `Occupied by ${payload.guestName}`
        );
      } else if (created.status === 'Confirmed' && created.checkIn <= todayIso) {
        await updateRoomStatus(
          roomNum,
          'Reserved',
          `Reserved for ${payload.guestName}`
        );
      }

      return created;
    });

    await delCache('cache:rooms', 'cache:public_availability');
    sendPushToAll({
      title: 'New Booking Confirmed',
      body: `${booking.guestName} • ${booking.bookingKind === 'hall' ? 'Celebration Hall' : `Room ${booking.roomNumber}`}`,
      url: '/bookings',
      tag: `booking-${booking.id}`,
    }).catch(() => {});
    notifyGuest({
      email: booking.email,
      phone: booking.phone,
      subject: `Booking Confirmed — Hotel Delta Dream (${booking.code || booking.id})`,
      message: `Dear ${booking.guestName}, your booking for ${booking.bookingKind === 'hall' ? 'Celebration Hall' : `Room ${booking.roomNumber}`} (${booking.checkIn} to ${booking.checkOut}) is confirmed.`,
    }).catch(() => {});
    emitRealtimeEvent('bookings', 'created', booking);
    emitRealtimeEvent('rooms', 'status-updated', { roomNumber: booking.roomNumber });
    res.status(201).json(booking);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.get('/group-payments', async (req, res) => {
  try {
    const payments = await listGroupPayments(req.query.groupId || '');
    res.json(payments);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.post('/group-payments', async (req, res) => {
  try {
    const { groupId, amount } = req.body || {};
    if (!groupId || !(Number(amount) > 0)) {
      return res
        .status(400)
        .json({ error: 'groupId and positive amount are required' });
    }
    const created = await addGroupPayment(req.body);
    emitRealtimeEvent('bookings', 'group-payment', created);
    res.status(201).json(created);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.post('/bulk', async (req, res) => {
  try {
    const payload = req.body || {};
    const roomsList = Array.isArray(payload.rooms) ? payload.rooms : [];
    if (
      !payload.guestName ||
      !payload.phone ||
      !payload.checkIn ||
      !payload.checkOut ||
      roomsList.length === 0
    ) {
      return res.status(400).json({
        error:
          'guestName, phone, checkIn, checkOut, and at least one room are required',
      });
    }

    const db = await getDb();
    const groupId =
      payload.groupId ||
      generateSequentialId(db, 'bookings', 'GRP', 'group_id');
    const groupName = payload.groupName || `${payload.guestName} Group`;

    const result = await withTransaction(async () => {
      for (const rm of roomsList) {
        const conflicts = await checkRoomOverlap(
          rm.roomNumber,
          payload.checkIn,
          payload.checkOut
        );
        if (conflicts.length > 0) {
          const err = new Error(
            `Room ${rm.roomNumber} is already booked (${conflicts[0].check_in} to ${conflicts[0].check_out})`
          );
          err.status = 409;
          throw err;
        }
      }

      const createdBookings = [];
      const advanceAmount = Math.max(0, Number(payload.advanceAmount) || 0);

      for (let i = 0; i < roomsList.length; i += 1) {
        const rm = roomsList[i];
        const created = await createBooking({
          guestName: payload.guestName,
          phone: payload.phone,
          email: payload.email || '',
          channel: payload.channel || 'DIRECT',
          sourceLabel: payload.sourceLabel || 'Walk-in',
          roomNumber: rm.roomNumber,
          roomType: rm.roomType,
          bookingKind: 'room',
          checkIn: payload.checkIn,
          checkOut: payload.checkOut,
          checkInTime: payload.checkInTime || '12:00 PM',
          checkOutTime: payload.checkOutTime || '11:00 AM',
          nights: Number(payload.nights) || 1,
          guestsCount: Number(rm.guestsCount) || 1,
          baseAmount: Number(rm.baseAmount) || 0,
          concession: Number(rm.concession) || 0,
          amount: Number(rm.amount) || 0,
          paymentStatus: payload.paymentStatus || 'Pending',
          status: payload.status || 'Confirmed',
          groupId,
          groupName,
          paymentMode: payload.paymentMode || 'Cash',
          transactionId: payload.transactionId || '',
          advanceAmount: i === 0 ? advanceAmount : 0,
          companyName: payload.companyName || '',
          companyGstin: payload.companyGstin || '',
          notes: payload.notes || '',
        });

        const todayIso = new Date().toISOString().slice(0, 10);
        if (created.status === 'Checked-In' || created.checkIn <= todayIso) {
          const targetRoomStatus =
            created.status === 'Confirmed' ? 'Reserved' : 'Occupied';
          await updateRoomStatus(
            rm.roomNumber,
            targetRoomStatus,
            `${groupName} (${groupId})`
          );
        }
        createdBookings.push(created);
      }

      let initialPayment = null;
      if (advanceAmount > 0) {
        initialPayment = await addGroupPayment({
          groupId,
          groupName,
          amount: advanceAmount,
          paymentMode: payload.paymentMode || 'Cash',
          transactionId: payload.transactionId || '',
          note: payload.notes || 'Initial Group Advance',
        });
      }

      return { groupId, groupName, bookings: createdBookings, initialPayment };
    });

    await delCache('cache:rooms', 'cache:public_availability');
    sendPushToAll({
      title: 'New Group / Bulk Booking',
      body: `${result.groupName} • ${result.bookings.length} rooms (${result.groupId})`,
      url: '/bookings',
      tag: `group-${result.groupId}`,
    }).catch(() => {});
    emitRealtimeEvent('bookings', 'bulk-created', result);
    emitRealtimeEvent('rooms', 'bulk-updated', { groupId: result.groupId });
    res.status(201).json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.patch('/group/:groupId/status', async (req, res) => {
  try {
    const { groupId } = req.params;
    const { status, paymentStatus, paymentMode, transactionId } = req.body || {};
    const groupRows = await listBookingsByGroupId(groupId);
    if (groupRows.length === 0) {
      return res.status(404).json({ error: 'Group bookings not found' });
    }

    const updatedRows = await withTransaction(async () => {
      const results = [];
      for (const b of groupRows) {
        if (b.status === 'Cancelled') continue;
        const next = await updateBookingFields(b.id, {
          status: status || b.status,
          paymentStatus: paymentStatus || b.paymentStatus,
          paymentMode: paymentMode || b.paymentMode,
          transactionId:
            transactionId !== undefined ? transactionId : b.transactionId,
        });
        if (status === 'Checked-In') {
          await updateRoomStatus(
            b.roomNumber,
            'Occupied',
            `Group Checked-In: ${b.groupName || b.guestName}`
          );
        } else if (status === 'Checked-Out') {
          await updateRoomStatus(
            b.roomNumber,
            'Cleaning/Maintenance',
            'Group checkout complete — housekeeping queued'
          );
        }
        results.push(next);
      }
      return results;
    });

    await delCache('cache:rooms', 'cache:public_availability');
    emitRealtimeEvent('bookings', 'group-status-updated', { groupId, count: updatedRows.length });
    emitRealtimeEvent('rooms', 'bulk-updated', { groupId });
    res.json(updatedRows);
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
    emitRealtimeEvent('bookings', 'checked-in', updated);
    emitRealtimeEvent('rooms', 'status-updated', { roomNumber: existing.roomNumber });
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
    emitRealtimeEvent('bookings', 'checked-out', updated);
    emitRealtimeEvent('rooms', 'status-updated', { roomNumber: existing.roomNumber });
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
    emitRealtimeEvent('bookings', 'cancelled', updated);
    emitRealtimeEvent('rooms', 'status-updated', { roomNumber: existing.roomNumber });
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
    const { paymentMode, transactionId } = req.body || {};
    const updated = await updateBookingFields(req.params.id, {
      paymentStatus: 'Paid',
      paymentMode: paymentMode || existing.paymentMode || 'Cash',
      transactionId:
        transactionId !== undefined ? transactionId : existing.transactionId || '',
    });
    emitRealtimeEvent('bookings', 'paid', updated);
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
    emitRealtimeEvent('bookings', 'updated', updated);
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
    emitRealtimeEvent('bookings', 'deleted', { id: req.params.id });
    emitRealtimeEvent('rooms', 'status-updated', { roomNumber: deleted.roomNumber });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

export default router;
