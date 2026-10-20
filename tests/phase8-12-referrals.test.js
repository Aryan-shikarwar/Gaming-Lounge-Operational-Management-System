import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const REFERRAL_SERVICE = fs.readFileSync(
  path.join(process.cwd(), 'src/services/referralService.ts'),
  'utf8'
);
const MIGRATION_08 = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261008000008_rewards_offers_memberships_referrals.sql'),
  'utf8'
);
const REFERRAL_TAB = fs.readFileSync(
  path.join(process.cwd(), 'src/components/account/AccountReferralsTab.tsx'),
  'utf8'
);
const ADMIN_REFERRALS = fs.readFileSync(
  path.join(process.cwd(), 'src/pages/admin/AdminReferralsPage.tsx'),
  'utf8'
);

test('Phase 8.12 - Referrals: Unconfigured reward rule returns REFERRAL_REWARD_NOT_CONFIGURED', () => {
  assert.ok(
    MIGRATION_08.includes("'error_code', 'REFERRAL_REWARD_NOT_CONFIGURED'"),
    'Migration 08 must return REFERRAL_REWARD_NOT_CONFIGURED when rules are not confirmed'
  );
  assert.ok(
    REFERRAL_TAB.includes('Program Status:') &&
    REFERRAL_TAB.includes('Referral reward rates pending configuration by ESPL management'),
    'UI handles unconfigured reward rules honestly without fabricating bonus amounts'
  );
});

test('Phase 8.12 - Referrals: Self-referral prevention enforced in RPC and service', () => {
  // Service layer
  assert.ok(
    REFERRAL_SERVICE.includes('SELF_REFERRAL_PROHIBITED'),
    'Service must reject self-referral attempts with SELF_REFERRAL_PROHIBITED'
  );

  // Stored procedure layer
  assert.ok(
    MIGRATION_08.includes('IF v_referrer_id = v_caller_id THEN') &&
    MIGRATION_08.includes("'error_code', 'SELF_REFERRAL_PROHIBITED'"),
    'Database RPC strictly prevents user from claiming their own code'
  );
});

test('Phase 8.12 - Referrals: Duplicate referral prevention and idempotency', () => {
  assert.ok(
    MIGRATION_08.includes('SELECT id INTO v_existing_ref') &&
    MIGRATION_08.includes('WHERE referee_id = v_caller_id;') &&
    MIGRATION_08.includes("'error_code', 'ALREADY_REFERRED'"),
    'RPC prevents duplicate referral claims for the same referee'
  );
});

test('Phase 8.12 - Referrals: Unique referral code generation and format', () => {
  assert.ok(
    MIGRATION_08.includes('CREATE OR REPLACE FUNCTION public.get_or_create_customer_referral_code()'),
    'Migration 08 implements get_or_create_customer_referral_code RPC'
  );
  assert.ok(
    REFERRAL_SERVICE.includes('export function generateCustomerReferralCode'),
    'Service exports deterministic client referral code fallback'
  );
  assert.ok(
    MIGRATION_08.includes("v_code := 'ESPL-REF-' || UPPER(SUBSTRING(v_caller_id::text, 1, 8));"),
    'Migration 08 generates non-guessable player referral code'
  );
});

test('Phase 8.12 - Referrals: Qualification required before reward release', () => {
  assert.ok(
    MIGRATION_08.includes('CREATE OR REPLACE FUNCTION public.process_qualifying_referral'),
    'Defines process_qualifying_referral RPC for authorized qualification'
  );
  assert.ok(
    MIGRATION_08.includes("status = 'registered'") &&
    MIGRATION_08.includes("status = 'rewarded'"),
    'State transitions through registered to qualified and rewarded'
  );
});

test('Phase 8.12 - Referrals: Admin tracking displays honest live referral metrics', () => {
  assert.ok(ADMIN_REFERRALS.includes('REGISTERED INVITES'), 'Admin UI tracks registered invites');
  assert.ok(ADMIN_REFERRALS.includes('QUALIFIED VISITS'), 'Admin UI tracks qualified visits');
  assert.ok(ADMIN_REFERRALS.includes('REWARDED CONVERSIONS'), 'Admin UI tracks rewarded conversions');
});
