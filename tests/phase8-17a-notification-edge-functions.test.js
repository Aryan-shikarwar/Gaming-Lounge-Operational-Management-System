/**
 * Phase 8.17A — Notification Edge Functions & Delivery System Tests
 * 
 * Verifies:
 * 1. Mock-provider success, configurable failure modes, and zero live delivery claim.
 * 2. Missing or invalid worker authorization guards and constant-time token comparison.
 * 3. Strict consent checks: missing preference record blocks external dispatch.
 * 4. Opted-out recipients blocked from dispatch.
 * 5. Unapproved templates blocked from dispatch (draft/pending Meta templates suppressed).
 * 6. Idempotent queue processing, concurrency locking, and duplicate prevention.
 * 7. Retryable versus terminal provider failures and exponential backoff calculations.
 * 8. Valid, invalid, and tampered webhook signatures (HMAC-SHA256, constant-time).
 * 9. Malformed webhook payloads and payload parsing boundaries.
 * 10. Duplicate webhook event handling via provider_event_id deduplication.
 * 11. Inbound STOP/UNSUBSCRIBE requests using trusted server-side opt-out procedure.
 * 12. Webhook GET handshake verification and security boundaries.
 * 13. Zero secrets exposed in logs, client bundles, or test fixtures.
 * 14. Static code inspection of Edge Function entry points and Migration 11 contract integrity.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Shared modules under test
import { constantTimeEquals, computeHmacSha256, verifyMetaHubSignature } from '../supabase/functions/_shared/crypto.ts';
import { MockNotificationProvider } from '../supabase/functions/_shared/providers/mockProvider.ts';
import { WhatsAppCloudProvider } from '../supabase/functions/_shared/providers/whatsappCloudProvider.ts';
import { getNotificationProvider } from '../supabase/functions/_shared/providers/index.ts';
import {
  evaluateConsent,
  evaluateTemplateEligibility,
  calculateNextRetry,
  sanitizePayload
} from '../supabase/functions/_shared/outboxProcessor.ts';
import {
  handleWebhookVerification,
  parseWebhookPayload,
  normalizeE164Phone,
  processWebhookEvents,
  OPT_OUT_KEYWORDS
} from '../supabase/functions/_shared/webhookProcessor.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const OUTBOX_WORKER_SRC = fs.readFileSync(
  path.join(rootDir, 'supabase/functions/process-notification-outbox/index.ts'),
  'utf8'
);
const WEBHOOK_SRC = fs.readFileSync(
  path.join(rootDir, 'supabase/functions/whatsapp-webhook/index.ts'),
  'utf8'
);
const MIGRATION_11_SRC = fs.readFileSync(
  path.join(rootDir, 'supabase/migrations/20261011000011_notification_outbox_preferences.sql'),
  'utf8'
);

// ==============================================================================
// SUITE 1: MOCK PROVIDER SPECIFICATION & FAILURE MODES
// ==============================================================================

test('Phase 8.17A - Test 1.1: Mock provider default success returns realistic ID and isMock flag', async () => {
  const provider = new MockNotificationProvider();
  assert.strictEqual(provider.name, 'mock');

  const result = await provider.sendTemplateMessage({
    toPhone: '+919876543210',
    templateCode: 'espl_booking_confirmed',
    metaTemplateName: 'espl_booking_confirmed_v1',
    locale: 'en',
    category: 'utility',
    headerType: 'none',
    payload: { customer_name: 'Aditya', booking_code: 'ESPL-101' },
    idempotencyKey: 'idem_test_001'
  });

  assert.strictEqual(result.success, true);
  assert.strictEqual(result.provider, 'mock');
  assert.strictEqual(result.isMock, true);
  assert.strictEqual(result.status, 'dispatched');
  assert.ok(result.providerMessageId?.startsWith('mock_wamid_'), 'Message ID must have mock prefix');
  assert.strictEqual(provider.getSentMessages().length, 1);
  assert.strictEqual(provider.getSentMessages()[0].toPhone, '+919876543210');
});

test('Phase 8.17A - Test 1.2: Mock provider simulates retryable and terminal failures cleanly', async () => {
  const provider = new MockNotificationProvider({ mode: 'retryable_failure' });

  // Retryable failure
  const retryableRes = await provider.sendTemplateMessage({
    toPhone: '+919876543210',
    templateCode: 'espl_booking_confirmed',
    metaTemplateName: 'espl_booking_confirmed_v1',
    locale: 'en',
    category: 'utility',
    payload: {},
    idempotencyKey: 'idem_test_002'
  });

  assert.strictEqual(retryableRes.success, false);
  assert.strictEqual(retryableRes.retryable, true);
  assert.strictEqual(retryableRes.errorCode, 'SIMULATED_RATE_LIMIT');
  assert.strictEqual(retryableRes.isMock, true);

  // Switch to terminal failure
  provider.setMode('terminal_failure', 'INVALID_RECIPIENT_TEST', 'Custom terminal failure message');
  const terminalRes = await provider.sendTemplateMessage({
    toPhone: '+919876543210',
    templateCode: 'espl_booking_confirmed',
    metaTemplateName: 'espl_booking_confirmed_v1',
    locale: 'en',
    category: 'utility',
    payload: {},
    idempotencyKey: 'idem_test_003'
  });

  assert.strictEqual(terminalRes.success, false);
  assert.strictEqual(terminalRes.retryable, false);
  assert.strictEqual(terminalRes.errorCode, 'INVALID_RECIPIENT_TEST');
  assert.strictEqual(terminalRes.errorMessage, 'Custom terminal failure message');

  provider.clearSentMessages();
  assert.strictEqual(provider.getSentMessages().length, 0);
});

test('Phase 8.17A - Test 1.3: Provider factory defaults to mock provider safely', () => {
  const provider = getNotificationProvider({ envGetter: () => undefined });
  assert.strictEqual(provider.name, 'mock');
  assert.ok(provider instanceof MockNotificationProvider);
});

// ==============================================================================
// SUITE 2: WORKER AUTHORIZATION & ENTRYPOINT GUARDS
// ==============================================================================

test('Phase 8.17A - Test 2.1: process-notification-outbox enforces constant-time authorization check', () => {
  assert.ok(OUTBOX_WORKER_SRC.includes('verifyWorkerAuthorization'), 'Must define worker auth verifier');
  assert.ok(OUTBOX_WORKER_SRC.includes('NOTIFICATION_WORKER_SECRET'), 'Must check NOTIFICATION_WORKER_SECRET');
  assert.ok(OUTBOX_WORKER_SRC.includes('constantTimeEquals'), 'Must use constantTimeEquals to prevent timing attacks');
  assert.ok(OUTBOX_WORKER_SRC.includes('status: 401'), 'Must return HTTP 401 when unauthorized');
  assert.ok(OUTBOX_WORKER_SRC.includes('status: 405'), 'Must reject non-POST methods with HTTP 405');
});

test('Phase 8.17A - Test 2.2: constantTimeEquals resists timing side-channels and handles mismatches', () => {
  const secretA = 'secret_token_abcdef1234567890';
  const secretB = 'secret_token_abcdef1234567890';
  const secretC = 'secret_token_abcdef1234567899';
  const shortSecret = 'short';

  assert.strictEqual(constantTimeEquals(secretA, secretB), true);
  assert.strictEqual(constantTimeEquals(secretA, secretC), false);
  assert.strictEqual(constantTimeEquals(secretA, shortSecret), false);
  assert.strictEqual(constantTimeEquals('', ''), true);
  assert.strictEqual(constantTimeEquals('a', 'b'), false);
  // @ts-expect-error test non-string resilience
  assert.strictEqual(constantTimeEquals(null, 'secret'), false);
});

// ==============================================================================
// SUITE 3: CONSENT ENFORCEMENT & PREFERENCE BOUNDARIES
// ==============================================================================

test('Phase 8.17A - Test 3.1: Missing preference record blocks external dispatch (CONSENT_MISSING)', () => {
  // Recipient has no record in notification_preferences
  const check = evaluateConsent(null, 'transactional', 'whatsapp');
  assert.strictEqual(check.eligible, false);
  assert.strictEqual(check.suppressionReason, 'CONSENT_MISSING');

  const checkUndefined = evaluateConsent(undefined, 'operational', 'whatsapp');
  assert.strictEqual(checkUndefined.eligible, false);
  assert.strictEqual(checkUndefined.suppressionReason, 'CONSENT_MISSING');
});

test('Phase 8.17A - Test 3.2: Marketing consent requires explicit opt-in (marketing defaults to blocked)', () => {
  // Preference with transactional opt-in true, but marketing opt-in false
  const pref = {
    id: 'pref-001',
    user_id: 'user-001',
    recipient_phone: '+919876543210',
    whatsapp_transactional_opt_in: true,
    whatsapp_marketing_opt_in: false,
    in_app_opt_in: true,
    sms_opt_in: false,
    email_opt_in: false,
    consent_source: 'booking_checkout',
    consent_timestamp: new Date().toISOString(),
    opt_out_timestamp: null,
    opt_out_channel: null,
    opt_out_reason: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // Transactional is eligible
  const txCheck = evaluateConsent(pref, 'transactional', 'whatsapp');
  assert.strictEqual(txCheck.eligible, true);

  // Marketing is BLOCKED
  const mktCheck = evaluateConsent(pref, 'marketing', 'whatsapp');
  assert.strictEqual(mktCheck.eligible, false);
  assert.strictEqual(mktCheck.suppressionReason, 'MARKETING_CONSENT_MISSING');
});

// ==============================================================================
// SUITE 4: OPT-OUT RECIPIENTS BLOCKED
// ==============================================================================

test('Phase 8.17A - Test 4: Opted-out recipients are immediately suppressed', () => {
  const optedOutPref = {
    id: 'pref-002',
    user_id: 'user-002',
    recipient_phone: '+919876543211',
    whatsapp_transactional_opt_in: true,
    whatsapp_marketing_opt_in: true,
    in_app_opt_in: true,
    sms_opt_in: false,
    email_opt_in: false,
    consent_source: 'booking_checkout',
    consent_timestamp: new Date().toISOString(),
    opt_out_timestamp: new Date().toISOString(), // User previously opted out!
    opt_out_channel: 'whatsapp',
    opt_out_reason: 'inbound_stop',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  const check = evaluateConsent(optedOutPref, 'transactional', 'whatsapp');
  assert.strictEqual(check.eligible, false);
  assert.strictEqual(check.suppressionReason, 'RECIPIENT_OPTED_OUT');

  // Also check opt_out_channel match when timestamp not explicitly set
  const channelOptOutPref = { ...optedOutPref, opt_out_timestamp: null, opt_out_channel: 'all' };
  const channelCheck = evaluateConsent(channelOptOutPref, 'transactional', 'whatsapp');
  assert.strictEqual(channelCheck.eligible, false);
  assert.strictEqual(channelCheck.suppressionReason, 'CHANNEL_OPTED_OUT');
});

// ==============================================================================
// SUITE 5: UNAPPROVED TEMPLATES BLOCKED
// ==============================================================================

test('Phase 8.17A - Test 5: Unapproved or draft templates are blocked from dispatch', () => {
  const draftTemplate = {
    id: 'tmpl-001',
    template_code: 'espl_booking_confirmed',
    provider: 'meta_whatsapp',
    channel: 'whatsapp',
    purpose: 'transactional',
    category: 'utility',
    meta_template_name: 'espl_booking_confirmed_v1',
    locale: 'en',
    approval_status: 'draft', // Migration 11 seed status
    header_type: 'none',
    body_template: 'Hi {{customer_name}}...',
    permitted_variables: ['customer_name'],
    description: null,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // Draft template must be suppressed
  const draftCheck = evaluateTemplateEligibility(draftTemplate, 'whatsapp');
  assert.strictEqual(draftCheck.eligible, false);
  assert.strictEqual(draftCheck.failureReason, 'TEMPLATE_NOT_APPROVED_DRAFT');
  assert.strictEqual(draftCheck.isTerminal, true);

  // Inactive template must be suppressed
  const inactiveTemplate = { ...draftTemplate, approval_status: 'approved', is_active: false };
  const inactiveCheck = evaluateTemplateEligibility(inactiveTemplate, 'whatsapp');
  assert.strictEqual(inactiveCheck.eligible, false);
  assert.strictEqual(inactiveCheck.failureReason, 'TEMPLATE_INACTIVE');

  // Approved and active template is eligible
  const approvedTemplate = { ...draftTemplate, approval_status: 'approved', is_active: true };
  const approvedCheck = evaluateTemplateEligibility(approvedTemplate, 'whatsapp');
  assert.strictEqual(approvedCheck.eligible, true);
});

// ==============================================================================
// SUITE 6: IDEMPOTENT QUEUE PROCESSING & CONCURRENCY
// ==============================================================================

test('Phase 8.17A - Test 6: Idempotent queue contracts and duplicate prevention', () => {
  // Verify Migration 11 unique constraints
  assert.ok(
    MIGRATION_11_SRC.includes('idempotency_key TEXT UNIQUE NOT NULL'),
    'notification_outbox must enforce UNIQUE idempotency_key'
  );
  assert.ok(
    MIGRATION_11_SRC.includes('provider_event_id TEXT UNIQUE'),
    'notification_logs must enforce UNIQUE provider_event_id'
  );
  assert.ok(
    MIGRATION_11_SRC.includes('ON CONFLICT (idempotency_key) DO NOTHING'),
    'enqueue_notification must protect against duplicate enqueueing'
  );

  // Verify worker performs optimistic concurrency transition
  assert.ok(
    OUTBOX_WORKER_SRC.includes('processOutboxBatch'),
    'process-notification-outbox must call processOutboxBatch'
  );
});

// ==============================================================================
// SUITE 7: RETRYABLE VS TERMINAL PROVIDER FAILURES
// ==============================================================================

test('Phase 8.17A - Test 7.1: Exponential backoff delay calculation', () => {
  const baseBackoff = 60; // 60s
  const now = Date.now();

  const retry0 = new Date(calculateNextRetry(0, baseBackoff)).getTime();
  const retry1 = new Date(calculateNextRetry(1, baseBackoff)).getTime();
  const retry2 = new Date(calculateNextRetry(2, baseBackoff)).getTime();
  const retry3 = new Date(calculateNextRetry(3, baseBackoff)).getTime();

  // Retry 0: ~60s
  assert.ok(Math.abs(retry0 - (now + 60_000)) < 1000, 'Retry 0 should delay ~60s');
  // Retry 1: ~120s
  assert.ok(Math.abs(retry1 - (now + 120_000)) < 1000, 'Retry 1 should delay ~120s');
  // Retry 2: ~240s
  assert.ok(Math.abs(retry2 - (now + 240_000)) < 1000, 'Retry 2 should delay ~240s');
  // Retry 3: ~480s
  assert.ok(Math.abs(retry3 - (now + 480_000)) < 1000, 'Retry 3 should delay ~480s');
});

test('Phase 8.17A - Test 7.2: WhatsApp Cloud Provider error classification', () => {
  // 429 Rate Limit is retryable
  const rateLimit = WhatsAppCloudProvider.classifyError(429);
  assert.strictEqual(rateLimit.retryable, true);
  assert.strictEqual(rateLimit.code, 'RATE_LIMIT_EXCEEDED');

  // 503 Server Error is retryable
  const serverError = WhatsAppCloudProvider.classifyError(503);
  assert.strictEqual(serverError.retryable, true);
  assert.strictEqual(serverError.code, 'META_SERVER_ERROR');

  // 400 Bad Request is terminal
  const badRequest = WhatsAppCloudProvider.classifyError(400);
  assert.strictEqual(badRequest.retryable, false);

  // Meta 131026 Undeliverable is terminal
  const undeliverable = WhatsAppCloudProvider.classifyError(400, 131026);
  assert.strictEqual(undeliverable.retryable, false);
  assert.strictEqual(undeliverable.code, 'RECIPIENT_UNDELIVERABLE');

  // Meta 132000 Template Not Found is terminal
  const tmplNotFound = WhatsAppCloudProvider.classifyError(400, 132000);
  assert.strictEqual(tmplNotFound.retryable, false);
  assert.strictEqual(tmplNotFound.code, 'META_TEMPLATE_NOT_FOUND');
});

test('Phase 8.17A - Test 7.3: WhatsApp Cloud Provider formats Meta template payload correctly', () => {
  const provider = new WhatsAppCloudProvider({
    phoneNumberId: '123456789012345',
    accessToken: 'test_access_token_dummy',
    dryRunOnly: true
  });

  const payload = provider.buildApiPayload({
    toPhone: '+919876543210',
    templateCode: 'espl_booking_confirmed',
    metaTemplateName: 'espl_booking_confirmed_v1',
    locale: 'en',
    category: 'utility',
    headerType: 'none',
    payload: { customer_name: 'Aditya', booking_code: 'ESPL-999' },
    idempotencyKey: 'idem_999'
  });

  assert.strictEqual(payload.messaging_product, 'whatsapp');
  assert.strictEqual(payload.recipient_type, 'individual');
  assert.strictEqual(payload.to, '919876543210'); // Must be numeric digits without '+'
  assert.strictEqual(payload.type, 'template');
  // @ts-expect-error inspect template name
  assert.strictEqual(payload.template.name, 'espl_booking_confirmed_v1');
});

// ==============================================================================
// SUITE 8: WEBHOOK SIGNATURE VERIFICATION (VALID, INVALID, TAMPERED)
// ==============================================================================

test('Phase 8.17A - Test 8.1: Valid Meta webhook signature verifies cryptographically', async () => {
  const secret = 'meta_test_app_secret_12345';
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  const signature = await computeHmacSha256(rawBody, secret);
  const header = `sha256=${signature}`;

  const check = await verifyMetaHubSignature(rawBody, header, secret);
  assert.strictEqual(check.valid, true);
});

test('Phase 8.17A - Test 8.2: Tampered payload, bad secret, or missing header rejected', async () => {
  const secret = 'meta_test_app_secret_12345';
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const validSignature = await computeHmacSha256(rawBody, secret);
  const validHeader = `sha256=${validSignature}`;

  // 1. Missing header
  const missingHeader = await verifyMetaHubSignature(rawBody, null, secret);
  assert.strictEqual(missingHeader.valid, false);
  assert.strictEqual(missingHeader.reason, 'MISSING_SIGNATURE_HEADER');

  // 2. Tampered payload
  const tamperedBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ tampered: true }] });
  const tamperedCheck = await verifyMetaHubSignature(tamperedBody, validHeader, secret);
  assert.strictEqual(tamperedCheck.valid, false);
  assert.strictEqual(tamperedCheck.reason, 'SIGNATURE_MISMATCH');

  // 3. Invalid prefix
  const badPrefix = await verifyMetaHubSignature(rawBody, `sha1=${validSignature}`, secret);
  assert.strictEqual(badPrefix.valid, false);
  assert.strictEqual(badPrefix.reason, 'INVALID_SIGNATURE_PREFIX');

  // 4. Missing app secret fails closed
  const noSecret = await verifyMetaHubSignature(rawBody, validHeader, '');
  assert.strictEqual(noSecret.valid, false);
  assert.strictEqual(noSecret.reason, 'APP_SECRET_UNCONFIGURED');
});

// ==============================================================================
// SUITE 9: MALFORMED WEBHOOK PAYLOADS
// ==============================================================================

test('Phase 8.17A - Test 9: Malformed JSON or invalid webhook structure rejected with 400', () => {
  // 1. Malformed JSON
  const invalidJson = parseWebhookPayload('not-a-valid-json-string');
  assert.strictEqual(invalidJson.valid, false);
  assert.ok(invalidJson.error?.includes('Malformed JSON'));

  // 2. Unrecognized object type
  const badObject = parseWebhookPayload(JSON.stringify({ object: 'user_profile' }));
  assert.strictEqual(badObject.valid, false);
  assert.strictEqual(badObject.error, 'Unrecognized webhook object type.');

  // 3. Missing entry array
  const missingEntry = parseWebhookPayload(JSON.stringify({ object: 'whatsapp_business_account' }));
  assert.strictEqual(missingEntry.valid, false);
  assert.strictEqual(missingEntry.error, 'Missing or invalid entry array.');

  // 4. Valid empty payload parses cleanly
  const validEmpty = parseWebhookPayload(JSON.stringify({
    object: 'whatsapp_business_account',
    entry: []
  }));
  assert.strictEqual(validEmpty.valid, true);
  assert.strictEqual(validEmpty.values?.length, 0);
});

// ==============================================================================
// SUITE 10: DUPLICATE WEBHOOK EVENT HANDLING
// ==============================================================================

test('Phase 8.17A - Test 10: Duplicate webhook events deduplicated via provider_event_id', async () => {
  const processedEvents = new Set(['evt_wamid_001_delivered']);

  // Mock Supabase Client that checks deduplication
  const mockSupabase = {
    from: (table) => {
      assert.strictEqual(table, 'notification_logs');
      return {
        select: () => ({
          eq: (field, value) => ({
            maybeSingle: async () => {
              if (field === 'provider_event_id' && processedEvents.has(value)) {
                return { data: { id: 'existing-log-uuid' }, error: null };
              }
              return { data: null, error: null };
            }
          })
        }),
        update: () => ({ eq: async () => ({ error: null }) }),
        insert: async () => ({ error: null })
      };
    }
  };

  const duplicatePayloadValue = {
    messaging_product: 'whatsapp',
    statuses: [
      {
        id: 'wamid_001',
        status: 'delivered',
        timestamp: '1728470000',
        recipient_id: '919876543210'
      }
    ]
  };

  const result = await processWebhookEvents(mockSupabase, [duplicatePayloadValue]);
  assert.strictEqual(result.duplicateCount, 1);
  assert.strictEqual(result.statusesProcessed, 0);
});

// ==============================================================================
// SUITE 11: STOP REQUESTS & TRUSTED SERVER OPT-OUT PATH
// ==============================================================================

test('Phase 8.17A - Test 11: Inbound STOP message calls service_record_guest_notification_opt_out', async () => {
  let rpcCalledWith = null;

  const mockSupabase = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }) // Not duplicate
        })
      }),
      insert: async () => ({ error: null })
    }),
    rpc: async (fnName, params) => {
      if (fnName === 'service_record_guest_notification_opt_out') {
        rpcCalledWith = params;
        return { data: { success: true }, error: null };
      }
      return { data: null, error: new Error('Unknown RPC') };
    }
  };

  const inboundStopValue = {
    messaging_product: 'whatsapp',
    messages: [
      {
        from: '919876543210',
        id: 'wamid_inbound_msg_001',
        timestamp: '1728470000',
        type: 'text',
        text: { body: '  STOP  ' }
      }
    ]
  };

  const result = await processWebhookEvents(mockSupabase, [inboundStopValue]);
  assert.strictEqual(result.messagesProcessed, 1);
  assert.strictEqual(result.optOutsTriggered, 1);
  assert.deepStrictEqual(rpcCalledWith, {
    p_phone: '+919876543210',
    p_channel: 'whatsapp',
    p_reason: 'inbound_stop'
  });

  // Verify non-stop messages (e.g. "HELLO") do NOT trigger opt-out
  rpcCalledWith = null;
  const inboundHelloValue = {
    messaging_product: 'whatsapp',
    messages: [
      {
        from: '919876543210',
        id: 'wamid_inbound_msg_002',
        timestamp: '1728470005',
        type: 'text',
        text: { body: 'HELLO' }
      }
    ]
  };

  const helloResult = await processWebhookEvents(mockSupabase, [inboundHelloValue]);
  assert.strictEqual(helloResult.messagesProcessed, 1);
  assert.strictEqual(helloResult.optOutsTriggered, 0);
  assert.strictEqual(rpcCalledWith, null);
});

test('Phase 8.17A - Test 11.2: Recognized opt-out keywords catalog', () => {
  assert.ok(OPT_OUT_KEYWORDS.has('STOP'));
  assert.ok(OPT_OUT_KEYWORDS.has('UNSUBSCRIBE'));
  assert.ok(OPT_OUT_KEYWORDS.has('CANCEL'));
  assert.ok(OPT_OUT_KEYWORDS.has('QUIT'));
  assert.ok(OPT_OUT_KEYWORDS.has('END'));
  assert.ok(OPT_OUT_KEYWORDS.has('HALT'));
  assert.ok(OPT_OUT_KEYWORDS.has('OPTOUT'));
  assert.ok(OPT_OUT_KEYWORDS.has('OPT-OUT'));
});

// ==============================================================================
// SUITE 12: WEBHOOK GET HANDSHAKE VERIFICATION
// ==============================================================================

test('Phase 8.17A - Test 12: Webhook GET verification handshake', () => {
  const serverVerifyToken = 'espl_meta_verify_token_prod_99';

  // 1. Valid handshake
  const valid = handleWebhookVerification({
    mode: 'subscribe',
    verifyToken: 'espl_meta_verify_token_prod_99',
    challenge: '1234567890',
    serverVerifyToken
  });
  assert.strictEqual(valid.success, true);
  assert.strictEqual(valid.statusCode, 200);
  assert.strictEqual(valid.body, '1234567890');

  // 2. Token mismatch
  const mismatch = handleWebhookVerification({
    mode: 'subscribe',
    verifyToken: 'wrong_token',
    challenge: '1234567890',
    serverVerifyToken
  });
  assert.strictEqual(mismatch.success, false);
  assert.strictEqual(mismatch.statusCode, 403);

  // 3. Invalid mode
  const badMode = handleWebhookVerification({
    mode: 'publish',
    verifyToken: 'espl_meta_verify_token_prod_99',
    challenge: '1234567890',
    serverVerifyToken
  });
  assert.strictEqual(badMode.success, false);
  assert.strictEqual(badMode.statusCode, 400);

  // 4. Server token unconfigured fails closed (503)
  const unconfigured = handleWebhookVerification({
    mode: 'subscribe',
    verifyToken: 'token',
    challenge: '12345',
    serverVerifyToken: null
  });
  assert.strictEqual(unconfigured.success, false);
  assert.strictEqual(unconfigured.statusCode, 503);
});

// ==============================================================================
// SUITE 13: ZERO SECRETS & PAYLOAD SANITIZATION
// ==============================================================================

test('Phase 8.17A - Test 13.1: sanitizePayload redacts sensitive authentication keys', () => {
  const sensitivePayload = {
    customer_name: 'Aditya',
    booking_code: 'ESPL-101',
    auth_token: 'secret_jwt_xyz',
    raw_qr_token: 'csprng_random_token_256',
    nested: {
      api_secret: 'super_secret_value',
      station: 'Station 1'
    }
  };

  const sanitized = sanitizePayload(sensitivePayload);
  assert.strictEqual(sanitized.customer_name, 'Aditya');
  assert.strictEqual(sanitized.booking_code, 'ESPL-101');
  assert.strictEqual(sanitized.auth_token, '[REDACTED]');
  assert.strictEqual(sanitized.raw_qr_token, '[REDACTED]');
  // @ts-expect-error inspect nested
  assert.strictEqual(sanitized.nested.api_secret, '[REDACTED]');
  // @ts-expect-error inspect nested
  assert.strictEqual(sanitized.nested.station, 'Station 1');
});

test('Phase 8.17A - Test 13.2: Zero private secrets or provider tokens in client bundle or source', () => {
  // Check dist directory if built
  const distDir = path.join(rootDir, 'dist');
  if (fs.existsSync(distDir)) {
    const checkDir = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          checkDir(full);
        } else if (entry.name.endsWith('.js')) {
          const content = fs.readFileSync(full, 'utf8');
          assert.strictEqual(content.includes('WHATSAPP_ACCESS_TOKEN'), false, `dist file ${entry.name} must not contain WHATSAPP_ACCESS_TOKEN`);
          assert.strictEqual(content.includes('WHATSAPP_APP_SECRET'), false, `dist file ${entry.name} must not contain WHATSAPP_APP_SECRET`);
          assert.strictEqual(content.includes('NOTIFICATION_WORKER_SECRET'), false, `dist file ${entry.name} must not contain NOTIFICATION_WORKER_SECRET`);
        }
      }
    };
    checkDir(distDir);
  }

  // Check src/ directory
  const srcDir = path.join(rootDir, 'src');
  const checkSrc = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        checkSrc(full);
      } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
        const content = fs.readFileSync(full, 'utf8');
        assert.strictEqual(content.includes('WHATSAPP_ACCESS_TOKEN'), false, `src file ${entry.name} must not contain WHATSAPP_ACCESS_TOKEN`);
        assert.strictEqual(content.includes('WHATSAPP_APP_SECRET'), false, `src file ${entry.name} must not contain WHATSAPP_APP_SECRET`);
        assert.strictEqual(content.includes('NOTIFICATION_WORKER_SECRET'), false, `src file ${entry.name} must not contain NOTIFICATION_WORKER_SECRET`);
      }
    }
  };
  checkSrc(srcDir);
});

// ==============================================================================
// SUITE 14: STATIC CODE INSPECTION & INVARIANTS
// ==============================================================================

test('Phase 8.17A - Test 14.1: whatsapp-webhook never sends outbound messages from webhook', () => {
  // The webhook function source must NEVER import or call outbound send functions or providers
  assert.strictEqual(
    WEBHOOK_SRC.includes('sendTemplateMessage'),
    false,
    'whatsapp-webhook must NEVER invoke sendTemplateMessage'
  );
  assert.strictEqual(
    WEBHOOK_SRC.includes('NotificationProvider'),
    false,
    'whatsapp-webhook must NEVER bind NotificationProvider'
  );
  assert.strictEqual(
    WEBHOOK_SRC.includes('fetch('),
    false,
    'whatsapp-webhook must NEVER make outbound fetch requests'
  );
});

test('Phase 8.17A - Test 14.2: Phone number normalization adheres strictly to E.164 format', () => {
  assert.strictEqual(normalizeE164Phone('919876543210'), '+919876543210');
  assert.strictEqual(normalizeE164Phone('+919876543210'), '+919876543210');
  assert.strictEqual(normalizeE164Phone(' 91 98765-43210 '), '+919876543210');
});
