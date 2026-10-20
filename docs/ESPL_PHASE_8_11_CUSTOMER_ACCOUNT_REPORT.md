# ESPL Phase 8.11 — Customer Accounts, Loyalty Progression & Session Extension Architecture Report

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, Birsanagar, Jamshedpur, Jharkhand 831004  
**Date:** October 2026  
**Status:** **IMPLEMENTATION COMPLETE & VERIFIED**  
**Live Preflight Verdict:** **SAFE TO APPLY MIGRATION 07 (PENDING CLIENT INSTRUCTION)**  

---

## 1. Executive Summary

Phase 8.11 successfully establishes the **Customer Account, Loyalty Experience, and Active Session Management Layer** of the ESPL platform. Previously, customer interaction was limited to booking submission and QR pass rendering. With Phase 8.11, authenticated customers possess a state-of-the-art cyberpunk member dashboard (`/account`) where they can:
1. Securely log in, register, and update personal gamer credentials (with role escalation strictly prevented).
2. Inspect their active session countdown, assigned station bay, and playtime remaining in real time.
3. Request authoritative session extensions guarded by server-side slot conflict checks and strict payment boundaries.
4. Access their cryptographically verified digital check-in passes for lounge entry.
5. Track non-cash loyalty progression (current XP, lifetime XP, tier badge, recent transaction ledger) based on authoritative business configuration.
6. Review complete historical and upcoming reservations isolated strictly by `customer_id`.

In strict adherence to permanent engineering rules, **no database migrations were applied automatically to the live Supabase instance**, **Razorpay credentials remain parked**, **zero fake business prices or station records were fabricated**, and **zero client-side XP manipulation was permitted**.

---

## 2. Files Created

1. `supabase/migrations/20261007000007_customer_accounts_loyalty_extension.sql` — Candidate Migration 07 (role expansion, games catalog schema, loyalty idempotency index, atomic `extend_booking_session` stored procedure).
2. `src/services/customerAccountService.ts` — Authoritative data service managing customer profiles, loyalty balances, booking history, live session resolution, and session extension requests.
3. `src/components/auth/AuthModal.tsx` — Cyberpunk luxury authentication dialog for customer Sign In, Sign Up, and Password Reset (zero role elevation inputs).
4. `src/components/auth/CustomerRouteGuard.tsx` — Route protection shell for `/account` with animated state check and authentication modal integration.
5. `src/components/account/DigitalTicketModal.tsx` — Cryptographic QR pass presentation modal ensuring zero PII leakage and high-contrast scanning optics.
6. `src/components/account/SessionExtensionModal.tsx` — Authoritative extension selection modal enforcing machine-readable outcomes (`EXTENSION_NOT_CONFIGURED`, `PAYMENT_REQUIRED`, etc.).
7. `src/pages/account/CustomerAccountPage.tsx` — Premium customer account dashboard featuring 5 responsive tabs (Overview, Live Session, Bookings History, Loyalty & XP, Profile & Settings).
8. `docs/ESPL_PHASE_8_11_AUDIT_REPORT.md` (and root pointer) — Comprehensive repository and live database audit.
9. `docs/ESPL_PHASE_8_11_CANCELLATION_POLICY_GAPS.md` (and root pointer) — Architectural gap analysis on cancellations, refunds, rescheduling, and ESPL Credit.
10. `docs/ESPL_PHASE_8_11_FINAL_PREFLIGHT.md` (and root pointer) — Read-only live database preflight report.
11. `tests/phase8-11-customer-account.test.js` — Automated test suite for authentication, profile isolation, and loyalty invariants.
12. `tests/phase8-11-session-extension.test.js` — Automated test suite for session extension concurrency and pricing safety.
13. `tests/phase8-11-security.test.js` — Automated test suite for SQL safety, RLS isolation, and privilege revocation.

---

## 3. Files Modified

1. `src/types/database.types.ts` — Expanded `UserRole` union to include `'owner'` and `'kitchen'`, typed `games` table, updated `loyalty_transactions` with `xp_change`, and added `extend_booking_session` function signature.
2. `src/hooks/useAuth.ts` — Enhanced with `refreshProfile()` helper, updated `isStaff` to encompass `'owner'`, and refined role state handling.
3. `src/services/authService.ts` — Added `gamerTag` metadata support on signup and `resetPasswordForEmail()` utility.
4. `src/services/adminService.ts` — Updated `fetchAdminGames()` to dynamically query `public.games` table with graceful fallback to authoritative `ESPL_GAMES`.
5. `src/lib/utils.ts` — Added `formatDateDisplay()` and `formatTimeDisplay()` formatting helpers for Indian locale standards.
6. `src/components/layout/SiteHeader.tsx` — Added dynamic member pill linking to `/account` when authenticated and Sign In trigger modal for guests.
7. `src/components/layout/MobileNavigation.tsx` — Added "Gamer Account & Passes" navigation item to mobile navigation drawer.
8. `src/App.tsx` — Registered protected route `/account` wrapped by `CustomerRouteGuard`.

---

## 4. Migration 07 Candidate Contents

Candidate migration `20261007000007_customer_accounts_loyalty_extension.sql` contains four distinct architectural advancements:

1. **Safe Role Model Expansion:** Safely adds `'owner'` and `'kitchen'` roles to the existing `profiles_role_check` constraint using `ADD CONSTRAINT ... CHECK` without dropping existing rows or tables.
2. **Games Catalog Schema (`public.games`):** Implements dynamic games schema (`id`, `name`, `slug`, `description`, `cover_image_url`, `platform`, `category_id`, `active`, `featured`, `display_order`, `created_at`, `updated_at`). RLS enabled: public can view active games, admins manage. Zero fake seed games inserted.
3. **Loyalty Idempotency Index:** Adds partial unique index `idx_loyalty_txns_booking_unique` on `public.loyalty_transactions(account_id, reference_id, action_type)` for `booking_spend` to prevent duplicate XP awards.
4. **Atomic Session Extension RPC (`public.extend_booking_session`):**
   - `SECURITY DEFINER` with `SET search_path = public, pg_temp`.
   - Caller authorization: Must be booking owner (`auth.uid() = customer_id`) or authorized staff.
   - Row-level lock on target booking row (`FOR UPDATE`).
   - Terminal state rejection (`cancelled`, `no_show`, `completed`, `expired`).
   - Duration validation: Only 30m or 60m allowed.
   - Price determination from `business_settings.session_extension_rules` (yields `EXTENSION_NOT_CONFIGURED` if absent).
   - Resource overlap check on assigned station via `(start_time, end_time) OVERLAPS`.
   - Razorpay parked payment boundary: returns `PAYMENT_REQUIRED` rather than fabricating payment success.
   - Immutable audit logging to `public.audit_logs`.
   - `REVOKE ALL FROM PUBLIC; GRANT EXECUTE TO authenticated, service_role;`.

---

## 5. Customer Authentication Foundation

- Built on native Supabase Auth with zero custom password storage or client secret exposure.
- Automatically leverages PostgreSQL trigger `public.handle_new_user()` in Migration 01, which inserts into `public.profiles` (strictly hardcoded to `role = 'customer'`) and initializes `public.loyalty_accounts` with 0 XP at bronze tier.
- Client signup form explicitly forbids selecting administrative roles (`admin`, `staff`, `manager`, `owner`, `kitchen`).
- Persistent session storage managed with automatic refresh tokens and state listeners in `useAuth()`.

---

## 6. Customer Account Dashboard (`/account`)

State-of-the-art cyberpunk UI tailored with ESPL dark glass aesthetics and brand tokens:
- **Hero Banner:** Displays gamer tag, member role badge, live XP metric, tier status, and instant data reload button.
- **5 Responsive Navigation Tabs:**
  1. **Overview:** Highlights active session card, upcoming reservations summary, and quick booking links.
  2. **Live Session:** Real-time session monitoring with station assignment, remaining time countdown, progress bar, and extension CTA.
  3. **Bookings History:** Chronological ledger of all customer reservations with status badges, slot windows, and direct pass buttons.
  4. **Loyalty & XP:** Detailed breakdown of current balance, lifetime points, current tier status, configurable XP economy rate notes, rewards catalog notice, and recent transaction ledger.
  5. **Profile & Settings:** Editable gamer credentials (Full Name, Gamer Tag, Phone) with customer role locked and logout button.

---

## 7. Booking History

- Strictly filtered by `customer_id = auth.uid()` to guarantee zero cross-customer data leakage.
- Enriched dynamically with category names (`PlayStation 5 Lounge`, `PlayStation 4 Arena`, `Tournament Pool Table`), ticket tokens, and physical check-in states.
- Clean responsive empty and loaded states for upcoming vs. past sessions.

---

## 8. Digital Ticket Area

- Integrated via `DigitalTicketModal` which renders the verified cryptographic QR pass using `QrCodeView`.
- Invariant enforced: Pending or unpaid bookings display "Digital Ticket Awaiting Payment Confirmation" and never emit valid redeemable QR credentials.
- Verified passes embed opaque CSPRNG tokens (`espl:token:<tokenHash>`) with zero PII (no phone, no email, no card numbers, no database UUIDs).

---

## 9. Loyalty / XP Experience

- Reads directly from `loyalty_accounts` and `loyalty_transactions` (`xp_change` ledger).
- Displays configurable rate note based on `business_settings.financial_defaults.xp_rate_rupees_per_xp` (defaulting to 10: 1 XP per ₹10 spent).
- Honest rewards state: `"Rewards are being configured. Keep earning XP at ESPL to unlock upcoming lounge benefits, tournament slots, and merchandise vouchers."` (Zero fabricated rewards).
- Strict non-cash invariant: XP is treated as progression status, never converted to monetary balances or client-side mutations.

---

## 10. Current Session Visibility

- Resolved dynamically from reservations matching active slot windows (`startTime - 15m <= now <= endTime + 5m`) or explicit `check_ins.status = 'active'`.
- Station Bay: If physical station is assigned, displays station name; if unassigned, accurately displays: `"Station will be assigned by ESPL staff"`.
- Real-time remaining minutes calculation and slot progress indicator.

---

## 11. Session Extension Flow

Authoritative multi-step boundary:
1. Customer clicks "Extend Session" and selects duration (+30m or +60m).
2. Service queries `business_settings.session_extension_rules`.
3. Stored procedure `extend_booking_session` validates station availability against conflicting future bookings.
4. Because Razorpay is parked, returns machine-readable `PAYMENT_REQUIRED` informing customer to confirm payment at the counter rather than fabricating online payment success.
5. Zero client-provided extension prices accepted.

---

## 12. Games Catalog Architecture

- Database schema designed in Migration 07 (`public.games`).
- `adminService.fetchAdminGames()` updated to read dynamically from `public.games` when available, falling back cleanly to client seeds in `ESPL_GAMES`.
- Zero fake seed games inserted into database migration.

---

## 13. Cancellation, Reschedule & Store Credit Gaps

Documented in depth in `docs/ESPL_PHASE_8_11_CANCELLATION_POLICY_GAPS.md`:
- Currently, only 10-minute unpaid reservation holds can be cancelled (`cancel_pending_booking`).
- Confirmed, paid bookings do not support automated self-service cancellation because refund percentages, advance notice cutoffs, and processing routes have not been determined by ESPL owners.
- Rescheduling and store credit wallets require explicit management policies and financial accounting specifications before implementation.

---

## 14. Security & Row Level Security (RLS)

- Customer isolation strictly enforced across `profiles`, `bookings`, `booking_tickets`, `loyalty_accounts`, and `loyalty_transactions`.
- Anonymous users cannot inspect customer account data.
- Self-role elevation prevented via PostgreSQL policy `WITH CHECK (role = (SELECT role FROM public.profiles WHERE id = auth.uid()))`.
- Sensitive RPC `extend_booking_session` revoked from `PUBLIC` and restricted to `authenticated` and `service_role`.

---

## 15. Automated Test Results

- Total tests in test suite: **214 passed, 0 failed** (100% pass rate).
- New Phase 8.11 tests:
  - `tests/phase8-11-customer-account.test.js`: 10/10 passed.
  - `tests/phase8-11-session-extension.test.js`: 8/8 passed.
  - `tests/phase8-11-security.test.js`: 7/7 passed.
- Regression tests: All 188 previous tests passed with zero regressions.

---

## 16. TypeScript Compilation

- Command: `npx tsc -b`
- Result: **0 errors**.

---

## 17. Lint Verification

- Command: `npx oxlint .`
- Result: **0 warnings, 0 errors** across 111 files and 116 rules.

---

## 18. Production Build Verification

- Command: `npm run build`
- Result: **Clean build** (completed in 264ms, clean chunk splitting, production bundle ready).

---

## 19. Secret Scan

- Verification: Scanned all files in `src/` and `dist/` for private keys, service role secrets, and payment tokens.
- Result: **Zero secrets found**.

---

## 20. Live Database Preflight

- Live database Mumbai connected and verified read-only.
- All column dependencies confirmed compatible (`profiles`, `loyalty_accounts`, `loyalty_transactions.xp_change`, `bookings`, `stations.name`, `stations.station_code`).
- `public.games` table confirmed absent (clean slate).
- Zero live mutations performed during preflight.

---

## 21. Production Risks & Invariants

1. **Live Migration 07:** Must not be applied without explicit client approval.
2. **Payment Gateway:** Razorpay remains parked; do not attempt live payment processing until credentials and KYC are finalized.
3. **Physical Station Inventory:** Physical bay count remains 0; stations must only be added when physical lounge equipment is verified on site.

---

## 22. Client Decisions Still Required

1. **Cancellation & Refund Policy:**
   - Notice cutoff for refunds (e.g. 2 hours before, 24 hours before).
   - Refund deduction percentage (e.g. 100%, 90%, 50%, or non-refundable).
2. **Session Extension Rates:**
   - Configure authoritative pricing for 30m and 60m session extensions in `session_extension_rules`.
3. **Rewards Catalog:**
   - Authorize milestone perks (food vouchers, bonus play hours) before activating `rewards` catalog.

---

## 23. Recommended Next Phase

**Phase 9 — Pre-Launch Operational Dry-Run & Staff Onboarding:**
1. Authorize application of Migration 07 to Mumbai live Supabase when ready.
2. Configure initial physical station inventory (PS5 bays, PS4 bays, Pool tables) based on verified physical lounge setup.
3. Conduct end-to-end staff check-in simulations with physical barcode/camera scanners.
4. Prepare Razorpay live activation upon receipt of merchant KYC credentials.
