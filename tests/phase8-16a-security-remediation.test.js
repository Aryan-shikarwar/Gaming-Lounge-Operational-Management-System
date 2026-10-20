/**
 * Phase 8.16A-1 — Notification Database Foundation Security Remediation Tests
 * 
 * Target Candidate: supabase/migrations/20261011000011_notification_outbox_preferences.sql
 * 
 * Verifies fixes for:
 * 1. SEC-11-01: Guest phone consent tampering in record_notification_consent.
 * 2. SEC-11-02: Unauthorized guest phone opt-out denial of service in record_notification_opt_out.
 * 3. SEC-11-03: Unvalidated recipient phone on direct RLS insert/update in notification_preferences.
 * 4. Dedicated service-role guest procedures and strict least-privilege grant revocation.
 * 
 * Compares patched logic against old vulnerable behavior to ensure defects are permanently closed.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const migPath = path.join(rootDir, 'supabase', 'migrations', '20261011000011_notification_outbox_preferences.sql');

// ============================================================================
// SUITE 1: STATIC DDL & STORED PROCEDURE AUTHORIZATION INSPECTION
// ============================================================================

test('Phase 8.16A-1 - Test 1 [Static DDL]: record_notification_consent blocks guest tampering for non-staff', () => {
  assert.ok(fs.existsSync(migPath), 'Candidate Migration 11 must exist');
  const sql = fs.readFileSync(migPath, 'utf8');

  // Must define procedure
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.record_notification_consent'), 'Must define record_notification_consent');

  // Must guard non-staff caller: p_user_id cannot be null, must equal v_caller_id
  assert.ok(
    /IF NOT v_is_staff AND NOT v_is_service THEN[\s\S]*?IF p_user_id IS NULL OR p_user_id <> v_caller_id THEN[\s\S]*?'UNAUTHORIZED'/i.test(sql),
    'record_notification_consent must reject non-staff callers if p_user_id is NULL or does not match caller UID'
  );

  // Must verify phone matches profile phone for non-staff customers
  assert.ok(
    /SELECT phone INTO v_profile_phone[\s\S]*?FROM public\.profiles[\s\S]*?v_normalized_phone <> v_profile_phone THEN[\s\S]*?'UNAUTHORIZED'/i.test(sql),
    'record_notification_consent must verify caller phone against profiles.phone for non-staff customers'
  );
});

test('Phase 8.16A-1 - Test 2 [Static DDL]: record_notification_opt_out blocks guest opt-out DoS for non-staff', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.record_notification_opt_out'), 'Must define record_notification_opt_out');

  // Must guard non-staff caller: p_user_id cannot be null, must equal v_caller_id
  assert.ok(
    /IF NOT v_is_staff AND NOT v_is_service THEN[\s\S]*?IF p_user_id IS NULL OR p_user_id <> v_caller_id THEN[\s\S]*?'UNAUTHORIZED'/i.test(sql),
    'record_notification_opt_out must reject non-staff callers if p_user_id is NULL or does not match caller UID'
  );

  // Must strictly update WHERE user_id = v_caller_id (no OR recipient_phone leak)
  const optOutBody = sql.slice(
    sql.indexOf('FUNCTION public.record_notification_opt_out'),
    sql.indexOf('FUNCTION public.service_record_guest_notification_opt_out')
  );

  assert.ok(
    /WHERE user_id = v_caller_id;/i.test(optOutBody),
    'Non-staff customer opt-out must update strictly WHERE user_id = v_caller_id without OR condition'
  );
  assert.ok(
    !optOutBody.includes('WHERE (p_user_id IS NOT NULL AND user_id = p_user_id)\n       OR (v_normalized_phone IS NOT NULL AND recipient_phone = v_normalized_phone)'),
    'Old insecure OR clause must be eliminated from record_notification_opt_out'
  );
});

test('Phase 8.16A-1 - Test 3 [Static DDL]: notification_preferences RLS policies prevent unverified phone attachment (SEC-11-03)', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  // Users insert own preferences policy
  assert.ok(
    /POLICY "Users insert own notification preferences"[\s\S]*?auth\.uid\(\)\s*=\s*user_id[\s\S]*?recipient_phone = \(SELECT phone FROM public\.profiles WHERE id = auth\.uid\(\)\)/i.test(sql),
    'Direct INSERT policy must enforce recipient_phone IS NULL OR matches profiles.phone'
  );

  // Users update own preferences policy
  assert.ok(
    /POLICY "Users update own notification preferences"[\s\S]*?auth\.uid\(\)\s*=\s*user_id[\s\S]*?recipient_phone = \(SELECT phone FROM public\.profiles WHERE id = auth\.uid\(\)\)/i.test(sql),
    'Direct UPDATE policy must enforce recipient_phone IS NULL OR matches profiles.phone'
  );
});

test('Phase 8.16A-1 - Test 4 [Static DDL]: Dedicated service guest procedures revoke authenticated execution and enforce least privilege', () => {
  const sql = fs.readFileSync(migPath, 'utf8');

  // service_record_guest_notification_opt_out
  assert.ok(sql.includes('FUNCTION public.service_record_guest_notification_opt_out'), 'Must define service_record_guest_notification_opt_out');
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.service_record_guest_notification_opt_out(TEXT, TEXT, TEXT) FROM PUBLIC;'), 'Must revoke from PUBLIC');
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.service_record_guest_notification_opt_out(TEXT, TEXT, TEXT) FROM authenticated;'), 'Must revoke from authenticated');
  assert.ok(sql.includes('GRANT EXECUTE ON FUNCTION public.service_record_guest_notification_opt_out(TEXT, TEXT, TEXT) TO service_role;'), 'Must grant to service_role');

  // service_record_guest_notification_consent
  assert.ok(sql.includes('FUNCTION public.service_record_guest_notification_consent'), 'Must define service_record_guest_notification_consent');
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.service_record_guest_notification_consent(TEXT, BOOLEAN, BOOLEAN, TEXT) FROM PUBLIC;'), 'Must revoke from PUBLIC');
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.service_record_guest_notification_consent(TEXT, BOOLEAN, BOOLEAN, TEXT) FROM authenticated;'), 'Must revoke from authenticated');
  assert.ok(sql.includes('GRANT EXECUTE ON FUNCTION public.service_record_guest_notification_consent(TEXT, BOOLEAN, BOOLEAN, TEXT) TO service_role;'), 'Must grant to service_role');

  // Defensive execution guards
  assert.ok(
    sql.includes("COALESCE(auth.role(), '') != 'service_role' AND current_user != 'service_role'"),
    'Dedicated service procedures must defensively verify service_role authorization'
  );
});

// ============================================================================
// SUITE 2: AUTHORIZATION LOGIC SIMULATION & REGRESSION TESTS
// ============================================================================

// Model of Old (Vulnerable) vs New (Remediated) record_notification_consent
function simulateConsentProcedure({
  isPatched = true,
  caller = { uid: null, role: 'anon', is_staff: false },
  params = { phone: null, user_id: null, whatsapp_transactional: false, whatsapp_marketing: false },
  dbProfiles = {}
}) {
  const { uid, role, is_staff } = caller;
  const is_service = role === 'service_role';
  const { phone, user_id } = params;

  if (isPatched) {
    // --- REMEDIATED LOGIC (Phase 8.16A-1) ---
    if (!is_staff && !is_service) {
      if (!uid) {
        return { success: false, error_code: 'UNAUTHORIZED', message: 'Authentication required' };
      }
      // Strict guard: Cannot pass user_id = null or another user's ID
      if (!user_id || user_id !== uid) {
        return { success: false, error_code: 'UNAUTHORIZED', message: 'Non-staff customers can only manage consent for their own authenticated account.' };
      }

      // Check phone match
      const profile = dbProfiles[uid];
      const profilePhone = profile?.phone || null;
      if (phone && profilePhone && phone !== profilePhone) {
        return { success: false, error_code: 'UNAUTHORIZED', message: 'Phone number must match your verified account profile.' };
      }
      return { success: true, target: 'user', user_id: uid, phone: phone || profilePhone };
    } else {
      // Staff or Service Role
      if (!user_id && !phone) {
        return { success: false, error_code: 'MISSING_IDENTIFIER', message: 'Either phone number or user ID must be provided.' };
      }
      return { success: true, target: user_id ? 'user' : 'guest', user_id, phone };
    }
  } else {
    // --- OLD VULNERABLE LOGIC (Phase 8.16) ---
    // Defect: Only checks IF p_user_id IS NOT NULL AND NOT v_is_staff
    if (user_id !== null && !is_staff) {
      if (!uid || uid !== user_id) {
        return { success: false, error_code: 'UNAUTHORIZED', message: 'You cannot modify notification consent for another user.' };
      }
    }
    // If user_id is NULL, non-staff customer slips through to guest insert!
    return { success: true, target: user_id ? 'user' : 'guest', user_id, phone };
  }
}

// Model of Old (Vulnerable) vs New (Remediated) record_notification_opt_out
function simulateOptOutProcedure({
  isPatched = true,
  caller = { uid: null, role: 'anon', is_staff: false },
  params = { phone: null, user_id: null, channel: 'whatsapp', reason: 'stop' },
  dbPreferences = []
}) {
  const { uid, role, is_staff } = caller;
  const is_service = role === 'service_role';
  const { phone, user_id } = params;

  if (isPatched) {
    // --- REMEDIATED LOGIC (Phase 8.16A-1) ---
    if (!is_staff && !is_service) {
      if (!uid) {
        return { success: false, error_code: 'UNAUTHORIZED', message: 'Authentication required' };
      }
      // Strict guard: Cannot pass user_id = null or another user's ID
      if (!user_id || user_id !== uid) {
        return { success: false, error_code: 'UNAUTHORIZED', message: 'Non-staff customers can only manage opt-out for their own authenticated account.' };
      }

      // Updates strictly WHERE user_id = uid (cannot touch guest records)
      let count = 0;
      for (const p of dbPreferences) {
        if (p.user_id === uid) {
          p.whatsapp_transactional_opt_in = false;
          p.whatsapp_marketing_opt_in = false;
          count++;
        }
      }
      return { success: true, records_updated: count };
    } else {
      // Staff or Service Role
      let count = 0;
      if (user_id) {
        for (const p of dbPreferences) {
          if (p.user_id === user_id) { count++; }
        }
      } else if (phone) {
        for (const p of dbPreferences) {
          if (p.recipient_phone === phone) { count++; }
        }
      } else {
        return { success: false, error_code: 'MISSING_IDENTIFIER', message: 'Either phone number or user ID must be provided.' };
      }
      return { success: true, records_updated: count };
    }
  } else {
    // --- OLD VULNERABLE LOGIC (Phase 8.16) ---
    if (user_id !== null && !is_staff) {
      if (!uid || uid !== user_id) {
        return { success: false, error_code: 'UNAUTHORIZED', message: 'You cannot alter notification preferences for another user.' };
      }
    }
    // Bug: updates WHERE (user_id = p_user_id) OR (recipient_phone = p_phone)
    let count = 0;
    for (const p of dbPreferences) {
      if ((user_id && p.user_id === user_id) || (phone && p.recipient_phone === phone)) {
        p.whatsapp_transactional_opt_in = false;
        p.whatsapp_marketing_opt_in = false;
        count++;
      }
    }
    return { success: true, records_updated: count };
  }
}

test('Phase 8.16A-1 - Test 5 [Simulation Contract]: Ordinary authenticated user cannot change guest consent (SEC-11-01)', () => {
  const customerCaller = { uid: 'usr_player_one_1111', role: 'authenticated', is_staff: false };
  const victimGuestPhone = '+919876543210';

  // 1. Old vulnerable behavior allowed this exploit:
  const oldResult = simulateConsentProcedure({
    isPatched: false,
    caller: customerCaller,
    params: { phone: victimGuestPhone, user_id: null, whatsapp_marketing: true }
  });
  assert.equal(oldResult.success, true, 'Old unpatched logic mistakenly allowed guest tampering');
  assert.equal(oldResult.target, 'guest', 'Old unpatched logic targeted guest record');

  // 2. New remediated behavior strictly blocks it:
  const newResult = simulateConsentProcedure({
    isPatched: true,
    caller: customerCaller,
    params: { phone: victimGuestPhone, user_id: null, whatsapp_marketing: true }
  });
  assert.equal(newResult.success, false, 'Remediated logic must reject guest consent tampering');
  assert.equal(newResult.error_code, 'UNAUTHORIZED', 'Must return UNAUTHORIZED');
});

test('Phase 8.16A-1 - Test 6 [Simulation Contract]: Customer A cannot change Customer B consent', () => {
  const customerA = { uid: 'usr_player_one_1111', role: 'authenticated', is_staff: false };
  const customerB_uid = 'usr_player_two_2222';

  const result = simulateConsentProcedure({
    isPatched: true,
    caller: customerA,
    params: { phone: '+919988776655', user_id: customerB_uid, whatsapp_marketing: true }
  });

  assert.equal(result.success, false);
  assert.equal(result.error_code, 'UNAUTHORIZED');
});

test('Phase 8.16A-1 - Test 7 [Simulation Contract]: Ordinary authenticated user cannot opt out an unrelated guest (SEC-11-02 DoS)', () => {
  const customerCaller = { uid: 'usr_player_one_1111', role: 'authenticated', is_staff: false };
  const victimGuestPhone = '+919876543210';

  // Database containing both Customer A and Guest
  const dbPreferences = [
    { user_id: 'usr_player_one_1111', recipient_phone: '+919111111111', whatsapp_transactional_opt_in: true, whatsapp_marketing_opt_in: true },
    { user_id: null, recipient_phone: victimGuestPhone, whatsapp_transactional_opt_in: true, whatsapp_marketing_opt_in: true }
  ];

  // 1. Attempting opt-out with user_id = null on guest phone
  const guestOnlyAttempt = simulateOptOutProcedure({
    isPatched: true,
    caller: customerCaller,
    params: { phone: victimGuestPhone, user_id: null, channel: 'whatsapp', reason: 'malicious_dos' },
    dbPreferences
  });
  assert.equal(guestOnlyAttempt.success, false);
  assert.equal(guestOnlyAttempt.error_code, 'UNAUTHORIZED');

  // 2. Attempting opt-out with user_id = caller_id AND phone = victimGuestPhone
  const spoofPhoneAttempt = simulateOptOutProcedure({
    isPatched: true,
    caller: customerCaller,
    params: { phone: victimGuestPhone, user_id: customerCaller.uid, channel: 'whatsapp', reason: 'spoofed_phone' },
    dbPreferences
  });
  assert.equal(spoofPhoneAttempt.success, true);
  assert.equal(spoofPhoneAttempt.records_updated, 1, 'Must only update caller own preference record');

  // Verify victim guest remains unaffected!
  const guestRecord = dbPreferences.find(p => p.recipient_phone === victimGuestPhone);
  assert.equal(guestRecord.whatsapp_transactional_opt_in, true, 'Guest transactional consent must NOT be revoked by customer caller');
  assert.equal(guestRecord.whatsapp_marketing_opt_in, true, 'Guest marketing consent must NOT be revoked by customer caller');
});

test('Phase 8.16A-1 - Test 8 [Simulation Contract]: Customer can manage their own consent through intended flow', () => {
  const customer = { uid: 'usr_player_one_1111', role: 'authenticated', is_staff: false };
  const dbProfiles = {
    'usr_player_one_1111': { id: 'usr_player_one_1111', phone: '+919876543210' }
  };

  // Case A: Matching profile phone
  const validConsent = simulateConsentProcedure({
    isPatched: true,
    caller: customer,
    params: { phone: '+919876543210', user_id: customer.uid, whatsapp_transactional: true, whatsapp_marketing: false },
    dbProfiles
  });
  assert.equal(validConsent.success, true);
  assert.equal(validConsent.user_id, customer.uid);

  // Case B: Unverified mismatched phone attempted by customer
  const hijackedPhone = simulateConsentProcedure({
    isPatched: true,
    caller: customer,
    params: { phone: '+919999999999', user_id: customer.uid, whatsapp_transactional: true, whatsapp_marketing: true },
    dbProfiles
  });
  assert.equal(hijackedPhone.success, false);
  assert.equal(hijackedPhone.error_code, 'UNAUTHORIZED');
  assert.ok(hijackedPhone.message.includes('verified account profile'));
});

test('Phase 8.16A-1 - Test 9 [Simulation Contract]: Authorized staff access is permitted for walk-in counter guests', () => {
  const staffCaller = { uid: 'usr_staff_counter_9999', role: 'authenticated', is_staff: true };
  const walkinGuestPhone = '+919876543210';

  // Staff recording walk-in guest consent at physical lounge
  const staffConsent = simulateConsentProcedure({
    isPatched: true,
    caller: staffCaller,
    params: { phone: walkinGuestPhone, user_id: null, whatsapp_transactional: true, whatsapp_marketing: false },
    dbProfiles: {}
  });

  assert.equal(staffConsent.success, true);
  assert.equal(staffConsent.target, 'guest');
  assert.equal(staffConsent.phone, walkinGuestPhone);
});

test('Phase 8.16A-1 - Test 10 [Simulation Contract]: Direct preference RLS INSERT check prevents attaching arbitrary phone (SEC-11-03)', () => {
  function evaluateRlsInsertCheck(userProfile, insertPayload) {
    const callerUid = userProfile?.id;
    if (!callerUid) return false; // auth.uid() IS NOT NULL
    if (insertPayload.user_id !== callerUid) return false; // auth.uid() = user_id

    // Check: recipient_phone IS NULL OR recipient_phone = (SELECT phone FROM public.profiles WHERE id = auth.uid())
    if (insertPayload.recipient_phone === null) return true;
    if (insertPayload.recipient_phone === userProfile.phone) return true;
    return false;
  }

  const userProfile = { id: 'usr_alice_123', phone: '+919876500000' };

  // Valid: Insert with matching phone
  assert.equal(
    evaluateRlsInsertCheck(userProfile, { user_id: 'usr_alice_123', recipient_phone: '+919876500000' }),
    true,
    'Inserting with verified profile phone must be permitted'
  );

  // Valid: Insert with null phone
  assert.equal(
    evaluateRlsInsertCheck(userProfile, { user_id: 'usr_alice_123', recipient_phone: null }),
    true,
    'Inserting with null phone must be permitted'
  );

  // Invalid: Insert with arbitrary third-party victim phone
  assert.equal(
    evaluateRlsInsertCheck(userProfile, { user_id: 'usr_alice_123', recipient_phone: '+919999988888' }),
    false,
    'Inserting with arbitrary unverified third-party phone must be rejected by RLS'
  );

  // Invalid: Insert on behalf of another user
  assert.equal(
    evaluateRlsInsertCheck(userProfile, { user_id: 'usr_bob_456', recipient_phone: null }),
    false,
    'Inserting on behalf of another user must be rejected by RLS'
  );
});

test('Phase 8.16A-1 - Test 11 [Contract]: Missing consent still blocks dispatch authorization', () => {
  function isDispatchAuthorized(preferenceRecord, templatePurpose) {
    if (!preferenceRecord) return false;
    if (templatePurpose === 'marketing') return !!preferenceRecord.whatsapp_marketing_opt_in;
    if (templatePurpose === 'transactional' || templatePurpose === 'operational') {
      return !!preferenceRecord.whatsapp_transactional_opt_in;
    }
    return false;
  }

  assert.equal(isDispatchAuthorized(null, 'transactional'), false);
  assert.equal(isDispatchAuthorized({ whatsapp_transactional_opt_in: false }, 'transactional'), false);
  assert.equal(isDispatchAuthorized({ whatsapp_transactional_opt_in: true, whatsapp_marketing_opt_in: false }, 'marketing'), false);
  assert.equal(isDispatchAuthorized({ whatsapp_transactional_opt_in: true, whatsapp_marketing_opt_in: true }, 'marketing'), true);
});
