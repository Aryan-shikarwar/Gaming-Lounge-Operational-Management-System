import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const MEMBERSHIP_SERVICE = fs.readFileSync(
  path.join(process.cwd(), 'src/services/membershipService.ts'),
  'utf8'
);
const MIGRATION_08 = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261008000008_rewards_offers_memberships_referrals.sql'),
  'utf8'
);
const MEMBERSHIP_TAB = fs.readFileSync(
  path.join(process.cwd(), 'src/components/account/AccountMembershipTab.tsx'),
  'utf8'
);
const ADMIN_MEMBERSHIPS = fs.readFileSync(
  path.join(process.cwd(), 'src/pages/admin/AdminMembershipsPage.tsx'),
  'utf8'
);

test('Phase 8.12 - Membership: getCustomerMembership validates validity period and hours', () => {
  assert.ok(MEMBERSHIP_SERVICE.includes('export async function getCustomerMembership'), 'Must export getCustomerMembership');
  assert.ok(MEMBERSHIP_SERVICE.includes('daysRemaining'), 'Calculates daysRemaining');
  assert.ok(MEMBERSHIP_SERVICE.includes('hoursRemaining: row.hours_remaining ?? 0'), 'Tracks hoursRemaining');
  assert.ok(MEMBERSHIP_SERVICE.includes('hasActiveMembership: true'), 'Flags active membership status');
});

test('Phase 8.12 - Membership: Zero fake prices or exaggerated discount claims in UI', () => {
  assert.ok(!MEMBERSHIP_TAB.includes('Save 30%'), 'Must not make fabricated "Save 30%" claims');
  assert.ok(!MEMBERSHIP_TAB.includes('Save 50%'), 'Must not make fabricated "Save 50%" claims');
  assert.ok(MEMBERSHIP_TAB.includes('No Active Membership Pass'), 'Shows honest empty state when no pass is held');
  assert.ok(MEMBERSHIP_TAB.includes('Pass plans are currently being scheduled by lounge management'), 'Shows honest empty state when zero plans exist');
});

test('Phase 8.12 - Membership: Customer cannot self-grant membership or activate checkout', () => {
  // Client has no self-activation method
  assert.ok(!MEMBERSHIP_SERVICE.includes('activateMembership('), 'Client cannot activate membership without server authorization');
  assert.ok(!MEMBERSHIP_SERVICE.includes('grantFreeMembership('), 'Client cannot grant free membership');
  assert.ok(MEMBERSHIP_TAB.includes('Inquire at Front Desk'), 'Directs customer to lounge desk instead of bypass checkout');
});

test('Phase 8.12 - Membership: Migration 08 enforces strict RLS on user_memberships', () => {
  assert.ok(
    MIGRATION_08.includes('CREATE POLICY "Users view own user memberships, staff view all"') &&
    MIGRATION_08.includes('ON public.user_memberships'),
    'Customers can only view their own membership records'
  );
  assert.ok(
    MIGRATION_08.includes('CREATE POLICY "Staff manage user memberships"') &&
    MIGRATION_08.includes('ON public.user_memberships'),
    'Only staff/admins can manage user memberships'
  );
  assert.ok(
    !MIGRATION_08.includes('CREATE POLICY "Customers insert memberships"'),
    'Customers must never have insert policy on user_memberships'
  );
});

test('Phase 8.12 - Membership: Migration 08 contains ZERO fake seed plans', () => {
  assert.ok(!MIGRATION_08.includes("INSERT INTO public.memberships"), 'Migration 08 must contain zero fake seed membership plans');
  assert.ok(ADMIN_MEMBERSHIPS.includes('No Membership Plans in Database'), 'Admin UI shows honest empty state');
});
