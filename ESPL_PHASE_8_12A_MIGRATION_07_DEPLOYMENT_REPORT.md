# ESPL — PHASE 8.12A LIVE MIGRATION 07 DEPLOYMENT & POST-MIGRATION VERIFICATION REPORT

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Target Database:** Live Supabase PostgreSQL 16 (`https://ecjxhqwncgdayuyxjafh.supabase.co`, `ap-south-1` — Mumbai Region)  
**Execution Timestamp:** 2026-10-08T17:09:26Z / 2026-10-08T22:39:26+05:30  
**Phase Status:** **PHASE 8.12A COMPLETE — MIGRATION 07 LIVE DEPLOYED & VERIFIED**

---

## 1. Migration SHA-256 Checksum

Prior to deployment, the candidate migration file was cryptographically verified against the Phase 8.11 approved preflight baseline:

* **File:** `supabase/migrations/20261007000007_customer_accounts_loyalty_extension.sql`
* **File Size:** 13,257 bytes
* **Total Lines:** 329 lines
* **SHA-256 Checksum:** `7f78b48f08ec18f47f013f36f74cb8fdb5a854b2f0dbe9d6444d6316e195b92d`
* **Integrity Status:** **VERIFIED MATCH** (Exact match with Phase 8.11 preflight; 0 alterations).

---

## 2. Pre-Deployment State

Read-only pre-deployment checks performed against live Mumbai Supabase instance:
* **Connection Health:** PostgREST endpoint `https://ecjxhqwncgdayuyxjafh.supabase.co` responsive and healthy.
* **Migration 07 Pre-Application Status:** Confirmed **NOT applied** prior to Step 3.
* **Pre-Deployment Entity Existence:**
  - `public.games`: Did not exist in schema cache.
  - `public.extend_booking_session`: Did not exist in schema cache.
* **Pre-Deployment Data Counts:**
  - `profiles`: 0
  - `bookings`: 0
  - `booking_tickets`: 0
  - `payments`: 0
  - `payment_events`: 0
  - `check_ins`: 0
  - `stations`: 0
  - `loyalty_accounts`: 0
  - `loyalty_transactions`: 0
  - `audit_logs`: 0
  - `pricing_tiers`: 6 (authoritative seed)
  - `station_categories`: 3 (authoritative seed)
  - `business_settings`: 4 (authoritative seed)

---

## 3. Deployment Timestamp

* **Deployment Initiated:** 2026-10-08T17:08:28Z (2026-10-08T22:38:28+05:30)
* **Execution Completed:** 2026-10-08T17:09:21Z (2026-10-08T22:39:21+05:30)
* **Automated Live Verification:** 2026-10-08T17:09:26Z (2026-10-08T22:39:26+05:30)

---

## 4. Migration Execution Result

* **Target File:** `supabase/migrations/20261007000007_customer_accounts_loyalty_extension.sql`
* **Execution Status:** **SUCCESS** (`Success. No rows returned`).
* **PostgreSQL Errors:** **0 errors**. No transaction rollback. All DDL and DCL statements executed cleanly.

---

## 5. Live Schema Verification

All DDL components introduced by Migration 07 verified live in Supabase PostgreSQL:
* `profiles.role` check constraint updated.
* Helper functions `is_admin()` and `is_staff_or_admin()` compiled and operational.
* Table `public.games` created with 12 typed columns and indexes:
  - `idx_games_active` on `active`
  - `idx_games_platform` on `platform`
  - `idx_games_slug` on `slug`
* Unique partial index `idx_loyalty_txns_booking_unique` active on `loyalty_transactions`.
* Stored procedure `public.extend_booking_session` compiled and active.

---

## 6. Role Verification

* **Constraint Definition:** `profiles_role_check` enforces:
  `CHECK (role IN ('customer', 'staff', 'manager', 'admin', 'owner', 'kitchen'))`
* **Operational Capabilities:**
  - `owner`: Recognized with administrative authority via `public.is_admin()` and `public.is_staff_or_admin()`.
  - `kitchen`: Recognized as operational staff member via `public.is_staff_or_admin()`.
  - `customer`: Base customer account role.
  - `staff`, `manager`, `admin`: Existing role capabilities preserved.
* **Role Escalation Protection:** Direct anonymous insertion or alteration to `profiles` role is blocked by RLS (`new row violates row-level security policy for table "profiles"`).

---

## 7. Games Table Verification

* **Table Existence:** `public.games` verified accessible via PostgREST.
* **Live Record Count:** **0 rows** (Verified: ZERO fabricated games or placeholder titles seeded).
* **Schema Columns Verified:**
  - `id` (UUID PRIMARY KEY)
  - `name` (TEXT NOT NULL)
  - `slug` (TEXT UNIQUE NOT NULL)
  - `description` (TEXT)
  - `cover_image_url` (TEXT)
  - `platform` (TEXT NOT NULL)
  - `category_id` (UUID REFERENCES station_categories)
  - `active` (BOOLEAN NOT NULL DEFAULT true)
  - `featured` (BOOLEAN NOT NULL DEFAULT false)
  - `display_order` (INT NOT NULL DEFAULT 0)
  - `created_at` (TIMESTAMPTZ)
  - `updated_at` (TIMESTAMPTZ)
* **RLS Configuration:**
  - `Active games viewable by everyone`: `USING (active = true OR public.is_staff_or_admin())`
  - `Admins manage games`: `USING (public.is_admin())`
* **RLS Security Probe:** Unauthorized anonymous INSERT probe directly rejected by PostgreSQL:
  `new row violates row-level security policy for table "games"`.

---

## 8. Loyalty Verification

* **Ledger Integrity:**
  - `loyalty_accounts` count: 0 (Unmutated)
  - `loyalty_transactions` count: 0 (Unmutated)
* **Idempotency Protection:**
  - Partial unique index `idx_loyalty_txns_booking_unique` active:
    `ON public.loyalty_transactions (account_id, reference_id, action_type) WHERE (action_type = 'booking_spend' AND reference_id IS NOT NULL)`
  - Guarantees zero duplicate XP credit for the same reservation spend.
* **Zero Fabricated Balances:** No customer XP records created during deployment or verification.

---

## 9. Session Extension RPC Verification

* **Procedure:** `public.extend_booking_session(p_booking_id UUID, p_extension_minutes INT, p_is_staff_override BOOLEAN DEFAULT false, p_notes TEXT DEFAULT NULL) RETURNS JSONB`
* **Hardened Execution Environment:**
  - `SECURITY DEFINER` active.
  - `SET search_path = public, pg_temp` active to eliminate search_path hijacking vulnerabilities.
* **Security & Business Logic Enforcement:**
  1. *Authentication Enforcement:* Calling without an authenticated session immediately returns:
     `{"success": false, "error_code": "UNAUTHORIZED", "message": "Authentication required to request session extension."}`
  2. *Row-Level Concurrency Locking:* Applies `SELECT * ... FROM public.bookings WHERE id = p_booking_id FOR UPDATE` to serialize extension requests.
  3. *Ownership Validation:* Strictly verifies `v_booking.customer_id = auth.uid()` or `public.is_staff_or_admin()`.
  4. *State Validation:* Rejects extensions on cancelled, completed, no-show, or expired bookings.
  5. *Duration Boundary:* Enforces strict 30 or 60 minute intervals (`INVALID_DURATION`).
  6. *Price Authority:* Resolves `session_extension_rules` from `business_settings`. If unconfirmed by lounge management, returns `EXTENSION_NOT_CONFIGURED` without inventing pricing.
  7. *Resource Conflict Check:* Detects GiST / schedule overlap on the assigned physical station (`RESOURCE_CONFLICT`).
  8. *Payment Boundary:* While Razorpay is parked, online customer extensions return `PAYMENT_REQUIRED`; staff overrides are permitted for in-lounge counter operations.
  9. *Ticket Expiration Update:* Extends linked digital ticket `expires_at` with grace window.
  10. *Audit Logging:* Appends structured entry to `public.audit_logs`.

---

## 10. RLS Verification

Row-Level Security (RLS) is enabled and active across all tables in production:

| Table | RLS Status | Read Policy | Write Policy |
| :--- | :---: | :--- | :--- |
| `public.profiles` | **ENABLED** | User reads own; staff reads all | Service-role / Auth trigger only |
| `public.games` | **ENABLED** | Public reads active; staff reads all | Admin / Owner only |
| `public.loyalty_accounts` | **ENABLED** | User reads own balance | Service-role / Server RPC only |
| `public.loyalty_transactions` | **ENABLED** | User reads own transactions | Service-role / Server RPC only |
| `public.bookings` | **ENABLED** | Customer reads own; staff reads all | Controlled by server RPCs |
| `public.booking_tickets` | **ENABLED** | Customer reads own; staff reads all | Service-role only (Anon write **BLOCKED**) |
| `public.payment_events` | **ENABLED** | Service-role only | Service-role only (Anon write **BLOCKED**) |
| `public.payments` | **ENABLED** | Customer reads own; staff reads all | Service-role only |
| `public.stations` | **ENABLED** | Public reads active stations | Staff / Admin only |
| `public.business_settings` | **ENABLED** | Public read | Admin / Owner only |
| `public.pricing_tiers` | **ENABLED** | Public read | Admin / Owner only |
| `public.audit_logs` | **ENABLED** | Staff / Admin read | Append-only server logging |

Live probe confirmations:
* Anonymous direct INSERT to `public.games`: **BLOCKED**
* Anonymous direct INSERT to `public.booking_tickets`: **BLOCKED**
* Anonymous direct INSERT to `public.payment_events`: **BLOCKED**
* Anonymous direct INSERT to `public.profiles`: **BLOCKED**

---

## 11. RPC Permission Verification

* `public.extend_booking_session`:
  - `REVOKE ALL FROM PUBLIC` — **CONFIRMED LIVE**.
  - `GRANT EXECUTE TO authenticated, service_role` — **CONFIRMED LIVE**.
* `public.verify_payment_and_issue_ticket`:
  - `REVOKE ALL FROM PUBLIC, anon, authenticated` — **CONFIRMED LIVE**.
  - `GRANT EXECUTE TO service_role` — **CONFIRMED LIVE**.
* `public.initiate_payment_order`:
  - Explicit authorization checks against `auth.uid()` and staff roles.
* `public.redeem_digital_ticket`:
  - Enforces staff authentication and row-level station locking.
* `public.is_admin`:
  - Public STABLE security function; returns `false` for unauthenticated callers.
* `public.is_staff_or_admin`:
  - Public STABLE security function; returns `false` for unauthenticated callers.

---

## 12. Customer Auth Verification

* **Authentication Architecture:** Supabase Auth remains authoritative.
* **Role Assignment:** New signups default strictly to `customer`.
* **Privilege Separation:** Non-elevated users cannot set or modify their own role.
* **Key Safety:** Client bundle utilizes only public anonymous key; `SUPABASE_SERVICE_ROLE_KEY` is completely absent from all client bundles and repository code.

---

## 13. Production Data Integrity

Read-only count audit performed against live Supabase PostgreSQL:

| Table | Live Record Count | Expected Baseline | Integrity Status |
| :--- | :---: | :---: | :---: |
| `profiles` | **0** | 0 | Unmutated |
| `loyalty_accounts` | **0** | 0 | Unmutated |
| `loyalty_transactions` | **0** | 0 | Unmutated |
| `bookings` | **0** | 0 | Unmutated |
| `booking_tickets` | **0** | 0 | Unmutated |
| `payments` | **0** | 0 | Unmutated |
| `payment_events` | **0** | 0 | Unmutated |
| `check_ins` | **0** | 0 | Unmutated |
| `stations` | **0** | 0 | Unmutated (Awaiting Phase 9 physical setup) |
| `games` | **0** | 0 | Unmutated (ZERO fake games) |
| `pricing_tiers` | **6** | 6 | Authoritative seed intact |
| `station_categories` | **3** | 3 | Authoritative seed intact |
| `business_settings` | **4** | 4 | Authoritative seed intact |
| `audit_logs` | **0** | 0 | Unmutated |

---

## 14. Test Results

* **Command:** `npm test` (`node --test tests/*.test.js`)
* **Total Tests:** **214**
* **Passed:** **214**
* **Failed:** **0**
* **Skipped:** **0**
* **Duration:** 834ms

---

## 15. TypeScript Result

* **Command:** `npx tsc -b`
* **Result:** **Clean — 0 errors, 0 warnings**

---

## 16. Lint Result

* **Command:** `npx oxlint .`
* **Result:** **Clean — 0 errors, 0 warnings** (Finished in 45ms across 111 files with 116 rules)

---

## 17. Build Result

* **Command:** `npm run build` (`tsc -b && vite build`)
* **Result:** **Clean production bundle** (Built in 267ms):
  ```
  dist/index.html                             2.23 kB │ gzip:   1.00 kB
  dist/assets/index-DYIxAxnu.css             81.78 kB │ gzip:  12.55 kB
  dist/assets/rolldown-runtime-CbXtAM7H.js    0.58 kB │ gzip:   0.36 kB
  dist/assets/supabase-Bl13M3oS.js          214.17 kB │ gzip:  55.01 kB
  dist/assets/vendor-CQN245Pi.js            278.08 kB │ gzip:  88.90 kB
  dist/assets/index-MIvb81OD.js             508.87 kB │ gzip: 133.31 kB
  ```

---

## 18. Secret Scan

* **Target Directories:** `src/`, `dist/`
* **Scan Rules:**
  - Supabase service role key patterns (`SUPABASE_SERVICE_ROLE_KEY`, `sbp_*`)
  - Razorpay secret patterns (`RAZORPAY_KEY_SECRET`, `rzp_live_*`, `rzp_test_*`)
  - WhatsApp access tokens (`WHATSAPP_ACCESS_TOKEN`)
  - Private JWT tokens or credentials
* **Result:** **0 findings — CLEAN**

---

## 19. Remaining Blockers

1. **Razorpay Production Account & KYC:** Parked pending client registration. No real payments or credentials configured.
2. **Edge Functions Deployment:** Parked until Razorpay gateway keys are supplied.
3. **Physical Station Commissioning:** Live station count is currently 0; physical PlayStation/Pool stations to be registered in Phase 9.
4. **Game Catalog Content:** Live games count is currently 0; game titles to be cataloged once verified by ESPL management.

---

## 20. Next Recommended Phase

* **Phase 8.12 Feature Development:**
  - Customer Portal UI integration
  - Game Catalog browsing and filtering
  - Customer Loyalty XP overview UI
  - Session extension request UI binding to `extend_booking_session`

---

## Final Verdict

**PHASE 8.12A — COMPLETE**

Migration 07 applied successfully to the LIVE ESPL Supabase database.
