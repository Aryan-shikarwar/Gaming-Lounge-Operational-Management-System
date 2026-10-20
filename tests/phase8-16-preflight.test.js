/**
 * Phase 8.16 — Notification Database Foundation Preflight & Security Tests
 * 
 * Verifies Candidate Migration 11 (20261011000011_notification_outbox_preferences.sql):
 * 1. Schema objects, constraints, and indexes for preferences, templates, outbox, and logs.
 * 2. Idempotency uniqueness and event deduplication contracts.
 * 3. Consent defaults (marketing defaults strictly to false; missing record = no external send).
 * 4. Guest recipient isolation and customer consent boundaries.
 * 5. Outbox client lockout (zero client-side direct mutations).
 * 6. Template approval state handling (local templates default strictly to 'draft').
 * 7. Webhook event deduplication via provider_event_id.
 * 8. Zero secret exposure and PII/raw QR token protection.
 * 9. Regression compatibility with migrations 01–10 and live Mumbai Supabase database.
 * 
 * NOTE: Clearly distinguishes static SQL preflight / in-memory contracts from
 * runtime PostgreSQL integration tests. Migration 11 remains strictly UNAPPLIED to production.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const migPath = path.join(rootDir, 'supabase', 'migrations', '20261011000011_notification_outbox_preferences.sql');

function getSafeEnv() {
  if (!fs.existsSync(path.join(rootDir, '.env'))) return null;
  const content = fs.readFileSync(path.join(rootDir, '.env'), 'utf-8');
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

// ============================================================================
// SUITE 1: STATIC SQL PREFLIGHT (MIGRATION 11 DDL & OBJECT DEFINITIONS)
// ============================================================================

test('Phase 8.16 - Test 1 [Static SQL Preflight]: Candidate Migration 11 exists, is non-destructive, and has valid header', () => {
  assert.ok(fs.existsSync(migPath), 'Candidate Migration 11 SQL file must exist on disk');
  const sql = fs.readFileSync(migPath, 'utf8');

  // Verify file has content and is non-empty
  assert.ok(sql.length > 5000, 'Migration 11 should have comprehensive DDL');

  // Verify non-destructive guarantees
  assert.ok(!sql.match(/DROP TABLE (IF EXISTS )?public\.notifications\b/i), 'Must NOT drop existing public.notifications table');
  assert.ok(!sql.match(/DROP TABLE (IF EXISTS )?public\.bookings\b/i), 'Must NOT drop public.bookings');
  assert.ok(!sql.match(/DROP TABLE (IF EXISTS )?public\.orders\b/i), 'Must NOT drop public.orders');
  assert.ok(!sql.match(/DROP TABLE (IF EXISTS )?public\.profiles\b/i), 'Must NOT drop public.profiles');
  assert.ok(!sql.match(/\bTRUNCATE\b/i), 'Must NOT truncate any table');
});

test('Phase 8.16 - Test 2 [Static SQL Preflight]: notification_preferences schema, E.164 validation and unique constraints', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  // Verify table creation
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.notification_preferences'), 'Must create public.notification_preferences');

  // Verify recipient presence check: either user_id or recipient_phone must be non-null
  assert.ok(
    /CHECK\s*\(\s*user_id\s+IS\s+NOT\s+NULL\s+OR\s+recipient_phone\s+IS\s+NOT\s+NULL\s*\)/i.test(sql),
    'Must enforce recipient presence constraint (user_id IS NOT NULL OR recipient_phone IS NOT NULL)'
  );

  // Verify E.164 phone format check regex
  assert.ok(
    sql.includes('chk_pref_phone_format') && sql.includes('recipient_phone ~'),
    'Must enforce E.164 international phone number format check'
  );

  // Verify unique constraints allowing nullable keys
  assert.ok(sql.includes('CONSTRAINT uq_notif_pref_user UNIQUE (user_id)'), 'Must enforce unique user_id');
  assert.ok(sql.includes('CONSTRAINT uq_notif_pref_phone UNIQUE (recipient_phone)'), 'Must enforce unique recipient_phone');

  // Verify consent source check constraint
  assert.ok(sql.includes('booking_checkout') && sql.includes('account_portal'), 'Must enumerate valid consent sources');
});

test('Phase 8.16 - Test 3 [Static SQL Preflight]: Consent defaults strictly separate marketing and default to NO marketing consent', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  // Verify that whatsapp_marketing_opt_in explicitly defaults to false
  assert.ok(
    /whatsapp_marketing_opt_in\s+BOOLEAN\s+NOT\s+NULL\s+DEFAULT\s+false/i.test(sql),
    'whatsapp_marketing_opt_in must explicitly default to false'
  );

  // Verify that sms_opt_in and email_opt_in default to false
  assert.ok(
    /sms_opt_in\s+BOOLEAN\s+NOT\s+NULL\s+DEFAULT\s+false/i.test(sql),
    'sms_opt_in must default to false'
  );
  assert.ok(
    /email_opt_in\s+BOOLEAN\s+NOT\s+NULL\s+DEFAULT\s+false/i.test(sql),
    'email_opt_in must default to false'
  );

  // Verify in_app_opt_in is present and defaults to true
  assert.ok(
    /in_app_opt_in\s+BOOLEAN\s+NOT\s+NULL\s+DEFAULT\s+true/i.test(sql),
    'in_app_opt_in must default to true for authenticated in-app experience'
  );
});

test('Phase 8.16 - Test 4 [Static SQL Preflight]: Guest-recipient isolation and customer authorization boundaries in RLS', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  // Verify RLS enabled
  assert.ok(sql.includes('ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;'), 'Must enable RLS on notification_preferences');

  // Verify customer can only view own preferences
  assert.ok(
    /POLICY "Users view own notification preferences"[\s\S]*?FOR SELECT[\s\S]*?auth\.uid\(\)\s*=\s*user_id/i.test(sql),
    'Customer can only SELECT their own preferences matching auth.uid() = user_id'
  );

  // Verify customer can only update own preferences
  assert.ok(
    /POLICY "Users update own notification preferences"[\s\S]*?FOR UPDATE[\s\S]*?auth\.uid\(\)\s*=\s*user_id/i.test(sql),
    'Customer can only UPDATE their own preferences matching auth.uid() = user_id'
  );

  // Verify staff view policy exists
  assert.ok(
    /POLICY "Staff view all notification preferences"[\s\S]*?is_staff_or_admin\(\)/i.test(sql),
    'Staff can view preferences via is_staff_or_admin()'
  );
});

test('Phase 8.16 - Test 5 [Static SQL Preflight]: notification_templates schema, purpose/category check and draft status default', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.notification_templates'), 'Must create public.notification_templates');

  // Purpose check: transactional, marketing, operational, security
  assert.ok(
    /CHECK\s*\(\s*purpose\s+IN\s*\('transactional',\s*'marketing',\s*'operational',\s*'security'\)\s*\)/i.test(sql),
    'Must enforce valid template purpose enum'
  );

  // Category check: utility, marketing, authentication
  assert.ok(
    /CHECK\s*\(\s*category\s+IN\s*\('utility',\s*'marketing',\s*'authentication'\)\s*\)/i.test(sql),
    'Must enforce Meta category check (utility, marketing, authentication)'
  );

  // Approval status check: defaults to 'draft'
  assert.ok(
    /approval_status\s+TEXT\s+NOT\s+NULL\s+DEFAULT\s+'draft'\s+CHECK/i.test(sql),
    'Template approval_status must default strictly to draft'
  );

  // Admin-only template management in RLS
  assert.ok(
    /POLICY "Admins manage notification templates"[\s\S]*?is_admin\(\)/i.test(sql),
    'Only administrators can insert/update/delete notification templates'
  );
});

test('Phase 8.16 - Test 6 [Static SQL Preflight]: Seed templates initialized strictly in draft status (never Meta-approved by default)', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  // Ensure initial seed templates are added with 'draft' approval_status
  assert.ok(sql.includes("'espl_booking_confirmed'"), 'Must seed espl_booking_confirmed template');
  assert.ok(sql.includes("'espl_food_order_ready'"), 'Must seed espl_food_order_ready template');
  assert.ok(sql.includes("'espl_checkin_confirmed'"), 'Must seed espl_checkin_confirmed template');
  assert.ok(sql.includes("'espl_session_ending'"), 'Must seed espl_session_ending template');
  assert.ok(sql.includes("'espl_tournament_match_call'"), 'Must seed espl_tournament_match_call template');

  // Verify that all 5 seed inserts use 'draft' and NOT 'approved'
  const seedBlock = sql.slice(sql.indexOf('INSERT INTO public.notification_templates'));
  assert.ok(seedBlock.includes("'draft'"), 'Seed templates must specify draft approval status');
  assert.ok(!seedBlock.includes("'approved'"), 'Seed templates must NOT pretend to be pre-approved by Meta');
});

test('Phase 8.16 - Test 7 [Static SQL Preflight]: notification_outbox schema, unique idempotency key, and retry limits', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.notification_outbox'), 'Must create public.notification_outbox');

  // Unique idempotency key
  assert.ok(
    /idempotency_key\s+TEXT\s+UNIQUE\s+NOT\s+NULL/i.test(sql),
    'notification_outbox must have unique idempotency_key'
  );

  // Status check: pending, processing, dispatched, failed, suppressed, dead_letter
  assert.ok(
    /CHECK\s*\(\s*status\s+IN\s*\('pending',\s*'processing',\s*'dispatched',\s*'failed',\s*'suppressed',\s*'dead_letter'\)\s*\)/i.test(sql),
    'Must enforce valid outbox queue statuses'
  );

  // Retry limit check: max_retries between 0 and 10
  assert.ok(
    /CHECK\s*\(\s*max_retries\s*>=\s*0\s+AND\s+max_retries\s*<=\s*10\s*\)/i.test(sql),
    'Must enforce reasonable max_retries bounds (0-10)'
  );

  // High performance partial queue index
  assert.ok(
    /CREATE INDEX IF NOT EXISTS idx_notif_outbox_queue ON public\.notification_outbox\(status,\s*next_retry_at\)\s+WHERE\s+status\s+IN\s*\('pending',\s*'failed'\);/i.test(sql),
    'Must create partial queue index on status and next_retry_at for pending/failed'
  );
});

test('Phase 8.16 - Test 8 [Static SQL Preflight]: Outbox client lockout — zero client-side INSERT/UPDATE policies in RLS', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  // Verify RLS is enabled on outbox
  assert.ok(sql.includes('ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;'), 'Must enable RLS on notification_outbox');

  // Extract outbox policies section
  const outboxRlsSection = sql.slice(
    sql.indexOf('-- 5.3 notification_outbox RLS'),
    sql.indexOf('-- 5.4 notification_logs RLS')
  );

  // Assert NO INSERT policy exists for clients
  assert.ok(!outboxRlsSection.includes('FOR INSERT'), 'Clients must NOT have INSERT policy on notification_outbox');
  // Assert NO UPDATE policy exists for clients
  assert.ok(!outboxRlsSection.includes('FOR UPDATE'), 'Clients must NOT have UPDATE policy on notification_outbox');
  // Assert only admin has SELECT
  assert.ok(outboxRlsSection.includes('is_admin()'), 'Outbox viewing is strictly limited to administrators');
});

test('Phase 8.16 - Test 9 [Static SQL Preflight]: notification_logs schema, provider message ID, and provider event ID deduplication', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.notification_logs'), 'Must create public.notification_logs');

  // Unique provider_message_id (Meta wamid)
  assert.ok(
    /provider_message_id\s+TEXT\s+UNIQUE/i.test(sql),
    'notification_logs must enforce UNIQUE on provider_message_id'
  );

  // Unique provider_event_id (Meta webhook event deduplication)
  assert.ok(
    /provider_event_id\s+TEXT\s+UNIQUE/i.test(sql),
    'notification_logs must enforce UNIQUE on provider_event_id for webhook deduplication'
  );

  // Delivery status check constraint
  assert.ok(
    /CHECK\s*\(\s*delivery_status\s+IN\s*\('dispatched',\s*'sent',\s*'delivered',\s*'read',\s*'failed',\s*'undeliverable',\s*'suppressed'\)\s*\)/i.test(sql),
    'Must enforce valid delivery_status enum'
  );

  // Sanitized payload column
  assert.ok(sql.includes('sanitized_payload JSONB'), 'Must store sanitized_payload JSONB');
});

test('Phase 8.16 - Test 10 [Static SQL Preflight]: SECURITY DEFINER procedures set search_path = public, pg_temp and revoke unsafe grants', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  // Helper 1: enqueue_notification
  assert.ok(sql.includes('FUNCTION public.enqueue_notification'), 'Must define enqueue_notification');
  assert.ok(sql.includes('SET search_path = public, pg_temp'), 'enqueue_notification must fix search_path');
  assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION public.enqueue_notification FROM PUBLIC;'), 'Must revoke enqueue_notification from PUBLIC');
  assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION public.enqueue_notification FROM anon;'), 'Must revoke enqueue_notification from anon');
  assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION public.enqueue_notification FROM authenticated;'), 'Must revoke enqueue_notification from authenticated customers');
  assert.ok(sql.includes('GRANT EXECUTE ON FUNCTION public.enqueue_notification TO service_role;'), 'Must grant enqueue_notification to service_role');

  // Helper 2: record_notification_consent
  assert.ok(sql.includes('FUNCTION public.record_notification_consent'), 'Must define record_notification_consent');
  assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION public.record_notification_consent FROM PUBLIC;'), 'Must revoke consent procedure from PUBLIC');
  assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION public.record_notification_consent FROM anon;'), 'Must revoke consent procedure from anon');

  // Helper 3: record_notification_opt_out
  assert.ok(sql.includes('FUNCTION public.record_notification_opt_out'), 'Must define record_notification_opt_out');
  assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION public.record_notification_opt_out FROM PUBLIC;'), 'Must revoke opt-out procedure from PUBLIC');
  assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION public.record_notification_opt_out FROM anon;'), 'Must revoke opt-out procedure from anon');
});

// ============================================================================
// SUITE 2: IN-MEMORY CONTRACT & BUSINESS LOGIC TESTS
// ============================================================================

test('Phase 8.16 - Test 11 [Contract / In-Memory Logic]: Idempotency key generation & event hashing uniqueness', () => {
  function generateIdempotencyKey(domainEvent, resourceId, timestampIso) {
    return crypto
      .createHash('sha256')
      .update(`${domainEvent}:${resourceId}:${timestampIso}`)
      .digest('hex');
  }

  const key1 = generateIdempotencyKey('booking_confirmed', 'ESPL-BKG-1001', '2026-10-09T10:00:00.000Z');
  const key2 = generateIdempotencyKey('booking_confirmed', 'ESPL-BKG-1001', '2026-10-09T10:00:00.000Z');
  const key3 = generateIdempotencyKey('booking_confirmed', 'ESPL-BKG-1002', '2026-10-09T10:00:00.000Z');

  assert.equal(key1, key2, 'Identical event and resource must produce identical idempotency key');
  assert.notEqual(key1, key3, 'Different resources must produce distinct idempotency keys');
  assert.equal(key1.length, 64, 'SHA-256 idempotency key must be exactly 64 hex characters');
});

test('Phase 8.16 - Test 12 [Contract / In-Memory Logic]: Inbound STOP keyword parsing & opt-out state transition', () => {
  function isOptOutKeyword(rawText) {
    if (!rawText || typeof rawText !== 'string') return false;
    const clean = rawText.trim().toLowerCase();
    return /^(stop|unsubscribe|cancel|optout|halt)$/i.test(clean);
  }

  function isOptInKeyword(rawText) {
    if (!rawText || typeof rawText !== 'string') return false;
    const clean = rawText.trim().toLowerCase();
    return /^(start|unstop|subscribe)$/i.test(clean);
  }

  assert.ok(isOptOutKeyword('STOP'), 'STOP must trigger opt-out');
  assert.ok(isOptOutKeyword('stop'), 'stop must trigger opt-out');
  assert.ok(isOptOutKeyword('Unsubscribe '), 'Unsubscribe with whitespace must trigger opt-out');
  assert.ok(isOptOutKeyword('CANCEL'), 'CANCEL must trigger opt-out');
  assert.ok(!isOptOutKeyword('Hello ESPL!'), 'Normal message must not trigger opt-out');
  assert.ok(!isOptOutKeyword('Booking update please'), 'Queries must not trigger opt-out');

  assert.ok(isOptInKeyword('START'), 'START must trigger re-opt-in');
  assert.ok(isOptInKeyword('subscribe'), 'subscribe must trigger re-opt-in');
});

test('Phase 8.16 - Test 13 [Contract / In-Memory Logic]: Missing preference record prevents WhatsApp send; marketing consent excluded', () => {
  function evaluateDispatchEligibility(preferenceRecord, templatePurpose) {
    // Invariant: Missing preference record = NO consent for external channels
    if (!preferenceRecord) {
      return { eligible: false, reason: 'NO_PREFERENCE_RECORD' };
    }

    if (templatePurpose === 'marketing') {
      if (!preferenceRecord.whatsapp_marketing_opt_in) {
        return { eligible: false, reason: 'MARKETING_CONSENT_NOT_GRANTED' };
      }
      return { eligible: true, channel: 'whatsapp' };
    }

    if (templatePurpose === 'transactional' || templatePurpose === 'operational') {
      if (!preferenceRecord.whatsapp_transactional_opt_in) {
        return { eligible: false, reason: 'TRANSACTIONAL_CONSENT_REVOKED' };
      }
      return { eligible: true, channel: 'whatsapp' };
    }

    return { eligible: false, reason: 'UNKNOWN_PURPOSE' };
  }

  // Case 1: Missing record
  assert.deepEqual(
    evaluateDispatchEligibility(null, 'transactional'),
    { eligible: false, reason: 'NO_PREFERENCE_RECORD' },
    'Missing record must NEVER be interpreted as consent'
  );

  // Case 2: Transactional opt-in true, marketing false
  const defaultCustomer = {
    whatsapp_transactional_opt_in: true,
    whatsapp_marketing_opt_in: false
  };

  assert.deepEqual(
    evaluateDispatchEligibility(defaultCustomer, 'transactional'),
    { eligible: true, channel: 'whatsapp' },
    'Transactional messages permitted when transactional consent is true'
  );

  assert.deepEqual(
    evaluateDispatchEligibility(defaultCustomer, 'marketing'),
    { eligible: false, reason: 'MARKETING_CONSENT_NOT_GRANTED' },
    'Marketing messages suppressed when marketing consent is false'
  );

  // Case 3: Customer opted out of transactional
  const optedOutCustomer = {
    whatsapp_transactional_opt_in: false,
    whatsapp_marketing_opt_in: false
  };
  assert.deepEqual(
    evaluateDispatchEligibility(optedOutCustomer, 'transactional'),
    { eligible: false, reason: 'TRANSACTIONAL_CONSENT_REVOKED' },
    'Transactional message suppressed when customer opted out'
  );
});

test('Phase 8.16 - Test 14 [Contract / In-Memory Logic]: Webhook event deduplication via provider_event_id', () => {
  const processedWebhookEvents = new Set();

  function processWebhookReceipt(event) {
    if (!event.provider_event_id) {
      return { processed: false, error: 'MISSING_PROVIDER_EVENT_ID' };
    }
    if (processedWebhookEvents.has(event.provider_event_id)) {
      return { processed: false, idempotent_duplicate: true };
    }
    processedWebhookEvents.add(event.provider_event_id);
    return { processed: true, idempotent_duplicate: false };
  }

  const firstDelivery = { provider_event_id: 'evt_meta_wamid_998877_delivered', status: 'delivered' };
  const duplicateDelivery = { provider_event_id: 'evt_meta_wamid_998877_delivered', status: 'delivered' };
  const readReceipt = { provider_event_id: 'evt_meta_wamid_998877_read', status: 'read' };

  assert.deepEqual(processWebhookReceipt(firstDelivery), { processed: true, idempotent_duplicate: false });
  assert.deepEqual(processWebhookReceipt(duplicateDelivery), { processed: false, idempotent_duplicate: true });
  assert.deepEqual(processWebhookReceipt(readReceipt), { processed: true, idempotent_duplicate: false });
});

test('Phase 8.16 - Test 15 [Contract / In-Memory Logic]: Outbox retry exponential backoff progression and dead-letter threshold', () => {
  function computeNextRetry(retryCount, maxRetries = 3) {
    if (retryCount >= maxRetries) {
      return { terminal: true, status: 'dead_letter' };
    }
    // Exponential backoff: 30s * 2^retryCount
    const delaySeconds = 30 * Math.pow(2, retryCount);
    return { terminal: false, status: 'failed', delaySeconds };
  }

  assert.deepEqual(computeNextRetry(0), { terminal: false, status: 'failed', delaySeconds: 30 });
  assert.deepEqual(computeNextRetry(1), { terminal: false, status: 'failed', delaySeconds: 60 });
  assert.deepEqual(computeNextRetry(2), { terminal: false, status: 'failed', delaySeconds: 120 });
  assert.deepEqual(computeNextRetry(3), { terminal: true, status: 'dead_letter' });
  assert.deepEqual(computeNextRetry(4), { terminal: true, status: 'dead_letter' });
});

// ============================================================================
// SUITE 3: SECURITY, SECRETS & PII HYGIENE TESTS
// ============================================================================

test('Phase 8.16 - Test 16 [Security & Secret Hygiene]: Zero provider tokens, service keys, or webhook secrets in migration', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  // Ensure no real secrets or access tokens leaked into migration
  const forbiddenPatterns = [
    /EAAB[0-9A-Za-z]+/i,           // Meta access token prefix
    /whsec_[0-9A-Za-z]+/i,         // Webhook secret pattern
    /rzp_live_[0-9A-Za-z]+/i,      // Razorpay live key
    /eyJhbGciOi/i,                 // JWT tokens (service role keys)
    /Bearer\s+[A-Za-z0-9_\-.]+/i   // Auth headers
  ];

  for (const pat of forbiddenPatterns) {
    assert.ok(!pat.test(sql), `Migration 11 must NOT contain tokens matching pattern ${pat}`);
  }
});

test('Phase 8.16 - Test 17 [Security & PII Hygiene]: Raw 256-bit CSPRNG QR ticket verification tokens strictly prohibited in payloads', () => {
  function validateSafeNotificationPayload(payload) {
    const raw = JSON.stringify(payload);
    
    // Prohibit 64-character raw hex verification tokens
    const rawTokenMatch = raw.match(/\b[0-9a-f]{64}\b/i);
    if (rawTokenMatch) {
      throw new Error(`Forbidden raw cryptographic verification token found in payload: ${rawTokenMatch[0]}`);
    }

    // Prohibit private keys or JWTs
    if (raw.includes('eyJhbGciOi') || raw.includes('secret_')) {
      throw new Error('Forbidden credential found in notification payload');
    }

    return true;
  }

  const safePayload = {
    customer_name: 'Player One',
    booking_code: 'ESPL-BKG-9921',
    station_name: 'PS5-01',
    amount: '120.00',
    pass_url: 'https://espl.in/book?ref=ESPL-BKG-9921'
  };

  const dangerousPayloadWithToken = {
    customer_name: 'Player One',
    raw_token: 'a9f24b81c3e4590123456789abcdef0123456789abcdef0123456789abcdef01'
  };

  assert.ok(validateSafeNotificationPayload(safePayload), 'Safe human-readable payload must pass');
  assert.throws(
    () => validateSafeNotificationPayload(dangerousPayloadWithToken),
    /Forbidden raw cryptographic verification token/,
    'Payload with raw token must be rejected'
  );
});

// ============================================================================
// SUITE 4: LIVE PRODUCTION REGRESSION & NON-DEPLOYMENT VERIFICATION
// ============================================================================

test('Phase 8.16 - Test 18 [Live DB Post-Deployment Security Check]: Remediated procedures are deployed, strictly deny anonymous execution (42501), and production rows remain zero', async () => {
  assert.ok(supabase, 'Supabase client must be configured to check live database');

  // Verify that remediated procedures exist on production and deny unprivileged execution (42501)
  const { error: optOutErr } = await supabase.rpc('service_record_guest_notification_opt_out', { p_phone: '+919999999999' });
  assert.ok(optOutErr, 'service_record_guest_notification_opt_out must fail for unprivileged caller');
  assert.equal(optOutErr.code, '42501', 'Should return 42501 permission denied for anon/authenticated callers');

  const { error: consentErr } = await supabase.rpc('service_record_guest_notification_consent', { p_phone: '+919999999999' });
  assert.ok(consentErr, 'service_record_guest_notification_consent must fail for unprivileged caller');
  assert.equal(consentErr.code, '42501', 'Should return 42501 permission denied for anon/authenticated callers');

  const { error: enqueueErr } = await supabase.rpc('enqueue_notification', {
    p_idempotency_key: 'test',
    p_event_type: 'booking_confirmed',
    p_template_code: 'ESPL_BOOKING_CONFIRMED'
  });
  assert.ok(enqueueErr, 'enqueue_notification must fail for unprivileged caller');
  assert.equal(enqueueErr.code, '42501', 'Should return 42501 permission denied for anon callers');

  const { error: recordConsentErr } = await supabase.rpc('record_notification_consent', {
    p_phone: '+919999999999',
    p_whatsapp_transactional: true
  });
  assert.ok(recordConsentErr, 'record_notification_consent must fail for unprivileged caller');
  assert.equal(recordConsentErr.code, '42501', 'Should return 42501 permission denied for anon callers');

  // Verify zero records in notification tables
  const { count: prefCount } = await supabase.from('notification_preferences').select('*', { count: 'exact', head: true });
  assert.equal(prefCount ?? 0, 0, 'notification_preferences must have 0 rows');

  const { count: outboxCount } = await supabase.from('notification_outbox').select('*', { count: 'exact', head: true });
  assert.equal(outboxCount ?? 0, 0, 'notification_outbox must have 0 rows');

  const { count: logCount } = await supabase.from('notification_logs').select('*', { count: 'exact', head: true });
  assert.equal(logCount ?? 0, 0, 'notification_logs must have 0 rows');
});

test('Phase 8.16 - Test 19 [Live DB Regression Check]: Migrations 01–10 schema objects, food catalog, and zero-row guarantees intact', async () => {
  assert.ok(supabase, 'Supabase client must be configured');

  // Verify exactly 13 food items remain intact
  const { data: menuItems, error: menuErr } = await supabase.from('menu_items').select('id, name, price');
  assert.ifError(menuErr);
  assert.equal(menuItems?.length, 13, 'Live production menu catalog must contain exactly 13 verified items');

  // Verify zero fake production orders
  const { count: orderCount, error: orderErr } = await supabase.from('orders').select('*', { count: 'exact', head: true });
  assert.ifError(orderErr);
  assert.equal(orderCount, 0, 'Production orders count must remain 0');

  // Verify zero fake production bookings
  const { count: bkgCount, error: bkgErr } = await supabase.from('bookings').select('*', { count: 'exact', head: true });
  assert.ifError(bkgErr);
  assert.equal(bkgCount, 0, 'Production bookings count must remain 0');

  // Verify zero fake physical stations
  const { count: stnCount, error: stnErr } = await supabase.from('stations').select('*', { count: 'exact', head: true });
  assert.ifError(stnErr);
  assert.equal(stnCount, 0, 'Physical stations count must remain 0');
});

test('Phase 8.16 - Test 20 [Live DB Regression Check]: Existing public.notifications from Migration 01 remains undisturbed', async () => {
  assert.ok(supabase, 'Supabase client must be configured');

  // Verify public.notifications table is reachable and empty
  const { data: notifData, error: notifErr } = await supabase.from('notifications').select('id, user_id, title, message, type, is_read, created_at').limit(1);
  assert.ifError(notifErr);
  assert.ok(Array.isArray(notifData));
  assert.equal(notifData.length, 0, 'Existing public.notifications must have 0 rows and remain intact');
});
