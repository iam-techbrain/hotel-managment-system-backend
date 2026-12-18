import assert from 'node:assert/strict';
import { getDb, queryAll, queryOne, setTableLocked } from './database.js';
import { ensureSeeded } from './seed.js';
import { createStoreItem, listStoreItems, deleteStoreItem } from './models/storeModel.js';
import { createRestaurantOrder, listRestaurantOrders, deleteRestaurantOrder } from './models/diningModel.js';
import { createBooking, listBookings, deleteBooking } from './models/bookingModel.js';
import { createDriverTrip, listDriverTrips, deleteDriverTrip } from './models/driverModel.js';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function runTests() {
  console.log('1. Re-seeding database...');
  await ensureSeeded(true);
  const db = await getDb();

  // Verify seeded tables have UUID v4 as id
  for (const tbl of ['rooms', 'bookings', 'driver_trips', 'menu_items', 'restaurant_orders', 'complaints', 'feedbacks', 'staff_attendance']) {
    const rows = queryAll(db, `SELECT id, code, created_at, updated_at FROM ${tbl}`);
    assert.ok(rows.length > 0, `Table ${tbl} should have seeded rows`);
    for (const r of rows) {
      assert.match(r.id, UUID_V4_REGEX, `${tbl}.id must be UUID v4 (got ${r.id})`);
      assert.ok(r.code && r.code.length > 0, `${tbl}.code must be non-empty`);
      assert.ok(r.created_at, `${tbl}.created_at must be set`);
      assert.ok(r.updated_at, `${tbl}.updated_at must be set`);
    }
  }
  console.log('✓ All seeded tables use UUID v4 as id + code + timestamps');

  // Verify sequential code starting from 0000 for Store Items
  const s0 = await createStoreItem({ name: 'Test Soap', quantity: 10, unit: 'pcs' });
  const s1 = await createStoreItem({ name: 'Test Towel', quantity: 5, unit: 'pcs' });
  assert.match(s0.id, UUID_V4_REGEX);
  assert.match(s0.code, /^STR-\d{8}-0000$/);
  assert.match(s1.code, /^STR-\d{8}-0001$/);
  console.log(`✓ Store sequential codes verified: ${s0.code}, ${s1.code}`);

  // Verify Soft Delete
  const deletedOk = await deleteStoreItem(s0.id);
  assert.equal(deletedOk, true);
  const activeStore = await listStoreItems();
  assert.equal(activeStore.some((x) => x.id === s0.id), false, 'Soft-deleted item must be hidden from list');
  const rawDeleted = queryOne(db, 'SELECT is_deleted, deleted_at FROM store_items WHERE id = ?', [s0.id]);
  assert.equal(rawDeleted.is_deleted, 1, 'Soft-deleted row must have is_deleted = 1');
  assert.ok(rawDeleted.deleted_at, 'Soft-deleted row must have deleted_at');
  console.log('✓ Soft delete verified (is_deleted = 1, deleted_at set, hidden from list)');

  // Verify Table Lock & Unlock
  await setTableLocked('store_items', true);
  let lockError = null;
  try {
    await createStoreItem({ name: 'Blocked Item', quantity: 1 });
  } catch (err) {
    lockError = err;
  }
  assert.ok(lockError && lockError.status === 423, 'Locked table must throw 423');
  await setTableLocked('store_items', false);
  const s2 = await createStoreItem({ name: 'Unlocked Item', quantity: 2 });
  assert.match(s2.code, /^STR-\d{8}-0002$/);
  console.log('✓ Table Lock (423) & Unlock verified');

  // Verify Booking, Order, Trip UUID id + sequential code
  const ord = await createRestaurantOrder({
    orderFor: 'Table 1',
    guestName: 'Test Guest',
    items: [{ name: 'Tea', qty: 1, price: 50 }],
  });
  assert.match(ord.id, UUID_V4_REGEX);
  assert.match(ord.code, /^ORD-\d{8}-\d{4}$/);
  await deleteRestaurantOrder(ord.id);

  const trp = await createDriverTrip({
    driverId: 'STF-1',
    driverName: 'Test Driver',
    roomNumber: '201',
    guestName: 'Test Guest',
    pickupLocation: 'Hotel',
    dropLocation: 'Airport',
  });
  assert.match(trp.id, UUID_V4_REGEX);
  assert.match(trp.code, /^TRP-\d{8}-\d{4}$/);
  await deleteDriverTrip(trp.id);

  const bkg = await createBooking({
    guestName: 'Test Guest',
    phone: '9999999999',
    roomNumber: '202',
    roomType: 'Deluxe',
    checkIn: '2026-12-18',
    checkOut: '2026-12-19',
    nights: 1,
    amount: 1200,
  });
  assert.match(bkg.id, UUID_V4_REGEX);
  assert.match(bkg.code, /^WLK-\d{8}-\d{4}$/);
  await deleteBooking(bkg.id);

  // Re-seed clean state after tests
  await ensureSeeded(true);
  console.log('✓ All Booking / Order / Trip UUID + sequential code + soft delete tests passed!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
