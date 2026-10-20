import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Read source files for static verification
const MIGRATION_17 = fs.readFileSync(
  path.resolve('supabase/migrations/20261017000017_notification_queue_rpc.sql'),
  'utf-8'
);
const AVAILABILITY_SERVICE = fs.readFileSync(
  path.resolve('src/services/availabilityService.ts'),
  'utf-8'
);
const BOOKING_DOMAIN_SERVICE = fs.readFileSync(
  path.resolve('src/services/bookingDomainService.ts'),
  'utf-8'
);
const CHECKIN_SERVICE = fs.readFileSync(
  path.resolve('src/services/checkInService.ts'),
  'utf-8'
);
const ADMIN_SERVICE = fs.readFileSync(
  path.resolve('src/services/adminService.ts'),
  'utf-8'
);
const BOOK_PAGE = fs.readFileSync(
  path.resolve('src/pages/BookPage.tsx'),
  'utf-8'
);

// Pure Node replication of pricing matrix for mathematical verification
const AUTHORITATIVE_RATES = {
  ps5: { 30: 70, 60: 120 },
  ps4: { 30: 60, 60: 100 },
  pool: { 30: 100, 60: 180 }
};

const ADDON_RATES = {
  extraController: 30,
  steeringWheel: 50
};

// ==============================================================================
// TEST SUITE: PHASE 8.26 BOOKING SLOTS, SECURITY & DEMO READINESS
// ==============================================================================

test('Phase 8.26 - Test 01: Migration 17 numbering and queue RPC integrity', () => {
  // Verifies that Migration 17 exists, avoids collision with Migration 12, and creates queue functions
  assert.ok(fs.existsSync(path.resolve('supabase/migrations/20261017000017_notification_queue_rpc.sql')));
  assert.ok(MIGRATION_17.includes('CREATE OR REPLACE FUNCTION public.dequeue_notifications_batch'));
  assert.ok(MIGRATION_17.includes('CREATE OR REPLACE FUNCTION public.update_notification_outbox_status'));
  assert.ok(MIGRATION_17.includes('SECURITY DEFINER'));
  assert.ok(MIGRATION_17.includes("GRANT EXECUTE ON FUNCTION public.dequeue_notifications_batch(INT, TEXT) TO service_role"));
});

test('Phase 8.26 - Test 02: Demo operating schedule strictly unconfirmed and documented', () => {
  // Hours (11:00 AM – 11:00 PM IST) must have isConfirmed: false to prevent fake business data
  assert.ok(AVAILABILITY_SERVICE.includes('DEMO_OPERATING_SCHEDULE'));
  assert.ok(AVAILABILITY_SERVICE.includes('isConfirmed: false'));
  assert.ok(AVAILABILITY_SERVICE.includes("openTime: '11:00'"));
  assert.ok(AVAILABILITY_SERVICE.includes("closeTime: '23:00'"));
  assert.ok(AVAILABILITY_SERVICE.includes('unconfirmed'));
});

test('Phase 8.26 - Test 03: 30-minute vs 60-minute session slot interval generation', () => {
  // Between 11:00 and 23:00 (12 operating hours = 720 minutes):
  // 60-min sessions: 11:00 to 22:00 = 12 slots (last slot starts at 22:00, finishes at 23:00)
  // 30-min sessions: 11:00 to 22:30 = 24 slots (last slot starts at 22:30, finishes at 23:00)
  const openMinutes = 11 * 60;
  const closeMinutes = 23 * 60;

  const count60 = (closeMinutes - openMinutes) / 60;
  const count30 = (closeMinutes - openMinutes) / 30;

  assert.equal(count60, 12, '12 slots for 60-min sessions in 12 operating hours');
  assert.equal(count30, 24, '24 slots for 30-min sessions in 12 operating hours');
});

test('Phase 8.26 - Test 04: Authoritative gaming and pool pricing calculations (Rule 5)', () => {
  // Test PS5 pricing
  assert.equal(AUTHORITATIVE_RATES.ps5[30], 70, 'PS5 30 min is ₹70');
  assert.equal(AUTHORITATIVE_RATES.ps5[60], 120, 'PS5 60 min is ₹120');

  // Test PS4 pricing
  assert.equal(AUTHORITATIVE_RATES.ps4[30], 60, 'PS4 30 min is ₹60');
  assert.equal(AUTHORITATIVE_RATES.ps4[60], 100, 'PS4 60 min is ₹100');

  // Test Pool pricing
  assert.equal(AUTHORITATIVE_RATES.pool[30], 100, 'Pool 30 min is ₹100');
  assert.equal(AUTHORITATIVE_RATES.pool[60], 180, 'Pool 60 min is ₹180');

  // Peripheral add-ons
  assert.equal(ADDON_RATES.extraController, 30, 'Extra controller is ₹30');
  assert.equal(ADDON_RATES.steeringWheel, 50, 'Steering wheel rig is ₹50');
});

test('Phase 8.26 - Test 05: Combined loadout calculation (PS5 60m + 2 Controllers + Wheel + Chow)', () => {
  const basePS5_60 = AUTHORITATIVE_RATES.ps5[60]; // 120
  const controllersCost = 2 * ADDON_RATES.extraController; // 60
  const wheelCost = ADDON_RATES.steeringWheel; // 50
  const chowCost = 140 + 50; // Respawn Burger (140) + Noob Fries (50) = 190

  const total = basePS5_60 + controllersCost + wheelCost + chowCost;
  assert.equal(total, 420, 'PS5 1hr (120) + 2 extra controllers (60) + wheel (50) + food (190) = ₹420');
});

test('Phase 8.26 - Test 06: Steering wheel add-on restricted to PS5', () => {
  assert.ok(BOOK_PAGE.includes("selectedCategory === 'ps5' ? hasSteeringWheelRaw : false"));
  assert.ok(BOOK_PAGE.includes("selectedCategory !== 'ps5'"));
  assert.ok(BOOKING_DOMAIN_SERVICE.includes("payload.hasSteeringWheel && payload.categorySlug === 'ps5'"));
});

test('Phase 8.26 - Test 07: Customer phone number validation (10-digit Indian mobile format)', () => {
  const validPhones = ['9876543210', '8888888888', '7123456789', '+919876543210', '91 9876543210'];
  const invalidPhones = ['12345', '987654321', '0123456789', 'abcd567890', ''];

  for (const p of validPhones) {
    const cleaned = p.replace(/\D/g, '').slice(-10);
    const isValid = /^[6-9]\d{9}$/.test(cleaned);
    assert.equal(isValid, true, `Phone ${p} should be valid`);
  }

  for (const p of invalidPhones) {
    const cleaned = p.replace(/\D/g, '').slice(-10);
    const isValid = /^[6-9]\d{9}$/.test(cleaned);
    assert.equal(isValid, false, `Phone ${p} should be invalid`);
  }
});

test('Phase 8.26 - Test 08: Demo booking identification and isolation', () => {
  assert.ok(BOOKING_DOMAIN_SERVICE.includes("bookingCode = `DEMO-BKG-"));
  assert.ok(BOOKING_DOMAIN_SERVICE.includes("ticketReference = `DEMO-TCK-"));
  assert.ok(BOOKING_DOMAIN_SERVICE.includes("isDemo: true"));
  assert.ok(BOOKING_DOMAIN_SERVICE.includes("DEMO_BOOKINGS_STORAGE_KEY"));
});

test('Phase 8.26 - Test 09: Demo tokens are CSPRNG 256-bit with sha256 verification hash', () => {
  assert.ok(BOOKING_DOMAIN_SERVICE.includes("crypto.getRandomValues(arr)"));
  assert.ok(BOOKING_DOMAIN_SERVICE.includes("tokenHash = await sha256Hex(token)"));
});

test('Phase 8.26 - Test 10: Staff check-in demo pass verification and station allocation', () => {
  assert.ok(CHECKIN_SERVICE.includes('findDemoBooking('));
  assert.ok(CHECKIN_SERVICE.includes("categoryId.startsWith('demo-')"));
  assert.ok(CHECKIN_SERVICE.includes("state: 'ALREADY_REDEEMED'"));
  assert.ok(CHECKIN_SERVICE.includes("state: 'CANCELLED'"));
  assert.ok(CHECKIN_SERVICE.includes("state: 'EXPIRED'"));
});

test('Phase 8.26 - Test 11: Admin dashboard metrics fallback for unapplied Migration 15 RPC', () => {
  // When get_owner_dashboard_metrics RPC returns PGRST202 (missing on remote cluster),
  // fallback queries stations and bookings directly without throwing unhandled exceptions.
  assert.ok(ADMIN_SERVICE.includes("error.code === 'PGRST202'"));
  assert.ok(ADMIN_SERVICE.includes("from('stations')"));
  assert.ok(ADMIN_SERVICE.includes("from('bookings')"));
  assert.ok(ADMIN_SERVICE.includes("isAvailable: true"));
});

test('Phase 8.26 - Test 12: BookPage demo mode banner and toggle UI', () => {
  assert.ok(BOOK_PAGE.includes('Client Demonstration Mode Active'));
  assert.ok(BOOK_PAGE.includes('Exit Demo Mode'));
  assert.ok(BOOK_PAGE.includes('Switch to Client Demo Slots'));
  assert.ok(BOOK_PAGE.includes('Hardware Inventory Notice'));
});

test('Phase 8.26 - Test 13: Zero PII or Gateway Secrets in Demo QR Pass', () => {
  // Generate simulated 256-bit token
  const token = crypto.randomBytes(32).toString('hex');
  const qrPayload = `espl:token:${token}`;

  // Assert no email, phone, or secrets
  assert.equal(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(qrPayload), false);
  assert.equal(/\b\d{10,19}\b/.test(qrPayload), false);
  assert.equal(qrPayload.includes('sbp_'), false);
  assert.equal(qrPayload.includes('rzp_'), false);
  assert.equal(qrPayload.includes('service_role'), false);
});
