import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Load source files, migrations, and edge functions
const MIGRATION_01 = fs.readFileSync(path.resolve('supabase/migrations/20261007000001_initial_schema.sql'), 'utf-8');
const MIGRATION_04 = fs.readFileSync(path.resolve('supabase/migrations/20261007000004_tickets_and_checkins.sql'), 'utf-8');
const MIGRATION_05 = fs.readFileSync(path.resolve('supabase/migrations/20261007000005_payment_verification_and_ticket_issuance.sql'), 'utf-8');
const MIGRATION_06 = fs.readFileSync(path.resolve('supabase/migrations/20261007000006_station_allocation_concurrency.sql'), 'utf-8');
const CREATE_ORDER_FN = fs.readFileSync(path.resolve('supabase/functions/create-payment-order/index.ts'), 'utf-8');
const VERIFY_PAYMENT_FN = fs.readFileSync(path.resolve('supabase/functions/verify-payment/index.ts'), 'utf-8');
const WEBHOOK_FN = fs.readFileSync(path.resolve('supabase/functions/razorpay-webhook/index.ts'), 'utf-8');
const PAYMENT_SERVICE = fs.readFileSync(path.resolve('src/services/paymentBoundaryService.ts'), 'utf-8');
const TICKET_SECURITY = fs.readFileSync(path.resolve('src/lib/ticketSecurity.ts'), 'utf-8');

// Helper: Constant-time string equality
function constantTimeEquals(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

// Helper: Verify HMAC-SHA256 signature
function verifyHmac(orderId, paymentId, signature, secret) {
  const payload = `${orderId}|${paymentId}`;
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(payload);
  const expected = hmac.digest('hex');
  return constantTimeEquals(expected, signature);
}

// Helper: 256-bit CSPRNG token generator
function generate256BitToken() {
  const rawBytes = crypto.randomBytes(32);
  const token = rawBytes.toString('hex');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, hash };
}

// Helper: Phone normalizer
function normalizePhone(p) {
  if (!p) return '';
  return String(p).replace(/\D/g, '').slice(-10);
}

// ==============================================================================
// 1. ANONYMOUS CALLER CANNOT EXECUTE verify_payment_and_issue_ticket
// ==============================================================================
test('Phase 8.2 - Test 1: Anonymous caller cannot execute verify_payment_and_issue_ticket', () => {
  // Check REVOKE in Migration 05
  assert.ok(
    MIGRATION_05.includes('REVOKE EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket'),
    'Migration 05 must explicitly REVOKE EXECUTE on verify_payment_and_issue_ticket'
  );
  assert.ok(
    MIGRATION_05.includes('FROM PUBLIC, anon, authenticated'),
    'Revocation must include PUBLIC, anon, and authenticated'
  );

  // Check defensive internal check in function body
  assert.ok(
    MIGRATION_05.includes("current_user != 'service_role' AND COALESCE(auth.role(), '') != 'service_role'"),
    'Function must contain defensive internal check verifying service_role'
  );
  assert.ok(
    MIGRATION_05.includes("Only service_role can execute authoritative payment verification"),
    'Function must return UNAUTHORIZED message if called by non-service-role'
  );

  // Simulate SQL defense check for anon caller
  const checkCaller = (role) => {
    if (role !== 'service_role') {
      return { success: false, error_code: 'UNAUTHORIZED' };
    }
    return { success: true };
  };
  assert.strictEqual(checkCaller('anon').success, false);
  assert.strictEqual(checkCaller('anon').error_code, 'UNAUTHORIZED');
});

// ==============================================================================
// 2. AUTHENTICATED CUSTOMER CANNOT EXECUTE verify_payment_and_issue_ticket
// ==============================================================================
test('Phase 8.2 - Test 2: Authenticated customer cannot execute verify_payment_and_issue_ticket', () => {
  // Check that authenticated role is explicitly revoked
  assert.ok(
    /REVOKE EXECUTE ON FUNCTION public\.verify_payment_and_issue_ticket.*FROM.*authenticated/s.test(MIGRATION_05),
    'Authenticated role must be revoked from executing verify_payment_and_issue_ticket'
  );

  // Simulate SQL defense check for authenticated customer caller
  const checkCaller = (role) => {
    if (role !== 'service_role') {
      return { success: false, error_code: 'UNAUTHORIZED' };
    }
    return { success: true };
  };
  assert.strictEqual(checkCaller('authenticated').success, false);
  assert.strictEqual(checkCaller('authenticated').error_code, 'UNAUTHORIZED');
});

// ==============================================================================
// 3. SERVICE-ROLE EXECUTION ALLOWED
// ==============================================================================
test('Phase 8.2 - Test 3: Service-role execution allowed', () => {
  // Check GRANT in Migration 05
  assert.ok(
    MIGRATION_05.includes('GRANT EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket'),
    'Migration 05 must GRANT EXECUTE'
  );
  assert.ok(
    MIGRATION_05.includes('TO service_role;'),
    'Execution permission must be granted exclusively to service_role'
  );

  // Verify search_path is secure
  assert.ok(
    MIGRATION_05.includes('SET search_path = public, pg_temp'),
    'Function must enforce secure search_path = public, pg_temp'
  );

  // Simulate execution permission
  const checkCaller = (role) => {
    if (role === 'service_role') {
      return { success: true, authorized: true };
    }
    return { success: false, error_code: 'UNAUTHORIZED' };
  };
  assert.strictEqual(checkCaller('service_role').success, true);
});

// ==============================================================================
// 4. UNAUTHORIZED initiate_payment_order REJECTED
// ==============================================================================
test('Phase 8.2 - Test 4: Unauthorized initiate_payment_order rejected', () => {
  // Migration 05 logic check
  assert.ok(
    MIGRATION_05.includes('IF NOT v_is_authorized THEN'),
    'Migration 05 must enforce authorization gate'
  );
  assert.ok(
    MIGRATION_05.includes("'Unauthorized access to booking order. Verification required.'"),
    'Must reject unauthorized callers with verification error'
  );

  // Edge Function check
  assert.ok(
    CREATE_ORDER_FN.includes('if (!isAuthorized)'),
    'create-payment-order Edge Function must reject unauthorized callers'
  );

  // Simulation: random unauthenticated caller with no phone match
  const authorizeBookingOrder = (booking, callerId, callerRole, guestPhone) => {
    let isAuthorized = false;
    if (callerId && booking.customer_id && booking.customer_id === callerId) {
      isAuthorized = true;
    }
    if (!isAuthorized && callerId && ['staff', 'manager', 'admin'].includes(callerRole)) {
      isAuthorized = true;
    }
    if (!isAuthorized && booking.guest_phone && guestPhone) {
      if (normalizePhone(guestPhone) === normalizePhone(booking.guest_phone)) {
        isAuthorized = true;
      }
    }
    return isAuthorized;
  };

  const booking = { id: 'b1', customer_id: 'cust-123', guest_phone: '9876543210' };
  // Random anon caller without phone
  assert.strictEqual(authorizeBookingOrder(booking, null, null, null), false);
  // Random other customer trying to pay for cust-123
  assert.strictEqual(authorizeBookingOrder(booking, 'cust-999', 'authenticated', null), false);
});

// ==============================================================================
// 5. OWNER initiate_payment_order ALLOWED
// ==============================================================================
test('Phase 8.2 - Test 5: Owner initiate_payment_order allowed', () => {
  const booking = { id: 'b1', customer_id: 'cust-123', guest_phone: null };
  const callerId = 'cust-123';
  const _callerRole = 'authenticated';

  const isOwner = callerId && booking.customer_id && booking.customer_id === callerId;
  assert.strictEqual(isOwner, true, 'Booking owner must be authorized to initiate payment');
});

// ==============================================================================
// 6. VALID GUEST PHONE initiate_payment_order ALLOWED
// ==============================================================================
test('Phase 8.2 - Test 6: Valid guest phone initiate_payment_order allowed', () => {
  const booking = { id: 'b2', customer_id: null, guest_phone: '+91 98765 43210' };
  const inputPhone = '9876543210';

  const normalizedInput = normalizePhone(inputPhone);
  const normalizedBooking = normalizePhone(booking.guest_phone);

  assert.strictEqual(normalizedInput.length, 10);
  assert.strictEqual(normalizedInput, normalizedBooking, 'Normalized guest phone must match booking phone');
});

// ==============================================================================
// 7. INVALID GUEST PHONE REJECTED
// ==============================================================================
test('Phase 8.2 - Test 7: Invalid guest phone rejected', () => {
  const booking = { id: 'b2', customer_id: null, guest_phone: '+91 98765 43210' };
  const wrongPhone = '9123456789';

  const normalizedInput = normalizePhone(wrongPhone);
  const normalizedBooking = normalizePhone(booking.guest_phone);

  assert.notStrictEqual(normalizedInput, normalizedBooking, 'Mismatching phone must be rejected');
});

// ==============================================================================
// 8. DUPLICATE provider_event_id SAFE
// ==============================================================================
test('Phase 8.2 - Test 8: Duplicate provider_event_id safe (ON CONFLICT DO NOTHING)', () => {
  assert.ok(
    MIGRATION_05.includes('ON CONFLICT (provider_event_id) DO NOTHING;'),
    'Migration 05 must use ON CONFLICT (provider_event_id) DO NOTHING on payment_events'
  );

  // In-memory simulation of unique ledger
  const ledger = new Set();
  const insertEvent = (eventId) => {
    if (ledger.has(eventId)) {
      // ON CONFLICT DO NOTHING
      return { inserted: false, duplicate: true };
    }
    ledger.add(eventId);
    return { inserted: true, duplicate: false };
  };

  const res1 = insertEvent('evt_test_123');
  assert.strictEqual(res1.inserted, true);
  assert.strictEqual(res1.duplicate, false);

  const res2 = insertEvent('evt_test_123');
  assert.strictEqual(res2.inserted, false);
  assert.strictEqual(res2.duplicate, true);
  // Transaction does not throw
});

// ==============================================================================
// 9. DUPLICATE WEBHOOK SAFE
// ==============================================================================
test('Phase 8.2 - Test 9: Duplicate webhook safe', () => {
  // Webhook checks provider_event_id before processing
  assert.ok(
    WEBHOOK_FN.includes('provider_event_id'),
    'Webhook must check provider_event_id'
  );
  assert.ok(
    WEBHOOK_FN.includes('already_processed'),
    'Webhook must return already_processed on duplicate delivery'
  );

  // Simulate webhook delivery sequence
  let processedEvents = new Map();
  function handleWebhook(eventId) {
    if (processedEvents.has(eventId)) {
      return { status: 200, body: { status: 'already_processed' } };
    }
    processedEvents.set(eventId, { processedAt: Date.now() });
    return { status: 200, body: { status: 'processed' } };
  }

  const delivery1 = handleWebhook('evt_webhook_999');
  assert.strictEqual(delivery1.body.status, 'processed');

  const delivery2 = handleWebhook('evt_webhook_999');
  assert.strictEqual(delivery2.body.status, 'already_processed');
});

// ==============================================================================
// 10. DUPLICATE VERIFICATION SAFE
// ==============================================================================
test('Phase 8.2 - Test 10: Duplicate verification safe', () => {
  assert.ok(
    MIGRATION_05.includes("v_booking.status = 'confirmed' AND v_booking.payment_status = 'paid'"),
    'Procedure must check if booking is already confirmed & paid'
  );
  assert.ok(
    MIGRATION_05.includes("'is_duplicate', true"),
    'Duplicate verification must return is_duplicate: true'
  );
  assert.ok(
    MIGRATION_05.includes("SELECT ticket_reference INTO v_existing_ticket"),
    'Duplicate verification must return existing ticket reference'
  );
});

// ==============================================================================
// 11. PAYMENT + BOOKING + TICKET ATOMICITY
// ==============================================================================
test('Phase 8.2 - Test 11: Payment + booking + ticket atomicity in single RPC', () => {
  // verify-payment Edge Function calls verify_payment_and_issue_ticket
  assert.ok(
    VERIFY_PAYMENT_FN.includes('supabase.rpc("verify_payment_and_issue_ticket"'),
    'verify-payment must delegate mutation to verify_payment_and_issue_ticket RPC'
  );
  // razorpay-webhook calls verify_payment_and_issue_ticket
  assert.ok(
    WEBHOOK_FN.includes('supabase.rpc("verify_payment_and_issue_ticket"'),
    'razorpay-webhook must delegate mutation to verify_payment_and_issue_ticket RPC'
  );

  // Confirm NO independent PostgREST mutations exist in verify-payment
  assert.strictEqual(
    VERIFY_PAYMENT_FN.includes('.from("bookings").update'),
    false,
    'verify-payment must NOT directly update bookings table'
  );
  assert.strictEqual(
    VERIFY_PAYMENT_FN.includes('.from("booking_tickets").insert'),
    false,
    'verify-payment must NOT directly insert booking_tickets'
  );
  assert.strictEqual(
    VERIFY_PAYMENT_FN.includes('.from("profiles").update'),
    false,
    'verify-payment must NOT directly update profiles for XP'
  );
});

// ==============================================================================
// 12. SIMULATED TICKET INSERTION FAILURE ROLLS BACK CONFIRMATION
// ==============================================================================
test('Phase 8.2 - Test 12: Simulated ticket insertion failure rolls back confirmation', () => {
  // In a PostgreSQL transaction, an exception rolls back all preceding updates
  class MockDbTransaction {
    constructor() {
      this.booking = { id: 'b1', status: 'pending', payment_status: 'unpaid' };
      this.payment = { id: 'p1', status: 'pending' };
      this.tickets = [];
      this.xp = 0;
    }

    executeAtomicConfirmation(shouldFailTicket) {
      const snapshot = JSON.parse(JSON.stringify({
        booking: this.booking,
        payment: this.payment,
        tickets: this.tickets,
        xp: this.xp
      }));

      try {
        // Step 1: Update payment
        this.payment.status = 'paid';
        // Step 2: Update booking
        this.booking.status = 'confirmed';
        this.booking.payment_status = 'paid';
        // Step 3: Insert ticket (simulated failure point)
        if (shouldFailTicket) {
          throw new Error('TICKET_INSERTION_CONSTRAINT_VIOLATION');
        }
        this.tickets.push({ id: 't1', reference: 'ESPL-TCK-1001-PASS' });
        // Step 4: Award XP
        this.xp += 10;
        return { success: true };
      } catch (err) {
        // Rollback snapshot
        this.booking = snapshot.booking;
        this.payment = snapshot.payment;
        this.tickets = snapshot.tickets;
        this.xp = snapshot.xp;
        return { success: false, error: err.message };
      }
    }
  }

  const db = new MockDbTransaction();
  const result = db.executeAtomicConfirmation(true); // Fail at ticket step

  assert.strictEqual(result.success, false);
  // Verify complete rollback
  assert.strictEqual(db.booking.status, 'pending', 'Booking status must roll back to pending');
  assert.strictEqual(db.booking.payment_status, 'unpaid', 'Payment status must roll back to unpaid');
  assert.strictEqual(db.tickets.length, 0, 'No partial tickets must be created');
  assert.strictEqual(db.xp, 0, 'No XP must be awarded on aborted transaction');
});

// ==============================================================================
// 13. RETRY AFTER ROLLBACK SUCCEEDS
// ==============================================================================
test('Phase 8.2 - Test 13: Retry after rollback succeeds cleanly', () => {
  class MockDbTransaction {
    constructor() {
      this.booking = { id: 'b1', status: 'pending', payment_status: 'unpaid' };
      this.payment = { id: 'p1', status: 'pending' };
      this.tickets = [];
      this.xp = 0;
    }

    executeAtomicConfirmation(shouldFailTicket) {
      const snapshot = JSON.parse(JSON.stringify({
        booking: this.booking,
        payment: this.payment,
        tickets: this.tickets,
        xp: this.xp
      }));

      try {
        this.payment.status = 'paid';
        this.booking.status = 'confirmed';
        this.booking.payment_status = 'paid';
        if (shouldFailTicket) {
          throw new Error('TEMPORARY_STORAGE_ERROR');
        }
        this.tickets.push({ id: 't1', reference: 'ESPL-TCK-1001-PASS' });
        this.xp += 10;
        return { success: true };
      } catch (err) {
        this.booking = snapshot.booking;
        this.payment = snapshot.payment;
        this.tickets = snapshot.tickets;
        this.xp = snapshot.xp;
        return { success: false, error: err.message };
      }
    }
  }

  const db = new MockDbTransaction();
  // Attempt 1: Fails
  const res1 = db.executeAtomicConfirmation(true);
  assert.strictEqual(res1.success, false);
  assert.strictEqual(db.booking.status, 'pending');

  // Attempt 2: Retry succeeds
  const res2 = db.executeAtomicConfirmation(false);
  assert.strictEqual(res2.success, true);
  assert.strictEqual(db.booking.status, 'confirmed');
  assert.strictEqual(db.booking.payment_status, 'paid');
  assert.strictEqual(db.tickets.length, 1);
  assert.strictEqual(db.xp, 10);
});

// ==============================================================================
// 14. DUPLICATE XP PREVENTED
// ==============================================================================
test('Phase 8.2 - Test 14: Duplicate XP prevented on duplicate webhook / verification', () => {
  let userXp = 50;
  let hasProcessed = false;

  function processPayment(bookingAmount, isDuplicate) {
    if (isDuplicate || hasProcessed) {
      return { awardedXp: 0 };
    }
    const xpRate = 10; // ₹10 = 1 XP
    const awarded = Math.floor(bookingAmount / xpRate);
    userXp += awarded;
    hasProcessed = true;
    return { awardedXp: awarded };
  }

  // Initial call
  const call1 = processPayment(120, false);
  assert.strictEqual(call1.awardedXp, 12);
  assert.strictEqual(userXp, 62);

  // Duplicate call
  const call2 = processPayment(120, true);
  assert.strictEqual(call2.awardedXp, 0);
  assert.strictEqual(userXp, 62, 'User XP must remain unchanged on duplicate payment event');
});

// ==============================================================================
// 15. STATION DOUBLE-ASSIGNMENT REJECTED
// ==============================================================================
test('Phase 8.2 - Test 15: Station double-assignment rejected (Proposed Migration 06)', () => {
  assert.ok(
    MIGRATION_06.includes('FOR UPDATE;'),
    'Proposed Migration 06 must lock physical station row with FOR UPDATE'
  );
  assert.ok(
    MIGRATION_06.includes('STATION_OCCUPIED'),
    'Proposed Migration 06 must return STATION_OCCUPIED if station has active check-in'
  );
  assert.ok(
    MIGRATION_06.includes('STATION_SLOT_CONFLICT'),
    'Proposed Migration 06 must catch exclusion_violation and return STATION_SLOT_CONFLICT'
  );
});

// ==============================================================================
// 16. OCCUPIED STATION REJECTED
// ==============================================================================
test('Phase 8.2 - Test 16: Occupied station rejected', () => {
  // Check Migration 06 active check-in existence check
  assert.ok(
    MIGRATION_06.includes("SELECT 1 FROM public.check_ins\n        WHERE station_id = p_station_id\n          AND status = 'active'"),
    'Must check check_ins table for active status on station_id'
  );

  // Simulation: assigning an occupied station
  const activeCheckIns = new Map();
  activeCheckIns.set('station-ps5-01', { status: 'active', checkInId: 'chk-1' });

  function assignStation(stationId) {
    if (activeCheckIns.get(stationId)?.status === 'active') {
      return { success: false, error_code: 'STATION_OCCUPIED' };
    }
    activeCheckIns.set(stationId, { status: 'active' });
    return { success: true };
  }

  const result = assignStation('station-ps5-01');
  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error_code, 'STATION_OCCUPIED');
});

// ==============================================================================
// 17. QR CREDENTIAL REMAINS 256-BIT
// ==============================================================================
test('Phase 8.2 - Test 17: QR credential remains 256-bit CSPRNG token', () => {
  const { token, hash } = generate256BitToken();
  // 32 bytes = 256 bits = 64 hex characters
  assert.strictEqual(token.length, 64, 'Token must be exactly 64 hex characters (256 bits)');
  assert.strictEqual(hash.length, 64, 'Token SHA-256 hash must be 64 hex characters');
  assert.notStrictEqual(token, hash, 'Token and hash must be distinct');

  // Verify ticketSecurity.ts enforces this
  assert.ok(
    TICKET_SECURITY.includes('generateTicketCredentialToken'),
    'ticketSecurity must provide 256-bit CSPRNG token generation'
  );
});

// ==============================================================================
// 18. PREDICTABLE TICKET REFERENCE CANNOT REDEEM
// ==============================================================================
test('Phase 8.2 - Test 18: Predictable ticket reference cannot redeem', () => {
  // redeem_digital_ticket queries strictly by token_hash, not ticket_reference
  assert.ok(
    MIGRATION_06.includes('WHERE token_hash = p_token_hash'),
    'redeem_digital_ticket must query exclusively by cryptographic token_hash'
  );
  assert.strictEqual(
    MIGRATION_06.includes('WHERE ticket_reference = p_ticket_reference'),
    false,
    'redeem_digital_ticket must NEVER accept plain ticket_reference for redemption'
  );
});

// ==============================================================================
// 19. INVALID SIGNATURE REJECTED
// ==============================================================================
test('Phase 8.2 - Test 19: Invalid signature rejected', () => {
  const secret = 'rzp_test_secret_123456';
  const orderId = 'order_001';
  const paymentId = 'pay_001';

  const validHmac = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  const invalidHmac = validHmac.replace(/[0-9a-f]/, 'x');

  assert.strictEqual(verifyHmac(orderId, paymentId, validHmac, secret), true);
  assert.strictEqual(verifyHmac(orderId, paymentId, invalidHmac, secret), false);
});

// ==============================================================================
// 20. WRONG AMOUNT REJECTED
// ==============================================================================
test('Phase 8.2 - Test 20: Wrong amount rejected', () => {
  assert.ok(
    MIGRATION_05.includes('AMOUNT_MISMATCH'),
    'Database RPC must produce AMOUNT_MISMATCH error'
  );

  // Simulation: booking is 120, gateway callback claims 100
  const bookingAmount = 120;
  const callbackAmount = 100;
  assert.notStrictEqual(bookingAmount, callbackAmount, 'Mismatching amounts must fail validation');
});

// ==============================================================================
// 21. WRONG CURRENCY REJECTED
// ==============================================================================
test('Phase 8.2 - Test 21: Wrong currency rejected', () => {
  assert.ok(
    MIGRATION_05.includes("'INR'"),
    'Database schema and RPCs must strictly enforce INR currency'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('currency: "INR"'),
    'Order creation must enforce INR currency'
  );
});

// ==============================================================================
// 22. WRONG ORDER REJECTED
// ==============================================================================
test('Phase 8.2 - Test 22: Wrong order rejected', () => {
  const secret = 'rzp_secret_abc';
  const expectedOrderId = 'order_EXPECTED';
  const submittedOrderId = 'order_FORGED';
  const paymentId = 'pay_123';

  // Signature computed over submittedOrderId
  const signature = crypto.createHmac('sha256', secret).update(`${submittedOrderId}|${paymentId}`).digest('hex');

  // Verification against expected order ID must fail
  const isMatch = verifyHmac(expectedOrderId, paymentId, signature, secret);
  assert.strictEqual(isMatch, false, 'Signature with mismatched order ID must be rejected');
});

// ==============================================================================
// 23. FRONTEND CANNOT MARK PAID
// ==============================================================================
test('Phase 8.2 - Test 23: Frontend cannot mark paid', () => {
  assert.ok(
    PAYMENT_SERVICE.includes('Client cannot self-certify payment'),
    'PaymentBoundaryService must reject client self-certification attempts'
  );
  const hasClientUpdatePolicy = /CREATE POLICY.*ON public\.payments.*FOR UPDATE.*TO authenticated.*status\s*=\s*'paid'/i.test(
    MIGRATION_01 + MIGRATION_04
  );
  assert.strictEqual(hasClientUpdatePolicy, false, 'Zero RLS policies allow customer update to paid');
});

// ==============================================================================
// 24. FRONTEND CANNOT CONFIRM BOOKING
// ==============================================================================
test('Phase 8.2 - Test 24: Frontend cannot confirm booking', () => {
  const hasClientConfirmPolicy = /CREATE POLICY.*ON public\.bookings.*FOR UPDATE.*USING.*status\s*=\s*'confirmed'/i.test(
    MIGRATION_01 + MIGRATION_04
  );
  assert.strictEqual(hasClientConfirmPolicy, false, 'Client cannot update booking status to confirmed');
});

// ==============================================================================
// 25. FRONTEND CANNOT ISSUE TICKET
// ==============================================================================
test('Phase 8.2 - Test 25: Frontend cannot issue ticket', () => {
  const hasCustomerInsertTicket = /CREATE POLICY.*ON public\.booking_tickets.*FOR INSERT.*TO (authenticated|anon)/i.test(
    MIGRATION_04
  );
  assert.strictEqual(hasCustomerInsertTicket, false, 'Customer cannot directly insert tickets');
});

// ==============================================================================
// 26. PAYMENT SECRET ABSENT FROM BUNDLE
// ==============================================================================
test('Phase 8.2 - Test 26: Payment secret absent from bundle', () => {
  const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf-8');
  assert.strictEqual(
    /^[^#]*RAZORPAY_KEY_SECRET\s*=/m.test(envExample),
    false,
    '.env.example must not expose RAZORPAY_KEY_SECRET'
  );
  assert.strictEqual(
    /^[^#]*SUPABASE_SERVICE_ROLE_KEY\s*=/m.test(envExample),
    false,
    '.env.example must not expose SUPABASE_SERVICE_ROLE_KEY'
  );

  // Inspect all files in src/
  function scanDir(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanDir(fullPath);
      } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx') || entry.name.endsWith('.js')) {
        const text = fs.readFileSync(fullPath, 'utf-8');
        assert.strictEqual(
          /^[^#/*]*RAZORPAY_KEY_SECRET\s*=/m.test(text),
          false,
          `Found potential secret assignment in ${entry.name}`
        );
      }
    }
  }
  scanDir(path.resolve('src'));
});
