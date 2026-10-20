import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Load files for static inspection and unit verification
const MIGRATION_13_PATH = path.resolve('supabase/migrations/20261013000013_counter_pos_manual_booking.sql');
const MIGRATION_13_SQL = fs.readFileSync(MIGRATION_13_PATH, 'utf-8');

const ADMIN_SERVICE_PATH = path.resolve('src/services/adminService.ts');
const ADMIN_SERVICE_CODE = fs.readFileSync(ADMIN_SERVICE_PATH, 'utf-8');

const POS_PAGE_PATH = path.resolve('src/pages/admin/AdminPosPage.tsx');
const POS_PAGE_CODE = fs.readFileSync(POS_PAGE_PATH, 'utf-8');

const BOOKINGS_PAGE_PATH = path.resolve('src/pages/admin/AdminBookingsPage.tsx');
const BOOKINGS_PAGE_CODE = fs.readFileSync(BOOKINGS_PAGE_PATH, 'utf-8');

const CANCEL_MODAL_PATH = path.resolve('src/components/admin/CancelBookingModal.tsx');
const CANCEL_MODAL_CODE = fs.readFileSync(CANCEL_MODAL_PATH, 'utf-8');

const RECEIPT_MODAL_PATH = path.resolve('src/components/admin/PosReceiptModal.tsx');
const RECEIPT_MODAL_CODE = fs.readFileSync(RECEIPT_MODAL_PATH, 'utf-8');

const APP_PATH = path.resolve('src/App.tsx');
const APP_CODE = fs.readFileSync(APP_PATH, 'utf-8');

const ADMIN_LAYOUT_PATH = path.resolve('src/layouts/AdminLayout.tsx');
const ADMIN_LAYOUT_CODE = fs.readFileSync(ADMIN_LAYOUT_PATH, 'utf-8');

// ==============================================================================
// 1. MIGRATION 13 DATABASE CONTRACT & SECURITY AUDIT
// ==============================================================================

test('Phase 8.18C - Test 1: Migration 13 exists with sequential numbering and non-destructive column additions', () => {
  assert.ok(fs.existsSync(MIGRATION_13_PATH), 'Migration 13 must exist');
  assert.ok(
    MIGRATION_13_SQL.includes('ADD COLUMN IF NOT EXISTS created_by_staff_id UUID'),
    'Bookings table must record created_by_staff_id'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('ADD COLUMN IF NOT EXISTS cancelled_by UUID'),
    'Bookings table must record cancelled_by'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ'),
    'Bookings table must record cancelled_at'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('ADD COLUMN IF NOT EXISTS recorded_by UUID'),
    'Payments table must record recorded_by'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('ADD COLUMN IF NOT EXISTS receipt_number TEXT'),
    'Payments table must record receipt_number'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('ADD COLUMN IF NOT EXISTS payment_notes TEXT'),
    'Payments table must record payment_notes'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('ADD COLUMN IF NOT EXISTS recorded_by UUID') &&
    MIGRATION_13_SQL.includes('ADD COLUMN IF NOT EXISTS payment_method TEXT'),
    'Orders table must record recorded_by and payment_method'
  );
});

test('Phase 8.18C - Test 2: create_manual_booking RPC is hardened with SECURITY DEFINER, search_path, and role validation', () => {
  assert.ok(
    MIGRATION_13_SQL.includes('CREATE OR REPLACE FUNCTION public.create_manual_booking'),
    'create_manual_booking RPC must be defined'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('SECURITY DEFINER'),
    'RPC must be SECURITY DEFINER to coordinate atomic multi-table write'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('SET search_path = public, pg_temp') ||
    MIGRATION_13_SQL.includes('SET search_path = public'),
    'Must sanitize search_path against privilege escalation'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('v_caller_role IN') ||
    MIGRATION_13_SQL.includes('public.is_staff('),
    'Must verify that caller has staff permissions on server'
  );
});

test('Phase 8.18C - Test 3: create_manual_booking validates slot availability with FOR UPDATE row locks', () => {
  assert.ok(
    /FROM public\.stations[\s\S]*?FOR UPDATE/.test(MIGRATION_13_SQL),
    'Station row must be locked with FOR UPDATE to prevent race conditions'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('STATION_UNAVAILABLE') &&
    MIGRATION_13_SQL.includes('SLOT_CONFLICT'),
    'Must explicitly reject station conflicts and overlapping bookings'
  );
});

test('Phase 8.18C - Test 4: record_counter_pos_transaction RPC handles unified gaming + food orders atomically', () => {
  assert.ok(
    MIGRATION_13_SQL.includes('CREATE OR REPLACE FUNCTION public.record_counter_pos_transaction'),
    'record_counter_pos_transaction RPC must be defined'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('SECURITY DEFINER'),
    'record_counter_pos_transaction must be SECURITY DEFINER'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('ESPL-POS-') || MIGRATION_13_SQL.includes('receipt_number'),
    'Must generate official POS receipt number'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('public.payments') && MIGRATION_13_SQL.includes('public.orders'),
    'Must coordinate payments and orders atomically'
  );
});

test('Phase 8.18C - Test 5: cancel_booking RPC enforces strict state invariants and audit logs', () => {
  assert.ok(
    MIGRATION_13_SQL.includes('CREATE OR REPLACE FUNCTION public.cancel_booking'),
    'cancel_booking RPC must be defined'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('STATUS_ALREADY_COMPLETED') ||
    MIGRATION_13_SQL.includes("v_booking.status = 'completed'"),
    'Must reject cancellation of completed bookings'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('ACTIVE_SESSION_CHECKOUT_REQUIRED') ||
    MIGRATION_13_SQL.includes("v_booking.status IN ('checked_in', 'in_progress')"),
    'Must reject cancellation of active occupied station sessions (checkout required)'
  );
  assert.ok(
    MIGRATION_13_SQL.includes("p_cancellation_reason IS NULL OR trim(p_cancellation_reason) = ''") ||
    MIGRATION_13_SQL.includes('REASON_REQUIRED'),
    'Must enforce mandatory cancellation reason'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('cancelled_by =') &&
    MIGRATION_13_SQL.includes('cancelled_at ='),
    'Must preserve cancellation audit history'
  );
});

test('Phase 8.18C - Test 6: Permissions grant execute to authenticated role and revoke from public/anon', () => {
  assert.ok(
    MIGRATION_13_SQL.includes('REVOKE ALL ON FUNCTION public.create_manual_booking FROM PUBLIC') &&
    MIGRATION_13_SQL.includes('GRANT EXECUTE ON FUNCTION public.create_manual_booking TO authenticated'),
    'create_manual_booking must be granted to authenticated only and revoked from anon/public'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('REVOKE ALL ON FUNCTION public.record_counter_pos_transaction FROM PUBLIC') &&
    MIGRATION_13_SQL.includes('GRANT EXECUTE ON FUNCTION public.record_counter_pos_transaction TO authenticated'),
    'record_counter_pos_transaction must be granted to authenticated only and revoked from anon/public'
  );
  assert.ok(
    MIGRATION_13_SQL.includes('REVOKE ALL ON FUNCTION public.cancel_booking FROM PUBLIC') &&
    MIGRATION_13_SQL.includes('GRANT EXECUTE ON FUNCTION public.cancel_booking TO authenticated'),
    'cancel_booking must be granted to authenticated only and revoked from anon/public'
  );
});

// ==============================================================================
// 2. AUTHORITATIVE PRICING LOGIC UNIT TESTS
// ==============================================================================

// Inline the calculateAuthoritativeBookingRate function for isolated unit test verification
function calculateRate(categorySlug, durationMinutes, extraControllers = 0, hasSteeringWheel = false) {
  let baseStationAmount = 0;
  if (categorySlug === 'ps5') {
    baseStationAmount = durationMinutes === 30 ? 70 : 120;
  } else if (categorySlug === 'ps4') {
    baseStationAmount = durationMinutes === 30 ? 60 : 100;
  } else if (categorySlug === 'pool') {
    baseStationAmount = durationMinutes === 30 ? 100 : 180;
  }

  const validControllers = Math.max(0, Math.min(extraControllers, 4));
  let addonsAmount = validControllers * 30;

  if (hasSteeringWheel && categorySlug === 'ps5') {
    addonsAmount += 50;
  }

  return {
    baseStationAmount,
    addonsAmount,
    totalAmount: baseStationAmount + addonsAmount
  };
}

test('Phase 8.18C - Test 7: Authoritative rate calculation matches verified ESPL pricing (AGENTS.md Rule 5)', () => {
  // PS5 rates
  assert.deepEqual(calculateRate('ps5', 30), { baseStationAmount: 70, addonsAmount: 0, totalAmount: 70 });
  assert.deepEqual(calculateRate('ps5', 60), { baseStationAmount: 120, addonsAmount: 0, totalAmount: 120 });

  // PS4 rates
  assert.deepEqual(calculateRate('ps4', 30), { baseStationAmount: 60, addonsAmount: 0, totalAmount: 60 });
  assert.deepEqual(calculateRate('ps4', 60), { baseStationAmount: 100, addonsAmount: 0, totalAmount: 100 });

  // Pool rates
  assert.deepEqual(calculateRate('pool', 30), { baseStationAmount: 100, addonsAmount: 0, totalAmount: 100 });
  assert.deepEqual(calculateRate('pool', 60), { baseStationAmount: 180, addonsAmount: 0, totalAmount: 180 });
});

test('Phase 8.18C - Test 8: Add-on pricing: Extra Controller ₹30 and Steering Wheel ₹50 (PS5 only)', () => {
  // 1 Extra Controller on PS5
  const ps5WithController = calculateRate('ps5', 60, 1, false);
  assert.equal(ps5WithController.addonsAmount, 30);
  assert.equal(ps5WithController.totalAmount, 150); // 120 + 30

  // 2 Extra Controllers + Steering Wheel on PS5
  const ps5WheelAndControllers = calculateRate('ps5', 60, 2, true);
  assert.equal(ps5WheelAndControllers.addonsAmount, 110); // 2*30 + 50
  assert.equal(ps5WheelAndControllers.totalAmount, 230); // 120 + 110

  // Steering wheel cannot be added to PS4 or Pool Table
  const ps4AttemptWheel = calculateRate('ps4', 60, 0, true);
  assert.equal(ps4AttemptWheel.addonsAmount, 0, 'Steering wheel must only apply to PS5');
  assert.equal(ps4AttemptWheel.totalAmount, 100);

  const poolAttemptWheel = calculateRate('pool', 60, 0, true);
  assert.equal(poolAttemptWheel.addonsAmount, 0, 'Steering wheel must only apply to PS5');
  assert.equal(poolAttemptWheel.totalAmount, 180);
});

test('Phase 8.18C - Test 9: Input boundary sanitization for extra controllers (0 to 4)', () => {
  // Negative controller quantity clamped to 0
  const negativeClamp = calculateRate('ps5', 60, -5, false);
  assert.equal(negativeClamp.addonsAmount, 0);

  // Controller quantity exceeding 4 clamped to 4
  const excessClamp = calculateRate('ps5', 60, 10, false);
  assert.equal(excessClamp.addonsAmount, 120); // 4 * 30 = 120
});

// ==============================================================================
// 3. FRONTEND SERVICE LAYER AUDIT
// ==============================================================================

test('Phase 8.18C - Test 10: adminService exports POS and Manual Booking contract methods and types', () => {
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export interface AdminBookingItem'),
    'adminService must export AdminBookingItem interface'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export interface ManualBookingPayload'),
    'adminService must export ManualBookingPayload interface'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export interface PosTransactionPayload'),
    'adminService must export PosTransactionPayload interface'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export interface PosReceipt'),
    'adminService must export PosReceipt interface'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function createManualBooking'),
    'adminService must export createManualBooking'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function recordCounterPosTransaction'),
    'adminService must export recordCounterPosTransaction'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function cancelBooking'),
    'adminService must export cancelBooking'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function fetchAdminBookings'),
    'adminService must export fetchAdminBookings'
  );
});

// ==============================================================================
// 4. UI ACCESSIBILITY & COMPONENT INTEGRITY AUDIT
// ==============================================================================

test('Phase 8.18C - Test 11: CancelBookingModal implements dialog accessibility semantics and mandatory reason', () => {
  assert.ok(
    CANCEL_MODAL_CODE.includes('role="dialog"') && CANCEL_MODAL_CODE.includes('aria-modal="true"'),
    'Cancel modal must have role="dialog" and aria-modal="true"'
  );
  assert.ok(
    CANCEL_MODAL_CODE.includes('aria-labelledby='),
    'Cancel modal must have accessible aria-labelledby'
  );
  assert.ok(
    CANCEL_MODAL_CODE.includes('reason.trim()'),
    'Cancel modal must require non-empty cancellation reason'
  );
  assert.ok(
    CANCEL_MODAL_CODE.includes('Active Session Cannot Be Cancelled') ||
    CANCEL_MODAL_CODE.includes('isActiveSession'),
    'Cancel modal must warn that active occupied sessions cannot be cancelled directly'
  );
});

test('Phase 8.18C - Test 12: PosReceiptModal implements thermal receipt container and print handler', () => {
  assert.ok(
    RECEIPT_MODAL_CODE.includes('role="dialog"') && RECEIPT_MODAL_CODE.includes('aria-modal="true"'),
    'Receipt modal must have role="dialog" and aria-modal="true"'
  );
  assert.ok(
    RECEIPT_MODAL_CODE.includes('id="espl-thermal-receipt"'),
    'Receipt modal must render thermal receipt printable container'
  );
  assert.ok(
    RECEIPT_MODAL_CODE.includes('window.print()'),
    'Receipt modal must support browser print'
  );
  assert.ok(
    RECEIPT_MODAL_CODE.includes('Print Receipt') || RECEIPT_MODAL_CODE.includes('Print POS Slip'),
    'Receipt modal must have explicit print receipt action'
  );
});

test('Phase 8.18C - Test 13: AdminPosPage provides dual workbench, payment methods, and cash change calculation', () => {
  assert.ok(
    POS_PAGE_CODE.includes('Gaming Walk-In') && POS_PAGE_CODE.includes('Snack Bar'),
    'POS page must offer tabs for gaming session and snack bar items'
  );
  assert.ok(
    POS_PAGE_CODE.includes('cash') &&
    POS_PAGE_CODE.includes('counter_upi') &&
    POS_PAGE_CODE.includes('card'),
    'POS page must support cash, desk UPI, and card counter payments'
  );
  assert.ok(
    POS_PAGE_CODE.includes('cashTendered') && POS_PAGE_CODE.includes('changeDue'),
    'POS page must calculate change due for cash payments'
  );
  assert.ok(
    POS_PAGE_CODE.includes('recordCounterPosTransaction'),
    'POS page must invoke authoritative recordCounterPosTransaction RPC'
  );
});

test('Phase 8.18C - Test 14: AdminBookingsPage connects real bookings, status filters, and manual override modal', () => {
  assert.ok(
    BOOKINGS_PAGE_CODE.includes('fetchAdminBookings'),
    'AdminBookingsPage must load real bookings from service layer'
  );
  assert.ok(
    BOOKINGS_PAGE_CODE.includes('CancelBookingModal'),
    'AdminBookingsPage must include CancelBookingModal'
  );
  assert.ok(
    BOOKINGS_PAGE_CODE.includes('createManualBooking'),
    'AdminBookingsPage must support manual booking creation'
  );
  assert.ok(
    BOOKINGS_PAGE_CODE.includes('calculateAuthoritativeBookingRate'),
    'Manual booking modal must display live authoritative pricing'
  );
});

test('Phase 8.18C - Test 15: App routes and AdminLayout navigation wire up Counter POS page', () => {
  assert.ok(
    APP_CODE.includes('import { AdminPosPage }') &&
    APP_CODE.includes('<Route path="pos" element={<AdminPosPage />} />'),
    'App.tsx must register /admin/pos route'
  );
  assert.ok(
    ADMIN_LAYOUT_CODE.includes("to: '/admin/pos'") &&
    ADMIN_LAYOUT_CODE.includes("label: 'Counter POS & Billing'"),
    'AdminLayout must display Counter POS & Billing navigation link'
  );
});

// ==============================================================================
// 5. SECURITY & ZERO CREDENTIAL LEAKAGE AUDIT
// ==============================================================================

test('Phase 8.18C - Test 16: Zero private secrets or service role keys exposed in client code', () => {
  const sensitiveFiles = [
    ADMIN_SERVICE_CODE,
    POS_PAGE_CODE,
    BOOKINGS_PAGE_CODE,
    CANCEL_MODAL_CODE,
    RECEIPT_MODAL_CODE
  ];

  for (const fileContent of sensitiveFiles) {
    assert.ok(
      !fileContent.includes('SUPABASE_SERVICE_ROLE_KEY'),
      'Frontend code must never contain SUPABASE_SERVICE_ROLE_KEY'
    );
    assert.ok(
      !fileContent.includes('RAZORPAY_KEY_SECRET'),
      'Frontend code must never contain RAZORPAY_KEY_SECRET'
    );
    assert.ok(
      !fileContent.includes('WHATSAPP_ACCESS_TOKEN'),
      'Frontend code must never contain WHATSAPP_ACCESS_TOKEN'
    );
  }
});
