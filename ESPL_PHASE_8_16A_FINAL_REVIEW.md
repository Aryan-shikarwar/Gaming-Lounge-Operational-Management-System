# ESPL DIGITAL PLATFORM — PHASE 8.16A-2 FINAL PRIVILEGE AUDIT
# FINAL AUTHORIZATION AUDIT OF CANDIDATE MIGRATION 11

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Target Cluster:** Supabase PostgreSQL 16 (`https://ecjxhqwncgdayuyxjafh.supabase.co`, `ap-south-1` — Mumbai Region)  
**Execution Timestamp:** 2026-10-09T10:41:00+05:30  
**Phase Status:** **FINAL PRIVILEGE AUDIT COMPLETED — CANDIDATE READY FOR DEPLOYMENT GATE**

---

## 1. Candidate Migration Fingerprint & Integrity Check

The candidate migration file was inspected in read-only mode and verified against the canonical Phase 8.16A-1 specification:

| Parameter | Specification | Measured Value | Verification Result |
|---|---|---|---|
| **File Path** | `supabase/migrations/20261011000011_notification_outbox_preferences.sql` | Exact Path | **VERIFIED** |
| **SHA-256** | `ea81891ba812f1571eca2e7316f72d8477f7469179636208920d1b65a9d4b809` | `ea81891ba812f1571eca2e7316f72d8477f7469179636208920d1b65a9d4b809` | **EXACT MATCH** |
| **File Size** | `41,510 bytes` | `41,510 bytes` | **EXACT MATCH** |
| **Total Lines** | `941 lines` | `941 lines` | **EXACT MATCH** |
| **Live Database Status** | Remediated service functions absent | `PGRST202` on live probe | **UNAPPLIED** |
| **Production Row Guarantees** | 0 rows in notification tables | Verified 0 rows across `notification_*` | **ZERO FAKE PRODUCTION ROWS** |

---

## 2. Comprehensive Privilege & Function Grant Audit

The exact SQL definitions, `SECURITY DEFINER` ownership semantics, search paths, and database-level execution permissions were audited across all 5 stored procedures:

| Stored Procedure | Execution Privileges | Search Path | Auth Boundary & Internal Guard |
|---|---|---|---|
| [`public.enqueue_notification`](file:///Users/aryan/Desktop/webd/supabase/migrations/20261011000011_notification_outbox_preferences.sql#L281-L407) | `REVOKE ... FROM PUBLIC, anon, authenticated`<br>`GRANT ... TO service_role` | `SET search_path = public, pg_temp;` | PostgreSQL engine-level lockout. Ordinary authenticated customers cannot execute this RPC (`403 Forbidden`). Only trusted backend callers with `service_role` can enqueue dispatches. |
| [`public.record_notification_consent`](file:///Users/aryan/Desktop/webd/supabase/migrations/20261011000011_notification_outbox_preferences.sql#L415-L577) | `REVOKE ... FROM PUBLIC, anon`<br>`GRANT ... TO authenticated, service_role` | `SET search_path = public, pg_temp;` | Non-staff callers (`NOT v_is_staff AND NOT v_is_service`): `p_user_id` **must equal `auth.uid()`**. Caller phone validated against `profiles.phone`. Guest consent changes strictly restricted to verified staff (`is_staff_or_admin()`) or `service_role`. |
| [`public.record_notification_opt_out`](file:///Users/aryan/Desktop/webd/supabase/migrations/20261011000011_notification_outbox_preferences.sql#L585-L700) | `REVOKE ... FROM PUBLIC, anon`<br>`GRANT ... TO authenticated, service_role` | `SET search_path = public, pg_temp;` | Non-staff callers: `p_user_id` **must equal `auth.uid()`**. Update strictly scoped `WHERE user_id = v_caller_id;` (zero guest phone leak). Guest phone opt-outs restricted to verified staff or `service_role`. |
| [`public.service_record_guest_notification_opt_out`](file:///Users/aryan/Desktop/webd/supabase/migrations/20261011000011_notification_outbox_preferences.sql#L705-L765) | `REVOKE ALL ... FROM PUBLIC, anon, authenticated`<br>`GRANT ... TO service_role` | `SET search_path = public, pg_temp;` | Engine-level lockout from `authenticated` and `anon`. Internal defensive guard: `COALESCE(auth.role(), '') != 'service_role' AND current_user != 'service_role'`. Dedicated for verified webhook receivers. |
| [`public.service_record_guest_notification_consent`](file:///Users/aryan/Desktop/webd/supabase/migrations/20261011000011_notification_outbox_preferences.sql#L767-L846) | `REVOKE ALL ... FROM PUBLIC, anon, authenticated`<br>`GRANT ... TO service_role` | `SET search_path = public, pg_temp;` | Engine-level lockout from `authenticated` and `anon`. Internal defensive guard: `COALESCE(auth.role(), '') != 'service_role' AND current_user != 'service_role'`. Dedicated for backend booking services. |

---

## 3. Analysis of Execution Semantics (`SECURITY DEFINER`, `current_user`, `auth.role()`)

1. **Inside `SECURITY DEFINER` Functions:**
   - PostgreSQL executes the function body with the permissions of the function owner (`postgres`).
   - Consequently, `current_user` inside the function resolves to `'postgres'`, NOT `'service_role'`.
   - Any naive check such as `IF current_user = 'service_role'` would evaluate to `false` for every caller, or if checked against `'postgres'`, would mistakenly treat ordinary callers as privileged.
2. **Robust Least-Privilege Architecture Applied:**
   - Instead of relying on `current_user` inside a shared function, the architecture uses **PostgreSQL engine-level permission grants**:
     ```sql
     REVOKE ALL ON FUNCTION public.service_record_guest_notification_opt_out(...) FROM authenticated;
     GRANT EXECUTE ON FUNCTION public.service_record_guest_notification_opt_out(...) TO service_role;
     ```
   - When an ordinary authenticated user submits a PostgREST request for this function, PostgreSQL aborts execution with `42501 permission denied` before entering the function body.
   - For defense-in-depth, internal guards verify JWT claim context:
     `v_is_service := (COALESCE(auth.role(), '') = 'service_role' OR COALESCE(auth.jwt()->>'role', '') = 'service_role');`
   - In Supabase, JWT claims are cryptographically signed by the HMAC-SHA256 project secret. An ordinary customer token has `role = 'authenticated'` and can never forge `auth.role() = 'service_role'`.
   - **Conclusion:** **No ordinary authenticated caller can satisfy the guest service procedure's authorization guard.**

---

## 4. Parameter & Identity Tampering Analysis

* **`p_user_id = NULL` Bypass Attempt:**
  - In `record_notification_consent`: Lines 467–473 explicitly check `IF p_user_id IS NULL OR p_user_id <> v_caller_id`. A `NULL` parameter is rejected with `UNAUTHORIZED`.
  - In `record_notification_opt_out`: Lines 626–632 explicitly check `IF p_user_id IS NULL OR p_user_id <> v_caller_id`. A `NULL` parameter is rejected with `UNAUTHORIZED`.
* **Profile Role Spoofing Attempt:**
  - `v_is_staff := public.is_staff_or_admin();` queries `public.profiles WHERE id = auth.uid()`.
  - Under Migrations 01 and 07 RLS policies, customers cannot modify their own `role` column in `public.profiles`. A caller cannot elevate their own role.
* **Caller-Supplied Phone Spoofing Attempt:**
  - In `record_notification_consent`: For non-staff customers, lines 478–489 fetch `SELECT phone FROM public.profiles WHERE id = v_caller_id`. If `p_phone` does not match, the request is rejected with `UNAUTHORIZED`.
  - In `record_notification_opt_out`: The query executed for non-staff customers is `WHERE user_id = v_caller_id;`. Any phone passed in `p_phone` is completely ignored.

---

## 5. Row Level Security (RLS) Policy Verification

* **`public.notification_preferences`:**
  * `"Users view own notification preferences"`: `FOR SELECT USING (auth.uid() IS NOT NULL AND auth.uid() = user_id)`.
  * `"Users insert own notification preferences"`:
    ```sql
    FOR INSERT WITH CHECK (
        auth.uid() IS NOT NULL
        AND auth.uid() = user_id
        AND (
            recipient_phone IS NULL
            OR recipient_phone = (SELECT phone FROM public.profiles WHERE id = auth.uid())
        )
    );
    ```
  * `"Users update own notification preferences"`:
    ```sql
    FOR UPDATE USING (auth.uid() IS NOT NULL AND auth.uid() = user_id)
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND auth.uid() = user_id
        AND (
            recipient_phone IS NULL
            OR recipient_phone = (SELECT phone FROM public.profiles WHERE id = auth.uid())
        )
    );
    ```
  * **Result:** Direct table inserts and updates via PostgREST cannot be used to modify other users' preferences or bind unverified third-party phone numbers to an account.

---

## 6. Queue & Audit Ledger Lockout

* **`public.notification_outbox`:**
  * RLS enabled.
  * Only `public.is_admin()` has SELECT policy.
  * Zero INSERT or UPDATE policies exist for clients.
  * `enqueue_notification` revoked from `authenticated` and `anon`.
  * **Result:** Clients cannot enqueue fake dispatches or alter queue status.
* **`public.notification_logs`:**
  * RLS enabled.
  * `Users view own notification logs` for SELECT only.
  * Zero INSERT or UPDATE policies exist for clients.
  * **Result:** Clients cannot forge delivery receipts (`delivered`, `read`). Only `service_role` (via Edge Function webhook receiver) can record receipts.

---

## 7. Consent Invariants & Overwrite Protection

1. **Default Consent Posture:**
   - `whatsapp_marketing_opt_in BOOLEAN DEFAULT false`.
   - `whatsapp_transactional_opt_in BOOLEAN DEFAULT false`.
   - Missing preference record is treated by the worker as zero consent for external channels.
2. **Opt-Out Separation:**
   - Granular channel opt-out (`whatsapp`, `marketing`, `sms`, `email`, `all`).
3. **Overwrite Protection:**
   - When a user opts out via `record_notification_opt_out`, consent flags are set to `false`, and `opt_out_timestamp` is stamped.
   - An ordinary consent update requires explicit opt-in flags and resets `opt_out_timestamp = NULL` with a fresh `consent_timestamp = now()`.

---

## 8. Test Evidence & Static Analysis Results

All 31 test suites across the repository were executed:
```
✔ Total Test Suites:  31 files
✔ Total Tests:        323 passing (0 failing)
✔ Duration:           ~8.9 seconds
✔ TypeScript (tsc):   0 errors
✔ Oxlint:             0 warnings, 0 errors across 149 files
✔ Production Build:   Clean (244ms)
✔ Secret Scan:        100% clean across all tracked files and distribution assets
```

### Distinction of Test Methodologies:
* **Static / AST / Contract Testing (Completed):** Tests in `tests/phase8-16-preflight.test.js` and `tests/phase8-16a-security-remediation.test.js` verify SQL syntax, constraint definitions, RLS rules, procedure parameter handling, simulation contracts, and live read-only probes.
* **Database Engine Runtime Verification (Outstanding):** No local PostgreSQL or Docker daemon is installed on the host workstation (`psql not found`, `docker not found`). In compliance with instructions, **no local PostgreSQL integration tests were claimed**. Runtime verification of signed PostgREST JWT evaluation, high-concurrency worker locking, and webhook latency races will be conducted during live staging/deployment verification.

---

## 9. Residual Risk Assessment & Deployment Verdict

| Risk ID | Category | Description | Status / Mitigation |
|---|---|---|---|
| **NT-11-01** | Runtime Evaluation | PostgREST JWT session claims evaluation under authentic client tokens. | Validated in contract simulation; requires post-deployment verification. |
| **NT-11-02** | Concurrency | High-throughput `FOR UPDATE SKIP LOCKED` lock performance under 50+ queue workers. | Indexing optimized (`idx_notif_outbox_queue`); stress test scheduled for Phase 8.17. |
| **NT-11-03** | Network Timing | Asynchronous Meta webhook out-of-order delivery race. | Addressed in Phase 8.17 Edge Function receiver specification. |

```
================================================================================
FINAL PRIVILEGE AUDIT VERDICT: PASS — CANDIDATE APPROVED FOR DEPLOYMENT GATE
================================================================================
Candidate File:      supabase/migrations/20261011000011_notification_outbox_preferences.sql
Verified SHA-256:    ea81891ba812f1571eca2e7316f72d8477f7469179636208920d1b65a9d4b809
Byte Size:           41,510 bytes (941 lines)
Vulnerability Count: 0 confirmed defects remaining
Privilege Status:    Least-privilege grants verified; client lockout verified;
                     zero ordinary caller access to guest service procedures.
Deployment Status:   BLOCKED — Candidate remains UNAPPLIED on live Mumbai database.
                     Awaiting explicit owner deployment command.
================================================================================
```
