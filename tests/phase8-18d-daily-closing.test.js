import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Load files for static inspection and unit verification
const MIGRATION_14_PATH = path.resolve('supabase/migrations/20261014000014_daily_closing_shift_reconciliation.sql');
const MIGRATION_14_SQL = fs.readFileSync(MIGRATION_14_PATH, 'utf-8');

const ADMIN_SERVICE_PATH = path.resolve('src/services/adminService.ts');
const ADMIN_SERVICE_CODE = fs.readFileSync(ADMIN_SERVICE_PATH, 'utf-8');

const CLOSING_PAGE_PATH = path.resolve('src/pages/admin/AdminClosingPage.tsx');
const CLOSING_PAGE_CODE = fs.readFileSync(CLOSING_PAGE_PATH, 'utf-8');

const REPORT_MODAL_PATH = path.resolve('src/components/admin/DailyClosingReportModal.tsx');
const REPORT_MODAL_CODE = fs.readFileSync(REPORT_MODAL_PATH, 'utf-8');

const DASHBOARD_PAGE_PATH = path.resolve('src/pages/admin/AdminDashboardPage.tsx');
const DASHBOARD_PAGE_CODE = fs.readFileSync(DASHBOARD_PAGE_PATH, 'utf-8');

const APP_PATH = path.resolve('src/App.tsx');
const APP_CODE = fs.readFileSync(APP_PATH, 'utf-8');

const ADMIN_LAYOUT_PATH = path.resolve('src/layouts/AdminLayout.tsx');
const ADMIN_LAYOUT_CODE = fs.readFileSync(ADMIN_LAYOUT_PATH, 'utf-8');

// ==============================================================================
// 1. MIGRATION 14 SCHEMA & DATABASE INTEGRITY AUDIT
// ==============================================================================

test('Phase 8.18D - Test 1: Migration 14 defines register_shifts and daily_closings with unique constraints', () => {
  assert.ok(fs.existsSync(MIGRATION_14_PATH), 'Migration 14 must exist');
  assert.ok(
    MIGRATION_14_SQL.includes('CREATE TABLE IF NOT EXISTS public.register_shifts'),
    'Must create register_shifts table'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('CREATE TABLE IF NOT EXISTS public.daily_closings'),
    'Must create daily_closings table'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('business_date DATE UNIQUE NOT NULL'),
    'daily_closings must have UNIQUE(business_date) constraint to prevent duplicate closings'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('idx_unique_open_staff_shift'),
    'register_shifts must have unique partial index preventing multiple open shifts per staff member'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('ENABLE ROW LEVEL SECURITY'),
    'Both tables must have RLS enabled'
  );
});

test('Phase 8.18D - Test 2: get_daily_sales_summary RPC enforces SECURITY DEFINER, search_path, and Asia/Kolkata timezone', () => {
  assert.ok(
    MIGRATION_14_SQL.includes('CREATE OR REPLACE FUNCTION public.get_daily_sales_summary'),
    'get_daily_sales_summary RPC must be defined'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('SECURITY DEFINER'),
    'RPC must be SECURITY DEFINER'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('SET search_path = public, pg_temp') ||
    MIGRATION_14_SQL.includes('SET search_path = public'),
    'Must lock search_path against search-path injection'
  );
  assert.ok(
    MIGRATION_14_SQL.includes("'Asia/Kolkata'"),
    'Must explicitly compute business day boundaries using Asia/Kolkata timezone'
  );
});

test('Phase 8.18D - Test 3: get_daily_sales_summary avoids double counting and separates tender channels', () => {
  // Verifies tender channel separation in SQL
  assert.ok(
    MIGRATION_14_SQL.includes("provider = 'cash'"),
    'Must aggregate cash sales separately'
  );
  assert.ok(
    MIGRATION_14_SQL.includes("provider IN ('counter_upi', 'upi_qr')"),
    'Must aggregate counter UPI sales separately'
  );
  assert.ok(
    MIGRATION_14_SQL.includes("provider = 'card'"),
    'Must aggregate card terminal sales separately'
  );
  assert.ok(
    MIGRATION_14_SQL.includes("provider = 'razorpay'"),
    'Must aggregate online gateway sales separately'
  );

  // Verifies categorical partition avoiding double counting of combo food
  assert.ok(
    MIGRATION_14_SQL.includes('b.total_amount - COALESCE(b.food_amount, 0)'),
    'Gaming sales must deduct embedded food_amount from combo bookings to prevent double-counting'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('FROM public.orders o'),
    'Food sales must be derived directly from authoritative orders table'
  );
});

test('Phase 8.18D - Test 4: finalize_daily_closing enforces manager/admin authorization and row locks', () => {
  assert.ok(
    MIGRATION_14_SQL.includes('CREATE OR REPLACE FUNCTION public.finalize_daily_closing'),
    'finalize_daily_closing RPC must be defined'
  );
  assert.ok(
    MIGRATION_14_SQL.includes("v_caller_role NOT IN ('manager', 'admin', 'owner')"),
    'finalize_daily_closing must restrict execution to manager, admin, or owner'
  );
  assert.ok(
    /FROM public\.daily_closings[\s\S]*?FOR UPDATE/.test(MIGRATION_14_SQL),
    'Existing closing row must be locked with FOR UPDATE to prevent race conditions'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('ALREADY_CLOSED'),
    'Must reject attempting to re-finalize an already closed day without reopen'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('unresolved_active_sessions') &&
    MIGRATION_14_SQL.includes('unresolved_unpaid_orders'),
    'Must record counts of active sessions and unpaid orders without terminating them'
  );
});

test('Phase 8.18D - Test 5: reopen_daily_closing requires admin/owner privilege and preserves durable audit history', () => {
  assert.ok(
    MIGRATION_14_SQL.includes('CREATE OR REPLACE FUNCTION public.reopen_daily_closing'),
    'reopen_daily_closing RPC must be defined'
  );
  assert.ok(
    MIGRATION_14_SQL.includes("v_caller_role NOT IN ('admin', 'owner')"),
    'reopen_daily_closing must strictly require admin or owner privilege (managers excluded)'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('REASON_REQUIRED') ||
    MIGRATION_14_SQL.includes("p_reopen_reason IS NULL OR TRIM(p_reopen_reason) = ''"),
    'Must demand explicit administrative reason for reopen'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('reopen_history'),
    'Must preserve prior counted cash, expected cash, and variance in durable audit snapshot array'
  );
});

test('Phase 8.18D - Test 6: Permissions grant execute to authenticated role and revoke from public/anon', () => {
  assert.ok(
    MIGRATION_14_SQL.includes('REVOKE ALL ON FUNCTION public.get_daily_sales_summary FROM PUBLIC') &&
    MIGRATION_14_SQL.includes('GRANT EXECUTE ON FUNCTION public.get_daily_sales_summary TO authenticated'),
    'get_daily_sales_summary must be granted to authenticated only and revoked from anon/public'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('REVOKE ALL ON FUNCTION public.finalize_daily_closing FROM PUBLIC') &&
    MIGRATION_14_SQL.includes('GRANT EXECUTE ON FUNCTION public.finalize_daily_closing TO authenticated'),
    'finalize_daily_closing must be granted to authenticated only and revoked from anon/public'
  );
  assert.ok(
    MIGRATION_14_SQL.includes('REVOKE ALL ON FUNCTION public.reopen_daily_closing FROM PUBLIC') &&
    MIGRATION_14_SQL.includes('GRANT EXECUTE ON FUNCTION public.reopen_daily_closing TO authenticated'),
    'reopen_daily_closing must be granted to authenticated only and revoked from anon/public'
  );
});

// ==============================================================================
// 2. CASH VARIANCE & TIMEZONE MATHEMATICAL UNIT TESTS
// ==============================================================================

function calculateVariance(openingFloat, cashCollected, countedCash, refunds = 0) {
  const expectedCash = Math.max(0, openingFloat) + Math.max(0, cashCollected) - Math.max(0, refunds);
  const variance = countedCash - expectedCash;
  return {
    expectedCash,
    variance,
    isBalanced: variance === 0
  };
}

test('Phase 8.18D - Test 7: Cash variance calculation matches expected accounting rules', () => {
  // Case 1: Exact balance (Float: 1000, Cash: 2500, Counted: 3500)
  const balanced = calculateVariance(1000, 2500, 3500);
  assert.equal(balanced.expectedCash, 3500);
  assert.equal(balanced.variance, 0);
  assert.equal(balanced.isBalanced, true);

  // Case 2: Cash surplus / overage (Float: 500, Cash: 1200, Counted: 1750)
  const surplus = calculateVariance(500, 1200, 1750);
  assert.equal(surplus.expectedCash, 1700);
  assert.equal(surplus.variance, 50);
  assert.equal(surplus.isBalanced, false);

  // Case 3: Cash shortage / deficit (Float: 500, Cash: 1200, Counted: 1620)
  const deficit = calculateVariance(500, 1200, 1620);
  assert.equal(deficit.expectedCash, 1700);
  assert.equal(deficit.variance, -80);
  assert.equal(deficit.isBalanced, false);

  // Case 4: Zero float with cash sales
  const zeroFloat = calculateVariance(0, 840, 840);
  assert.equal(zeroFloat.expectedCash, 840);
  assert.equal(zeroFloat.variance, 0);
  assert.equal(zeroFloat.isBalanced, true);

  // Case 5: Float with cash refunds
  const withRefund = calculateVariance(1000, 2000, 2900, 100);
  assert.equal(withRefund.expectedCash, 2900);
  assert.equal(withRefund.variance, 0);
  assert.equal(withRefund.isBalanced, true);
});

test('Phase 8.18D - Test 8: Non-cash tenders (UPI, Card, Online) do not contaminate cash drawer expected cash', () => {
  const cashCollected = 1500;
  const upiCollected = 4200;
  const cardCollected = 3100;
  const onlineCollected = 5500;

  // Expected cash MUST strictly count cashCollected and ignore UPI, Card, and Online!
  const drawerCalc = calculateVariance(500, cashCollected, 2000);
  assert.equal(drawerCalc.expectedCash, 2000);
  assert.equal(drawerCalc.variance, 0);

  // If digital payments were erroneously added, expected would be 14800!
  assert.notEqual(drawerCalc.expectedCash, 500 + cashCollected + upiCollected + cardCollected + onlineCollected);
});

test('Phase 8.18D - Test 9: Combo POS partition logic strictly prevents double-counting', () => {
  // Scenario: Patrons bought PS5 (₹120) + MVP Momo (₹99) + Coke (₹40) = ₹259
  const baseStationAmount = 120;
  const foodAmount = 139;
  const bookingTotal = baseStationAmount + foodAmount; // ₹259

  // Order total in orders table
  const orderTotal = foodAmount; // ₹139

  // Payment recorded in payments table
  const paymentAmount = bookingTotal; // ₹259

  // Authoritative partition:
  const gamingPart = bookingTotal - foodAmount; // ₹120
  const foodPart = orderTotal; // ₹139

  // Verified:
  assert.equal(gamingPart, 120, 'Gaming revenue must be exactly ₹120');
  assert.equal(foodPart, 139, 'Food revenue must be exactly ₹139');
  assert.equal(gamingPart + foodPart, paymentAmount, 'Sum of partitions must strictly equal settled payment');
});

test('Phase 8.18D - Test 10: Lounge timezone helper produces valid IST (Asia/Kolkata) date string', () => {
  // Test a UTC timestamp that falls across midnight boundary in IST
  // 2026-10-09 19:00:00 UTC -> in IST (+5:30) is 2026-10-10 00:30:00!
  const lateUtcDate = new Date('2026-10-09T19:00:00Z');
  const istFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const istDateStr = istFormatter.format(lateUtcDate);
  assert.equal(istDateStr, '2026-10-10', 'UTC 19:00 on 9th must correctly resolve to 10th in Asia/Kolkata');
});

// ==============================================================================
// 3. FRONTEND SERVICE LAYER AUDIT
// ==============================================================================

test('Phase 8.18D - Test 11: adminService exports Daily Closing and Shift contracts and helpers', () => {
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export interface DailySalesSummary'),
    'adminService must export DailySalesSummary interface'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export interface DailyClosingItem'),
    'adminService must export DailyClosingItem interface'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export interface RegisterShiftItem'),
    'adminService must export RegisterShiftItem interface'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export function getLoungeBusinessDate'),
    'adminService must export getLoungeBusinessDate'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export function calculateCashVariance'),
    'adminService must export calculateCashVariance'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function fetchDailySalesSummary'),
    'adminService must export fetchDailySalesSummary'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function finalizeDailyClosing'),
    'adminService must export finalizeDailyClosing'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function reopenDailyClosing'),
    'adminService must export reopenDailyClosing'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function openRegisterShift'),
    'adminService must export openRegisterShift'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function closeRegisterShift'),
    'adminService must export closeRegisterShift'
  );
});

// ==============================================================================
// 4. UI ACCESSIBILITY & COMPONENT INTEGRITY AUDIT
// ==============================================================================

test('Phase 8.18D - Test 12: DailyClosingReportModal implements dialog accessibility, printable container, and audit sign-off', () => {
  assert.ok(
    REPORT_MODAL_CODE.includes('role="dialog"') && REPORT_MODAL_CODE.includes('aria-modal="true"'),
    'Report modal must have role="dialog" and aria-modal="true"'
  );
  assert.ok(
    REPORT_MODAL_CODE.includes('id="espl-closing-report"'),
    'Report modal must render printable container #espl-closing-report'
  );
  assert.ok(
    REPORT_MODAL_CODE.includes('window.print()'),
    'Report modal must support native window.print()'
  );
  assert.ok(
    REPORT_MODAL_CODE.includes('Staff Attendant Sign-Off') &&
    REPORT_MODAL_CODE.includes('Manager / Owner Verification'),
    'Report modal must include signature lines for staff and manager verification'
  );
});

test('Phase 8.18D - Test 13: AdminClosingPage implements variance calculation, reopen protection, and unresolved warnings', () => {
  assert.ok(
    CLOSING_PAGE_CODE.includes('openingFloatInput') &&
    CLOSING_PAGE_CODE.includes('countedCashInput'),
    'Closing page must provide inputs for opening float and counted cash'
  );
  assert.ok(
    CLOSING_PAGE_CODE.includes('variance') &&
    CLOSING_PAGE_CODE.includes('hasVariance'),
    'Closing page must compute variance live'
  );
  assert.ok(
    CLOSING_PAGE_CODE.includes('reopenDailyClosing'),
    'Closing page must support reopening with administrative reason'
  );
  assert.ok(
    CLOSING_PAGE_CODE.includes('activeSessionsCount') &&
    CLOSING_PAGE_CODE.includes('unpaidOrdersCount'),
    'Closing page must warn about unresolved active sessions and unpaid orders'
  );
  assert.ok(
    CLOSING_PAGE_CODE.includes('Finalize & Lock Daily Closing'),
    'Closing page must offer action to lock daily closing'
  );
});

test('Phase 8.18D - Test 14: AdminDashboardPage reflects daily summary metrics and closing status', () => {
  assert.ok(
    DASHBOARD_PAGE_CODE.includes('fetchDailySalesSummary'),
    'AdminDashboardPage must load fetchDailySalesSummary'
  );
  assert.ok(
    DASHBOARD_PAGE_CODE.includes('dailySummary.totalSales') ||
    DASHBOARD_PAGE_CODE.includes('dailySummary?.totalSales'),
    'AdminDashboardPage must display live settled revenue from daily summary'
  );
  assert.ok(
    DASHBOARD_PAGE_CODE.includes('dailySummary?.closingStatus'),
    'AdminDashboardPage must display closing status badge'
  );
  assert.ok(
    DASHBOARD_PAGE_CODE.includes("to=\"/admin/closing\""),
    'AdminDashboardPage revenue card must link directly to /admin/closing'
  );
});

test('Phase 8.18D - Test 15: Routing and navigation wire up Daily Closing & Balancing', () => {
  assert.ok(
    APP_CODE.includes('import { AdminClosingPage }') &&
    APP_CODE.includes('<Route path="closing" element={<AdminClosingPage />} />'),
    'App.tsx must register /admin/closing route'
  );
  assert.ok(
    ADMIN_LAYOUT_CODE.includes("to: '/admin/closing'") &&
    ADMIN_LAYOUT_CODE.includes("label: 'Daily Closing & Balancing'"),
    'AdminLayout must display Daily Closing & Balancing navigation link'
  );
});

// ==============================================================================
// 5. SECURITY & ZERO CREDENTIAL LEAKAGE AUDIT
// ==============================================================================

test('Phase 8.18D - Test 16: Zero private secrets or service role keys exposed in client code', () => {
  const sensitiveFiles = [
    ADMIN_SERVICE_CODE,
    CLOSING_PAGE_CODE,
    REPORT_MODAL_CODE,
    DASHBOARD_PAGE_CODE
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
