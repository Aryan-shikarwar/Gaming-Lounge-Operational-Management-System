import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATION_08 = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261008000008_rewards_offers_memberships_referrals.sql'),
  'utf8'
);
const ADMIN_LAYOUT = fs.readFileSync(
  path.join(process.cwd(), 'src/layouts/AdminLayout.tsx'),
  'utf8'
);
const REWARDS_SERVICE = fs.readFileSync(
  path.join(process.cwd(), 'src/services/rewardsService.ts'),
  'utf8'
);

test('Phase 8.12 - Security: Remediation of Migration 01 reward_redemptions direct INSERT vulnerability', () => {
  // Migration 08 drops the unsafe direct INSERT policy from Migration 01
  assert.ok(
    MIGRATION_08.includes('DROP POLICY IF EXISTS "Users can create redemptions" ON public.reward_redemptions;'),
    'Must drop unsafe direct insert policy on reward_redemptions'
  );
  // Must revoke direct INSERT from public and authenticated
  assert.ok(
    MIGRATION_08.includes('REVOKE INSERT ON public.reward_redemptions FROM public, authenticated;'),
    'Must revoke direct INSERT privilege on reward_redemptions from client roles'
  );
  // Must also revoke direct INSERT on referrals table
  assert.ok(
    MIGRATION_08.includes('DROP POLICY IF EXISTS "Users create referral entries" ON public.referrals;'),
    'Must drop unsafe direct insert policy on referrals'
  );
  assert.ok(
    MIGRATION_08.includes('REVOKE INSERT ON public.referrals FROM public, authenticated;'),
    'Must revoke direct INSERT privilege on referrals from client roles'
  );
});

test('Phase 8.12 - Security: RPCs enforce SECURITY DEFINER and secure search_path', () => {
  const rpcs = [
    'redeem_loyalty_reward',
    'get_or_create_customer_referral_code',
    'claim_referral_code',
    'process_qualifying_referral',
  ];

  for (const rpc of rpcs) {
    assert.ok(MIGRATION_08.includes(`CREATE OR REPLACE FUNCTION public.${rpc}`), `Must define ${rpc}`);
  }

  // Ensure all SECURITY DEFINER functions have search_path set
  const searchPathOccurrences = (MIGRATION_08.match(/SET search_path = public, pg_temp/g) || []).length;
  assert.ok(searchPathOccurrences >= 4, 'All Phase 8.12 RPCs must set search_path = public, pg_temp');
});

test('Phase 8.12 - Security: Anonymous execution blocked in all sensitive RPCs', () => {
  assert.ok(
    MIGRATION_08.includes('IF v_caller_id IS NULL THEN') &&
    MIGRATION_08.includes("'error_code', 'UNAUTHORIZED'"),
    'Anonymous users must be rejected with UNAUTHORIZED'
  );
});

test('Phase 8.12 - Security: RLS restricts rewards, offers, memberships mutations to admins/owners', () => {
  // Admin policy checks
  assert.ok(
    MIGRATION_08.includes('CREATE POLICY "Admins manage rewards" ON public.rewards') &&
    MIGRATION_08.includes('USING (public.is_admin())'),
    'Only admins/owners can modify rewards'
  );
  assert.ok(
    MIGRATION_08.includes('CREATE POLICY "Admins manage offers" ON public.offers') &&
    MIGRATION_08.includes('USING (public.is_admin())'),
    'Only admins/owners can modify offers'
  );
  assert.ok(
    MIGRATION_08.includes('CREATE POLICY "Admins manage memberships" ON public.memberships') &&
    MIGRATION_08.includes('USING (public.is_admin())'),
    'Only admins/owners can modify membership plans'
  );
});

test('Phase 8.12 - Security: Kitchen and Staff roles isolated from business control navigation', () => {
  // Kitchen role cannot access rewards, offers, memberships or referrals
  assert.ok(
    !ADMIN_LAYOUT.includes("to: '/admin/rewards', label: 'Rewards Store', roles: ['kitchen']"),
    'Kitchen role must not have access to Rewards Store'
  );
  assert.ok(
    !ADMIN_LAYOUT.includes("to: '/admin/offers', label: 'Promotions & Offers', roles: ['kitchen']"),
    'Kitchen role must not have access to Offers'
  );
  assert.ok(
    !ADMIN_LAYOUT.includes("to: '/admin/memberships', label: 'Membership Plans', roles: ['kitchen']"),
    'Kitchen role must not have access to Memberships'
  );
});

test('Phase 8.12 - Security: Client code cannot bypass XP deduction', () => {
  assert.ok(
    !REWARDS_SERVICE.includes('loyalty_accounts.update'),
    'Client cannot directly update loyalty_accounts'
  );
});
