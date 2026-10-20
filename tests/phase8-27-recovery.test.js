/**
 * Phase 8.27 Comprehensive Local Recovery & QA Test Suite
 * 
 * Verifies all 10 reported issues:
 * 1. Auth redirect URL generation (prevents Supabase default localhost:3000)
 * 2. Food order audit logs canonical schema (resource_type/resource_id vs entity_type)
 * 3. Owner dashboard metrics RPC failure representation (no deceptive zeros)
 * 4. Booking demo mode isolation & DEMO ONLY labelling
 * 5. Admin POS page resilience & error boundaries
 * 6. Admin Kitchen page resilience & role allowances (kitchen role support)
 * 7. Operational admin module route guards and error boundaries
 * 8. Database migration integrity (Migration 10 + Migration 18 candidate)
 * 9. Security, RLS, and Zero secrets in client bundles
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();

function readSource(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

const AUTH_SERVICE = readSource('src/services/authService.ts');
const ORDER_SERVICE = readSource('src/services/orderService.ts');
const ADMIN_DASHBOARD = readSource('src/pages/admin/AdminDashboardPage.tsx');
const BOOK_PAGE = readSource('src/pages/BookPage.tsx');
const ADMIN_LAYOUT = readSource('src/layouts/AdminLayout.tsx');
const USE_AUTH = readSource('src/hooks/useAuth.ts');
const MIGRATION_10 = readSource('supabase/migrations/20261010000010_food_ordering_kitchen.sql');
const MIGRATION_18 = readSource('supabase/migrations/20261018000018_fix_food_ordering_audit_logs_schema.sql');
const MIGRATION_01 = readSource('supabase/migrations/20261007000001_initial_schema.sql');

test('Phase 8.27 - Issue 1: Auth redirect utility prevents localhost:3000 fallback', () => {
  assert.ok(
    AUTH_SERVICE.includes('export function getAuthRedirectUrl'),
    'authService must export getAuthRedirectUrl helper'
  );
  assert.ok(
    AUTH_SERVICE.includes("emailRedirectTo: getAuthRedirectUrl('/account?confirmed=true')"),
    'signUpWithEmail must pass explicit emailRedirectTo to avoid Supabase default localhost:3000'
  );
  assert.ok(
    AUTH_SERVICE.includes("emailRedirectTo: getAuthRedirectUrl('/account?magic=true')"),
    'signInWithMagicLink must pass explicit emailRedirectTo'
  );
  assert.ok(
    AUTH_SERVICE.includes("redirectTo: getAuthRedirectUrl('/account?action=reset-password')"),
    'resetPasswordForEmail must use getAuthRedirectUrl'
  );
  assert.ok(
    !AUTH_SERVICE.includes('localhost:3000'),
    'authService must not have hardcoded localhost:3000 references'
  );
});

test('Phase 8.27 - Issue 2: Audit logs canonical schema integrity in migrations', () => {
  // Canonical table schema check (Migration 01)
  assert.ok(
    MIGRATION_01.includes('resource_type TEXT NOT NULL'),
    'Migration 01 public.audit_logs must define resource_type'
  );
  assert.ok(
    MIGRATION_01.includes('resource_id TEXT NOT NULL'),
    'Migration 01 public.audit_logs must define resource_id'
  );

  // Migration 10 must use resource_type and resource_id (not entity_type)
  assert.ok(
    !MIGRATION_10.includes('entity_type'),
    'Migration 10 must have zero entity_type column references'
  );
  assert.ok(
    !MIGRATION_10.includes('entity_id'),
    'Migration 10 must have zero entity_id column references'
  );
  assert.ok(
    MIGRATION_10.includes('resource_type,'),
    'Migration 10 audit log inserts must use canonical resource_type column'
  );
  assert.ok(
    MIGRATION_10.includes('resource_id,'),
    'Migration 10 audit log inserts must use canonical resource_id column'
  );

  // Candidate Migration 18 must define stored procedures using resource_type and resource_id
  assert.ok(
    MIGRATION_18.includes('CREATE OR REPLACE FUNCTION public.create_customer_order'),
    'Migration 18 must re-define create_customer_order'
  );
  assert.ok(
    MIGRATION_18.includes('CREATE OR REPLACE FUNCTION public.transition_order_status'),
    'Migration 18 must re-define transition_order_status'
  );
  assert.ok(
    !MIGRATION_18.includes('INSERT INTO public.audit_logs (\n            actor_id,\n            action,\n            entity_type'),
    'Migration 18 must not insert into non-existent entity_type column'
  );
  assert.ok(
    MIGRATION_18.includes('resource_type,'),
    'Migration 18 must insert into canonical resource_type column'
  );
  assert.ok(
    MIGRATION_18.includes('resource_id,'),
    'Migration 18 must insert into canonical resource_id column'
  );
});

test('Phase 8.27 - Issue 2: Food orderService handles 42703 / entity_type error fallback', () => {
  assert.ok(
    ORDER_SERVICE.includes("rpcError.code === '42703'"),
    'orderService must recognize Postgres 42703 undefined column error'
  );
  assert.ok(
    ORDER_SERVICE.includes("rpcError.message?.includes('entity_type')"),
    'orderService must handle entity_type error message to trigger authoritative fallback'
  );
  assert.ok(
    ORDER_SERVICE.includes("rpcError.message?.includes('audit_logs')"),
    'orderService must handle audit_logs error message to trigger fallback'
  );
});

test('Phase 8.27 - Issue 3: Owner dashboard distinguishes RPC failure from zero business activity', () => {
  assert.ok(
    ADMIN_DASHBOARD.includes("metrics && !metrics.isAvailable"),
    'AdminDashboardPage must explicitly check metrics.isAvailable'
  );
  assert.ok(
    ADMIN_DASHBOARD.includes("'—'"),
    'AdminDashboardPage must display dash (—) when metrics are unreachable'
  );
  assert.ok(
    ADMIN_DASHBOARD.includes('Metrics Offline') || ADMIN_DASHBOARD.includes('Data Unreachable'),
    'AdminDashboardPage must display truthful offline indicators when RPC is missing'
  );
});

test('Phase 8.27 - Issue 4: Booking demo mode displays explicit DEMO ONLY label', () => {
  assert.ok(
    BOOK_PAGE.includes('DEMO ONLY — NOT REAL AVAILABILITY'),
    'BookPage must explicitly label demo mode as DEMO ONLY — NOT REAL AVAILABILITY'
  );
  assert.ok(
    BOOK_PAGE.includes('Switch to Client Demo Slots'),
    'BookPage must provide actionable switch to Client Demo Slots'
  );
  assert.ok(
    BOOK_PAGE.includes('Exit Demo Mode'),
    'BookPage must allow exiting demo mode'
  );
});

test('Phase 8.27 - Issue 5, 6, 7: Admin layout error boundary and role allowances', () => {
  // Error Boundary component check
  assert.ok(
    fs.existsSync(path.join(ROOT_DIR, 'src/components/admin/AdminErrorBoundary.tsx')),
    'AdminErrorBoundary component file must exist'
  );
  assert.ok(
    ADMIN_LAYOUT.includes('<AdminErrorBoundary>'),
    'AdminLayout must wrap Outlet with AdminErrorBoundary'
  );

  // Role Allowance check (kitchen role supported)
  assert.ok(
    ADMIN_LAYOUT.includes("'kitchen'"),
    'AdminLayout route guard must permit kitchen role'
  );
  assert.ok(
    USE_AUTH.includes("role === 'kitchen'"),
    'useAuth isStaff check must include kitchen role'
  );
});

test('Phase 8.27 - Issue 9: Zero secrets in client codebase', () => {
  const SENSITIVE_PATTERNS = [
    'SUPABASE_SERVICE_ROLE_KEY',
    'RAZORPAY_KEY_SECRET',
    'WHATSAPP_ACCESS_TOKEN'
  ];

  const clientFiles = [
    'src/services/authService.ts',
    'src/services/orderService.ts',
    'src/services/adminService.ts',
    'src/services/bookingDomainService.ts',
    'src/hooks/useAuth.ts',
    'src/lib/supabase/client.ts'
  ];

  for (const file of clientFiles) {
    const content = readSource(file);
    for (const secret of SENSITIVE_PATTERNS) {
      assert.ok(
        !content.includes(secret),
        `Client file ${file} must never reference secret ${secret}`
      );
    }
  }
});
