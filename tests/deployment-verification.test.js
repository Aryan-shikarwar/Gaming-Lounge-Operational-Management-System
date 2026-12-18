import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

function getSafeEnv() {
  if (!fs.existsSync('.env')) return null;
  const content = fs.readFileSync('.env', 'utf-8');
  const env = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) env[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
  }
  return {
    url: env.VITE_SUPABASE_URL,
    key: env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY
  };
}

const creds = getSafeEnv();
const supabase = creds ? createClient(creds.url, creds.key) : null;
const liveSkip = !supabase ? 'Live Supabase credentials not configured in .env' : false;

test('Live: Migration 08 columns active on public.rewards', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');
  const { data, error } = await supabase
    .from('rewards')
    .select('id, slug, featured, display_order, terms, updated_at')
    .limit(1);
  assert.ifError(error);
  assert.ok(Array.isArray(data));
});

test('Live: Migration 08 columns active on public.offers', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');
  const { data, error } = await supabase
    .from('offers')
    .select('id, slug, image_url, terms, featured, display_order, updated_at')
    .limit(1);
  assert.ifError(error);
  assert.ok(Array.isArray(data));
});

test('Live: Migration 08 columns active on public.memberships and user_memberships', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');
  const { error: memErr } = await supabase
    .from('memberships')
    .select('id, slug, benefits_config, display_order, updated_at')
    .limit(1);
  assert.ifError(memErr);

  const { error: umErr } = await supabase
    .from('user_memberships')
    .select('id, status, source, updated_at')
    .limit(1);
  assert.ifError(umErr);
});

test('Live: redeem_loyalty_reward RPC is LIVE and enforces authentication guard', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');
  const { data, error } = await supabase.rpc('redeem_loyalty_reward', {
    p_reward_id: '00000000-0000-0000-0000-000000000000'
  });
  assert.ifError(error);
  assert.strictEqual(data?.success, false);
  assert.strictEqual(data?.error_code, 'UNAUTHORIZED');
});

test('Live: Referral RPCs are LIVE and enforce authentication guard', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');
  const { data: codeData, error: codeErr } = await supabase.rpc('get_or_create_customer_referral_code');
  assert.ifError(codeErr);
  assert.strictEqual(codeData?.success, false);
  assert.strictEqual(codeData?.error_code, 'UNAUTHORIZED');

  const { data: claimData, error: claimErr } = await supabase.rpc('claim_referral_code', {
    p_referral_code: 'ESPL-TEST'
  });
  assert.ifError(claimErr);
  assert.strictEqual(claimData?.success, false);
  assert.strictEqual(claimData?.error_code, 'UNAUTHORIZED');
});

test('Live: RLS blocks direct client mutations on sensitive tables', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');

  // Direct insert on reward_redemptions blocked
  const { error: rwdInsErr } = await supabase.from('reward_redemptions').insert({
    reward_id: '00000000-0000-0000-0000-000000000000',
    user_id: '00000000-0000-0000-0000-000000000000',
    voucher_code: 'PROBE-CODE',
    status: 'active'
  });
  assert.ok(rwdInsErr, 'Direct client insert on reward_redemptions must be blocked');

  // Direct insert on user_memberships blocked
  const { error: memInsErr } = await supabase.from('user_memberships').insert({
    membership_id: '00000000-0000-0000-0000-000000000000',
    user_id: '00000000-0000-0000-0000-000000000000',
    start_date: new Date().toISOString(),
    end_date: new Date().toISOString()
  });
  assert.ok(memInsErr, 'Direct client insert on user_memberships must be blocked');

  // Direct insert on referrals blocked
  const { error: refInsErr } = await supabase.from('referrals').insert({
    referrer_id: '00000000-0000-0000-0000-000000000000',
    referee_id: '00000000-0000-0000-0000-000000000000',
    referral_code: 'PROBE-REF'
  });
  assert.ok(refInsErr, 'Direct client insert on referrals must be blocked');
});

test('Live: Zero fake business data across all production tables', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');

  const zeroTables = [
    'games',
    'rewards',
    'reward_redemptions',
    'offers',
    'memberships',
    'user_memberships',
    'referrals',
    'loyalty_accounts',
    'loyalty_transactions',
    'profiles',
    'bookings',
    'booking_tickets',
    'payments',
    'payment_events',
    'check_ins',
    'stations'
  ];

  for (const t of zeroTables) {
    const { count, error } = await supabase.from(t).select('*', { count: 'exact', head: true });
    assert.ifError(error);
    if (t === 'profiles') {
      // Real developer/customer account permitted, zero fake seeded profiles
      assert.ok(count <= 5, `Table ${t} must not contain mass fake rows`);
    } else {
      assert.strictEqual(count, 0, `Table ${t} must contain zero fake rows`);
    }
  }
});
