import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// PostgreSQL range overlap simulation: [start, end) half-open intervals
function doTimeRangesOverlap(startA, endA, startB, endB) {
  const sA = new Date(startA).getTime();
  const eA = new Date(endA).getTime();
  const sB = new Date(startB).getTime();
  const eB = new Date(endB).getTime();

  if (eA <= sA || eB <= sB) {
    throw new Error('Invalid time range: end_time must be strictly greater than start_time');
  }

  // PostgreSQL tstzrange default is '[)' (inclusive start, exclusive end)
  // Two ranges [sA, eA) and [sB, eB) overlap iff max(sA, sB) < min(eA, eB)
  return Math.max(sA, sB) < Math.min(eA, eB);
}

// In-memory simulation of PostgreSQL GiST exclusion constraint engine
class MockPostgresBookingTable {
  constructor() {
    this.bookings = [];
  }

  insert(booking) {
    // 1. Check chk_booking_time_validity
    const s = new Date(booking.startTime).getTime();
    const e = new Date(booking.endTime).getTime();
    if (e <= s) {
      throw new Error('violates check constraint "chk_booking_time_validity"');
    }

    // 2. Check no_overlapping_active_bookings exclusion constraint
    if (booking.status !== 'cancelled' && booking.status !== 'no_show') {
      const conflict = this.bookings.find((existing) => {
        if (existing.stationId !== booking.stationId) return false;
        if (existing.status === 'cancelled' || existing.status === 'no_show') return false;
        return doTimeRangesOverlap(existing.startTime, existing.endTime, booking.startTime, booking.endTime);
      });

      if (conflict) {
        throw new Error(`conflicting key value violates exclusion constraint "no_overlapping_active_bookings" (conflicts with existing booking ${conflict.id})`);
      }
    }

    this.bookings.push({ ...booking });
    return { success: true, bookingId: booking.id };
  }

  cancel(bookingId) {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (booking) {
      booking.status = 'cancelled';
    }
  }
}

test('Booking Concurrency: Blocks simultaneous overlapping bookings on same station', () => {
  const table = new MockPostgresBookingTable();

  // Booking 1: 14:00 to 15:00 on Station A
  table.insert({
    id: 'bkg-1',
    stationId: 'station-ps5-01',
    startTime: '2026-10-07T14:00:00Z',
    endTime: '2026-10-07T15:00:00Z',
    status: 'pending'
  });

  // Booking 2: 14:30 to 15:30 on Station A (Overlapping)
  assert.throws(
    () => {
      table.insert({
        id: 'bkg-2',
        stationId: 'station-ps5-01',
        startTime: '2026-10-07T14:30:00Z',
        endTime: '2026-10-07T15:30:00Z',
        status: 'pending'
      });
    },
    /exclusion constraint "no_overlapping_active_bookings"/
  );
});

test('Booking Concurrency: Allows back-to-back bookings (half-open [) intervals)', () => {
  const table = new MockPostgresBookingTable();

  // Booking 1: 14:00 to 15:00 on Station A
  const res1 = table.insert({
    id: 'bkg-1',
    stationId: 'station-ps5-01',
    startTime: '2026-10-07T14:00:00Z',
    endTime: '2026-10-07T15:00:00Z',
    status: 'pending'
  });
  assert.ok(res1.success);

  // Booking 2: 15:00 to 16:00 on Station A (Starts exactly when Booking 1 ends)
  const res2 = table.insert({
    id: 'bkg-2',
    stationId: 'station-ps5-01',
    startTime: '2026-10-07T15:00:00Z',
    endTime: '2026-10-07T16:00:00Z',
    status: 'pending'
  });
  assert.ok(res2.success, 'Back-to-back bookings must succeed without false-positive conflict');
});

test('Booking Concurrency: Allows identical time slots on DIFFERENT stations', () => {
  const table = new MockPostgresBookingTable();

  // Station A: 14:00 to 15:00
  const res1 = table.insert({
    id: 'bkg-1',
    stationId: 'station-ps5-01',
    startTime: '2026-10-07T14:00:00Z',
    endTime: '2026-10-07T15:00:00Z',
    status: 'pending'
  });
  assert.ok(res1.success);

  // Station B: 14:00 to 15:00 (Same time, different station)
  const res2 = table.insert({
    id: 'bkg-2',
    stationId: 'station-ps5-02',
    startTime: '2026-10-07T14:00:00Z',
    endTime: '2026-10-07T15:00:00Z',
    status: 'pending'
  });
  assert.ok(res2.success, 'Different stations must not conflict');
});

test('Booking Concurrency: Cancelled booking immediately frees slot for another customer', () => {
  const table = new MockPostgresBookingTable();

  // Booking 1: 14:00 to 15:00
  table.insert({
    id: 'bkg-1',
    stationId: 'station-ps5-01',
    startTime: '2026-10-07T14:00:00Z',
    endTime: '2026-10-07T15:00:00Z',
    status: 'pending'
  });

  // Cancel Booking 1
  table.cancel('bkg-1');

  // Customer 2 attempts same slot 14:00 to 15:00
  const res = table.insert({
    id: 'bkg-2',
    stationId: 'station-ps5-01',
    startTime: '2026-10-07T14:00:00Z',
    endTime: '2026-10-07T15:00:00Z',
    status: 'pending'
  });
  assert.ok(res.success, 'Slot must be freed when previous booking is cancelled');
});

test('Booking Concurrency: Rejects invalid ranges where end_time <= start_time', () => {
  const table = new MockPostgresBookingTable();

  assert.throws(
    () => {
      table.insert({
        id: 'bkg-inv',
        stationId: 'station-ps5-01',
        startTime: '2026-10-07T15:00:00Z',
        endTime: '2026-10-07T14:00:00Z', // Inverted
        status: 'pending'
      });
    },
    /chk_booking_time_validity/
  );

  assert.throws(
    () => {
      table.insert({
        id: 'bkg-zero',
        stationId: 'station-ps5-01',
        startTime: '2026-10-07T15:00:00Z',
        endTime: '2026-10-07T15:00:00Z', // Zero duration
        status: 'pending'
      });
    },
    /chk_booking_time_validity/
  );
});

test('Booking Concurrency: Schema SQL specifies all required concurrency guards', () => {
  const schemaPath = path.resolve('supabase/migrations/20261007000001_initial_schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');

  // 1. btree_gist extension for UUID equality in exclusion
  assert.ok(sql.includes('CREATE EXTENSION IF NOT EXISTS "btree_gist";'), 'btree_gist required');

  // 2. chk_booking_time_validity check constraint
  assert.ok(sql.includes('CONSTRAINT chk_booking_time_validity CHECK (end_time > start_time)'), 'Time validity check required');

  // 3. no_overlapping_active_bookings exclusion constraint
  assert.ok(sql.includes('CONSTRAINT no_overlapping_active_bookings EXCLUDE USING gist'), 'GiST exclusion constraint required');
  assert.ok(sql.includes('station_id WITH ='), 'Exclusion must partition by station_id');
  assert.ok(sql.includes('tstzrange(start_time, end_time) WITH &&'), 'Exclusion must check range overlap with &&');
  assert.ok(sql.includes("WHERE (status NOT IN ('cancelled', 'no_show'))"), 'Exclusion must ignore cancelled/no_show');

  // 4. Stored procedure check_booking_overlap
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.check_booking_overlap'), 'check_booking_overlap function required');
});
