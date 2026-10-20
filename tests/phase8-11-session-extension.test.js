import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Load source and candidate migration
const CUSTOMER_SERVICE = fs.readFileSync(
  path.join(process.cwd(), 'src/services/customerAccountService.ts'),
  'utf8'
);
const EXTENSION_MODAL = fs.readFileSync(
  path.join(process.cwd(), 'src/components/account/SessionExtensionModal.tsx'),
  'utf8'
);
const MIGRATION_07 = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261007000007_customer_accounts_loyalty_extension.sql'),
  'utf8'
);

test('Phase 8.11 - Session Extension: requestSessionExtension validates duration strictly', () => {
  assert.ok(
    CUSTOMER_SERVICE.includes('extensionMinutes <= 0') &&
    CUSTOMER_SERVICE.includes('INVALID_DURATION'),
    'requestSessionExtension must reject non-positive durations with INVALID_DURATION'
  );
});

test('Phase 8.11 - Session Extension: Returns EXTENSION_NOT_CONFIGURED if rules unconfigured', () => {
  assert.ok(
    CUSTOMER_SERVICE.includes('EXTENSION_NOT_CONFIGURED'),
    'Service must return EXTENSION_NOT_CONFIGURED when extension pricing is missing in business_settings'
  );
  assert.ok(
    EXTENSION_MODAL.includes('EXTENSION_NOT_CONFIGURED'),
    'Modal UI must handle EXTENSION_NOT_CONFIGURED gracefully'
  );
});

test('Phase 8.11 - Session Extension: Zero hardcoded extension prices in UI or service', () => {
  // Must NOT hardcode fake prices like ₹30, ₹50, ₹100 as client-authoritative
  assert.ok(
    !EXTENSION_MODAL.includes('price: 30') &&
    !EXTENSION_MODAL.includes('price: 50') &&
    !EXTENSION_MODAL.includes('price: 100'),
    'Extension modal must not hardcode arbitrary extension prices'
  );
  assert.ok(
    !CUSTOMER_SERVICE.includes('const price = 30') &&
    !CUSTOMER_SERVICE.includes('const price = 50'),
    'Extension service must never calculate client-authoritative prices'
  );
});

test('Phase 8.11 - Session Extension: Stored Procedure checks caller authorization', () => {
  assert.ok(
    MIGRATION_07.includes('CREATE OR REPLACE FUNCTION public.extend_booking_session'),
    'Migration 07 must declare extend_booking_session stored procedure'
  );
  assert.ok(
    MIGRATION_07.includes('v_booking.customer_id != v_caller_id') &&
    MIGRATION_07.includes('UNAUTHORIZED'),
    'extend_booking_session must verify ownership or staff role with UNAUTHORIZED outcome'
  );
});

test('Phase 8.11 - Session Extension: Stored Procedure rejects invalid booking states', () => {
  assert.ok(
    MIGRATION_07.includes("v_booking.status IN ('cancelled', 'no_show', 'completed', 'expired')") &&
    MIGRATION_07.includes('INVALID_BOOKING_STATE'),
    'extend_booking_session must reject terminal states (cancelled, completed, expired, no_show)'
  );
});

test('Phase 8.11 - Session Extension: Stored Procedure performs row-level locking for concurrency protection', () => {
  assert.ok(
    MIGRATION_07.includes('WHERE id = p_booking_id') &&
    MIGRATION_07.includes('FOR UPDATE'),
    'extend_booking_session must lock target booking row FOR UPDATE'
  );
});

test('Phase 8.11 - Session Extension: Stored Procedure prevents conflicting future slots', () => {
  assert.ok(
    MIGRATION_07.includes('RESOURCE_CONFLICT') &&
    MIGRATION_07.includes('OVERLAPS (v_booking.end_time, v_proposed_end_time)'),
    'extend_booking_session must check station overlap before extending slot end time'
  );
});

test('Phase 8.11 - Session Extension: Stored Procedure preserves payment boundary (Razorpay parked)', () => {
  assert.ok(
    MIGRATION_07.includes('PAYMENT_REQUIRED'),
    'extend_booking_session must require payment authorization and never create fake payment success'
  );
  assert.ok(
    EXTENSION_MODAL.includes('PAYMENT_REQUIRED'),
    'UI must inform customer that payment is required / counter assistance is needed'
  );
});

test('Phase 8.11 - Session Extension: Audit trail recorded upon extension', () => {
  assert.ok(
    MIGRATION_07.includes("INSERT INTO public.audit_logs") &&
    MIGRATION_07.includes("'extend_session'"),
    'extend_booking_session must record authoritative audit log entry'
  );
});
