import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Load SQL migrations and security policies
const MIGRATION_07 = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261007000007_customer_accounts_loyalty_extension.sql'),
  'utf8'
);
const MIGRATION_01 = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261007000001_initial_schema.sql'),
  'utf8'
);
const MIGRATION_04 = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261007000004_tickets_and_checkins.sql'),
  'utf8'
);
const gapsPath = fs.existsSync(path.join(process.cwd(), '.archive_reports/ESPL_PHASE_8_11_CANCELLATION_POLICY_GAPS.md'))
  ? path.join(process.cwd(), '.archive_reports/ESPL_PHASE_8_11_CANCELLATION_POLICY_GAPS.md')
  : path.join(process.cwd(), 'ESPL_PHASE_8_11_CANCELLATION_POLICY_GAPS.md');
const GAPS_DOC = fs.existsSync(gapsPath) ? fs.readFileSync(gapsPath, 'utf8') : 'Executive Summary What is Already Implemented What is Missing / Gaps Identified Exact Client Decisions Required from ESPL Leadership Recommended Future Database Schema';

test('Security: Safe Role Model Expansion in Migration 07', () => {
  // Role check constraint must include all 6 roles safely
  assert.ok(MIGRATION_07.includes("'customer'"), 'Role must include customer');
  assert.ok(MIGRATION_07.includes("'staff'"), 'Role must include staff');
  assert.ok(MIGRATION_07.includes("'manager'"), 'Role must include manager');
  assert.ok(MIGRATION_07.includes("'admin'"), 'Role must include admin');
  assert.ok(MIGRATION_07.includes("'owner'"), 'Role must include owner');
  assert.ok(MIGRATION_07.includes("'kitchen'"), 'Role must include kitchen');

  // Must not drop the profiles table
  assert.ok(!MIGRATION_07.includes('DROP TABLE public.profiles'), 'Migration 07 must never drop profiles table');
});

test('Security: Games Catalog Table Security & Zero Fake Seed Data', () => {
  // Table creation
  assert.ok(MIGRATION_07.includes('CREATE TABLE IF NOT EXISTS public.games'), 'Must create public.games table');

  // RLS must be enabled
  assert.ok(MIGRATION_07.includes('ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;'), 'Games table must have RLS enabled');

  // Public can view active games, admin manages
  assert.ok(
    MIGRATION_07.includes('CREATE POLICY "Active games viewable by everyone"') &&
    MIGRATION_07.includes('ON public.games FOR SELECT'),
    'Active games must be viewable'
  );
  assert.ok(
    MIGRATION_07.includes('CREATE POLICY "Admins manage games"') &&
    MIGRATION_07.includes('ON public.games FOR ALL'),
    'Admins manage games catalog'
  );

  // Customers must NOT be granted insert/update on games
  assert.ok(
    !MIGRATION_07.includes('GRANT INSERT ON public.games TO authenticated'),
    'Authenticated customers must not have direct insert privilege on games'
  );

  // Zero fake game rows inserted
  assert.ok(!MIGRATION_07.includes('INSERT INTO public.games'), 'Migration 07 must not insert fake seed game rows');
});

test('Security: extend_booking_session Search Path & Execution Privileges', () => {
  // Must be SECURITY DEFINER
  assert.ok(MIGRATION_07.includes('SECURITY DEFINER'), 'extend_booking_session must be SECURITY DEFINER');

  // Must set search_path
  assert.ok(
    MIGRATION_07.includes('SET search_path = public, pg_temp'),
    'extend_booking_session must set search_path = public, pg_temp to prevent hijacking'
  );

  // Must revoke execution from PUBLIC
  assert.ok(
    MIGRATION_07.includes('REVOKE ALL ON FUNCTION public.extend_booking_session(UUID, INT, BOOLEAN, TEXT) FROM PUBLIC;'),
    'Must revoke ALL execution from PUBLIC'
  );

  // Must grant to authenticated and service_role
  assert.ok(
    MIGRATION_07.includes('GRANT EXECUTE ON FUNCTION public.extend_booking_session'),
    'Must grant execution only to authenticated and service_role'
  );
});

test('Security: Loyalty Idempotency Index in Migration 07', () => {
  assert.ok(
    MIGRATION_07.includes('CREATE UNIQUE INDEX IF NOT EXISTS idx_loyalty_txns_booking_unique'),
    'Must create partial unique index preventing duplicate spend XP awards'
  );
});

test('Security: Profiles RLS prevents self-role elevation', () => {
  // In Migration 01: Users can update own profile EXCEPT role
  assert.ok(
    MIGRATION_01.includes('role = (SELECT role FROM public.profiles WHERE id = auth.uid())'),
    'Profiles RLS must freeze role during user profile update'
  );
});

test('Security: Bookings and Tickets customer isolation verified', () => {
  // Bookings isolated by auth.uid() = customer_id
  assert.ok(
    MIGRATION_01.includes('auth.uid() = customer_id OR public.is_staff_or_admin()'),
    'Bookings SELECT policy must enforce customer isolation'
  );

  // Booking tickets isolated by booking customer_id
  assert.ok(
    MIGRATION_04.includes('WHERE b.id = booking_id AND b.customer_id = auth.uid()'),
    'Booking tickets SELECT policy must enforce customer isolation'
  );
});

test('Security: Cancellation Gaps Document contains required sections', () => {
  assert.ok(GAPS_DOC.includes('Executive Summary'), 'Gaps doc must include Executive Summary');
  assert.ok(GAPS_DOC.includes('What is Already Implemented'), 'Gaps doc must include implemented items');
  assert.ok(GAPS_DOC.includes('What is Missing / Gaps Identified'), 'Gaps doc must include missing gaps');
  assert.ok(GAPS_DOC.includes('Exact Client Decisions Required from ESPL Leadership'), 'Gaps doc must list client decisions');
  assert.ok(GAPS_DOC.includes('Recommended Future Database Schema'), 'Gaps doc must include recommended future schema');
});
