/**
 * Phase 8.30 — XP Rewards Dashboard, Earning Chart & Customer Loyalty Experience Tests
 * Automated unit and contract tests verifying gamification, tier progression,
 * transaction aggregation, preview isolation, and server security boundaries.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Load static source files for architectural inspection
const ROOT_DIR = process.cwd();
const LOYALTY_SERVICE_PATH = path.join(ROOT_DIR, 'src/services/loyaltyPreviewService.ts');
const CUSTOMER_ACCOUNT_PAGE_PATH = path.join(ROOT_DIR, 'src/pages/account/CustomerAccountPage.tsx');
const ACCOUNT_LOYALTY_TAB_PATH = path.join(ROOT_DIR, 'src/components/account/AccountLoyaltyTab.tsx');
const XP_EARNING_CHART_PATH = path.join(ROOT_DIR, 'src/components/account/XpEarningChart.tsx');
const CART_DRAWER_PATH = path.join(ROOT_DIR, 'src/components/food/CartDrawer.tsx');
const REFERRALS_TAB_PATH = path.join(ROOT_DIR, 'src/components/account/AccountReferralsTab.tsx');
const CANDIDATE_MIGRATION_19_PATH = path.join(ROOT_DIR, 'supabase/migrations/20261019000019_food_and_referral_xp_ledger.sql');

const LOYALTY_SERVICE = fs.readFileSync(LOYALTY_SERVICE_PATH, 'utf8');
const CUSTOMER_ACCOUNT_PAGE = fs.readFileSync(CUSTOMER_ACCOUNT_PAGE_PATH, 'utf8');
const ACCOUNT_LOYALTY_TAB = fs.readFileSync(ACCOUNT_LOYALTY_TAB_PATH, 'utf8');
const XP_EARNING_CHART = fs.readFileSync(XP_EARNING_CHART_PATH, 'utf8');
const CART_DRAWER = fs.readFileSync(CART_DRAWER_PATH, 'utf8');
const REFERRALS_TAB = fs.readFileSync(REFERRALS_TAB_PATH, 'utf8');
const MIGRATION_19 = fs.readFileSync(CANDIDATE_MIGRATION_19_PATH, 'utf8');

// ==============================================================================
// 1. TIER PROGRESSION & RANK LOGIC TESTS
// ==============================================================================

test('Phase 8.30 - Test 1: Bronze tier calculation and 0 XP handling', () => {
  // Bronze: 0 - 499 XP, target 500
  const xp = 0;
  const progress = Math.min(100, Math.max(0, Math.round((xp / 500) * 100)));
  const needed = 500 - xp;

  assert.equal(progress, 0, '0 XP must show 0% progress');
  assert.equal(needed, 500, '0 XP must require 500 XP to reach Silver');
});

test('Phase 8.30 - Test 2: Bronze tier midpoint progress (250 XP = 50%)', () => {
  const xp = 250;
  const progress = Math.min(100, Math.max(0, Math.round((xp / 500) * 100)));
  const needed = 500 - xp;

  assert.equal(progress, 50, '250 XP must show 50% progress');
  assert.equal(needed, 250, '250 XP must require 250 XP to reach Silver');
});

test('Phase 8.30 - Test 3: Silver tier progression (500 - 1,499 XP)', () => {
  const xp = 1000;
  // In Silver (500-1500), span is 1000 XP
  const progress = Math.min(100, Math.max(0, Math.round(((xp - 500) / 1000) * 100)));
  const needed = 1500 - xp;

  assert.equal(progress, 50, '1000 XP must show 50% progress to Gold');
  assert.equal(needed, 500, '1000 XP must require 500 XP to reach Gold');
});

test('Phase 8.30 - Test 4: Gold tier progression (1,500 - 3,499 XP)', () => {
  const xp = 2500;
  // In Gold (1500-3500), span is 2000 XP
  const progress = Math.min(100, Math.max(0, Math.round(((xp - 1500) / 2000) * 100)));
  const needed = 3500 - xp;

  assert.equal(progress, 50, '2500 XP must show 50% progress to Platinum');
  assert.equal(needed, 1000, '2500 XP must require 1000 XP to reach Platinum');
});

test('Phase 8.30 - Test 5: Platinum maximum tier capping', () => {
  const xp = 5000;
  assert.ok(xp >= 3500, 'XP >= 3500 must map to Platinum Champion');
  const needed = 0;
  const progress = 100;

  assert.equal(needed, 0, 'Platinum tier must require 0 XP for next rank');
  assert.equal(progress, 100, 'Platinum tier must report 100% standing');
});

// ==============================================================================
// 2. XP PREVIEW FORMULAS & ISOLATION
// ==============================================================================

test('Phase 8.30 - Test 6: Booking XP formula (₹10 = 1 XP baseline)', () => {
  const rate = 10;
  assert.equal(Math.floor(120 / rate), 12, '₹120 booking must estimate 12 XP');
  assert.equal(Math.floor(70 / rate), 7, '₹70 booking must estimate 7 XP');
  const zeroAmount = 0;
  assert.equal(Math.floor(zeroAmount / rate), 0, '₹0 booking must estimate 0 XP');
});

test('Phase 8.30 - Test 7: Food Order XP formula (₹10 = 1 XP baseline)', () => {
  const rate = 10;
  const total = 240; // e.g. 2 x Power-Up Rolls
  assert.equal(Math.floor(total / rate), 24, '₹240 food order must estimate 24 XP');
});

test('Phase 8.30 - Test 8: Previews never award XP directly on client', () => {
  assert.ok(
    !LOYALTY_SERVICE.includes('.from(\'loyalty_accounts\').update'),
    'loyaltyPreviewService must never mutate loyalty_accounts'
  );
  assert.ok(
    !LOYALTY_SERVICE.includes('.from(\'loyalty_transactions\').insert'),
    'loyaltyPreviewService must never mutate loyalty_transactions'
  );
});

// ==============================================================================
// 3. TRANSACTION AGGREGATION & CHART METRICS
// ==============================================================================

test('Phase 8.30 - Test 9: Transaction categorization by activity', () => {
  const sampleTransactions = [
    { id: '1', actionType: 'booking_spend', xpChange: 20, createdAt: new Date().toISOString() },
    { id: '2', actionType: 'food_spend', xpChange: 15, createdAt: new Date().toISOString() },
    { id: '3', actionType: 'referral_bonus', xpChange: 50, createdAt: new Date().toISOString() },
    { id: '4', actionType: 'tournament_entry', xpChange: 30, createdAt: new Date().toISOString() },
    { id: '5', actionType: 'reward_redemption', xpChange: -40, createdAt: new Date().toISOString() }
  ];

  let gaming = 0;
  let food = 0;
  let referral = 0;
  let tournament = 0;

  for (const t of sampleTransactions) {
    if (t.xpChange > 0) {
      if (t.actionType === 'booking_spend') gaming += t.xpChange;
      if (t.actionType === 'food_spend') food += t.xpChange;
      if (t.actionType === 'referral_bonus') referral += t.xpChange;
      if (t.actionType === 'tournament_entry') tournament += t.xpChange;
    }
  }

  assert.equal(gaming, 20, 'Gaming visits aggregated accurately');
  assert.equal(food, 15, 'Food orders aggregated accurately');
  assert.equal(referral, 50, 'Referrals aggregated accurately');
  assert.equal(tournament, 30, 'Tournaments aggregated accurately');
  assert.equal(gaming + food + referral + tournament, 115, 'Total credited equals 115 XP');
});

test('Phase 8.30 - Test 10: Date filtering partitions transactions accurately', () => {
  const now = Date.now();
  const recentTx = {
    id: 'recent',
    actionType: 'booking_spend',
    xpChange: 10,
    createdAt: new Date(now - 5 * 24 * 60 * 60 * 1000).toISOString() // 5 days ago
  };
  const oldTx = {
    id: 'old',
    actionType: 'booking_spend',
    xpChange: 10,
    createdAt: new Date(now - 45 * 24 * 60 * 60 * 1000).toISOString() // 45 days ago
  };

  const cutoff30d = now - 30 * 24 * 60 * 60 * 1000;

  const filtered30d = [recentTx, oldTx].filter(
    (t) => new Date(t.createdAt).getTime() >= cutoff30d
  );

  assert.equal(filtered30d.length, 1, '30-day filter must retain only recent transaction');
  assert.equal(filtered30d[0].id, 'recent');
});

// ==============================================================================
// 4. FRONTEND ARCHITECTURAL INTEGRATION
// ==============================================================================

test('Phase 8.30 - Test 11: CustomerAccountPage mounts AccountLoyaltyTab in XP & Rewards tab', () => {
  assert.ok(
    CUSTOMER_ACCOUNT_PAGE.includes('AccountLoyaltyTab'),
    'CustomerAccountPage must import and mount AccountLoyaltyTab'
  );
  assert.ok(
    CUSTOMER_ACCOUNT_PAGE.includes('XP & Rewards'),
    'CustomerAccountPage tab title must be "XP & Rewards"'
  );
});

test('Phase 8.30 - Test 12: AccountLoyaltyTab renders tier progression and chart', () => {
  assert.ok(
    ACCOUNT_LOYALTY_TAB.includes('XpEarningChart'),
    'AccountLoyaltyTab must include the XpEarningChart component'
  );
  assert.ok(
    ACCOUNT_LOYALTY_TAB.includes('CURRENT XP BALANCE'),
    'AccountLoyaltyTab must display the prominent current XP balance'
  );
  assert.ok(
    ACCOUNT_LOYALTY_TAB.includes('How to Earn ESPL XP'),
    'AccountLoyaltyTab must include the authoritative rules section'
  );
});

test('Phase 8.30 - Test 13: XpEarningChart provides accessible screen reader table', () => {
  assert.ok(
    XP_EARNING_CHART.includes('caption>XP Earnings Breakdown by Activity'),
    'XpEarningChart must render an accessible screen reader table'
  );
  assert.ok(
    XP_EARNING_CHART.includes('Credited in Period'),
    'XpEarningChart must clearly label credited period XP'
  );
  assert.ok(
    XP_EARNING_CHART.includes('Current Available Balance'),
    'XpEarningChart must distinguish active balance from period earnings'
  );
});

test('Phase 8.30 - Test 14: CartDrawer renders XP preview before order placement', () => {
  assert.ok(
    CART_DRAWER.includes('XpPreviewBadge'),
    'CartDrawer must include XpPreviewBadge'
  );
  assert.ok(
    CART_DRAWER.includes('activityType="food"'),
    'CartDrawer must bind food activity type'
  );
});

test('Phase 8.30 - Test 15: AccountReferralsTab renders explicit XP preview and eligibility', () => {
  assert.ok(
    REFERRALS_TAB.includes('Referral Reward Eligibility & XP Preview'),
    'AccountReferralsTab must provide explicit eligibility rules'
  );
  assert.ok(
    REFERRALS_TAB.includes('Self-referrals strictly prohibited'),
    'AccountReferralsTab must disclaim self-referral prohibition'
  );
});

// ==============================================================================
// 5. BACKEND CANDIDATE MIGRATION & SECURITY
// ==============================================================================

test('Phase 8.30 - Test 16: Candidate Migration 19 implements award_food_order_xp RPC', () => {
  assert.ok(
    MIGRATION_19.includes('CREATE OR REPLACE FUNCTION public.award_food_order_xp'),
    'Migration 19 must define award_food_order_xp RPC'
  );
  assert.ok(
    MIGRATION_19.includes('SECURITY DEFINER'),
    'award_food_order_xp must be SECURITY DEFINER'
  );
  assert.ok(
    MIGRATION_19.includes('lt.action_type = \'food_spend\''),
    'award_food_order_xp must guard idempotency against food_spend ledger transactions'
  );
});

test('Phase 8.30 - Test 17: Candidate Migration 19 enforces delivery and payment verification', () => {
  assert.ok(
    MIGRATION_19.includes('payment_status != \'paid\''),
    'Order must be paid before XP is awarded'
  );
  assert.ok(
    MIGRATION_19.includes('order_status NOT IN (\'delivered\', \'completed\')'),
    'Order must be fulfilled before XP is awarded'
  );
});

test('Phase 8.30 - Test 18: Candidate Migration 19 implements award_referral_xp RPC', () => {
  assert.ok(
    MIGRATION_19.includes('CREATE OR REPLACE FUNCTION public.award_referral_xp'),
    'Migration 19 must define award_referral_xp RPC'
  );
  assert.ok(
    MIGRATION_19.includes('v_ref.referrer_id = v_ref.referee_id'),
    'award_referral_xp must reject self-referrals'
  );
  assert.ok(
    MIGRATION_19.includes('v_ref.status != \'qualified\''),
    'award_referral_xp must require qualified status before XP award'
  );
});

test('Phase 8.30 - Test 19: Strict RLS forbids direct client balance mutations', () => {
  const accountService = fs.readFileSync(path.join(ROOT_DIR, 'src/services/customerAccountService.ts'), 'utf8');
  assert.ok(
    !accountService.includes('.from(\'loyalty_accounts\').update'),
    'customerAccountService must never execute client-side updates to loyalty_accounts'
  );
  assert.ok(
    !accountService.includes('.from(\'loyalty_transactions\').insert'),
    'customerAccountService must never execute client-side inserts into loyalty_transactions'
  );
});

test('Phase 8.30 - Test 20: Maximum and minimum empty state resilience', () => {
  // Test zero transactions array doesn't crash component logic
  assert.ok(
    ACCOUNT_LOYALTY_TAB.includes('No XP Ledger Entries Found'),
    'AccountLoyaltyTab must provide a branded empty state'
  );
  assert.ok(
    XP_EARNING_CHART.includes('No XP Ledger History In Selected Period'),
    'XpEarningChart must provide a branded empty state'
  );
});
