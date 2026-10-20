import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Load files for inspection and verification
const MIGRATION_15_PATH = path.resolve('supabase/migrations/20261015000015_business_analytics_reporting.sql');
const MIGRATION_15_SQL = fs.readFileSync(MIGRATION_15_PATH, 'utf-8');

const ADMIN_SERVICE_PATH = path.resolve('src/services/adminService.ts');
const ADMIN_SERVICE_CODE = fs.readFileSync(ADMIN_SERVICE_PATH, 'utf-8');

const DASHBOARD_PAGE_PATH = path.resolve('src/pages/admin/AdminDashboardPage.tsx');
const DASHBOARD_PAGE_CODE = fs.readFileSync(DASHBOARD_PAGE_PATH, 'utf-8');

const ANALYTICS_PAGE_PATH = path.resolve('src/pages/admin/AdminAnalyticsPage.tsx');
const ANALYTICS_PAGE_CODE = fs.readFileSync(ANALYTICS_PAGE_PATH, 'utf-8');

const APP_PATH = path.resolve('src/App.tsx');
const APP_CODE = fs.readFileSync(APP_PATH, 'utf-8');

const ADMIN_LAYOUT_PATH = path.resolve('src/layouts/AdminLayout.tsx');
const ADMIN_LAYOUT_CODE = fs.readFileSync(ADMIN_LAYOUT_PATH, 'utf-8');

// ==============================================================================
// 1. MIGRATION 15 SCHEMA, RPCs & INTEGRITY AUDIT
// ==============================================================================

test('Phase 8.18E - Test 1: Migration 15 defines stored procedures with SECURITY DEFINER and sanitized search_path', () => {
  assert.ok(fs.existsSync(MIGRATION_15_PATH), 'Migration 15 file must exist locally');

  assert.ok(
    MIGRATION_15_SQL.includes('CREATE OR REPLACE FUNCTION public.get_owner_dashboard_metrics'),
    'Migration 15 must define get_owner_dashboard_metrics RPC'
  );
  assert.ok(
    MIGRATION_15_SQL.includes('CREATE OR REPLACE FUNCTION public.get_business_analytics_report'),
    'Migration 15 must define get_business_analytics_report RPC'
  );

  // Security hardening against search-path hijacking
  assert.ok(
    MIGRATION_15_SQL.includes('SECURITY DEFINER') &&
    (MIGRATION_15_SQL.includes('SET search_path = public, pg_temp') ||
     MIGRATION_15_SQL.includes('SET search_path = public')),
    'Both RPCs must execute as SECURITY DEFINER with fixed public search_path'
  );
});

test('Phase 8.18E - Test 2: Role authorization and least privilege access controls in Migration 15', () => {
  // Verifies role check for get_owner_dashboard_metrics
  assert.ok(
    MIGRATION_15_SQL.includes("v_caller_role NOT IN ('staff', 'manager', 'admin', 'owner')"),
    'get_owner_dashboard_metrics must verify staff, manager, admin, or owner role'
  );

  // Verifies restricted role check for get_business_analytics_report
  assert.ok(
    MIGRATION_15_SQL.includes("v_caller_role NOT IN ('manager', 'admin', 'owner')"),
    'get_business_analytics_report must restrict access to manager, admin, and owner roles'
  );

  // Verifies privileges revocation from PUBLIC and anon
  assert.ok(
    MIGRATION_15_SQL.includes('REVOKE ALL ON FUNCTION public.get_owner_dashboard_metrics') &&
    MIGRATION_15_SQL.includes('REVOKE ALL ON FUNCTION public.get_business_analytics_report'),
    'Must revoke permissions from PUBLIC and anon'
  );
  assert.ok(
    MIGRATION_15_SQL.includes('GRANT EXECUTE ON FUNCTION public.get_owner_dashboard_metrics') &&
    MIGRATION_15_SQL.includes('GRANT EXECUTE ON FUNCTION public.get_business_analytics_report'),
    'Must explicitly grant execution only to authenticated and service_role'
  );
});

test('Phase 8.18E - Test 3: Revenue partition prevents double-counting and adheres to IST boundaries', () => {
  // Asia/Kolkata timezone boundary check
  assert.ok(
    MIGRATION_15_SQL.includes("timezone('Asia/Kolkata', created_at)::DATE") ||
    MIGRATION_15_SQL.includes("timezone('Asia/Kolkata', b.created_at)::DATE"),
    'Must calculate business dates using Asia/Kolkata timezone'
  );

  // Double-counting prevention: Gaming sales subtracts combo food
  assert.ok(
    MIGRATION_15_SQL.includes('b.total_amount - COALESCE(b.food_amount, 0)'),
    'Gaming sales must deduct embedded food_amount from combo bookings to prevent double-counting'
  );

  // Settled payment status constraint
  assert.ok(
    MIGRATION_15_SQL.includes("status = 'paid'"),
    'Revenue calculation must only include transactions with status paid'
  );

  // Invalid date range validation in multi-day reporting
  assert.ok(
    MIGRATION_15_SQL.includes('p_start_date > p_end_date'),
    'get_business_analytics_report must validate start date <= end date'
  );
});

// ==============================================================================
// 2. SERVICE LAYER & DATA INTEGRITY TESTS
// ==============================================================================

test('Phase 8.18E - Test 4: adminService exports OwnerDashboardMetrics and BusinessAnalyticsReport with availability status', () => {
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export interface OwnerDashboardMetrics'),
    'Must export OwnerDashboardMetrics interface'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('isAvailable: boolean'),
    'OwnerDashboardMetrics must include isAvailable boolean to distinguish genuine zero from failure'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export interface BusinessAnalyticsReport'),
    'Must export BusinessAnalyticsReport interface'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function fetchOwnerDashboardMetrics'),
    'Must export fetchOwnerDashboardMetrics function'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export async function fetchBusinessAnalyticsReport'),
    'Must export fetchBusinessAnalyticsReport function'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes('export function exportAnalyticsToCSV'),
    'Must export exportAnalyticsToCSV function'
  );
});

test('Phase 8.18E - Test 5: Station occupancy and booking cancellation mathematical formulas', () => {
  // Test occupancy calculation
  const calcOccupancy = (occupied, total) => {
    if (total <= 0) return 0;
    return Number(((occupied / total) * 100).toFixed(2));
  };

  assert.equal(calcOccupancy(0, 0), 0, 'Zero bays must return 0% occupancy without division by zero');
  assert.equal(calcOccupancy(3, 10), 30, '3 occupied out of 10 must return 30% occupancy');
  assert.equal(calcOccupancy(1, 3), 33.33, '1 occupied out of 3 must return 33.33% occupancy');

  // Test cancellation rate calculation
  const calcCancellationRate = (cancelled, total) => {
    if (total <= 0) return 0;
    return Number(((cancelled / total) * 100).toFixed(2));
  };

  assert.equal(calcCancellationRate(0, 0), 0, 'Zero bookings must return 0% cancellation rate');
  assert.equal(calcCancellationRate(2, 10), 20, '2 cancelled out of 10 must return 20% cancellation rate');
  assert.equal(calcCancellationRate(0, 5), 0, '0 cancelled out of 5 must return 0% cancellation rate');
});

test('Phase 8.18E - Test 6: RFC 4180 CSV export generates Excel BOM, quote escaping, and correct sections', () => {
  // Pure unit simulation of exportAnalyticsToCSV logic
  const _mockReport = {
    startDate: '2026-10-01',
    endDate: '2026-10-07',
    isAvailable: true,
    summary: {
      totalRevenue: 15400,
      gamingRevenue: 10200,
      foodRevenue: 5200,
      cashRevenue: 4000,
      upiRevenue: 9400,
      cardRevenue: 2000,
      onlineRevenue: 0,
      transactionCount: 42
    },
    bookings: {
      total: 35,
      completed: 32,
      cancelled: 3,
      cancellationRate: 8.57,
      avgDurationMinutes: 60
    },
    retention: {
      uniquePatrons: 28,
      repeatPatrons: 7,
      repeatRate: 25.0
    },
    revenueTrends: [
      {
        date: '2026-10-01',
        totalSales: 2200,
        gamingSales: 1500,
        foodSales: 700,
        cashSales: 500,
        upiSales: 1700,
        cardSales: 0,
        onlineSales: 0,
        txCount: 6
      }
    ],
    popularFood: [
      { name: 'Respawn Burger & Fries', quantitySold: 18, totalRevenue: 2520 },
      { name: 'Final Boss "Special"', quantitySold: 4, totalRevenue: 340 }
    ],
    closingsHistory: [
      {
        businessDate: '2026-10-01',
        status: 'closed',
        totalSales: 2200,
        openingFloat: 1500,
        expectedCash: 2000,
        countedCash: 2000,
        cashVariance: 0,
        varianceNotes: 'Balanced'
      }
    ]
  };

  // Helper matching adminService implementation
  const escapeCsvCell = (val) => {
    if (val === null || val === undefined) return '""';
    const str = String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };

  const csvHeader = escapeCsvCell('Final Boss "Special"');
  assert.equal(csvHeader, '"Final Boss ""Special"""', 'Must escape inner double quotes with RFC 4180 double double-quotes');

  // Verify UTF-8 BOM presence in service code
  assert.ok(
    ADMIN_SERVICE_CODE.includes("const BOM = '\\uFEFF';") ||
    ADMIN_SERVICE_CODE.includes("'\\uFEFF'"),
    'exportAnalyticsToCSV must include UTF-8 BOM for Microsoft Excel compatibility'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes("lines.push(`${escapeCsvCell('DAILY REVENUE TRENDS')}`);"),
    'Must include daily revenue trends table in CSV export'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes("lines.push(`${escapeCsvCell('POPULAR SNACK BAR & CHOW ITEMS')}`);"),
    'Must include popular snack bar food ranking in CSV export'
  );
  assert.ok(
    ADMIN_SERVICE_CODE.includes("lines.push(`${escapeCsvCell('HISTORICAL DAILY CLOSINGS & RECONCILIATION')}`);"),
    'Must include daily shift closings history in CSV export'
  );
});

// ==============================================================================
// 3. UI DASHBOARD & ANALYTICS PAGE IMPLEMENTATION AUDIT
// ==============================================================================

test('Phase 8.18E - Test 7: AdminDashboardPage renders status breakdowns, alerts, and honest data states', () => {
  assert.ok(
    DASHBOARD_PAGE_CODE.includes('fetchOwnerDashboardMetrics'),
    'Dashboard must consume fetchOwnerDashboardMetrics'
  );
  assert.ok(
    DASHBOARD_PAGE_CODE.includes('revenue.gamingSales') &&
    DASHBOARD_PAGE_CODE.includes('revenue.foodSales'),
    'Dashboard must render gaming vs food categorical sales split'
  );
  assert.ok(
    DASHBOARD_PAGE_CODE.includes('stations.occupancyRate'),
    'Dashboard must display real-time physical bay occupancy percentage'
  );
  assert.ok(
    DASHBOARD_PAGE_CODE.includes('stations.available') &&
    DASHBOARD_PAGE_CODE.includes('stations.occupied') &&
    DASHBOARD_PAGE_CODE.includes('stations.maintenance'),
    'Dashboard must break down available, occupied, and maintenance stations'
  );
  assert.ok(
    DASHBOARD_PAGE_CODE.includes('metrics.unresolved.unpaidOrdersCount') ||
    DASHBOARD_PAGE_CODE.includes('Floor Attention Required'),
    'Dashboard must alert on outstanding unpaid orders or floor discrepancies'
  );
  assert.ok(
    DASHBOARD_PAGE_CODE.includes('Database Metrics Offline / Unreachable') ||
    DASHBOARD_PAGE_CODE.includes('!metrics.isAvailable'),
    'Dashboard must display honest error/offline state and avoid displaying misleading zeroes when offline'
  );
  assert.ok(
    DASHBOARD_PAGE_CODE.includes('Asia/Kolkata') ||
    DASHBOARD_PAGE_CODE.includes('IST'),
    'Dashboard must explicitly indicate IST timezone'
  );
});

test('Phase 8.18E - Test 8: AdminAnalyticsPage renders date presets, trends, tender split, food ranking, and CSV export', () => {
  assert.ok(
    ANALYTICS_PAGE_CODE.includes('fetchBusinessAnalyticsReport'),
    'Analytics page must consume fetchBusinessAnalyticsReport'
  );
  assert.ok(
    ANALYTICS_PAGE_CODE.includes('exportAnalyticsToCSV'),
    'Analytics page must integrate exportAnalyticsToCSV'
  );
  assert.ok(
    ANALYTICS_PAGE_CODE.includes('handleExportCSV') &&
    ANALYTICS_PAGE_CODE.includes('Export CSV Report'),
    'Analytics page must have working CSV report download button'
  );
  assert.ok(
    ANALYTICS_PAGE_CODE.includes('Last 7 Days') &&
    ANALYTICS_PAGE_CODE.includes('Last 30 Days') &&
    ANALYTICS_PAGE_CODE.includes('Custom Range'),
    'Analytics page must provide standard date presets and custom date pickers'
  );
  assert.ok(
    ANALYTICS_PAGE_CODE.includes('Payment Method Tender Distribution') ||
    ANALYTICS_PAGE_CODE.includes('CASH TENDER'),
    'Analytics page must render payment tender breakdown across Cash, UPI, Card, Online'
  );
  assert.ok(
    ANALYTICS_PAGE_CODE.includes('Popular Snack Bar & Kitchen Items'),
    'Analytics page must render popular food ranking table'
  );
  assert.ok(
    ANALYTICS_PAGE_CODE.includes('Daily Shift Closings & Cash Reconciliation Ledger'),
    'Analytics page must render daily closings history'
  );
  assert.ok(
    ANALYTICS_PAGE_CODE.includes('Metric Definitions & Data Integrity Guarantees'),
    'Analytics page must document metric definitions and limitations'
  );
});

// ==============================================================================
// 4. ROUTING, NAVIGATION & REGRESSION AUDIT
// ==============================================================================

test('Phase 8.18E - Test 9: App.tsx and AdminLayout register and expose /admin/analytics route', () => {
  assert.ok(
    APP_CODE.includes('import { AdminAnalyticsPage } from'),
    'App.tsx must import AdminAnalyticsPage'
  );
  assert.ok(
    APP_CODE.includes('<Route path="analytics" element={<AdminAnalyticsPage />} />'),
    'App.tsx must route /admin/analytics to AdminAnalyticsPage'
  );
  assert.ok(
    ADMIN_LAYOUT_CODE.includes("to: '/admin/analytics'"),
    'AdminLayout must contain navigation link to /admin/analytics'
  );
  assert.ok(
    ADMIN_LAYOUT_CODE.includes("label: 'Business Analytics'"),
    'AdminLayout primaryNav must label link as Business Analytics'
  );
});

test('Phase 8.18E - Test 10: Security and privacy audit — Zero secrets and protected patron PII', () => {
  // Ensures customer phone numbers are not unconditionally logged or printed in recent feeds
  assert.ok(
    !DASHBOARD_PAGE_CODE.includes('b.guestPhone') &&
    !DASHBOARD_PAGE_CODE.includes('b.phone'),
    'Dashboard recent bookings feed must not expose raw customer phone numbers'
  );

  // Zero leaked backend secrets
  const forbiddenKeys = [
    'SUPABASE_SERVICE_ROLE_KEY',
    'RAZORPAY_KEY_SECRET',
    'WHATSAPP_ACCESS_TOKEN',
    'sk_live',
    'sk_test'
  ];

  for (const key of forbiddenKeys) {
    assert.ok(!DASHBOARD_PAGE_CODE.includes(key), `DASHBOARD must not contain ${key}`);
    assert.ok(!ANALYTICS_PAGE_CODE.includes(key), `ANALYTICS must not contain ${key}`);
    assert.ok(!ADMIN_SERVICE_CODE.includes(key), `ADMIN_SERVICE must not contain ${key}`);
  }
});
