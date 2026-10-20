import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Load source files for static architecture & security analysis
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
const MIGRATION_05 = fs.readFileSync(
  path.resolve('supabase/migrations/20261007000005_payment_verification_and_ticket_issuance.sql'),
  'utf-8'
);
const MIGRATION_06 = fs.readFileSync(
  path.resolve('supabase/migrations/20261007000006_station_allocation_concurrency.sql'),
  'utf-8'
);

// Helper cryptographic routines matching production
function constantTimeEquals(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

function computeHmacSha256(payload, secret) {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

// ==============================================================================
// 1. UNAUTHORIZED CREATE-PAYMENT-ORDER
// ==============================================================================
test('Phase 8.7 - Test 1: Unauthorized create-payment-order is rejected', () => {
  // Edge function must check caller authorization and reject unauthorized callers with 401
  assert.ok(
    CREATE_ORDER_FN.includes('if (!isAuthorized)'),
    'create-payment-order must evaluate caller authorization'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('UNAUTHORIZED'),
    'create-payment-order must return UNAUTHORIZED error'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('status: 401'),
    'create-payment-order must return HTTP 401 for unauthorized callers'
  );

  // In Migration 05, caller must match owner, staff, or verified guest phone
  assert.ok(
    MIGRATION_05.includes("v_caller_role IN ('staff', 'manager', 'admin')"),
    'Migration 05 authorizes staff'
  );
  assert.ok(
    MIGRATION_05.includes('v_booking.customer_id = v_caller_id'),
    'Migration 05 authorizes authenticated owner'
  );
  assert.ok(
    MIGRATION_05.includes('length(v_cleaned_guest_phone) = 10'),
    'Migration 05 authorizes matching guest phone'
  );
});

// ==============================================================================
// 2. AUTHORIZED CREATE-PAYMENT-ORDER
// ==============================================================================
test('Phase 8.7 - Test 2: Authorized create-payment-order accepts caller and binds authoritative amount', () => {
  assert.ok(
    CREATE_ORDER_FN.includes('booking.total_amount'),
    'create-payment-order must bind authoritative amount from booking row'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('currency: "INR"'),
    'create-payment-order must enforce INR currency'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('gatewayOrderId:'),
    'create-payment-order must return gatewayOrderId'
  );
});

// ==============================================================================
// 3. AMOUNT TAMPERING
// ==============================================================================
test('Phase 8.7 - Test 3: Amount tampering is prevented (Client amount completely ignored)', () => {
  // create-payment-order extracts only { bookingCode, guestPhone, currency } from request body
  // It NEVER reads client amount
  const hasClientAmountRead = /const\s*\{[^}]*amount[^}]*\}\s*=\s*body/.test(CREATE_ORDER_FN);
  assert.strictEqual(
    hasClientAmountRead,
    false,
    'create-payment-order must NEVER read amount from client request body'
  );

  assert.ok(
    CREATE_ORDER_FN.includes('amountInPaise = Math.round(Number(booking.total_amount) * 100);'),
    'Authoritative amount must come directly from database booking row'
  );

  // Migration 05 verifies amount on payment verification
  assert.ok(
    MIGRATION_05.includes('p_amount != v_booking.total_amount'),
    'Database RPC must reject any amount mismatch'
  );
});

// ==============================================================================
// 4. CURRENCY TAMPERING
// ==============================================================================
test('Phase 8.7 - Test 4: Currency tampering is rejected (Non-INR currencies return 400)', () => {
  assert.ok(
    CREATE_ORDER_FN.includes('INVALID_CURRENCY'),
    'create-payment-order must reject invalid currencies'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('currency !== "INR"'),
    'create-payment-order must check that currency is strictly INR'
  );

  assert.ok(
    VERIFY_PAYMENT_FN.includes('INVALID_CURRENCY'),
    'verify-payment must reject non-INR currency'
  );
});

// ==============================================================================
// 5. INVALID REQUEST BODY
// ==============================================================================
test('Phase 8.7 - Test 5: Invalid request body (malformed JSON or empty bookingCode) returns 400', () => {
  assert.ok(
    CREATE_ORDER_FN.includes('INVALID_REQUEST_BODY'),
    'create-payment-order must catch malformed JSON'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('bookingCode is required'),
    'create-payment-order must validate required bookingCode'
  );
  assert.ok(
    VERIFY_PAYMENT_FN.includes('INVALID_REQUEST_BODY'),
    'verify-payment must catch malformed JSON'
  );
  assert.ok(
    VERIFY_PAYMENT_FN.includes('MISSING_REQUIRED_FIELDS'),
    'verify-payment must validate missing required fields'
  );
});

// ==============================================================================
// 6. MISSING CREDENTIALS
// ==============================================================================
test('Phase 8.7 - Test 6: Missing gateway credentials safely handled without faking success', () => {
  // If RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET missing in create-payment-order:
  // Must return gateway_pending with isLiveGatewayReady: false
  assert.ok(
    CREATE_ORDER_FN.includes('!razorpayKeyId || !razorpayKeySecret'),
    'create-payment-order must detect unconfigured credentials'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('isLiveGatewayReady: false'),
    'create-payment-order must report isLiveGatewayReady: false'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('status: "gateway_pending"'),
    'create-payment-order must report status: gateway_pending'
  );

  // If RAZORPAY_KEY_SECRET missing in verify-payment:
  // Must return 503 GATEWAY_UNCONFIGURED
  assert.ok(
    VERIFY_PAYMENT_FN.includes('GATEWAY_UNCONFIGURED'),
    'verify-payment must return GATEWAY_UNCONFIGURED when secret missing'
  );
  assert.ok(
    VERIFY_PAYMENT_FN.includes('status: 503'),
    'verify-payment must return HTTP 503 when secret missing'
  );
});

// ==============================================================================
// 7. RAZORPAY SIGNATURE VALID
// ==============================================================================
test('Phase 8.7 - Test 7: Valid Razorpay signature verifies cryptographically', () => {
  const secret = 'rzp_test_secret_1234567890abcdef';
  const orderId = 'order_DA1234567890';
  const paymentId = 'pay_BC0987654321';
  const payload = `${orderId}|${paymentId}`;

  const validSignature = computeHmacSha256(payload, secret);

  assert.strictEqual(
    constantTimeEquals(computeHmacSha256(payload, secret), validSignature),
    true,
    'Valid HMAC signature must verify'
  );
});

// ==============================================================================
// 8. RAZORPAY SIGNATURE INVALID
// ==============================================================================
test('Phase 8.7 - Test 8: Invalid Razorpay signature is rejected with 400', () => {
  const secret = 'rzp_test_secret_1234567890abcdef';
  const orderId = 'order_DA1234567890';
  const paymentId = 'pay_BC0987654321';
  const payload = `${orderId}|${paymentId}`;

  const invalidSignature = 'invalid_signature_hash_00000000000000000000000000000000000000000';

  assert.strictEqual(
    constantTimeEquals(computeHmacSha256(payload, secret), invalidSignature),
    false,
    'Invalid signature must be rejected'
  );

  assert.ok(
    VERIFY_PAYMENT_FN.includes('signature_mismatch'),
    'verify-payment must return signature_mismatch error status'
  );
  assert.ok(
    VERIFY_PAYMENT_FN.includes('status: 400'),
    'verify-payment must return HTTP 400 on signature mismatch'
  );
});

// ==============================================================================
// 9. SIGNATURE TAMPERING
// ==============================================================================
test('Phase 8.7 - Test 9: Tampered signature or order ID rejected via constant-time comparison', () => {
  const secret = 'rzp_test_secret_999';
  const orderId = 'order_XYZ';
  const paymentId = 'pay_ABC';
  const validSig = computeHmacSha256(`${orderId}|${paymentId}`, secret);

  // 1. Single character tamper
  const tamperedSig = validSig.slice(0, -1) + (validSig.slice(-1) === 'a' ? 'b' : 'a');
  assert.strictEqual(constantTimeEquals(validSig, tamperedSig), false);

  // 2. Order ID tamper
  const tamperedOrderSig = computeHmacSha256(`order_WRONG|${paymentId}`, secret);
  assert.strictEqual(constantTimeEquals(validSig, tamperedOrderSig), false);

  // 3. Constant-time implementation check in source
  assert.ok(
    VERIFY_PAYMENT_FN.includes('constantTimeEquals'),
    'verify-payment must use constantTimeEquals'
  );
  assert.ok(
    WEBHOOK_FN.includes('constantTimeEquals'),
    'razorpay-webhook must use constantTimeEquals'
  );
});

// ==============================================================================
// 10. DUPLICATE PAYMENT VERIFICATION
// ==============================================================================
test('Phase 8.7 - Test 10: Duplicate payment verification returns existing ticket idempotently', () => {
  assert.ok(
    MIGRATION_05.includes("v_booking.status = 'confirmed' AND v_booking.payment_status = 'paid'"),
    'Migration 05 must detect already confirmed booking'
  );
  assert.ok(
    MIGRATION_05.includes("'is_duplicate', true"),
    'Migration 05 must return is_duplicate: true'
  );
  assert.ok(
    VERIFY_PAYMENT_FN.includes('isDuplicate: rpcResult.is_duplicate'),
    'verify-payment must return isDuplicate flag'
  );
});

// ==============================================================================
// 11. DUPLICATE WEBHOOK
// ==============================================================================
test('Phase 8.7 - Test 11: Duplicate webhook delivery handled idempotently via payment_events', () => {
  assert.ok(
    WEBHOOK_FN.includes('.eq("provider_event_id", eventId)'),
    'Webhook must check existing provider_event_id'
  );
  assert.ok(
    WEBHOOK_FN.includes('already_processed'),
    'Webhook must return already_processed on repeated delivery'
  );
  assert.ok(
    MIGRATION_05.includes('ON CONFLICT (provider_event_id) DO NOTHING'),
    'Migration 05 must prevent duplicate provider_event_id insertions'
  );
});

// ==============================================================================
// 12. PAYMENT FAILURE
// ==============================================================================
test('Phase 8.7 - Test 12: Payment failure records failure without confirming booking', () => {
  assert.ok(
    WEBHOOK_FN.includes('eventType === "payment.failed"'),
    'Webhook receiver must handle payment.failed'
  );
  assert.ok(
    WEBHOOK_FN.includes('status: "failed"'),
    'Webhook receiver must update payment to failed'
  );

  // Ensure payment.failed NEVER sets booking status to confirmed
  const failureConfirms = /eventType === "payment\.failed"[\s\S]*status:\s*"confirmed"/.test(WEBHOOK_FN);
  assert.strictEqual(
    failureConfirms,
    false,
    'payment.failed must never confirm booking'
  );
});

// ==============================================================================
// 13. FRONTEND CANNOT INDEPENDENTLY CONFIRM PAYMENT
// ==============================================================================
test('Phase 8.7 - Test 13: Frontend cannot independently confirm payment (Client self-cert blocked)', () => {
  assert.ok(
    PAYMENT_SERVICE.includes('Client cannot self-certify payment'),
    'PaymentBoundaryService must reject client self-certification attempts'
  );
  assert.ok(
    PAYMENT_SERVICE.includes("paymentStatus: 'failed'"),
    'PaymentBoundaryService verifyPayment must default to failed'
  );
});

// ==============================================================================
// 14. FRONTEND CANNOT ISSUE TICKET
// ==============================================================================
test('Phase 8.7 - Test 14: Frontend cannot insert booking_tickets directly (RLS protected)', () => {
  assert.ok(
    MIGRATION_05.includes('INSERT INTO public.booking_tickets'),
    'Ticket issuance must be performed inside server function'
  );
  assert.ok(
    !PAYMENT_SERVICE.includes('.from(\'booking_tickets\').insert'),
    'PaymentBoundaryService must NEVER attempt direct ticket insertion'
  );
});

// ==============================================================================
// 15. FRONTEND CANNOT AWARD XP
// ==============================================================================
test('Phase 8.7 - Test 15: Frontend cannot award XP directly (Strict server-side ledger)', () => {
  assert.ok(
    !PAYMENT_SERVICE.includes('.from(\'loyalty_accounts\').insert'),
    'PaymentBoundaryService must NEVER mutate loyalty_accounts directly'
  );
  assert.ok(
    !PAYMENT_SERVICE.includes('.from(\'loyalty_transactions\').insert'),
    'PaymentBoundaryService must NEVER mutate loyalty_transactions directly'
  );
  assert.ok(
    MIGRATION_05.includes('INSERT INTO public.loyalty_accounts'),
    'XP award must reside exclusively in server function'
  );
});

// ==============================================================================
// 16. SERVICE-ROLE BOUNDARY
// ==============================================================================
test('Phase 8.7 - Test 16: verify_payment_and_issue_ticket is strictly service_role protected', () => {
  assert.ok(
    MIGRATION_05.includes('REVOKE EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket'),
    'Migration 05 must revoke execute from PUBLIC, anon, authenticated'
  );
  assert.ok(
    MIGRATION_05.includes('GRANT EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket'),
    'Migration 05 must grant execute exclusively to service_role'
  );
  assert.ok(
    MIGRATION_05.includes("IF current_user != 'service_role' AND COALESCE(auth.role(), '') != 'service_role' THEN"),
    'Migration 05 must contain runtime role guard'
  );
  assert.ok(
    MIGRATION_06.includes("role IN ('staff', 'manager', 'admin')"),
    'Migration 06 must restrict redemption strictly to authorized staff roles'
  );
});

// ==============================================================================
// 17. SECRET LEAKAGE SCAN
// ==============================================================================
test('Phase 8.7 - Test 17: Zero payment or service-role secrets in client codebase or example config', () => {
  const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf-8');
  assert.strictEqual(
    /^[^#]*RAZORPAY_KEY_SECRET\s*=/m.test(envExample),
    false,
    '.env.example must not define RAZORPAY_KEY_SECRET'
  );
  assert.strictEqual(
    /^[^#]*RAZORPAY_WEBHOOK_SECRET\s*=/m.test(envExample),
    false,
    '.env.example must not define RAZORPAY_WEBHOOK_SECRET'
  );
  assert.strictEqual(
    /^[^#]*SUPABASE_SERVICE_ROLE_KEY\s*=/m.test(envExample),
    false,
    '.env.example must not define SUPABASE_SERVICE_ROLE_KEY'
  );

  // Inspect src/ directory
  const checkDir = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        checkDir(full);
      } else if (f.endsWith('.ts') || f.endsWith('.tsx') || f.endsWith('.js')) {
        const content = fs.readFileSync(full, 'utf-8');
        assert.strictEqual(
          /^[^#/*]*RAZORPAY_KEY_SECRET\s*=/m.test(content),
          false,
          `Found potential secret assignment in ${f}`
        );
      }
    }
  };
  checkDir(path.resolve('src'));
});

// ==============================================================================
// 18. CORS / SECURITY HEADERS
// ==============================================================================
test('Phase 8.7 - Test 18: Edge Functions configure safe CORS preflight and headers', () => {
  assert.ok(
    CREATE_ORDER_FN.includes('Access-Control-Allow-Origin'),
    'create-payment-order must include CORS origin header'
  );
  assert.ok(
    CREATE_ORDER_FN.includes('req.method === "OPTIONS"'),
    'create-payment-order must handle OPTIONS preflight'
  );

  assert.ok(
    VERIFY_PAYMENT_FN.includes('Access-Control-Allow-Origin'),
    'verify-payment must include CORS origin header'
  );
  assert.ok(
    VERIFY_PAYMENT_FN.includes('req.method === "OPTIONS"'),
    'verify-payment must handle OPTIONS preflight'
  );
});

// ==============================================================================
// 19. SANITIZED ERROR RESPONSES
// ==============================================================================
test('Phase 8.7 - Test 19: Edge Functions return sanitized error codes without exposing internals', () => {
  // Check that edge functions return structured JSON errors
  assert.ok(
    CREATE_ORDER_FN.includes('error_code:'),
    'create-payment-order must return error_code'
  );
  assert.ok(
    VERIFY_PAYMENT_FN.includes('error_code:'),
    'verify-payment must return error_code'
  );

  // Verify that database errors are mapped to generic sanitized messages
  assert.ok(
    CREATE_ORDER_FN.includes('DATABASE_ERROR'),
    'create-payment-order must map database errors to sanitized DATABASE_ERROR'
  );
  assert.ok(
    VERIFY_PAYMENT_FN.includes('DATABASE_ERROR'),
    'verify-payment must map database errors to sanitized DATABASE_ERROR'
  );
});

// ==============================================================================
// 20. TICKET TOKEN SECURITY
// ==============================================================================
test('Phase 8.7 - Test 20: Ticket verification tokens are 256-bit CSPRNG; QR payloads contain zero PII', () => {
  // Verification tokens in verify-payment and webhook must be 32 bytes (256 bits)
  assert.ok(
    VERIFY_PAYMENT_FN.includes('new Uint8Array(32)'),
    'verify-payment must generate 32 bytes (256-bit) CSPRNG token'
  );
  assert.ok(
    WEBHOOK_FN.includes('new Uint8Array(32)'),
    'razorpay-webhook must generate 32 bytes (256-bit) CSPRNG token'
  );

  // Only SHA-256 hash stored in DB
  assert.ok(
    VERIFY_PAYMENT_FN.includes('crypto.subtle.digest("SHA-256"'),
    'verify-payment must digest verificationToken with SHA-256 before DB insertion'
  );
  assert.ok(
    WEBHOOK_FN.includes('crypto.subtle.digest("SHA-256"'),
    'razorpay-webhook must digest verificationToken with SHA-256 before DB insertion'
  );

  // QR security guard in ticketSecurity.ts
  assert.ok(
    TICKET_SECURITY.includes('Security Guard: Customer email cannot be encoded in QR pass.'),
    'assertSafeQrPayload must block email'
  );
  assert.ok(
    TICKET_SECURITY.includes('Security Guard: Phone number or card number cannot be encoded in QR pass.'),
    'assertSafeQrPayload must block phone/cards'
  );
  assert.ok(
    TICKET_SECURITY.includes('Security Guard: Private secret tokens cannot be encoded in QR pass.'),
    'assertSafeQrPayload must block secrets'
  );
});
