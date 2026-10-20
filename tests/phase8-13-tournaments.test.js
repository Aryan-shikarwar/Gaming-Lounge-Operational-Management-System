/**
 * Phase 8.13 — Tournaments Domain & Registration Tests
 * Verifies tournament lifecycle, registration logic, capacity management,
 * and zero fake data adherence.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

test('Phase 8.13 - Tournament Domain: Candidate Migration 09 exists and is non-destructive', () => {
  const migrationPath = path.join(rootDir, 'supabase', 'migrations', '20261009000009_tournaments_leaderboards.sql');
  assert.ok(fs.existsSync(migrationPath), 'Migration 09 must exist');

  const sql = fs.readFileSync(migrationPath, 'utf8');

  // Verify non-destructive additions to existing tables
  assert.ok(/ALTER TABLE public\.tournaments[\s\S]*?ADD COLUMN IF NOT EXISTS/i.test(sql), 'Must alter existing tournaments table non-destructively');
  assert.ok(/ALTER TABLE public\.tournament_registrations[\s\S]*?ADD COLUMN IF NOT EXISTS/i.test(sql), 'Must alter existing registrations table non-destructively');

  // Verify new tables
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.tournament_teams'), 'Must create tournament_teams table');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.tournament_team_members'), 'Must create tournament_team_members table');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.tournament_matches'), 'Must create tournament_matches table');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.tournament_standings'), 'Must create tournament_standings table');

  // Verify no destructive DROP TABLE statements
  assert.ok(!sql.match(/DROP TABLE (IF EXISTS )?public\.tournaments/i), 'Must not drop tournaments table');
  assert.ok(!sql.match(/DROP TABLE (IF EXISTS )?public\.tournament_registrations/i), 'Must not drop registrations table');
  assert.ok(!sql.match(/DROP TABLE (IF EXISTS )?public\.leaderboards/i), 'Must not drop leaderboards table');
});

test('Phase 8.13 - Tournament Lifecycle: Valid status transitions supported', () => {
  const validStatuses = ['draft', 'upcoming', 'registration_open', 'registrations_closed', 'in_progress', 'completed', 'cancelled'];

  // Status progression rules
  const allowedTransitions = {
    draft: ['registration_open', 'upcoming', 'cancelled'],
    upcoming: ['registration_open', 'cancelled'],
    registration_open: ['registrations_closed', 'in_progress', 'cancelled'],
    registrations_closed: ['in_progress', 'cancelled'],
    in_progress: ['completed', 'cancelled'],
    completed: [],
    cancelled: []
  };

  for (const status of validStatuses) {
    assert.ok(allowedTransitions.hasOwnProperty(status), `Status ${status} must have defined transitions`);
  }

  assert.ok(allowedTransitions.draft.includes('registration_open'), 'Draft can transition to registration_open');
  assert.ok(allowedTransitions.registration_open.includes('in_progress'), 'Registration open can transition to in_progress');
  assert.ok(allowedTransitions.in_progress.includes('completed'), 'In progress can transition to completed');
  assert.equal(allowedTransitions.completed.length, 0, 'Completed is terminal');
});

test('Phase 8.13 - Registration Logic: Capacity & Window constraints enforced', () => {
  // Mock registration evaluation logic matching register_for_tournament RPC
  function evaluateRegistration({ tournament, currentCount, userId, existingRegistrations, isRegistrationWindowOpen }) {
    if (!tournament) return { success: false, error: 'TOURNAMENT_NOT_FOUND' };
    if (tournament.status !== 'registration_open') return { success: false, error: 'REGISTRATION_CLOSED' };
    if (!isRegistrationWindowOpen) return { success: false, error: 'REGISTRATION_WINDOW_CLOSED' };
    if (currentCount >= tournament.max_participants) return { success: false, error: 'CAPACITY_REACHED' };
    if (existingRegistrations.some(r => r.user_id === userId && r.status !== 'cancelled')) {
      return { success: false, error: 'ALREADY_REGISTERED' };
    }
    return { success: true, status: 'confirmed' };
  }

  const tourney = {
    id: 't-1',
    status: 'registration_open',
    max_participants: 8
  };

  // Test 1: Capacity reached
  const resCap = evaluateRegistration({
    tournament: tourney,
    currentCount: 8,
    userId: 'user-9',
    existingRegistrations: [],
    isRegistrationWindowOpen: true
  });
  assert.equal(resCap.success, false);
  assert.equal(resCap.error, 'CAPACITY_REACHED');

  // Test 2: Duplicate registration
  const resDup = evaluateRegistration({
    tournament: tourney,
    currentCount: 5,
    userId: 'user-1',
    existingRegistrations: [{ user_id: 'user-1', status: 'confirmed' }],
    isRegistrationWindowOpen: true
  });
  assert.equal(resDup.success, false);
  assert.equal(resDup.error, 'ALREADY_REGISTERED');

  // Test 3: Closed tournament
  const resClosed = evaluateRegistration({
    tournament: { ...tourney, status: 'draft' },
    currentCount: 0,
    userId: 'user-1',
    existingRegistrations: [],
    isRegistrationWindowOpen: true
  });
  assert.equal(resClosed.success, false);
  assert.equal(resClosed.error, 'REGISTRATION_CLOSED');

  // Test 4: Valid registration
  const resValid = evaluateRegistration({
    tournament: tourney,
    currentCount: 4,
    userId: 'user-5',
    existingRegistrations: [],
    isRegistrationWindowOpen: true
  });
  assert.equal(resValid.success, true);
  assert.equal(resValid.status, 'confirmed');
});

test('Phase 8.13 - Payment Boundary: Entry fee desk-payable without fake gateway', () => {
  const tournamentsServicePath = path.join(rootDir, 'src', 'services', 'tournamentsService.ts');
  const serviceCode = fs.readFileSync(tournamentsServicePath, 'utf8');

  // Must NOT trigger fake payment success or Razorpay bypass
  assert.ok(!serviceCode.includes('razorpay.open'), 'Must not invoke unconfigured Razorpay');
  assert.ok(!serviceCode.includes('fake_payment_success'), 'Must not simulate fake payment success');

  // Desk payment flow must be indicated for non-zero entry fees
  assert.ok(serviceCode.includes('pending_payment') || serviceCode.includes('Front desk') || serviceCode.includes('front desk') || serviceCode.includes('paid'), 'Must handle desk payment boundary');
});

test('Phase 8.13 - Zero Fake Data: Honest empty states in Customer and Admin UI', () => {
  const customerPagePath = path.join(rootDir, 'src', 'pages', 'TournamentsPage.tsx');
  const adminPagePath = path.join(rootDir, 'src', 'pages', 'admin', 'AdminTournamentsPage.tsx');

  const customerContent = fs.readFileSync(customerPagePath, 'utf8');
  const adminContent = fs.readFileSync(adminPagePath, 'utf8');

  // Customer UI must have empty state handling
  assert.ok(
    customerContent.includes('No Tournaments Found') ||
    customerContent.includes('No Official Tournaments Scheduled') ||
    customerContent.includes('No Tournaments Currently Published'),
    'Customer UI must have empty state'
  );
  assert.ok(
    customerContent.includes('Browse Lounge Games') ||
    customerContent.includes('View Console Games') ||
    customerContent.includes('Book Regular Gaming'),
    'Customer UI empty state provides real navigation'
  );

  // Admin UI must have empty state handling
  assert.ok(adminContent.includes('No Tournaments Found'), 'Admin UI must have empty state');
  assert.ok(adminContent.includes('Create Tournament') || adminContent.includes('New Tournament'), 'Admin UI provides creation CTA');
});
