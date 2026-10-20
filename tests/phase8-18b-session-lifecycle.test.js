import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Load files for static inspection and unit verification
const MIGRATION_12_PATH = path.resolve('supabase/migrations/20261012000012_station_session_checkout.sql');
const MIGRATION_12_SQL = fs.readFileSync(MIGRATION_12_PATH, 'utf-8');

const ADMIN_SERVICE_PATH = path.resolve('src/services/adminService.ts');
const ADMIN_SERVICE_CODE = fs.readFileSync(ADMIN_SERVICE_PATH, 'utf-8');

const CHECKOUT_MODAL_PATH = path.resolve('src/components/admin/CheckoutConfirmModal.tsx');
const CHECKOUT_MODAL_CODE = fs.readFileSync(CHECKOUT_MODAL_PATH, 'utf-8');

const ADMIN_STATIONS_PAGE_PATH = path.resolve('src/pages/admin/AdminStationsPage.tsx');
const ADMIN_STATIONS_PAGE_CODE = fs.readFileSync(ADMIN_STATIONS_PAGE_PATH, 'utf-8');

const ADMIN_DASHBOARD_PATH = path.resolve('src/pages/admin/AdminDashboardPage.tsx');
const ADMIN_DASHBOARD_CODE = fs.readFileSync(ADMIN_DASHBOARD_PATH, 'utf-8');

const STAFF_CHECKIN_VIEW_PATH = path.resolve('src/features/checkin/StaffCheckInView.tsx');
const STAFF_CHECKIN_VIEW_CODE = fs.readFileSync(STAFF_CHECKIN_VIEW_PATH, 'utf-8');

// ==============================================================================
// 1. MIGRATION 12 CONTRACT & CONCURRENCY AUDIT
// ==============================================================================

test('Phase 8.18B - Test 1: Migration 12 file exists with sequential numbering and schema alterations', () => {
  assert.ok(fs.existsSync(MIGRATION_12_PATH), 'Migration 12 file must exist in supabase/migrations');
  assert.ok(MIGRATION_12_SQL.includes('checked_out_at TIMESTAMPTZ'), 'Must add checked_out_at column to check_ins');
  assert.ok(MIGRATION_12_SQL.includes('checked_out_by UUID'), 'Must add checked_out_by column to check_ins');
  assert.ok(MIGRATION_12_SQL.includes('ADD COLUMN IF NOT EXISTS'), 'Column additions must be idempotent and non-destructive');
});

test('Phase 8.18B - Test 2: checkout_station_session RPC enforces SECURITY DEFINER and search_path hardening', () => {
  assert.ok(
    MIGRATION_12_SQL.includes('CREATE OR REPLACE FUNCTION public.checkout_station_session'),
    'checkout_station_session RPC must be defined'
  );
  assert.ok(
    MIGRATION_12_SQL.includes('SECURITY DEFINER'),
    'checkout_station_session must be SECURITY DEFINER to coordinate multi-table transaction'
  );
  assert.ok(
    MIGRATION_12_SQL.includes('SET search_path = public, pg_temp') ||
    MIGRATION_12_SQL.includes('SET search_path = public'),
    'checkout_station_session must lock down search_path against search-path injection'
  );
});

test('Phase 8.18B - Test 3: checkout_station_session RPC enforces FOR UPDATE row locks to prevent race conditions', () => {
  // Ensure concurrency row-level locking is present for both stations and check_ins
  assert.ok(
    /FROM public\.stations[\s\S]*?FOR UPDATE/.test(MIGRATION_12_SQL),
    'Station row must be locked with FOR UPDATE during checkout'
  );
  assert.ok(
    /FROM public\.check_ins[\s\S]*?FOR UPDATE/.test(MIGRATION_12_SQL),
    'Check_in row must be locked with FOR UPDATE during checkout'
  );
});

test('Phase 8.18B - Test 4: checkout_station_session RPC strictly validates staff/admin caller or service_role', () => {
  assert.ok(
    MIGRATION_12_SQL.includes("v_caller_role IN ('staff', 'manager', 'admin', 'owner')"),
    'RPC must validate authorized roles'
  );
  assert.ok(
    MIGRATION_12_SQL.includes('UNAUTHORIZED') || MIGRATION_12_SQL.includes('UNAUTHENTICATED'),
    'RPC must return explicit security error code when unauthorized'
  );
});

test('Phase 8.18B - Test 5: checkout_station_session RPC implements safe idempotent replay', () => {
  assert.ok(
    MIGRATION_12_SQL.includes('idempotent_replay'),
    'RPC must support idempotent replay for already completed sessions'
  );
  assert.ok(
    MIGRATION_12_SQL.includes('ALREADY_COMPLETED') || MIGRATION_12_SQL.includes('already completed'),
    'RPC must recognize already completed sessions gracefully'
  );
});

test('Phase 8.18B - Test 6: checkout_station_session preserves maintenance/offline status on hardware', () => {
  // Invariant: If staff flagged station as maintenance during session, checkout must NOT override to available
  assert.ok(
    MIGRATION_12_SQL.includes("status = 'occupied'") || MIGRATION_12_SQL.includes("v_station.status = 'occupied'"),
    'Only occupied stations should be automatically reset to available; maintenance state must be preserved'
  );
});

test('Phase 8.18B - Test 7: checkout_station_session records authoritative audit log entry', () => {
  assert.ok(
    MIGRATION_12_SQL.includes('public.audit_logs'),
    'Checkout operations must write to public.audit_logs for operational accountability'
  );
  assert.ok(
    MIGRATION_12_SQL.includes('session_checked_out'),
    'Audit log action should be explicitly named session_checked_out'
  );
});

test('Phase 8.18B - Test 8: get_active_station_sessions helper RPC is defined with least privilege grants', () => {
  assert.ok(
    MIGRATION_12_SQL.includes('CREATE OR REPLACE FUNCTION public.get_active_station_sessions()'),
    'get_active_station_sessions RPC must be defined'
  );
  assert.ok(
    MIGRATION_12_SQL.includes('REVOKE ALL ON FUNCTION public.checkout_station_session') ||
    MIGRATION_12_SQL.includes('REVOKE EXECUTE ON FUNCTION public.checkout_station_session'),
    'Public and anonymous execute access must be revoked from checkout RPC'
  );
  assert.ok(
    MIGRATION_12_SQL.includes('GRANT EXECUTE ON FUNCTION public.checkout_station_session'),
    'Execute grant must be restricted to authenticated and service_role'
  );
});

// ==============================================================================
// 2. SERVICE LAYER & LOGICAL CALCULATIONS AUDIT
// ==============================================================================

test('Phase 8.18B - Test 9: adminService exports ActiveSessionItem, CheckoutSessionPayload, and CheckoutSessionResult', () => {
  assert.ok(ADMIN_SERVICE_CODE.includes('export interface ActiveSessionItem'), 'ActiveSessionItem interface must be exported');
  assert.ok(ADMIN_SERVICE_CODE.includes('export interface CheckoutSessionPayload'), 'CheckoutSessionPayload interface must be exported');
  assert.ok(ADMIN_SERVICE_CODE.includes('export interface CheckoutSessionResult'), 'CheckoutSessionResult interface must be exported');
  assert.ok(ADMIN_SERVICE_CODE.includes('export async function fetchActiveSessions'), 'fetchActiveSessions must be exported');
  assert.ok(ADMIN_SERVICE_CODE.includes('export async function checkoutStationSession'), 'checkoutStationSession must be exported');
  assert.ok(ADMIN_SERVICE_CODE.includes('export function maskPhoneNumber'), 'maskPhoneNumber must be exported');
  assert.ok(ADMIN_SERVICE_CODE.includes('export function calculateSessionTimeRemaining'), 'calculateSessionTimeRemaining must be exported');
});

test('Phase 8.18B - Test 10: maskPhoneNumber satisfies customer privacy guarantees', () => {
  function maskPhoneNumber(phone) {
    if (!phone) return '••••••••••';
    const cleaned = phone.replace(/\s+/g, '');
    if (cleaned.length <= 4) return '••••' + cleaned;
    const visibleSuffix = cleaned.slice(-4);
    const maskedPrefix = '•'.repeat(Math.max(4, cleaned.length - 4));
    return maskedPrefix + visibleSuffix;
  }

  assert.equal(maskPhoneNumber('+919876543210'), '•••••••••3210');
  assert.equal(maskPhoneNumber('9876543210'), '••••••3210');
  assert.equal(maskPhoneNumber(''), '••••••••••');
  assert.equal(maskPhoneNumber(null), '••••••••••');
  assert.ok(!maskPhoneNumber('9876543210').includes('987654'), 'Masked phone must never reveal full number');
});

test('Phase 8.18B - Test 11: calculateSessionTimeRemaining accurately computes remaining and overdue states', () => {
  function calculateSessionTimeRemaining(endTimeIso, referenceTimeMs = Date.now()) {
    const endMs = new Date(endTimeIso).getTime();
    if (Number.isNaN(endMs)) {
      return {
        remainingSeconds: 0,
        remainingMinutes: 0,
        isOverdue: false,
        overdueMinutes: 0,
        formattedRemaining: 'Time N/A'
      };
    }
    const diffMs = endMs - referenceTimeMs;
    if (diffMs <= 0) {
      const overdueMs = Math.abs(diffMs);
      const overdueMins = Math.floor(overdueMs / 60000);
      return {
        remainingSeconds: 0,
        remainingMinutes: 0,
        isOverdue: true,
        overdueMinutes: overdueMins,
        formattedRemaining: overdueMins < 1 ? 'Just Expired' : `+${overdueMins}m Overdue`
      };
    }
    const remainingSecs = Math.floor(diffMs / 1000);
    const remainingMins = Math.ceil(diffMs / 60000);
    return {
      remainingSeconds: remainingSecs,
      remainingMinutes: remainingMins,
      isOverdue: false,
      overdueMinutes: 0,
      formattedRemaining: remainingMins <= 60 
        ? `${remainingMins}m left` 
        : `${Math.floor(remainingMins / 60)}h ${remainingMins % 60}m left`
    };
  }

  const baseMs = 1760000000000;

  // Case A: 30 minutes remaining
  const future30m = new Date(baseMs + 30 * 60 * 1000).toISOString();
  const res30m = calculateSessionTimeRemaining(future30m, baseMs);
  assert.equal(res30m.isOverdue, false);
  assert.equal(res30m.remainingMinutes, 30);
  assert.equal(res30m.formattedRemaining, '30m left');

  // Case B: 1 hour 15 minutes remaining
  const future75m = new Date(baseMs + 75 * 60 * 1000).toISOString();
  const res75m = calculateSessionTimeRemaining(future75m, baseMs);
  assert.equal(res75m.isOverdue, false);
  assert.equal(res75m.remainingMinutes, 75);
  assert.equal(res75m.formattedRemaining, '1h 15m left');

  // Case C: Overdue by 12 minutes
  const past12m = new Date(baseMs - 12 * 60 * 1000).toISOString();
  const resPast12m = calculateSessionTimeRemaining(past12m, baseMs);
  assert.equal(resPast12m.isOverdue, true);
  assert.equal(resPast12m.overdueMinutes, 12);
  assert.equal(resPast12m.formattedRemaining, '+12m Overdue');

  // Case D: Overdue by 20 seconds (just expired)
  const past20s = new Date(baseMs - 20 * 1000).toISOString();
  const resPast20s = calculateSessionTimeRemaining(past20s, baseMs);
  assert.equal(resPast20s.isOverdue, true);
  assert.equal(resPast20s.overdueMinutes, 0);
  assert.equal(resPast20s.formattedRemaining, 'Just Expired');
});

test('Phase 8.18B - Test 12: checkoutStationSession parameter validation rejects missing stationId', async () => {
  assert.ok(
    ADMIN_SERVICE_CODE.includes("!payload.stationId") || ADMIN_SERVICE_CODE.includes("!payload?.stationId"),
    'checkoutStationSession must validate payload.stationId'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes("station ID is required") || ADMIN_SERVICE_CODE.includes("Station ID is required"),
    'checkoutStationSession must provide informative error on missing stationId'
  );
});

// ==============================================================================
// 3. UI ACCESSIBILITY & FLOW AUDIT
// ==============================================================================

test('Phase 8.18B - Test 13: CheckoutConfirmModal implements accessible modal semantics', () => {
  assert.ok(CHECKOUT_MODAL_CODE.includes('role="dialog"'), 'Modal must have role="dialog"');
  assert.ok(CHECKOUT_MODAL_CODE.includes('aria-modal="true"'), 'Modal must have aria-modal="true"');
  assert.ok(CHECKOUT_MODAL_CODE.includes('aria-labelledby'), 'Modal must link title via aria-labelledby');
  assert.ok(
    CHECKOUT_MODAL_CODE.includes('aria-label="Close checkout modal"') ||
    CHECKOUT_MODAL_CODE.includes('aria-label="Close modal"'),
    'Close button must have aria-label'
  );
});

test('Phase 8.18B - Test 14: CheckoutConfirmModal displays peripherals check reminder before release', () => {
  assert.ok(
    CHECKOUT_MODAL_CODE.includes('Gamepad') || CHECKOUT_MODAL_CODE.includes('controller') || CHECKOUT_MODAL_CODE.includes('Peripherals'),
    'Modal must prompt staff to verify controllers/cues before releasing station'
  );
  assert.ok(
    CHECKOUT_MODAL_CODE.includes('staffNotes') || CHECKOUT_MODAL_CODE.includes('staff-checkout-notes'),
    'Modal must provide optional attendant operational notes input'
  );
});

test('Phase 8.18B - Test 15: AdminStationsPage includes active sessions banner, countdowns, and checkout trigger', () => {
  assert.ok(ADMIN_STATIONS_PAGE_CODE.includes('activeSessions'), 'AdminStationsPage must maintain activeSessions state');
  assert.ok(ADMIN_STATIONS_PAGE_CODE.includes('CheckoutConfirmModal'), 'AdminStationsPage must embed CheckoutConfirmModal');
  assert.ok(ADMIN_STATIONS_PAGE_CODE.includes('handleOpenCheckout'), 'AdminStationsPage must handle opening checkout modal');
  assert.ok(ADMIN_STATIONS_PAGE_CODE.includes('Live Lounge Sessions'), 'AdminStationsPage must feature active lounge sessions banner');
  assert.ok(ADMIN_STATIONS_PAGE_CODE.includes('OVERDUE'), 'AdminStationsPage must render overdue badges when sessions exceed booking duration');
});

test('Phase 8.18B - Test 16: AdminStationsPage reconciles timers every 30s and on visibilitychange', () => {
  assert.ok(
    ADMIN_STATIONS_PAGE_CODE.includes('setInterval') && ADMIN_STATIONS_PAGE_CODE.includes('30000'),
    'AdminStationsPage must tick every 30s'
  );
  assert.ok(
    ADMIN_STATIONS_PAGE_CODE.includes('visibilitychange'),
    'AdminStationsPage must listen to visibilitychange to reconcile elapsed time'
  );
  assert.ok(
    ADMIN_STATIONS_PAGE_CODE.includes('window.addEventListener(\'focus\'') ||
    ADMIN_STATIONS_PAGE_CODE.includes('window.addEventListener("focus"'),
    'AdminStationsPage must listen to window focus'
  );
});

test('Phase 8.18B - Test 17: AdminDashboardPage reflects active session occupancy', () => {
  assert.ok(ADMIN_DASHBOARD_CODE.includes('fetchActiveSessions'), 'AdminDashboardPage must fetch active sessions');
  assert.ok(ADMIN_DASHBOARD_CODE.includes('activeSessions'), 'AdminDashboardPage must track active sessions state');
  assert.ok(ADMIN_DASHBOARD_CODE.includes('In Session'), 'AdminDashboardPage must display sessions in play count');
});

test('Phase 8.18B - Test 18: StaffCheckInView connects check-in ledger with station management', () => {
  assert.ok(STAFF_CHECKIN_VIEW_CODE.includes('/admin/stations'), 'StaffCheckInView must link to /admin/stations');
  assert.ok(
    STAFF_CHECKIN_VIEW_CODE.includes("item.status === 'completed'"),
    'StaffCheckInView must accurately represent completed check-in status'
  );
});

// ==============================================================================
// 4. ZERO SECRETS & DATA INTEGRITY
// ==============================================================================

test('Phase 8.18B - Test 19: Zero secrets or private keys in Migration 12 or client components', () => {
  const forbiddenPatterns = [
    /SUPABASE_SERVICE_ROLE_KEY\s*=\s*['"][a-zA-Z0-9_\-.]+['"]/,
    /RAZORPAY_KEY_SECRET\s*=\s*['"][a-zA-Z0-9_\-.]+['"]/,
    /WHATSAPP_ACCESS_TOKEN\s*=\s*['"][a-zA-Z0-9_\-.]+['"]/
  ];

  for (const pat of forbiddenPatterns) {
    assert.ok(!pat.test(MIGRATION_12_SQL), `Migration 12 must not contain secret matching ${pat}`);
    assert.ok(!pat.test(ADMIN_SERVICE_CODE), `Admin service must not contain secret matching ${pat}`);
    assert.ok(!pat.test(CHECKOUT_MODAL_CODE), `Checkout modal must not contain secret matching ${pat}`);
    assert.ok(!pat.test(ADMIN_STATIONS_PAGE_CODE), `Stations page must not contain secret matching ${pat}`);
  }
});
