/**
 * Phase 8.13B — Live Migration 09 Post-Deployment Verification Tests
 * Verifies live database columns, tables, RPCs, RLS policies, and zero fake business data
 * on the Supabase Mumbai production project.
 */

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
    if (eqIdx !== -1) {
      const k = trimmed.slice(0, eqIdx).trim();
      const v = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      env[k] = v;
    }
  }
  return {
    url: env.VITE_SUPABASE_URL,
    key: env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY
  };
}

const creds = getSafeEnv();
const supabase = creds ? createClient(creds.url, creds.key) : null;
const liveSkip = !supabase ? 'Live Supabase credentials not configured in .env' : false;

test('Live: Migration 09 columns active on public.tournaments', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');
  const { data, error } = await supabase
    .from('tournaments')
    .select('id, title, slug, game_id, cover_image_url, tournament_type, format, participation_mode, team_size, registration_open_at, registration_close_at, prize_description, featured, display_order, created_by, updated_at')
    .limit(1);
  assert.ifError(error);
  assert.ok(Array.isArray(data));
});

test('Live: Migration 09 columns active on public.tournament_registrations', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');
  const { data, error } = await supabase
    .from('tournament_registrations')
    .select('id, tournament_id, user_id, team_id, status, registered_at, cancelled_at, notes, updated_at')
    .limit(1);
  assert.ifError(error);
  assert.ok(Array.isArray(data));
});

test('Live: tournament_teams and tournament_team_members tables are active', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');
  const { error: teamsErr } = await supabase
    .from('tournament_teams')
    .select('id, tournament_id, captain_id, name, tag, status, created_at, updated_at')
    .limit(1);
  assert.ifError(teamsErr);

  const { error: membersErr } = await supabase
    .from('tournament_team_members')
    .select('id, team_id, user_id, role, joined_at')
    .limit(1);
  assert.ifError(membersErr);
});

test('Live: tournament_matches and tournament_standings tables are active', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');
  const { error: matchErr } = await supabase
    .from('tournament_matches')
    .select('id, tournament_id, round, match_number, bracket_position, status, score1, score2, next_match_id')
    .limit(1);
  assert.ifError(matchErr);

  const { error: standingsErr } = await supabase
    .from('tournament_standings')
    .select('id, tournament_id, rank, matches_played, wins, losses, draws, points, score_differential')
    .limit(1);
  assert.ifError(standingsErr);
});

test('Live: Stored procedures enforce authentication and role guards', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');

  // register_for_tournament requires authenticated user
  const { data: regData, error: regErr } = await supabase.rpc('register_for_tournament', {
    p_tournament_id: '00000000-0000-0000-0000-000000000000'
  });
  assert.ifError(regErr);
  assert.strictEqual(regData?.success, false);
  assert.strictEqual(regData?.error_code, 'UNAUTHORIZED');

  // submit_match_result requires staff or admin role
  const { data: scoreData, error: scoreErr } = await supabase.rpc('submit_match_result', {
    p_match_id: '00000000-0000-0000-0000-000000000000',
    p_score1: 2,
    p_score2: 1
  });
  assert.ifError(scoreErr);
  assert.strictEqual(scoreData?.success, false);
  assert.strictEqual(scoreData?.error_code, 'FORBIDDEN');

  // generate_single_elimination_bracket requires staff or admin role
  const { data: bracketData, error: bracketErr } = await supabase.rpc('generate_single_elimination_bracket', {
    p_tournament_id: '00000000-0000-0000-0000-000000000000'
  });
  assert.ifError(bracketErr);
  assert.strictEqual(bracketData?.success, false);
  assert.strictEqual(bracketData?.error_code, 'FORBIDDEN');
});

test('Live: RLS blocks direct anonymous mutations on all tournament tables', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');

  const { error: tErr } = await supabase.from('tournaments').insert({
    title: '__TEST__',
    game_title: 'TEST',
    start_time: new Date().toISOString()
  });
  assert.ok(tErr, 'Direct client insert on tournaments must be blocked');

  const { error: mErr } = await supabase.from('tournament_matches').insert({
    tournament_id: '00000000-0000-0000-0000-000000000000',
    round: 1,
    match_number: 1
  });
  assert.ok(mErr, 'Direct client insert on tournament_matches must be blocked');

  const { error: sErr } = await supabase.from('tournament_standings').insert({
    tournament_id: '00000000-0000-0000-0000-000000000000',
    rank: 1,
    points: 100
  });
  assert.ok(sErr, 'Direct client insert on tournament_standings must be blocked');
});

test('Live: Zero fake tournament or business data across production tables', { skip: liveSkip }, async () => {
  assert.ok(supabase, 'Supabase client must be configured');

  const zeroTables = [
    'tournaments',
    'tournament_registrations',
    'tournament_teams',
    'tournament_team_members',
    'tournament_matches',
    'tournament_standings',
    'games',
    'rewards',
    'reward_redemptions',
    'offers',
    'memberships',
    'referrals',
    'bookings',
    'stations'
  ];

  for (const t of zeroTables) {
    const { count, error } = await supabase.from(t).select('*', { count: 'exact', head: true });
    assert.ifError(error);
    assert.strictEqual(count, 0, `Table ${t} must contain zero fake rows`);
  }
});
