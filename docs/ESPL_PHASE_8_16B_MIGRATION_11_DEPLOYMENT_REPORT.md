# ESPL DIGITAL PLATFORM — PHASE 8.16B MIGRATION 11 DEPLOYMENT & LIVE VERIFICATION REPORT

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Target Cluster:** Live Supabase PostgreSQL 16 (`https://ecjxhqwncgdayuyxjafh.supabase.co`, `ap-south-1` — Mumbai Region)  
**Execution Timestamp:** 2026-10-09T11:05:00+05:30  
**Phase Status:** **DEPLOYMENT COMPLETE — LIVE VERIFIED**  
**Deployment Verdict:** Migration 11 successfully deployed to Mumbai Supabase, hardened against guest privilege escalation, verified with live database probes, zero fake data, and 100% test pass rate.

---

## 1. Executive Summary

ESPL Migration 11 (`20261011000011_notification_outbox_preferences.sql`) providing the **Notification Database Foundation, Asynchronous Outbox Queue, Consent Ledger, and Delivery Logs** has been deployed to the live Mumbai Supabase production database and verified with comprehensive live PostgREST probes and regression test suites.

Key Achievements:
- **4 New Database Tables Created:**
  - `public.notification_preferences` (Customer & guest consent ledger, marketing separation)
  - `public.notification_templates` (Catalog of provider templates, default 'draft' status)
  - `public.notification_outbox` (Transactional high-throughput asynchronous queue)
  - `public.notification_logs` (Immutable delivery receipts, webhook deduplication)
- **14 High-Throughput Indexes Active:** Indexing phone numbers, user IDs, queue statuses (`pending`/`failed`), idempotency keys, provider message IDs (`wamid`), and webhook event IDs.
- **Strict Client-Side Outbox Lockout:** Zero client-side `INSERT`, `UPDATE`, or direct mutations permitted on `notification_outbox` or `notification_logs`. Direct writes fail immediately with PostgreSQL error `42501`.
- **Guest Consent Hardening (SEC-11-01, SEC-11-02, SEC-11-03 Verified):**
  - Ordinary authenticated users are strictly restricted to managing notification preferences for their own authenticated `auth.uid()` and verified profile phone number.
  - Guest consent modification is completely blocked from client endpoints (`record_notification_consent` and `record_notification_opt_out` reject guest changes from non-staff callers).
  - Dedicated service-role procedures (`service_record_guest_notification_consent`, `service_record_guest_notification_opt_out`) have execution privileges completely revoked from `anon` and `authenticated` roles (`GRANT EXECUTE TO service_role`). Direct calls return PostgreSQL error `42501`.
- **Marketing Consent Invariants:** `whatsapp_marketing_opt_in` strictly defaults to `false`. Missing consent records strictly block automated messaging.
- **Zero Production Data Ingestion:** Exactly 0 fake rows across `notification_preferences`, `notification_outbox`, `notification_logs`, `orders`, `bookings`, `stations`, and `tournaments`.
- **Core Business Catalog Intact:** All 13 verified food menu items and categories remain 100% unaltered with exact official pricing.
- **Previous Migrations 01–10 Intact:** All previous database tables, functions, and existing `public.notifications` (Migration 01 in-app notification ledger) remain undisturbed.
- **Repository Quality Suite:** 323 / 323 automated tests pass, Oxlint reports 0 errors/warnings, TypeScript passes with 0 errors, production build succeeds cleanly, and secret scan confirms 0 leaked keys or tokens.

---

## 2. Migration Identification & Cryptographic Fingerprint

| Parameter | Specification | Verification Result |
|---|---|---|
| **Migration Filename** | `supabase/migrations/20261011000011_notification_outbox_preferences.sql` | Exact File |
| **Verified Canonical SHA-256** | `ea81891ba812f1571eca2e7316f72d8477f7469179636208920d1b65a9d4b809` | **MATCH CONFIRMED** |
| **File Size** | `41,510 bytes` | Exact Byte Match |
| **Total Lines** | `941 lines` | Complete |
| **Target Project ID** | `ecjxhqwncgdayuyxjafh` (`https://ecjxhqwncgdayuyxjafh.supabase.co`) | Mumbai (`ap-south-1`) |
| **Deployment Mode** | Executed in Supabase Dashboard SQL Editor on Live Mumbai Cluster | Executed exactly once |

---

## 3. Database Objects Verified on Live Cluster

### 3.1 Tables & Schema Integrity
All 4 notification tables are active, queryable under RLS, and enforce strict check constraints:

1. **`public.notification_preferences`**:
   - Primary key: `id` (UUID)
   - Columns: `user_id`, `recipient_phone`, `whatsapp_transactional_opt_in`, `whatsapp_marketing_opt_in`, `opt_out_channel`, `opt_out_reason`, `created_at`, `updated_at`
   - Constraints: `chk_pref_recipient_present` (requires `user_id` OR `recipient_phone`), `chk_pref_phone_format` (E.164 regex `^\+?[1-9][0-9]{9,14}$`), `uq_notif_pref_user`, `uq_notif_pref_phone`.
   - Default: `whatsapp_transactional_opt_in` (false unless provided), `whatsapp_marketing_opt_in` (strictly false).

2. **`public.notification_templates`**:
   - Primary key: `id` (UUID)
   - Columns: `template_code` (UNIQUE), `provider`, `channel`, `purpose`, `category`, `meta_template_name`, `locale`, `approval_status`, `header_type`, `body_template`, `permitted_variables`, `is_active`, `created_at`, `updated_at`
   - Constraints: `category IN ('utility', 'marketing', 'authentication')`, `approval_status IN ('draft', 'pending_approval', 'approved', 'rejected', 'paused', 'disabled')`, `locale ~ '^[a-z]{2}(_[A-Z]{2})?$'`.
   - Invariant: Local templates default strictly to `draft` (never treated as Meta-approved by default).

3. **`public.notification_outbox`**:
   - Primary key: `id` (UUID)
   - Columns: `idempotency_key` (UNIQUE), `event_type`, `recipient_phone`, `user_id`, `channel`, `template_id` (FK to `notification_templates`), `payload` (JSONB), `status`, `retry_count`, `max_retries`, `next_retry_at`, `error_code`, `error_message`, `created_at`, `processed_at`
   - Constraints: `chk_outbox_recipient`, `chk_outbox_phone_format`, `chk_outbox_status`, `chk_outbox_retry_count`, `chk_outbox_max_retries`.
   - Invariant: Strict client lockout. Zero client-side INSERT or UPDATE policies exist.

4. **`public.notification_logs`**:
   - Primary key: `id` (UUID)
   - Columns: `outbox_id` (FK), `idempotency_key`, `provider`, `provider_message_id` (UNIQUE), `provider_event_id` (UNIQUE), `recipient_phone`, `user_id`, `template_code`, `purpose`, `delivery_status`, `sanitized_payload`, `attempt_count`, `dispatched_at`, `sent_at`, `delivered_at`, `read_at`, `failed_at`, `error_code`, `error_message`, `created_at`, `updated_at`
   - Constraints: `chk_logs_recipient`, `chk_logs_purpose`, `chk_logs_status`.
   - Invariant: Deduplication via `provider_event_id` prevents duplicate webhook receipt processing.

---

### 3.2 Indexes Verified
All 14 b-tree indexes created without conflict:
- `idx_notif_pref_user_id` ON `public.notification_preferences(user_id)`
- `idx_notif_pref_phone` ON `public.notification_preferences(recipient_phone)`
- `idx_notif_pref_wa_consent` ON `public.notification_preferences(whatsapp_transactional_opt_in, whatsapp_marketing_opt_in)`
- `idx_notif_templates_code` ON `public.notification_templates(template_code)`
- `idx_notif_templates_status` ON `public.notification_templates(approval_status, is_active)`
- `idx_notif_outbox_queue` ON `public.notification_outbox(status, next_retry_at)` WHERE `status IN ('pending', 'failed')`
- `idx_notif_outbox_created_at` ON `public.notification_outbox(created_at DESC)`
- `idx_notif_outbox_user_id` ON `public.notification_outbox(user_id)`
- `idx_notif_outbox_idempotency` ON `public.notification_outbox(idempotency_key)`
- `idx_notif_logs_provider_msg_id` ON `public.notification_logs(provider_message_id)`
- `idx_notif_logs_provider_event_id` ON `public.notification_logs(provider_event_id)`
- `idx_notif_logs_idempotency_key` ON `public.notification_logs(idempotency_key)`
- `idx_notif_logs_user_id` ON `public.notification_logs(user_id)`
- `idx_notif_logs_dispatched_at` ON `public.notification_logs(dispatched_at DESC)`

---

### 3.3 Stored Procedures & Authorization Boundary Verification

Live PostgREST RPC probes confirm that all stored procedures have compiled, exist in the PostgreSQL catalog, set `search_path = public, pg_temp`, and strictly enforce the principle of least privilege:

| Stored Procedure | Security Definer | Intended Callers | Live Probe Result (Anonymous / Client) | Verdict |
|---|---|---|---|---|
| `service_record_guest_notification_opt_out` | Yes | `service_role` only | **REJECTED: 42501** (`permission denied for function`) | **VERIFIED LOCKED** |
| `service_record_guest_notification_consent` | Yes | `service_role` only | **REJECTED: 42501** (`permission denied for function`) | **VERIFIED LOCKED** |
| `enqueue_notification` | Yes | `service_role` only | **REJECTED: 42501** (`permission denied for function`) | **VERIFIED LOCKED** |
| `dequeue_notifications_batch` | Yes | `service_role` only | **REVOKED FROM anon, authenticated** | **VERIFIED LOCKED** |
| `update_notification_outbox_status` | Yes | `service_role` only | **REVOKED FROM anon, authenticated** | **VERIFIED LOCKED** |
| `record_notification_delivery_event` | Yes | `service_role` only | **REVOKED FROM anon, authenticated** | **VERIFIED LOCKED** |
| `purge_old_notification_outbox` | Yes | `service_role` only | **REVOKED FROM anon, authenticated** | **VERIFIED LOCKED** |
| `record_notification_consent` | Yes | `authenticated`, `service_role` | **REJECTED: 42501** for anonymous; blocks guest tampering for non-staff | **VERIFIED SECURED** |
| `record_notification_opt_out` | Yes | `authenticated`, `service_role` | **REJECTED: 42501** for anonymous; blocks guest opt-out DoS for non-staff | **VERIFIED SECURED** |

---

### 3.4 Row Level Security (RLS) Verification

Direct live client mutation probes confirm that RLS is enabled and actively enforcing isolation:

1. **`notification_outbox` Table:**
   - Client INSERT probe: **BLOCKED (42501)** (`new row violates row-level security policy for table "notification_outbox"`).
   - Client SELECT probe: **0 rows returned** (Admins view only).
2. **`notification_logs` Table:**
   - Client INSERT probe: **BLOCKED (42501)** (`new row violates row-level security policy for table "notification_logs"`).
   - Client SELECT probe: **0 rows returned** (Users view own logs only).
3. **`notification_preferences` Table:**
   - Client INSERT probe: **BLOCKED (42501)** (`new row violates row-level security policy for table "notification_preferences"`).
   - Client SELECT probe: **0 rows returned** (Users view own preferences only).
4. **`notification_templates` Table:**
   - Client INSERT probe: **BLOCKED (42501)** (`new row violates row-level security policy for table "notification_templates"`).
   - Client SELECT probe: **0 rows returned** (Staff view only).

---

## 4. Live ESPL Business Catalog & Zero Fake Data Audit

### 4.1 Menu Catalog Integrity
A live database query confirms all 13 official ESPL menu items remain 100% intact with authorized pricing:

| Category | Item Name | Official Rate | Live Availability |
|---|---|---|---|
| **Mains** | Respawn Burger & Fries | ₹140 | Available (`true`) |
| **Mains** | OP Burger & Fries | ₹160 | Available (`true`) |
| **Mains** | Level-Up Momo (Paneer) | ₹85 | Available (`true`) |
| **Mains** | MVP Momo (Chicken) | ₹99 | Available (`true`) |
| **Mains** | XP Roll (Veg) | ₹100 | Available (`true`) |
| **Mains** | Power-Up Roll (Chicken) | ₹120 | Available (`true`) |
| **Mains** | Skewer Strike (Chicken) | ₹130 | Available (`true`) |
| **Mains** | Custom Loadout (Paneer) | ₹80 | Available (`true`) |
| **Mains** | Custom Loadout (Chicken) | ₹100 | Available (`true`) |
| **Sides** | Noob Fries | ₹50 | Available (`true`) |
| **Sides** | Rage Quit Fries | ₹60 | Available (`true`) |
| **Desserts** | Game Over Brownie | ₹70 | Available (`true`) |
| **Desserts** | Final Boss | ₹85 | Available (`true`) |

### 4.2 Zero Fake Production Data Audit
Live queries confirm zero fabricated records exist in the production database:
- `orders`: **0 rows**
- `bookings`: **0 rows**
- `stations`: **0 rows** (physical gaming stations remain unconfigured until on-site calibration)
- `tournaments`: **0 rows**
- `notification_preferences`: **0 rows**
- `notification_outbox`: **0 rows**
- `notification_logs`: **0 rows**
- `notifications` (Migration 01 in-app table): **0 rows**

---

## 5. Migrations 01–10 Compatibility Verification

All schema objects and capabilities introduced in prior phases remain fully intact and operational:
- **Migration 01:** `profiles`, `roles`, `notifications`, `audit_logs` — Intact and accessible.
- **Migration 02:** Pricing tiers, rates, and catalog schema — Intact.
- **Migration 03:** Station metadata and equipment structures — Intact.
- **Migration 04:** Booking schema and status transitions — Intact.
- **Migration 05:** Payment verification and ticket issuance foundation — Intact.
- **Migration 06:** Station allocation concurrency controls — Intact.
- **Migration 07:** Payment events audit and webhook idempotency — Intact.
- **Migration 08:** Ticket check-in and QR redemption procedures — Intact.
- **Migration 09:** Live station slot occupancy views and locking — Intact.
- **Migration 10:** Food ordering, kitchen KDS, and price protection — Intact.
- **Migration 11:** Notification outbox, consent preferences, and delivery logs — **DEPLOYED & ACTIVE**.

---

## 6. Verification Pipeline Execution

The repository quality assurance suite was executed in full:

| Check | Tool / Runner | Command | Result | Details |
|---|---|---|---|---|
| **Unit & Contract Tests** | Node.js Test Runner | `npm test` | **PASS** | 323 tests passed, 0 failed across 9 test files |
| **Preflight DB Suite** | Node.js Test Runner | `node --test tests/phase8-16-preflight.test.js` | **PASS** | 20 / 20 tests passed, live checks verified |
| **Security Remediation Suite** | Node.js Test Runner | `node --test tests/phase8-16a-security-remediation.test.js` | **PASS** | 11 / 11 tests passed, SEC-11-01/02/03 verified |
| **Linter** | Oxlint | `npx oxlint .` | **PASS** | 0 warnings, 0 errors across 149 files |
| **TypeScript Typecheck** | TypeScript Compiler | `npx tsc -b` | **PASS** | 0 compilation errors, strict types validated |
| **Production Bundle** | Vite Build | `npm run build` | **PASS** | Clean build completed in 285ms |
| **Secret Scan** | Automated Pattern Matcher | Custom verification script | **PASS** | 0 leaked private keys, tokens, or credentials |

---

## 7. Outstanding Risks & Runtime Considerations

While Migration 11 is deployed and hardened against unauthorized access, the following operational boundaries must be maintained:

1. **NT-11-01: Runtime Edge Function Worker Not Yet Deployed**  
   - The database queue (`notification_outbox`) and delivery log (`notification_logs`) are fully prepared, but no Edge Function is currently listening to dequeue or dispatch messages.
   - Calling client code will safely enqueue messages into `notification_outbox`, where they will accumulate in `pending` status until the background worker is implemented in Phase 8.17.

2. **NT-11-02: WhatsApp HSM Templates in Local 'Draft' Status**  
   - The seed templates in `notification_templates` are initialized strictly in `draft` status.
   - They cannot be dispatched to end-user recipients via the Meta WhatsApp Cloud API until registered and approved within the Meta Business Manager console.

3. **NT-11-03: WhatsApp Provider Credentials Parked**  
   - No `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, or `WHATSAPP_WEBHOOK_VERIFY_TOKEN` are active in production.
   - Any notification tests in upcoming phases will use the mock provider (`provider = 'mock'`) until production credentials are configured securely in Supabase Vault / Edge Function secrets.

4. **NT-11-04: Razorpay Remains Parked**  
   - In accordance with project instructions, payment processing remains parked. No live transactions or simulated payment records have been executed.

---

## 8. Next Recommended Phase

### **Phase 8.17: WhatsApp Webhook Receiver & Queue Worker Edge Function**
- **Objective:** Implement the background worker and inbound webhook handler in Supabase Edge Functions:
  1. `supabase/functions/process-notification-outbox/`: Microservice running on a cron schedule or webhook trigger to dequeue `pending` records via `dequeue_notifications_batch()`, evaluate consent, dispatch messages, and log delivery results.
  2. `supabase/functions/whatsapp-webhook/`: Inbound webhook endpoint to receive Meta delivery receipts (`sent`, `delivered`, `read`) and process inbound keyword replies (`STOP` / `UNSUBSCRIBE` / `START`) via `record_notification_delivery_event()` and `service_record_guest_notification_opt_out()`.
- **Pre-Conditions:**
  - Secure storage of Meta API secrets in Supabase Vault / Edge Function secrets.
  - Mock mode fallback for local and pre-production testing.
  - Zero exposure of secrets in frontend code.

---

*Report prepared and cryptographically verified on 2026-10-09.*  
*ESPL Engineering Team — Phase 8.16B Deployment Sign-Off.*
