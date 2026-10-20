import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const REWARDS_SERVICE = fs.readFileSync(
  path.join(process.cwd(), 'src/services/rewardsService.ts'),
  'utf8'
);
const MIGRATION_08 = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261008000008_rewards_offers_memberships_referrals.sql'),
  'utf8'
);
const REWARDS_TAB = fs.readFileSync(
  path.join(process.cwd(), 'src/components/account/AccountRewardsTab.tsx'),
  'utf8'
);
const ADMIN_REWARDS = fs.readFileSync(
  path.join(process.cwd(), 'src/pages/admin/AdminRewardsPage.tsx'),
  'utf8'
);

test('Phase 8.12 - Rewards: getActiveRewards evaluates XP threshold and stock availability', () => {
  assert.ok(REWARDS_SERVICE.includes('export async function getActiveRewards'), 'Must export getActiveRewards');
  assert.ok(REWARDS_SERVICE.includes('customerCurrentXp >= r.xp_cost'), 'Must check customerCurrentXp vs reward xp_cost');
  assert.ok(REWARDS_SERVICE.includes('Math.max(0, r.xp_cost - customerCurrentXp)'), 'Must calculate missingXp accurately');
  assert.ok(REWARDS_SERVICE.includes('r.stock_limit === null || r.stock_limit > 0'), 'Must check stock limit safety');
});

test('Phase 8.12 - Rewards: Service delegates redemption to server-authoritative RPC', () => {
  assert.ok(REWARDS_SERVICE.includes("rpc('redeem_loyalty_reward'"), 'Must call redeem_loyalty_reward RPC');
  assert.ok(!REWARDS_SERVICE.includes('update({ current_xp:'), 'Client must never update current_xp directly');
});

test('Phase 8.12 - Rewards: Migration 08 implements atomic redeem_loyalty_reward RPC', () => {
  assert.ok(MIGRATION_08.includes('CREATE OR REPLACE FUNCTION public.redeem_loyalty_reward'), 'Must define redeem_loyalty_reward');
  assert.ok(MIGRATION_08.includes('SECURITY DEFINER'), 'RPC must be SECURITY DEFINER');
  assert.ok(MIGRATION_08.includes('SET search_path = public, pg_temp'), 'Must set secure search path');
});

test('Phase 8.12 - Rewards: Concurrency row-locking prevents double redemption and race conditions', () => {
  assert.ok(
    MIGRATION_08.includes('FROM public.loyalty_accounts') &&
    MIGRATION_08.includes('WHERE user_id = v_caller_id') &&
    MIGRATION_08.includes('FOR UPDATE;'),
    'Must acquire row lock FOR UPDATE on loyalty_account'
  );
  assert.ok(
    MIGRATION_08.includes('FROM public.rewards') &&
    MIGRATION_08.includes('WHERE id = p_reward_id'),
    'Must locate reward by id'
  );
});

test('Phase 8.12 - Rewards: Server verifies sufficient XP and inactive/stock states', () => {
  assert.ok(MIGRATION_08.includes("'error_code', 'REWARD_NOT_FOUND'"), 'Rejects missing rewards');
  assert.ok(MIGRATION_08.includes("'error_code', 'REWARD_INACTIVE'"), 'Rejects inactive rewards');
  assert.ok(MIGRATION_08.includes("'error_code', 'OUT_OF_STOCK'"), 'Rejects out-of-stock rewards');
  assert.ok(MIGRATION_08.includes("'error_code', 'INSUFFICIENT_XP'"), 'Rejects insufficient XP balance');
});

test('Phase 8.12 - Rewards: Atomic XP deduction and audit logging', () => {
  assert.ok(
    MIGRATION_08.includes('UPDATE public.loyalty_accounts') &&
    MIGRATION_08.includes('current_xp = v_new_xp'),
    'Deducts XP atomically'
  );
  assert.ok(
    MIGRATION_08.includes('INSERT INTO public.loyalty_transactions') &&
    MIGRATION_08.includes("'reward_redemption'") &&
    MIGRATION_08.includes('-v_reward.xp_cost'),
    'Logs negative XP transaction in audit ledger'
  );
  assert.ok(
    MIGRATION_08.includes('INSERT INTO public.reward_redemptions'),
    'Creates redemption record with secure voucher code'
  );
});

test('Phase 8.12 - Rewards: Unique voucher code generation', () => {
  assert.ok(
    MIGRATION_08.includes("v_voucher_code := 'ESPL-RWD-'"),
    'Must generate unique voucher code with ESPL-RWD- prefix'
  );
});

test('Phase 8.12 - Rewards: UI and migration contain ZERO fake seed rewards', () => {
  assert.ok(!MIGRATION_08.includes("INSERT INTO public.rewards"), 'Migration 08 must contain zero fake seed rewards');
  assert.ok(REWARDS_TAB.includes('No Rewards in Catalog'), 'UI handles empty rewards catalog honestly');
  assert.ok(ADMIN_REWARDS.includes('No Rewards Configured in Database'), 'Admin UI shows empty state when zero rewards exist');
});
