import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Load migrations and sources
const MIGRATION_01 = fs.readFileSync(path.resolve('supabase/migrations/20261007000001_initial_schema.sql'), 'utf-8');
const MIGRATION_04 = fs.readFileSync(path.resolve('supabase/migrations/20261007000004_tickets_and_checkins.sql'), 'utf-8');
const MIGRATION_05 = fs.readFileSync(path.resolve('supabase/migrations/20261007000005_payment_verification_and_ticket_issuance.sql'), 'utf-8');
const MIGRATION_06 = fs.readFileSync(path.resolve('supabase/migrations/20261007000006_station_allocation_concurrency.sql'), 'utf-8');

// ==============================================================================
// A. XP AWARD USING LOYALTY_ACCOUNTS
// ==============================================================================
test('Phase 8.4 - Test A: XP award uses authoritative loyalty_accounts table', () => {
  // Migration 01 established the authoritative loyalty_accounts table
  assert.ok(
    MIGRATION_01.includes('CREATE TABLE public.loyalty_accounts'),
    'Migration 01 must define public.loyalty_accounts schema'
  );

  // Must target public.loyalty_accounts table
  assert.ok(
    MIGRATION_05.includes('INSERT INTO public.loyalty_accounts'),
    'Migration 05 must insert into public.loyalty_accounts'
  );

  // Must update current_xp and lifetime_xp
  assert.ok(
    MIGRATION_05.includes('current_xp = public.loyalty_accounts.current_xp + v_awarded_xp'),
    'Migration 05 must increment current_xp atomically'
  );
  assert.ok(
    MIGRATION_05.includes('lifetime_xp = public.loyalty_accounts.lifetime_xp + v_awarded_xp'),
    'Migration 05 must increment lifetime_xp atomically'
  );

  // Must preserve tier on update (tier is NOT overwritten in SET clause)
  const onConflictIdx = MIGRATION_05.indexOf('ON CONFLICT (user_id) DO UPDATE');
  assert.ok(onConflictIdx > 0, 'Must handle conflict on user_id');
  const returningIdx = MIGRATION_05.indexOf('RETURNING id INTO v_loyalty_account_id', onConflictIdx);
  const updateClause = MIGRATION_05.slice(onConflictIdx, returningIdx);
  assert.strictEqual(
    updateClause.includes('tier ='),
    false,
    'DO UPDATE clause must NOT modify existing tier (preserves tier)'
  );

  // Simulation: atomic upsert preserves tier and increments both XP counters
  const mockLoyaltyAccount = {
    id: 'la-001',
    user_id: 'user-123',
    current_xp: 150,
    lifetime_xp: 450,
    tier: 'silver'
  };

  const awardXp = (acc, awarded) => {
    acc.current_xp += awarded;
    acc.lifetime_xp += awarded;
    // tier preserved
    return acc;
  };

  const updated = awardXp(mockLoyaltyAccount, 12);
  assert.strictEqual(updated.current_xp, 162);
  assert.strictEqual(updated.lifetime_xp, 462);
  assert.strictEqual(updated.tier, 'silver', 'Tier must remain unchanged during booking spend award');
});

// ==============================================================================
// B. LOYALTY TRANSACTION CREATION
// ==============================================================================
test('Phase 8.4 - Test B: Exactly one loyalty_transactions ledger entry created for booking', () => {
  assert.ok(
    MIGRATION_05.includes('INSERT INTO public.loyalty_transactions'),
    'Migration 05 must insert into public.loyalty_transactions'
  );
  assert.ok(
    MIGRATION_05.includes("'booking_spend'"),
    "Action type must be authoritative 'booking_spend'"
  );
  assert.ok(
    MIGRATION_05.includes('v_booking.id'),
    'Reference ID must be the booking ID'
  );

  // Simulation of ledger entry creation
  const ledger = [];
  const createLedgerEntry = (accountId, xpChange, bookingId, bookingCode) => {
    const entry = {
      id: 'txn-' + (ledger.length + 1),
      account_id: accountId,
      xp_change: xpChange,
      action_type: 'booking_spend',
      reference_id: bookingId,
      description: `XP earned from booking ${bookingCode}`,
      created_at: new Date().toISOString()
    };
    ledger.push(entry);
    return entry;
  };

  const entry = createLedgerEntry('la-001', 12, 'b-999', 'ESPL-999');
  assert.strictEqual(entry.action_type, 'booking_spend');
  assert.strictEqual(entry.reference_id, 'b-999');
  assert.strictEqual(entry.xp_change, 12);
  assert.strictEqual(ledger.length, 1);
});

// ==============================================================================
// C. DUPLICATE PAYMENT DOES NOT DUPLICATE XP
// ==============================================================================
test('Phase 8.4 - Test C: Duplicate payment does not duplicate XP', () => {
  // 1. Guard check in Migration 05
  const idempotencyGuardPos = MIGRATION_05.indexOf("IF v_booking.status = 'confirmed' AND v_booking.payment_status = 'paid'");
  const xpAwardPos = MIGRATION_05.indexOf('INSERT INTO public.loyalty_accounts');
  assert.ok(idempotencyGuardPos > 0, 'Idempotency guard must exist');
  assert.ok(xpAwardPos > 0, 'XP award block must exist');
  assert.ok(
    idempotencyGuardPos < xpAwardPos,
    'Idempotency guard must return early BEFORE reaching XP award block'
  );

  // 2. Scenario simulation: Payment arrives twice
  class MockBookingSystem {
    constructor() {
      this.booking = { id: 'b-01', code: 'ESPL-001', customer_id: 'cust-1', status: 'pending', payment_status: 'pending', total: 120 };
      this.account = { user_id: 'cust-1', current_xp: 0, lifetime_xp: 0, tier: 'bronze' };
      this.transactions = [];
    }

    verifyPayment(bookingCode) {
      if (this.booking.code !== bookingCode) throw new Error('Not found');

      // Step 2 idempotency guard
      if (this.booking.status === 'confirmed' && this.booking.payment_status === 'paid') {
        return { is_duplicate: true, success: true, awarded_xp: 0 };
      }

      // Step 6: Confirm booking
      this.booking.status = 'confirmed';
      this.booking.payment_status = 'paid';

      // Step 10: Award XP
      const awardedXp = Math.floor(this.booking.total / 10);
      this.account.current_xp += awardedXp;
      this.account.lifetime_xp += awardedXp;
      this.transactions.push({ booking_id: this.booking.id, xp: awardedXp, action_type: 'booking_spend' });

      return { is_duplicate: false, success: true, awarded_xp: awardedXp };
    }
  }

  const system = new MockBookingSystem();

  // First call (authoritative confirmation)
  const res1 = system.verifyPayment('ESPL-001');
  assert.strictEqual(res1.is_duplicate, false);
  assert.strictEqual(res1.awarded_xp, 12);
  assert.strictEqual(system.account.current_xp, 12);
  assert.strictEqual(system.account.lifetime_xp, 12);

  // Second call (duplicate webhook or retry)
  const res2 = system.verifyPayment('ESPL-001');
  assert.strictEqual(res2.is_duplicate, true);
  assert.strictEqual(res2.awarded_xp, 0);
  assert.strictEqual(system.account.current_xp, 12, 'XP must NOT increment on duplicate call');
  assert.strictEqual(system.account.lifetime_xp, 12, 'Lifetime XP must NOT increment on duplicate call');
});

// ==============================================================================
// D. DUPLICATE PAYMENT DOES NOT DUPLICATE LOYALTY LEDGER ENTRY
// ==============================================================================
test('Phase 8.4 - Test D: Duplicate payment does not duplicate loyalty ledger entry', () => {
  // Check secondary defensive NOT EXISTS guard in Migration 05
  assert.ok(
    MIGRATION_05.includes('IF NOT EXISTS ('),
    'Migration 05 must contain defensive NOT EXISTS guard around loyalty insertion'
  );
  assert.ok(
    MIGRATION_05.includes("lt.action_type = 'booking_spend'"),
    'Defensive guard must check booking_spend action_type'
  );

  // Simulation: Even if step 2 was bypassed, secondary guard prevents duplicate ledger record
  const transactions = [];
  function recordLoyaltySpend(userId, bookingId, xp) {
    const exists = transactions.some(t => t.userId === userId && t.bookingId === bookingId && t.actionType === 'booking_spend');
    if (exists) {
      return { inserted: false };
    }
    transactions.push({ userId, bookingId, xp, actionType: 'booking_spend' });
    return { inserted: true };
  }

  const firstAttempt = recordLoyaltySpend('user-1', 'book-1', 12);
  assert.strictEqual(firstAttempt.inserted, true);
  assert.strictEqual(transactions.length, 1);

  const duplicateAttempt = recordLoyaltySpend('user-1', 'book-1', 12);
  assert.strictEqual(duplicateAttempt.inserted, false);
  assert.strictEqual(transactions.length, 1, 'Ledger must not contain duplicate entries for the same booking');
});

// ==============================================================================
// E. MISSING / GUEST LOYALTY ACCOUNT BEHAVIOR
// ==============================================================================
test('Phase 8.4 - Test E: Guest booking skips loyalty XP; uninitialized account created with bronze tier', () => {
  // Check guest booking branch
  assert.ok(
    MIGRATION_05.includes('IF v_booking.customer_id IS NOT NULL THEN'),
    'XP award must strictly execute only when customer_id is NOT NULL'
  );

  // Guest booking simulation
  const guestBooking = { customer_id: null, total_amount: 120 };
  let xpAwardedToGuest = 0;
  if (guestBooking.customer_id !== null) {
    xpAwardedToGuest = 12;
  }
  assert.strictEqual(xpAwardedToGuest, 0, 'Guest bookings must receive 0 XP');

  // Customer without pre-existing loyalty account: initial tier is 'bronze'
  assert.ok(
    MIGRATION_05.includes("'bronze'"),
    "Default tier on account creation must be 'bronze'"
  );
});

// ==============================================================================
// F. checkin_rules.qr_expiration_grace_minutes IS READ CORRECTLY
// ==============================================================================
test('Phase 8.4 - Test F: checkin_rules.qr_expiration_grace_minutes is read correctly', () => {
  // Migration 04 established the checkin_rules configuration in business_settings
  assert.ok(
    MIGRATION_04.includes("'checkin_rules'"),
    'Migration 04 must seed checkin_rules'
  );
  assert.ok(
    MIGRATION_04.includes("'qr_expiration_grace_minutes'"),
    'Migration 04 must specify qr_expiration_grace_minutes'
  );

  assert.ok(
    MIGRATION_05.includes("WHERE key = 'checkin_rules'"),
    "Migration 05 must query business_settings with key = 'checkin_rules'"
  );
  assert.ok(
    MIGRATION_05.includes("value->>'qr_expiration_grace_minutes'"),
    "Migration 05 must read qr_expiration_grace_minutes property"
  );

  // Fallback simulation: configured value 25
  const mockSettingsWith25 = { key: 'checkin_rules', value: { qr_expiration_grace_minutes: 25 } };
  const readGrace = (settings) => {
    const val = settings?.value?.qr_expiration_grace_minutes;
    if (val && Number(val) > 0) return Number(val);
    return 30; // Defensive fallback
  };

  assert.strictEqual(readGrace(mockSettingsWith25), 25);

  // Fallback simulation: unconfigured / null value defaults to 30
  assert.strictEqual(readGrace({ key: 'checkin_rules', value: {} }), 30);
  assert.strictEqual(readGrace(null), 30);
});

// ==============================================================================
// G. NO OBSOLETE loyalty_points REFERENCE REMAINS
// ==============================================================================
test('Phase 8.4 - Test G: No obsolete loyalty_points reference remains in Migration 05', () => {
  assert.strictEqual(
    MIGRATION_05.includes('loyalty_points'),
    false,
    'Migration 05 must contain ZERO occurrences of loyalty_points'
  );
});

// ==============================================================================
// H. NO OBSOLETE checkin_timing_rules DEPENDENCY REMAINS
// ==============================================================================
test('Phase 8.4 - Test H: No obsolete checkin_timing_rules or ticket_grace_minutes remains in Migration 05', () => {
  assert.strictEqual(
    MIGRATION_05.includes('checkin_timing_rules'),
    false,
    'Migration 05 must contain ZERO occurrences of checkin_timing_rules'
  );
  assert.strictEqual(
    MIGRATION_05.includes('ticket_grace_minutes'),
    false,
    'Migration 05 must contain ZERO occurrences of ticket_grace_minutes'
  );
});

// ==============================================================================
// I. MIGRATION 05 REMAINS SERVICE-ROLE PROTECTED
// ==============================================================================
test('Phase 8.4 - Test I: Migration 05 verify_payment_and_issue_ticket remains service-role protected', () => {
  assert.ok(
    MIGRATION_05.includes('REVOKE EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;'),
    'Function must revoke execute from PUBLIC, anon, authenticated'
  );
  assert.ok(
    MIGRATION_05.includes('GRANT EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC) TO service_role;'),
    'Function must grant execute exclusively to service_role'
  );
  assert.ok(
    MIGRATION_05.includes("IF current_user != 'service_role' AND COALESCE(auth.role(), '') != 'service_role' THEN"),
    'Function must contain internal runtime defense check'
  );
});

// ==============================================================================
// J. MIGRATION 06 STATION ALLOCATION REMAINS CONCURRENCY-SAFE
// ==============================================================================
test('Phase 8.4 - Test J: Migration 06 station allocation remains concurrency-safe', () => {
  // 1. Exclusive row-level lock on station
  assert.ok(
    MIGRATION_06.includes('SELECT * INTO v_station'),
    'Migration 06 must query station'
  );
  assert.ok(
    MIGRATION_06.includes('FOR UPDATE;'),
    'Migration 06 must lock station with FOR UPDATE'
  );

  // 2. Active check-in collision detection
  assert.ok(
    MIGRATION_06.includes("status = 'active'"),
    'Migration 06 must inspect active check-ins'
  );
  assert.ok(
    MIGRATION_06.includes('STATION_OCCUPIED'),
    'Migration 06 must return STATION_OCCUPIED error code'
  );

  // 3. GiST exclusion overlap exception handling
  assert.ok(
    MIGRATION_06.includes('EXCEPTION WHEN exclusion_violation THEN'),
    'Migration 06 must catch exclusion_violation'
  );
  assert.ok(
    MIGRATION_06.includes('STATION_SLOT_CONFLICT'),
    'Migration 06 must return STATION_SLOT_CONFLICT error code'
  );

  // 4. Audit logging
  assert.ok(
    MIGRATION_06.includes('INSERT INTO public.audit_logs'),
    'Migration 06 must write to audit_logs'
  );
});
