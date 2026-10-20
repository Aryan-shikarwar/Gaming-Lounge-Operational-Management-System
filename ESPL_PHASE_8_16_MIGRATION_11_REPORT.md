# ESPL DIGITAL PLATFORM — PHASE 8.16 CANDIDATE MIGRATION 11 REPORT
# NOTIFICATION DATABASE FOUNDATION (OUTBOX, PREFERENCES, TEMPLATES & LEDGER)

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Target Cluster:** Supabase PostgreSQL 16 (`https://ecjxhqwncgdayuyxjafh.supabase.co`, `ap-south-1` — Mumbai Region)  
**Execution Timestamp:** 2026-10-09T10:05:00+05:30  
**Phase Status:** **CANDIDATE AUTHORED & PREFLIGHT VERIFIED — STRICTLY UNAPPLIED TO LIVE DATABASE**  
**Preceding Active Migrations:** Migrations 01 through 10 (Live Verified on Mumbai Project)

---

## 1. Executive Summary

Phase 8.16 delivers the database foundation for ESPL's multi-channel notification and WhatsApp messaging system. Candidate Migration 11 (`supabase/migrations/20261011000011_notification_outbox_preferences.sql`) has been authored, statically analyzed, and verified with a 20-scenario preflight test suite (`tests/phase8-16-preflight.test.js`).

### Strict Safety & Deployment Boundary Observed:
* **ZERO Live Database Mutations:** Migration 11 has **NOT** been applied to the live Mumbai Supabase database. Verified via read-only live probe that `notification_preferences`, `notification_outbox`, and `notification_logs` do not exist on production (`PGRST205`).
* **Existing Migrations Undisturbed:** Migrations 01 through 10 remain 100% active, untouched, and backward-compatible.
* **Production Integrity:** Verified 0 fake orders, 0 fake bookings, 0 fake stations, and exactly 13 real menu items in production.
* **Razorpay Posture:** Razorpay payment gateway remains strictly **PARKED** for merchant KYC.
* **External Provider Posture:** Zero messages sent, no external API keys configured, and no Edge Functions deployed.

---

## 2. Migration Identification & Cryptographic Fingerprint

| Parameter | Specification | Verification Result |
|---|---|---|
| **Migration Filename** | `supabase/migrations/20261011000011_notification_outbox_preferences.sql` | Authored locally |
| **Canonical SHA-256** | `ab214019cffd1e839f9785cfa572dcc6b8b8b3f791fb5e735dcdfe6789d7ad8f` | **VERIFIED MATCH** |
| **File Size** | `30,455 bytes` | Exact Byte Match |
| **Total Lines** | `685 lines` | Complete DDL + RLS + Stored Procedures |
| **Deployment Mode** | Local Candidate Migration — Requires Explicit Owner Authorization Gate before deployment | **UNAPPLIED** |

---

## 3. Database Schema Design (Migration 11 Specification)

Candidate Migration 11 introduces 4 new tables, 15 indexes, 11 RLS policies, and 3 hardened `SECURITY DEFINER` procedures:

### 3.1 Table 1: `public.notification_preferences`
* **Purpose:** Stores customer and guest channel consent, legal opt-in source, timestamps, and opt-out records.
* **Columns:**
  * `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  * `user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE`: Optional link to authenticated account.
  * `recipient_phone TEXT`: E.164 formatted international mobile number.
  * `whatsapp_transactional_opt_in BOOLEAN NOT NULL DEFAULT false`
  * `whatsapp_marketing_opt_in BOOLEAN NOT NULL DEFAULT false`: **Strict default false (Zero unsolicited marketing messages).**
  * `in_app_opt_in BOOLEAN NOT NULL DEFAULT true`
  * `sms_opt_in BOOLEAN NOT NULL DEFAULT false`
  * `email_opt_in BOOLEAN NOT NULL DEFAULT false`
  * `consent_source TEXT NOT NULL CHECK (consent_source IN ('booking_checkout', 'account_portal', 'tournament_registration', 'kds_order', 'admin_recorded', 'inbound_message'))`
  * `consent_timestamp TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `opt_out_timestamp TIMESTAMPTZ`
  * `opt_out_channel TEXT CHECK (opt_out_channel IS NULL OR opt_out_channel IN ('whatsapp', 'marketing', 'sms', 'email', 'all'))`
  * `opt_out_reason TEXT`
  * `created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
* **Constraints:**
  * `chk_pref_recipient_present`: `CHECK (user_id IS NOT NULL OR recipient_phone IS NOT NULL)`
  * `chk_pref_phone_format`: `CHECK (recipient_phone IS NULL OR recipient_phone ~ '^\+?[1-9][0-9]{9,14}$')`
  * `uq_notif_pref_user`: `UNIQUE (user_id)`
  * `uq_notif_pref_phone`: `UNIQUE (recipient_phone)`
* **Indexes:**
  * `idx_notif_pref_user_id` ON `user_id`
  * `idx_notif_pref_phone` ON `recipient_phone`
  * `idx_notif_pref_wa_consent` ON `(whatsapp_transactional_opt_in, whatsapp_marketing_opt_in)`
* **RLS Policies:**
  * Customer can view only their own record (`auth.uid() = user_id`).
  * Customer can update only their own record (`auth.uid() = user_id`).
  * Staff/Admins can view records for operations (`is_staff_or_admin()`).
  * Anonymous callers cannot view or alter guest preferences directly via REST.

### 3.2 Table 2: `public.notification_templates`
* **Purpose:** Catalog of Meta Message Templates (HSM), parameter schemas, and approval states.
* **Columns:**
  * `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  * `template_code TEXT UNIQUE NOT NULL`: e.g. `'espl_booking_confirmed'`.
  * `provider TEXT NOT NULL DEFAULT 'meta_whatsapp' CHECK (provider IN ('meta_whatsapp', 'in_app', 'mock', 'twilio_sms', 'email'))`
  * `channel TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'in_app', 'sms', 'email'))`
  * `purpose TEXT NOT NULL CHECK (purpose IN ('transactional', 'marketing', 'operational', 'security'))`
  * `category TEXT NOT NULL CHECK (category IN ('utility', 'marketing', 'authentication'))`
  * `meta_template_name TEXT NOT NULL`
  * `locale TEXT NOT NULL DEFAULT 'en' CHECK (locale ~ '^[a-z]{2}(_[A-Z]{2})?$')`
  * `approval_status TEXT NOT NULL DEFAULT 'draft' CHECK (approval_status IN ('draft', 'pending_approval', 'approved', 'rejected', 'paused', 'disabled'))`: **Defaults to `'draft'` — locally authored templates are NEVER treated as Meta-approved by default.**
  * `header_type TEXT NOT NULL DEFAULT 'none' CHECK (header_type IN ('none', 'text', 'image', 'document', 'video'))`
  * `body_template TEXT NOT NULL`
  * `permitted_variables JSONB NOT NULL DEFAULT '[]'::jsonb`
  * `description TEXT`
  * `created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL`
  * `is_active BOOLEAN NOT NULL DEFAULT true`
  * `created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
* **Indexes:**
  * `idx_notif_templates_code` ON `template_code`
  * `idx_notif_templates_status` ON `(approval_status, is_active)`
* **RLS Policies:**
  * Staff/Admin can view templates (`is_staff_or_admin()`).
  * Admins strictly manage templates (`is_admin()`).

### 3.3 Table 3: `public.notification_outbox`
* **Purpose:** High-throughput transactional queue for asynchronous dispatch. Decouples domain transactions from external HTTP calls.
* **Columns:**
  * `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  * `idempotency_key TEXT UNIQUE NOT NULL`: Unique deterministic SHA-256 hash preventing duplicate queue entries.
  * `event_type TEXT NOT NULL CHECK (event_type IN ('booking_confirmed', 'booking_cancelled', 'pass_issued', 'ticket_checkin', 'session_ending_warning', 'food_order_ready', 'food_order_cancelled', 'tournament_registered', 'tournament_match_call', 'membership_activated', 'reward_redeemed', 'admin_broadcast'))`
  * `recipient_phone TEXT`: E.164 phone number.
  * `user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL`
  * `channel TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'in_app', 'sms', 'email'))`
  * `template_id UUID NOT NULL REFERENCES public.notification_templates(id) ON DELETE RESTRICT`
  * `payload JSONB NOT NULL DEFAULT '{}'::jsonb`: Minimal template variables (invariant: never contains raw QR verification tokens or private keys).
  * `status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'dispatched', 'failed', 'suppressed', 'dead_letter'))`
  * `retry_count INT NOT NULL DEFAULT 0 CHECK (retry_count >= 0)`
  * `max_retries INT NOT NULL DEFAULT 3 CHECK (max_retries >= 0 AND max_retries <= 10)`
  * `next_retry_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `error_code TEXT`
  * `error_message TEXT`
  * `created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `processed_at TIMESTAMPTZ`
* **Constraints:**
  * `chk_outbox_recipient`: `CHECK (recipient_phone IS NOT NULL OR user_id IS NOT NULL)`
  * `chk_outbox_phone_format`: `CHECK (recipient_phone IS NULL OR recipient_phone ~ '^\+?[1-9][0-9]{9,14}$')`
* **Indexes:**
  * `idx_notif_outbox_queue`: Partial index on `(status, next_retry_at) WHERE status IN ('pending', 'failed')`
  * `idx_notif_outbox_created_at` ON `created_at DESC`
  * `idx_notif_outbox_user_id` ON `user_id`
  * `idx_notif_outbox_idempotency` ON `idempotency_key`
* **RLS Policies:**
  * **Strict Client Lockout:** ZERO INSERT or UPDATE policies exist for clients. PostgREST direct client inserts are blocked by default.
  * Only administrators can view (`is_admin()`) or delete (`is_admin()`).

### 3.4 Table 4: `public.notification_logs`
* **Purpose:** Permanent, immutable audit ledger tracking dispatch timestamps, provider message IDs (`wamid`), and delivery receipts.
* **Columns:**
  * `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  * `outbox_id UUID REFERENCES public.notification_outbox(id) ON DELETE SET NULL`
  * `idempotency_key TEXT NOT NULL`
  * `provider TEXT NOT NULL DEFAULT 'meta_whatsapp' CHECK (provider IN ('meta_whatsapp', 'in_app', 'mock', 'twilio_sms', 'email'))`
  * `provider_message_id TEXT UNIQUE`: Meta `wamid...` for delivery receipt matching.
  * `provider_event_id TEXT UNIQUE`: Inbound webhook event identifier for delivery receipt deduplication.
  * `recipient_phone TEXT`
  * `user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL`
  * `template_code TEXT NOT NULL`
  * `purpose TEXT NOT NULL CHECK (purpose IN ('transactional', 'marketing', 'operational', 'security'))`
  * `delivery_status TEXT NOT NULL DEFAULT 'dispatched' CHECK (delivery_status IN ('dispatched', 'sent', 'delivered', 'read', 'failed', 'undeliverable', 'suppressed'))`
  * `sanitized_payload JSONB DEFAULT '{}'::jsonb`
  * `attempt_count INT NOT NULL DEFAULT 1 CHECK (attempt_count > 0)`
  * `dispatched_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `sent_at TIMESTAMPTZ`
  * `delivered_at TIMESTAMPTZ`
  * `read_at TIMESTAMPTZ`
  * `failed_at TIMESTAMPTZ`
  * `error_code TEXT`
  * `error_message TEXT`
  * `created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
* **Indexes:**
  * `idx_notif_logs_provider_msg_id` ON `provider_message_id`
  * `idx_notif_logs_provider_event_id` ON `provider_event_id`
  * `idx_notif_logs_idempotency_key` ON `idempotency_key`
  * `idx_notif_logs_user_id` ON `user_id`
  * `idx_notif_logs_dispatched_at` ON `dispatched_at DESC`
* **RLS Policies:**
  * Customer can view only their own logs (`auth.uid() = user_id`).
  * Staff can view all logs (`is_staff_or_admin()`).
  * Only admins can delete logs for archiving (`is_admin()`).

---

## 4. Stored Procedures & Authorization Boundary

All 3 procedures are configured with `SECURITY DEFINER` and `SET search_path = public, pg_temp;`:

### 4.1 `public.enqueue_notification`
* **Purpose:** Safely enqueues a notification into `notification_outbox` with unique idempotency conflict protection (`ON CONFLICT (idempotency_key) DO NOTHING`).
* **Grants:**
  * `REVOKE EXECUTE FROM PUBLIC, anon, authenticated;`
  * `GRANT EXECUTE TO service_role;`
  * Prevents arbitrary client-side insertion of fake queue entries.

### 4.2 `public.record_notification_consent`
* **Purpose:** Records or updates customer/guest consent.
* **Grants:**
  * `REVOKE EXECUTE FROM PUBLIC, anon;`
  * `GRANT EXECUTE TO authenticated, service_role;`
* **Invariant Enforced:** If caller is a customer (`auth.uid() IS NOT NULL`), they can **only** set consent for their own `auth.uid()`. Cross-user consent tampering is rejected with `UNAUTHORIZED`.

### 4.3 `public.record_notification_opt_out`
* **Purpose:** Inbound opt-out handler (e.g. Meta `"STOP"` webhook receiver or account portal opt-out).
* **Grants:**
  * `REVOKE EXECUTE FROM PUBLIC, anon;`
  * `GRANT EXECUTE TO authenticated, service_role;`
* **Behavior:** Sets `whatsapp_transactional_opt_in = false`, `whatsapp_marketing_opt_in = false`, records `opt_out_timestamp = now()`, and logs `opt_out_reason`.

---

## 5. Seed Templates (Exclusively Initialized in 'draft')

The 5 core templates specified in Phase 8.15 are seeded with `approval_status = 'draft'`:
1. `espl_booking_confirmed` (Utility, English)
2. `espl_food_order_ready` (Utility, English)
3. `espl_checkin_confirmed` (Utility, English)
4. `espl_session_ending` (Utility, English)
5. `espl_tournament_match_call` (Utility, English)

*Verification:* Zero templates are inserted with `approval_status = 'approved'`. Local seed templates cannot be dispatched until explicitly linked to Meta-approved WABA templates by the owner.

---

## 6. Verification & Test Results

### 6.1 Test Suite Breakdown
Across all 30 test files in the repository:
```
✔ Phase 8.16 Preflight Tests:   20 / 20 PASSING
✔ Previous Regression Tests:    292 / 292 PASSING
--------------------------------------------------
TOTAL REPOSITORY TEST SUITE:    312 / 312 PASSING (0 FAILING)
Execution Duration:             ~10.2 seconds
```

### 6.2 Preflight Test Results (`tests/phase8-16-preflight.test.js`)
* **Suite 1: Static SQL Preflight (Tests 1–10):**
  * Test 1: Candidate Migration 11 exists, is non-destructive, and has valid header. (PASS)
  * Test 2: `notification_preferences` schema, E.164 validation and unique constraints. (PASS)
  * Test 3: Consent defaults strictly separate marketing and default to NO marketing consent. (PASS)
  * Test 4: Guest-recipient isolation and customer authorization boundaries in RLS. (PASS)
  * Test 5: `notification_templates` schema, purpose/category check and draft status default. (PASS)
  * Test 6: Seed templates initialized strictly in draft status (never Meta-approved by default). (PASS)
  * Test 7: `notification_outbox` schema, unique idempotency key, and retry limits. (PASS)
  * Test 8: Outbox client lockout — zero client-side INSERT/UPDATE policies in RLS. (PASS)
  * Test 9: `notification_logs` schema, provider message ID, and provider event ID deduplication. (PASS)
  * Test 10: `SECURITY DEFINER` procedures set `search_path = public, pg_temp` and revoke unsafe grants. (PASS)
* **Suite 2: Contract & In-Memory Logic Tests (Tests 11–15):**
  * Test 11: Idempotency key generation & event hashing uniqueness. (PASS)
  * Test 12: Inbound STOP keyword parsing & opt-out state transition. (PASS)
  * Test 13: Missing preference record prevents WhatsApp send; marketing consent excluded. (PASS)
  * Test 14: Webhook event deduplication via `provider_event_id`. (PASS)
  * Test 15: Outbox retry exponential backoff progression and dead-letter threshold. (PASS)
* **Suite 3: Security, Secrets & PII Hygiene Tests (Tests 16–17):**
  * Test 16: Zero provider tokens, service keys, or webhook secrets in migration. (PASS)
  * Test 17: Raw 256-bit CSPRNG QR ticket verification tokens strictly prohibited in payloads. (PASS)
* **Suite 4: Live Production Regression Checks (Tests 18–20):**
  * Test 18: Candidate Migration 11 remains strictly unapplied to live Mumbai project (tables absent). (PASS)
  * Test 19: Migrations 01–10 schema objects, food catalog, and zero-row guarantees intact. (PASS)
  * Test 20: Existing `public.notifications` from Migration 01 remains undisturbed. (PASS)

### 6.3 Toolchain Verifications
* **Oxlint:** `Found 0 warnings and 0 errors` across 148 files with 116 rules.
* **TypeScript:** `npx tsc -b` exited with code 0 (zero type errors).
* **Vite Production Build:** `npm run build` completed cleanly in 282ms.
* **Secret Scan:** 100% clean across all Phase 8.16 artifacts, migrations, and compiled distribution bundles.

---

## 7. Security Limitations & Architectural Considerations

The following security and operational boundaries must be noted:
1. **Migration 11 Is Schema Foundation Only:** Migration 11 defines the tables and procedures. Domain integrations (e.g., hooking `verify_payment_and_issue_ticket` or `transition_order_status` to automatically invoke `enqueue_notification`) are scheduled for Phase 8.18 to ensure independent, disciplined review.
2. **Provider Dispatch Requires Edge Functions (Phase 8.17):** PostgreSQL alone cannot make authenticated external HTTP calls to Meta Graph API without external extensions (`pg_net`). The dispatch worker will be implemented as a serverless Deno Edge Function in Phase 8.17.
3. **Guest Consent Persistence:** Because guest recipients do not have an `auth.uid()`, their consent records are tied to normalized phone numbers. In Phase 8.18/8.19, checkout forms will securely invoke `record_notification_consent` via server-side session or service_role during booking confirmation.

---

## 8. Deployment Readiness Gate

```
================================================================================
DEPLOYMENT READINESS GATE — PHASE 8.16
================================================================================
Target Migration:   supabase/migrations/20261011000011_notification_outbox_preferences.sql
Migration SHA-256:  ab214019cffd1e839f9785cfa572dcc6b8b8b3f791fb5e735dcdfe6789d7ad8f
File Size:          30,455 bytes
Live Status:        STRICTLY UNAPPLIED — WAITING FOR EXPLICIT OWNER REVIEW
Test Suite:         312 / 312 PASSING
Static Analysis:    OXLINT: 0 ERRORS | TSC: 0 ERRORS | BUILD: CLEAN
Secrets Posture:    ZERO SECRETS EXPOSED
================================================================================
```

**STOPPING POINT:** Candidate Migration 11 is authored, reviewed, and fully validated locally. In compliance with the prompt instructions, zero live database changes have been performed.
