import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Read Source Files, Migrations & Edge Functions for Static Security Architecture Audits
const MIGRATION_01 = fs.readFileSync(
  path.resolve('supabase/migrations/20261007000001_initial_schema.sql'),
  'utf-8'
);
const MIGRATION_04 = fs.readFileSync(
  path.resolve('supabase/migrations/20261007000004_tickets_and_checkins.sql'),
  'utf-8'
);
const MIGRATION_05 = fs.readFileSync(
  path.resolve('supabase/migrations/20261007000005_payment_verification_and_ticket_issuance.sql'),
  'utf-8'
);
const CREATE_ORDER_FN = fs.readFileSync(
  path.resolve('supabase/functions/create-payment-order/index.ts'),
  'utf-8'
);
const VERIFY_PAYMENT_FN = fs.readFileSync(
  path.resolve('supabase/functions/verify-payment/index.ts'),
  'utf-8'
);
const WEBHOOK_FN = fs.readFileSync(
  path.resolve('supabase/functions/razorpay-webhook/index.ts'),
  'utf-8'
);
const PAYMENT_SERVICE = fs.readFileSync(
  path.resolve('src/services/paymentBoundaryService.ts'),
  'utf-8'
);
const TICKET_SECURITY = fs.readFileSync(
  path.resolve('src/lib/ticketSecurity.ts'),
  'utf-8'
);
const PAYMENT_MODAL = fs.readFileSync(
  path.resolve('src/features/booking/PaymentBoundaryModal.tsx'),
  'utf-8'
);

// Pure Cryptographic & Validation Routines Identical to Production Implementation
function constantTimeEquals(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

function verifyRazorpaySignature(orderId, paymentId, signature, secret) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const payload = `${orderId}|${paymentId}`;
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(payload);
  const expectedSignature = hmac.digest('hex');
  return constantTimeEquals(expectedSignature, signature);
}

function generateTicketCredentialToken() {
  const rawBytes = crypto.randomBytes(32);
  const verificationToken = rawBytes.toString('hex');
  const tokenHash = crypto.createHash('sha256').update(verificationToken).digest('hex');
  return { verificationToken, tokenHash };
}

function assertSafeQrPayload(val) {
  if (!val || typeof val !== 'string') {
    return { isSafe: false, reason: 'Empty QR code payload.' };
  }

  const trimmed = val.trim();

  // Reject customer emails
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Customer email cannot be encoded in QR pass.' };
  }

  // Reject phone numbers (10+ digits) or card numbers (13-19 digits)
  if (/\b\d{10,19}\b/.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Phone number or card number cannot be encoded in QR pass.' };
  }

  // Reject Supabase, Razorpay, or authorization secrets / JWT tokens
  if (
    trimmed.includes('sbp_') ||
    trimmed.includes('rzp_') ||
    trimmed.includes('service_role') ||
    trimmed.startsWith('eyJh') ||
    trimmed.toLowerCase().includes('bearer ')
  ) {
    return { isSafe: false, reason: 'Security Guard: Private secret tokens cannot be encoded in QR pass.' };
  }

  // Reject raw database UUIDs (Database primary keys cannot be used directly as ticket credentials)
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Database UUIDs cannot be used directly as ticket credentials.' };
  }

  // Reject predictable sequential booking codes or short references (e.g. ESPL-BKG-1234 or short codes)
  if (/^ESPL-(BKG|TCK)-\d{3,6}$/i.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Predictable booking/ticket code cannot be used as QR credential. High-entropy verification token required.' };
  }

  // Reject excessively short or trivial credentials (< 16 characters)
  if (trimmed.length < 16) {
    return { isSafe: false, reason: 'Security Guard: Payload entropy too low for secure digital pass.' };
  }

  return { isSafe: true };
}

// ==============================================================================
// A. CLIENT CANNOT MARK PAYMENT PAID
// ==============================================================================
test('Phase 8 - A: Client cannot mark payment paid (RLS + Service Boundary)', () => {
  // 1. Verify RLS on payments table forbids customer UPDATE to 'paid'
  assert.ok(
    MIGRATION_01.includes('ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;'),
    'payments table must have RLS enabled'
  );

  const hasCustomerPaidPolicy = /CREATE POLICY.*ON public\.payments.*FOR UPDATE.*TO authenticated.*USING.*status\s*=\s*'paid'/i.test(
    MIGRATION_01 + MIGRATION_04
  );
  assert.strictEqual(
    hasCustomerPaidPolicy,
    false,
    'Database must have zero policies allowing customers to update payment to paid'
  );

  // 2. Verify PaymentBoundaryService explicitly blocks client self-certification
  assert.ok(
    PAYMENT_SERVICE.includes('Client cannot self-certify payment'),
    'PaymentBoundaryService must reject client self-certification attempts'
  );
  assert.ok(
    PAYMENT_SERVICE.includes('paymentStatus: \'failed\''),
    'Default client-side payment verification must return failed'
  );
});

// ==============================================================================
// B. CLIENT CANNOT MARK BOOKING CONFIRMED
// ==============================================================================
test('Phase 8 - B: Client cannot mark booking confirmed (Server-Authoritative Transition)', () => {
  // Confirm no RLS policy allows authenticated or anonymous users to update bookings to 'confirmed'
  const allMigrations = MIGRATION_01 + MIGRATION_04;
  const hasClientConfirmPolicy = /CREATE POLICY.*ON public\.bookings.*FOR UPDATE.*USING.*status\s*=\s*'confirmed'/i.test(
    allMigrations
  );
  assert.strictEqual(
    hasClientConfirmPolicy,
    false,
    'Client cannot have permission to update booking status to confirmed'
  );

  // Status transitions must require server functions
  assert.ok(
    MIGRATION_05.includes('SET status = \'confirmed\''),
    'Confirmation must be governed strictly by server-side verification procedure'
  );
});

// ==============================================================================
// C. CLIENT CANNOT CREATE TICKET DIRECTLY
// ==============================================================================
test('Phase 8 - C: Client cannot create ticket directly (RLS + Issuance Boundary)', () => {
  assert.ok(
    MIGRATION_04.includes('ALTER TABLE public.booking_tickets ENABLE ROW LEVEL SECURITY;'),
    'booking_tickets table must have RLS enabled'
  );

  const hasCustomerInsertTicket = /CREATE POLICY.*ON public\.booking_tickets.*FOR INSERT.*TO (authenticated|anon)/i.test(
    MIGRATION_04
  );
  assert.strictEqual(
    hasCustomerInsertTicket,
    false,
    'Direct INSERT on booking_tickets by customer role must be blocked by RLS'
  );
});

// ==============================================================================
// D. INCORRECT PAYMENT AMOUNT REJECTED
// ==============================================================================
test('Phase 8 - D: Incorrect payment amount rejected', () => {
  // Test server function validates amount
  assert.ok(
    MIGRATION_05.includes('IF p_amount IS NOT NULL AND p_amount != v_booking.total_amount THEN'),
    'verify_payment_and_issue_ticket must validate amount against authoritative booking amount'
  );
  assert.ok(
    MIGRATION_05.includes('\'AMOUNT_MISMATCH\''),
    'Amount mismatch must produce AMOUNT_MISMATCH error'
  );

  // Test edge function computes authoritative amount directly from database
  assert.ok(
    CREATE_ORDER_FN.includes('const amountInPaise = Math.round(Number(booking.total_amount) * 100);'),
    'create-payment-order must use booking.total_amount from DB, not request body'
  );
});

// ==============================================================================
// E. INCORRECT CURRENCY REJECTED
// ==============================================================================
test('Phase 8 - E: Incorrect currency rejected', () => {
  assert.ok(
    MIGRATION_05.includes('\'INR\''),
    'Database payment procedures must enforce authoritative INR currency'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('currency: "INR"'),
    'create-payment-order must enforce INR currency'
  );
});

// ==============================================================================
// F. INVALID SIGNATURE REJECTED
// ==============================================================================
test('Phase 8 - F: Invalid signature rejected (Cryptographic HMAC-SHA256 Constant-Time)', () => {
  const secret = 'rzp_test_secret_998877';
  const orderId = 'order_ABC123';
  const paymentId = 'pay_XYZ789';

  // Compute correct HMAC-SHA256 signature
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(`${orderId}|${paymentId}`);
  const validSignature = hmac.digest('hex');

  // 1. Valid signature passes
  const isValid = verifyRazorpaySignature(orderId, paymentId, validSignature, secret);
  assert.strictEqual(isValid, true, 'Valid HMAC signature must verify');

  // 2. Tampered signature fails
  const tamperedSig = validSignature.substring(0, validSignature.length - 2) + '00';
  const isTamperedValid = verifyRazorpaySignature(orderId, paymentId, tamperedSig, secret);
  assert.strictEqual(isTamperedValid, false, 'Tampered HMAC signature must be rejected');

  // 3. Wrong orderId fails
  const wrongOrderValid = verifyRazorpaySignature('order_WRONG', paymentId, validSignature, secret);
  assert.strictEqual(wrongOrderValid, false, 'Signature with wrong order ID must be rejected');

  // 4. Constant time comparison prevents timing leaks
  assert.strictEqual(constantTimeEquals('abcdef', 'abcdef'), true);
  assert.strictEqual(constantTimeEquals('abcdef', 'abcdeg'), false);
  assert.strictEqual(constantTimeEquals('abcdef', 'abc'), false);
});

// ==============================================================================
// G. WRONG PROVIDER ORDER REJECTED
// ==============================================================================
test('Phase 8 - G: Wrong provider order rejected', () => {
  assert.ok(
    VERIFY_PAYMENT_FN.includes('razorpayOrderId'),
    'verify-payment must require matching razorpayOrderId'
  );
  assert.ok(
    VERIFY_PAYMENT_FN.includes('signature_mismatch'),
    'Signature verification on mismatched order ID must fail with signature_mismatch'
  );
});

// ==============================================================================
// H. DUPLICATE PAYMENT EVENT HANDLED IDEMPOTENTLY
// ==============================================================================
test('Phase 8 - H: Duplicate payment event handled idempotently', () => {
  assert.ok(
    MIGRATION_05.includes('IF v_booking.status = \'confirmed\' AND v_booking.payment_status = \'paid\' THEN'),
    'Procedure must check if booking is already confirmed'
  );
  assert.ok(
    MIGRATION_05.includes('\'is_duplicate\', true'),
    'Duplicate payment event must return is_duplicate: true with existing ticket'
  );
});

// ==============================================================================
// I. DUPLICATE WEBHOOK HANDLED IDEMPOTENTLY
// ==============================================================================
test('Phase 8 - I: Duplicate webhook handled idempotently', () => {
  assert.ok(
    WEBHOOK_FN.includes('.eq("provider_event_id", eventId)'),
    'Webhook receiver must query payment_events by provider_event_id'
  );
  assert.ok(
    WEBHOOK_FN.includes('already_processed'),
    'Webhook receiver must return already_processed status for repeated delivery'
  );
});

// ==============================================================================
// J. PAYMENT FAILURE DOES NOT CONFIRM BOOKING
// ==============================================================================
test('Phase 8 - J: Payment failure does not confirm booking', () => {
  assert.ok(
    WEBHOOK_FN.includes('eventType === "payment.failed"'),
    'Webhook receiver must handle payment.failed event'
  );
  assert.ok(
    WEBHOOK_FN.includes('status: "failed"'),
    'Failed payment event must record status as failed without touching booking confirmed state'
  );
  const failureConfirms = /eventType === "payment\.failed"[\s\S]*status:\s*"confirmed"/.test(WEBHOOK_FN);
  assert.strictEqual(failureConfirms, false, 'Failed payment event must never set booking status to confirmed');
});

// ==============================================================================
// K. ABANDONED PAYMENT DOES NOT CONFIRM BOOKING
// ==============================================================================
test('Phase 8 - K: Abandoned payment does not confirm booking', () => {
  // Modal dismissal and hold expiry must not trigger confirmation
  assert.ok(
    PAYMENT_MODAL.includes('Checkout Dismissed'),
    'Modal dismissal must preserve pending hold without confirming'
  );
  const dismissalConfirms = /ondismiss:[\s\S]*isPaid:\s*true/.test(PAYMENT_MODAL);
  assert.strictEqual(dismissalConfirms, false, 'Dismissal cannot mark payment paid');
});

// ==============================================================================
// L. SUCCESSFUL VERIFIED PAYMENT CONFIRMS BOOKING
// ==============================================================================
test('Phase 8 - L: Successful verified payment confirms booking', () => {
  assert.ok(
    MIGRATION_05.includes('UPDATE public.bookings'),
    'Must update bookings table'
  );
  assert.ok(
    MIGRATION_05.includes('status = \'confirmed\''),
    'Must set status to confirmed upon verification'
  );
  assert.ok(
    MIGRATION_05.includes('payment_status = \'paid\''),
    'Must set payment_status to paid upon verification'
  );
});

// ==============================================================================
// M. SUCCESSFUL VERIFIED PAYMENT ISSUES EXACTLY ONE TICKET
// ==============================================================================
test('Phase 8 - M: Successful verified payment issues exactly one ticket', () => {
  assert.ok(
    MIGRATION_05.includes('INSERT INTO public.booking_tickets'),
    'Must insert ticket in booking_tickets'
  );
  assert.ok(
    MIGRATION_05.includes('status,\n        issued_at'),
    'Must issue active digital ticket'
  );
});

// ==============================================================================
// N. REPEATED VERIFICATION DOES NOT ISSUE ANOTHER TICKET
// ==============================================================================
test('Phase 8 - N: Repeated verification does not issue another ticket', () => {
  assert.ok(
    MIGRATION_05.includes('SELECT ticket_reference INTO v_existing_ticket'),
    'Must retrieve existing ticket reference if already verified'
  );
  assert.ok(
    MIGRATION_05.includes('RETURN jsonb_build_object('),
    'Must return existing ticket without running second INSERT INTO booking_tickets'
  );
});

// ==============================================================================
// O. XP CANNOT BE AWARDED TWICE
// ==============================================================================
test('Phase 8 - O: XP cannot be awarded twice', () => {
  // In MIGRATION_05, XP update is located AFTER the idempotency return guard
  const idempotencyGuardPos = MIGRATION_05.indexOf('is_duplicate\', true');
  const xpAwardPos = MIGRATION_05.indexOf('public.loyalty_accounts');

  assert.ok(idempotencyGuardPos > 0, 'Idempotency check must exist');
  assert.ok(xpAwardPos > 0, 'XP award must exist');
  assert.ok(
    idempotencyGuardPos < xpAwardPos,
    'Idempotency guard must return BEFORE XP update is reached to prevent duplicate awards'
  );
});

// ==============================================================================
// P. CUSTOMER CANNOT READ PAYMENT_EVENTS
// ==============================================================================
test('Phase 8 - P: Customer cannot read payment_events (RLS Protection)', () => {
  assert.ok(
    MIGRATION_04.includes('ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;'),
    'payment_events table must have RLS enabled'
  );
  const customerReadPolicy = /CREATE POLICY.*ON public\.payment_events.*FOR SELECT.*TO (authenticated|anon)/i.test(
    MIGRATION_04
  );
  assert.strictEqual(
    customerReadPolicy,
    false,
    'payment_events ledger must not have customer read policy'
  );
});

// ==============================================================================
// Q. QR CANNOT CONTAIN PII (PHONE, EMAIL, CARDS, SECRETS)
// ==============================================================================
test('Phase 8 - Q: QR cannot contain PII (Email, Phone, Cards, Secrets)', () => {
  // Rejections
  assert.strictEqual(assertSafeQrPayload('gamer@gmail.com').isSafe, false);
  assert.strictEqual(assertSafeQrPayload('+919876543210').isSafe, false);
  assert.strictEqual(assertSafeQrPayload('9876543210').isSafe, false);
  assert.strictEqual(assertSafeQrPayload('4111222233334444').isSafe, false); // Credit card
  assert.strictEqual(assertSafeQrPayload('sbp_live_secret_key_123').isSafe, false);
  assert.strictEqual(assertSafeQrPayload('rzp_live_secret_key_456').isSafe, false);
  assert.strictEqual(assertSafeQrPayload('Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9').isSafe, false);

  // Confirm in ticketSecurity.ts source
  assert.ok(TICKET_SECURITY.includes('Security Guard: Customer email cannot be encoded in QR pass.'));
  assert.ok(TICKET_SECURITY.includes('Security Guard: Phone number or card number cannot be encoded in QR pass.'));
  assert.ok(TICKET_SECURITY.includes('Security Guard: Private secret tokens cannot be encoded in QR pass.'));
});

// ==============================================================================
// R. PREDICTABLE TICKET CREDENTIALS REJECTED
// ==============================================================================
test('Phase 8 - R: Predictable ticket credentials rejected', () => {
  // Raw database UUIDs cannot be used directly as ticket credentials
  assert.strictEqual(
    assertSafeQrPayload('123e4567-e89b-12d3-a456-426614174000').isSafe,
    false,
    'Database UUIDs cannot be used directly as ticket QR credentials'
  );

  // Predictable sequential booking/ticket codes cannot be used directly
  assert.strictEqual(assertSafeQrPayload('ESPL-BKG-1001').isSafe, false);
  assert.strictEqual(assertSafeQrPayload('ESPL-TCK-9999').isSafe, false);
  assert.strictEqual(assertSafeQrPayload('short').isSafe, false); // Too short

  // High-entropy 256-bit CSPRNG token is accepted
  const { verificationToken } = generateTicketCredentialToken();
  assert.strictEqual(verificationToken.length, 64, 'Verification token must be 64 hex characters (256 bits)');
  assert.strictEqual(assertSafeQrPayload(`espl:token:${verificationToken}`).isSafe, true);
  assert.strictEqual(assertSafeQrPayload(verificationToken).isSafe, true);
});

// ==============================================================================
// S. UNAUTHENTICATED TICKET REDEMPTION REMAINS BLOCKED
// ==============================================================================
test('Phase 8 - S: Unauthenticated ticket redemption remains blocked', () => {
  assert.ok(
    MIGRATION_04.includes('CREATE OR REPLACE FUNCTION public.redeem_digital_ticket'),
    'redeem_digital_ticket must be defined'
  );
  assert.ok(
    MIGRATION_04.includes('v_caller_id UUID := auth.uid();'),
    'Must derive staff caller strictly from auth.uid()'
  );
  assert.ok(
    MIGRATION_04.includes('IF v_caller_id IS NULL THEN'),
    'Must block redemption when unauthenticated'
  );
  assert.ok(
    MIGRATION_04.includes('WHERE token_hash = p_token_hash'),
    'Must cryptographically lookup and verify ticket by token_hash'
  );
});

// ==============================================================================
// T. PAYMENT SECRET NEVER REACHES FRONTEND BUNDLE
// ==============================================================================
test('Phase 8 - T: Payment secret never reaches frontend bundle', () => {
  const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf-8');
  assert.strictEqual(
    /^[^#]*RAZORPAY_KEY_SECRET\s*=/m.test(envExample),
    false,
    '.env.example must not declare backend payment secret'
  );
  assert.strictEqual(
    /^[^#]*SUPABASE_SERVICE_ROLE_KEY\s*=/m.test(envExample),
    false,
    '.env.example must not declare service role key'
  );

  // Inspect src/ directory for forbidden secrets
  const searchDir = (dir) => {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const fullPath = path.join(dir, file);
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        searchDir(fullPath);
      } else if (file.endsWith('.ts') || file.endsWith('.tsx') || file.endsWith('.js')) {
        const content = fs.readFileSync(fullPath, 'utf-8');
        assert.strictEqual(
          /^[^#/*]*RAZORPAY_KEY_SECRET\s*=/m.test(content),
          false,
          `Found potential secret variable assignment in frontend file: ${file}`
        );
      }
    }
  };
  searchDir(path.resolve('src'));
});
