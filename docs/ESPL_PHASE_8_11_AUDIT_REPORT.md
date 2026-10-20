# ESPL — PHASE 8.11 AUDIT REPORT: REPOSITORY & LIVE DATABASE SCHEMA AUDIT

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Date:** October 8, 2026  
**Auditor:** Antigravity Engineering Agent  
**Environment:** Live Supabase (Mumbai AWS Region: `ecjxhqwncgdayuyxjafh.supabase.co`)  
**Status:** AUDIT COMPLETE — SAFE TO PROCEED WITH LOCAL PHASE 8.11 IMPLEMENTATION  

---

## 1. Executive Summary

A comprehensive read-only audit of the local repository and the live Supabase Mumbai production database was performed prior to introducing Phase 8.11 changes.

### Key Audit Highlights:
- **Baseline Integrity:** All 188 automated tests from Phase 8.10 are currently passing. TypeScript, Oxlint, and production build are 100% clean.
- **Production Data State:** Production business records count remains **0** (0 stations, 0 bookings, 0 tickets, 0 check-ins, 0 payments, 0 orders, 0 audit logs). No fake data exists.
- **Authoritative Configuration:** Live `pricing_tiers` count is 6 (PS5 30m/1h, PS4 30m/1h, Pool 30m/1h). `station_categories` count is 3. `business_settings` contains keys `venue_identity`, `operating_schedule`, `financial_defaults`, and `checkin_rules`.
- **Parked Boundaries:** Razorpay KYC credentials remain unconfigured; Edge Functions remain undeployed locally and are not active in production.
- **Schema Compatibility:** No critical schema mismatches were found. The live database tables match the local schema contracts. Proposed Migration 07 can be authored locally without applying it to live production.

---

## 2. Current Architecture Overview

| Component | Current State | Architectural Notes |
|---|---|---|
| **Vite / React 19 Frontend** | Active | Modular feature structure under `src/features/`, `src/pages/`, `src/components/`, `src/layouts/`, `src/services/`. Semantic CSS tokens defined in `src/index.css`. |
| **Routing (`src/App.tsx`)** | Active | Public customer pages (`/`, `/games`, `/pricing`, `/food`, `/tournaments`, `/rewards`, `/membership`, `/about`, `/contact`, `/book`, `/staff/checkin`) and nested `/admin/*` operations tree. |
| **Authentication Shell** | Active (`src/hooks/useAuth.ts`, `src/services/authService.ts`) | Supabase Auth listener bound to `auth.users` and `public.profiles`. Customer sign-up and sign-in available, currently routing to customer/admin guards. |
| **Customer Booking Engine** | Active (`src/services/bookingDomainService.ts`) | Dual-mode availability resolution: real-time live availability via RPC `get_category_slot_availability` with 10-minute slot hold and deterministic fallback calculation. |
| **Payment Boundary** | Parked (`src/services/paymentBoundaryService.ts`) | Strict signature and order binding architecture ready for Razorpay, parked pending merchant onboarding. |
| **Digital Ticket & Check-in** | Active (`src/features/checkin/`, `src/services/checkInService.ts`) | High-entropy 256-bit CSPRNG token architecture (`token_hash` stored as SHA-256 in `public.booking_tickets`). Camera QR scanner and manual redemption active. |
| **Admin Control Center** | Active (`src/layouts/AdminLayout.tsx`, `src/services/adminService.ts`) | Station bay provisioning, pricing adjustments, manual slot overrides (`MANUAL_BOOKING`, `TECHNICAL_BLOCK`, `MAINTENANCE`), KDS, and immutable security audit viewing. |

---

## 3. Current Authentication & Profile State

- **Trigger on New User (`public.handle_new_user`):**
  When an authenticated user signs up in `auth.users`, the trigger automatically creates:
  1. A row in `public.profiles` with `role = 'customer'` (immutable except by admin).
  2. A row in `public.loyalty_accounts` with `current_xp = 0, lifetime_xp = 0, tier = 'bronze'`.
- **Role Constraint on `public.profiles`:**
  Currently defined as `CHECK (role IN ('customer', 'staff', 'manager', 'admin'))`.
  - Customer accounts default to `'customer'`.
  - Roles `'owner'` and `'kitchen'` are not yet in the DB check constraint, mapping to `'admin'` and `'staff'` respectively. Candidate Migration 07 will propose expanding the constraint safely.
- **Row Level Security (RLS) on `public.profiles`:**
  - Public SELECT permitted (`USING (true)`).
  - UPDATE restricted: Users can only update their own profile fields, and cannot change their `role` (`WITH CHECK (auth.uid() = id AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()))`).
  - Admin UPDATE permitted for all profiles.

---

## 4. Current Customer Account & Dashboard State

- Currently, the customer booking flow generates a confirmation pass (`BookingConfirmedPass.tsx`) with ticket references, but there is no dedicated customer account dashboard (`/account`) where customers can:
  - View all past and upcoming reservations.
  - Access their secure digital ticket QR codes on demand.
  - Monitor their ESPL XP balance, lifetime XP, tier progression, and transaction history.
  - View their active in-lounge session and check extension feasibility.
  - Manage account preferences.
- Phase 8.11 addresses this gap by implementing `/account` as a customer-facing control center matching the ESPL cyberpunk luxury design language.

---

## 5. Current Loyalty & XP State

- **Tables:**
  - `public.loyalty_accounts`: `id`, `user_id` (UNIQUE), `current_xp`, `lifetime_xp`, `tier` (`bronze`, `silver`, `gold`, `platinum`), `updated_at`.
  - `public.loyalty_transactions`: `id`, `account_id`, `xp_change` (INT), `action_type` (`booking_spend`, `food_spend`, `tournament_entry`, `referral_bonus`, `reward_redemption`, `manual_adjustment`), `reference_id`, `description`, `created_at`.
  - **Important Discovery:** The column in `public.loyalty_transactions` is `xp_change`, not `amount_xp`. The TypeScript definition in `database.types.ts` has an outdated property name which must be aligned.
- **Configured XP Rate:**
  `public.business_settings` key `financial_defaults` defines:
  `{"currency_code":"INR","currency_symbol":"₹","tax_rate_percent":0,"xp_rate_rupees_per_xp":10}`.
  - XP earn rate is currently configured as **1 XP per ₹10 spent**.
  - XP is awarded strictly server-side by `verify_payment_and_issue_ticket` upon verified transaction. The client never mutates or awards XP directly.
  - RLS strictly prohibits customer UPDATE/INSERT on `loyalty_accounts` and `loyalty_transactions`.

---

## 6. Current Booking & Ticket State

- **Tables:**
  - `public.bookings`: Has 9 lifecycle states (`pending`, `payment_pending`, `confirmed`, `checked_in`, `in_progress`, `completed`, `cancelled`, `no_show`, `expired`).
  - Protected by GiST exclusion constraint `no_overlapping_active_bookings` on `(station_id, tstzrange(start_time, end_time)) WHERE (status NOT IN ('cancelled', 'no_show', 'expired'))`.
  - `public.booking_tickets`: References `booking_id`, stores human-readable `ticket_reference` and cryptographic SHA-256 `token_hash`.
  - `public.check_ins`: Records lounge physical station assignment timestamped by staff.
- **RLS Access Rules:**
  - `bookings`: Customers can SELECT only their own bookings (`auth.uid() = customer_id`).
  - `booking_tickets`: Customers can SELECT tickets for their own bookings (`EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND b.customer_id = auth.uid())`).
  - `check_ins`: Customers can SELECT check-in records for their own bookings.

---

## 7. Current Session & Extension State

- **Current Session Lifecycle:**
  - A booking is active when `status IN ('checked_in', 'in_progress')` or when confirmed and within the active slot window (`start_time <= now() < end_time`).
- **Extension Status:**
  - In Phase 8.10, an extension feasibility checker was built in `adminService.ts` (`checkExtensionAvailability`).
  - In Phase 8.11, an atomic database stored procedure (`public.extend_booking_session`) will be authored in Candidate Migration 07 to handle concurrency, authorization, price lookup, and overlap rejection.
  - Because extension pricing rules have not yet been authoritatively confirmed by the client, the RPC will safely return `EXTENSION_NOT_CONFIGURED` if no valid extension pricing is found in `public.business_settings`.

---

## 8. Exact Schema Dependencies Table

| Table / RPC | Dependency Required in Phase 8.11 | Live Verification Status |
|---|---|---|
| `public.profiles` | Customer profile retrieval, full name, gamer tag, phone | Verified LIVE (0 records, schema intact) |
| `public.loyalty_accounts` | Real-time XP balance, tier, lifetime XP | Verified LIVE (0 records, schema intact) |
| `public.loyalty_transactions` | XP history ledger (`xp_change`, `action_type`, `created_at`) | Verified LIVE (0 records, schema intact) |
| `public.bookings` | Booking history queries filtered by `customer_id = auth.uid()` | Verified LIVE (0 records, schema intact) |
| `public.booking_tickets` | Digital ticket retrieval (`ticket_reference`, `token_hash`, `status`) | Verified LIVE (0 records, schema intact) |
| `public.check_ins` | Current in-progress session check-in audit | Verified LIVE (0 records, schema intact) |
| `public.business_settings` | `financial_defaults`, `checkin_rules` | Verified LIVE (4 rows, keys confirmed) |
| `public.pricing_tiers` | Authoritative pricing options | Verified LIVE (6 tiers, rates confirmed) |
| `public.station_categories` | PS5, PS4, Tournament Pool metadata | Verified LIVE (3 categories confirmed) |
| `public.stations` | Physical bays (0 in production) | Verified LIVE (0 records, schema intact) |

---

## 9. Migration 07 Compatibility Assessment

Candidate Migration 07 proposes:
1. **Expanding `profiles_role_check`:**
   Drop constraint `profiles_role_check` and add `CHECK (role IN ('customer', 'staff', 'manager', 'admin', 'owner', 'kitchen'))`.
   *Assessment:* 100% backward compatible. Safe to execute when approved.
2. **Creating `public.games` table:**
   *Assessment:* No `games` table currently exists in live Supabase. Creating it with RLS (`SELECT USING (is_active = true)`) introduces zero collisions with existing tables.
3. **Atomic RPC `public.extend_booking_session`:**
   *Assessment:* Leverages existing `public.bookings`, `public.stations`, and `public.business_settings`. Uses `FOR UPDATE` locking on the booking row and checks GiST overlaps. Safe and backward compatible.
4. **Idempotency Index on `public.loyalty_transactions`:**
   Add partial unique index on `(account_id, reference_id, action_type)` for `booking_spend` to provide defense-in-depth against duplicate XP awards.

---

## 10. Identified Risks & Gaps

1. **Cancellation & Rescheduling Policies:**
   - Current business settings do NOT define cancellation refund percentages, credit expiration days, or reschedule time cutoffs.
   - Creating automatic refund promises or wallet systems without client sign-off would violate core engineering directives.
   - Requirement: Create `docs/ESPL_PHASE_8_11_CANCELLATION_POLICY_GAPS.md` documenting exact gaps and proposed future schema.
2. **Session Extension Rates:**
   - Client has not confirmed rates for 30m or 60m session extensions. The UI and RPC must return `EXTENSION_NOT_CONFIGURED` if pricing is absent, without guessing amounts.
3. **Razorpay Parked State:**
   - Payment for extensions and online bookings remains parked until live merchant KYC is completed. The extension flow must enforce a secure payment boundary without mocking payment success.

---

## 11. Proposed Implementation Sequence

1. **Local Candidate Migration 07:**
   Author `supabase/migrations/20261007000007_customer_accounts_loyalty_extension.sql` (DO NOT APPLY to production).
2. **Customer Authentication & Account Service:**
   Create `src/services/customerAccountService.ts` for profile queries, booking history, digital ticket access, loyalty progress, and current session tracking.
3. **Customer Account Experience (`/account`):**
   Create responsive, cyberpunk luxury account pages in `src/pages/account/CustomerAccountPage.tsx` with tabs:
   - Dashboard / Overview
   - Active Session & Extension Flow
   - Digital Passes & Upcoming Bookings
   - Booking History
   - ESPL XP & Loyalty Progress
   - Profile & Preferences
4. **Customer Auth Pages:**
   Update login/signup flows to seamlessly direct authenticated customers to `/account`.
5. **Documentation Deliverables:**
   - `docs/ESPL_PHASE_8_11_CANCELLATION_POLICY_GAPS.md`
   - `docs/ESPL_PHASE_8_11_FINAL_PREFLIGHT.md`
   - `docs/ESPL_PHASE_8_11_CUSTOMER_ACCOUNT_REPORT.md`
6. **Automated Test Suites:**
   - `tests/phase8-11-customer-account.test.js`
   - `tests/phase8-11-session-extension.test.js`
   - `tests/phase8-11-security.test.js`
7. **Regression & Preflight Verification:**
   Run full test suite (188+ tests), `tsc -b`, `oxlint .`, `npm run build`, and secret scan.
