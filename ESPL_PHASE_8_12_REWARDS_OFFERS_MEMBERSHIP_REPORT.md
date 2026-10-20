# ESPL DIGITAL PLATFORM — PHASE 8.12 ENGINEERING & IMPLEMENTATION REPORT

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Date:** 2026-10-08  
**Phase:** 8.12 — Rewards, Offers, Memberships & Referrals Architecture  
**Architectural Baseline:** React 19 + TypeScript + Vite + Tailwind CSS + Supabase (PostgreSQL 16, Auth, Storage, RLS)  

---

## EXECUTIVE SUMMARY

Phase 8.12 successfully designs, implements, hardens, tests, and validates the complete **Rewards, Offers, Memberships, and Referrals** architecture for the ESPL digital platform.

All four sub-systems are database-driven, strictly server-authoritative, and adhere to zero-fabrication standards:
- **Zero fake rewards**, mock promo codes, fictional membership prices, or imaginary referral bonuses have been seeded.
- **Razorpay remains strictly parked**; no fake payments or client-side membership activations are permitted.
- **Security vulnerabilities in Migration 01** (client-permissive `INSERT` on `reward_redemptions` and `referrals`) have been identified and formally remediated.
- **All 244 automated tests pass** (214 existing + 30 new Phase 8.12 tests).
- **TypeScript compiles with zero errors**, Oxlint runs with **zero errors and zero warnings**, production build is clean, secret scan found 0 leaks, and live Mumbai Supabase preflight confirms **SAFE TO APPLY MIGRATION 08**.
- In strict adherence to the phase guidelines, **Migration 08 has NOT been applied to the live database**.

---

## 1. REPOSITORY & LIVE SCHEMA AUDIT

An audit was conducted across the codebase, documentation, and the live Mumbai Supabase database (`https://ecjxhqwncgdayuyxjafh.supabase.co`).

### 1.1 Existing Tables Verified
The baseline tables provisioned in Migration 01 were inspected:
1. `public.rewards`: Verified present, exactly **0 rows**.
2. `public.reward_redemptions`: Verified present, exactly **0 rows**.
3. `public.offers`: Verified present, exactly **0 rows**.
4. `public.memberships`: Verified present, exactly **0 rows**.
5. `public.user_memberships`: Verified present, exactly **0 rows**.
6. `public.referrals`: Verified present, exactly **0 rows**.
7. `public.loyalty_accounts`: Verified present, exactly **0 rows**.
8. `public.loyalty_transactions`: Verified present, exactly **0 rows**.
9. `public.business_settings`: Verified present, 4 authoritative system configuration rows.

### 1.2 Schema & Security Gaps Identified in Migration 01
1. **Unsafe Direct Client INSERT on Redemptions:** Migration 01 defined `CREATE POLICY "Users can create redemptions" ON public.reward_redemptions FOR INSERT WITH CHECK (auth.uid() = user_id)`. This permitted any authenticated user to create redemption vouchers without checking or deducting XP.
2. **Unsafe Direct Client INSERT on Referrals:** Migration 01 allowed direct client insertions into `public.referrals`, allowing arbitrary referrer assignments without verifying unique codes or preventing self-referral.
3. **Missing Metadata Columns:** Tables lacked indexing and operational metadata (e.g., `slug`, `display_order`, `featured`, `terms`, `min_spend`, `included_hours`, `source`, `status`).

---

## 2. LOYALTY / XP ARCHITECTURE

The XP system strictly conforms to the verified rules:
- **Status & Progression Only:** XP is never cash, cannot be withdrawn, and is not a payment wallet.
- **Server-Authoritative Ledger:** XP balance can only be mutated through server-side stored procedures or trusted service-role handlers. Client-side mutations of `current_xp`, `lifetime_xp`, or `tier` are blocked.
- **Configurable XP Accrual:** Booking-spend XP logic remains intact and bound to `business_settings.xp_rate_rupees_per_xp`.

---

## 3. REWARDS CATALOG & ELIGIBILITY

The rewards catalog is completely database-driven:
- **Services:** `src/services/rewardsService.ts` exports `getActiveRewards`, `getAllRewardsAdmin`, `getCustomerRedemptions`, and `redeemReward`.
- **Honest Empty State:** When 0 rewards exist in the database, the customer UI displays an honest message: *"No rewards are currently configured in the database. Lounge management will announce unlockable snacks and passes soon."*
- **Eligibility Computation:**
  ```ts
  const canRedeem = customerCurrentXp >= r.xp_cost && (r.stock_limit === null || r.stock_limit > 0);
  const missingXp = Math.max(0, r.xp_cost - customerCurrentXp);
  ```
- **Admin Management:** Owners and managers can create, edit, activate/deactivate, and adjust XP costs via `/admin/rewards`.

---

## 4. SERVER-AUTHORITATIVE REWARD REDEMPTION

Redemption is executed atomically through the PostgreSQL stored procedure `public.redeem_loyalty_reward`:
1. **Authentication Check:** `v_caller_id := auth.uid()`; anonymous callers receive `UNAUTHORIZED`.
2. **Reward Verification:** Checks reward existence, active status, and inventory (`REWARD_NOT_FOUND`, `REWARD_INACTIVE`, `OUT_OF_STOCK`).
3. **Row-Level Lock:** Acquires exclusive lock on the customer's loyalty account to prevent race conditions:
   ```sql
   SELECT * INTO v_loyalty FROM public.loyalty_accounts WHERE user_id = v_caller_id FOR UPDATE;
   ```
4. **Balance Verification:** Verifies `v_loyalty.current_xp >= v_reward.xp_cost`; insufficient XP returns `INSUFFICIENT_XP`.
5. **Atomic XP Deduction:** Deducts `v_reward.xp_cost` from `current_xp`.
6. **Immutable Ledger Entry:** Records negative transaction in `public.loyalty_transactions` with `action_type = 'reward_redemption'`.
7. **Voucher Generation:** Generates an opaque, high-entropy voucher code (`ESPL-RWD-<HEX>`).
8. **Voucher Creation:** Inserts redemption record into `public.reward_redemptions` with status `'active'`.
9. **Audit Log:** Emits structured audit entry in `public.audit_logs`.

---

## 5. OFFERS & PROMOTIONS SYSTEM

Database-driven offers engine:
- **Service:** `src/services/offersService.ts` provides `getActiveOffers`, `getAllOffersAdmin`, and `validateOfferEligibility`.
- **Date Window Filtering:** Active offers must satisfy `is_active = true`, `valid_from <= NOW()`, and `valid_until >= NOW()`.
- **Admin Control:** Admins configure promo codes, discount types (`flat` or `percentage`), values, minimum spend, and schedules via `/admin/offers`.
- **Honest Empty State:** Displays *"No Active Offers Currently Running"* when catalog is empty.

---

## 6. SERVER-AUTHORITATIVE OFFER ELIGIBILITY ENGINE

The eligibility engine evaluates coupon codes strictly against database definitions:
```ts
export async function validateOfferEligibility(
  promoCode: string,
  bookingAmount: number
): Promise<OfferEligibilityResult>
```
Validations performed:
1. `OFFER_NOT_FOUND`: Rejects unknown or mistyped codes.
2. `OFFER_INACTIVE`: Rejects deactivated promotions.
3. `OFFER_NOT_YET_VALID`: Rejects promotions scheduled for future dates.
4. `OFFER_EXPIRED`: Rejects past promotions.
5. `MIN_SPEND_NOT_MET`: Rejects checkout amounts below `min_spend`.
6. **Accurate Calculation:** Computes flat discounts (capped at booking amount) or percentage discounts, guaranteeing `finalAmount >= 0`.

---

## 7. MEMBERSHIP & ESPL PRO ARCHITECTURE

The membership system provides foundation for pre-paid gaming passes and club tiers:
- **Service:** `src/services/membershipService.ts` provides `getActiveMembershipPlans`, `getAllMembershipPlansAdmin`, and `getCustomerMembership`.
- **Zero Fabricated Pricing:** If no plans are configured by lounge management, the UI displays *"Pass plans are currently being scheduled by lounge management."*
- **No Client Payment Bypass:** Does not fabricate online checkout while Razorpay is parked. Instead, guides customers to *"Inquire at Front Desk"* for desk activation.

---

## 8. CUSTOMER MEMBERSHIP RECORDS

Tracks active customer passes with strict boundaries:
- Validates active status and date window:
  ```ts
  .eq('is_active', true)
  .lte('start_date', nowIso)
  .gte('end_date', nowIso)
  ```
- Computes `daysRemaining` and `hoursRemaining`.
- RLS permits customers to only read their own passes (`auth.uid() = user_id`). Insert/update privileges are restricted to `is_staff_or_admin()`.

---

## 9. REFERRAL ARCHITECTURE & ANTI-ABUSE CONTROLS

The referral system enables viral customer acquisition with high security:
- **Unique Code Generation:** `public.get_or_create_customer_referral_code` generates unique, non-guessable invite codes (`ESPL-<GAMERTAG>-<ID_PREFIX>` or `ESPL-REF-<ID_PREFIX>`).
- **Anti-Self-Referral:** Database RPC rejects self-referral attempts (`SELF_REFERRAL_PROHIBITED`).
- **Duplicate Prevention:** Referees can only be referred once (`ALREADY_REFERRED`).
- **Conversion Qualification:** `public.process_qualifying_referral` checks for confirmed booking completion before converting a referral from `'registered'` to `'qualified'`.
- **Unconfigured Fallback:** If referral bonus rates are not set in `business_settings.referral_program_rules`, returns `REFERRAL_REWARD_NOT_CONFIGURED` without inventing fake XP.

---

## 10. CUSTOMER ACCOUNT UI EXTENSIONS

Extended `src/pages/account/CustomerAccountPage.tsx` with 4 new navigation tabs:
1. **Rewards Tab (`AccountRewardsTab.tsx`):**
   - Live XP Balance & Standing Tier badge.
   - ESPL Loyalty Store catalog with XP costs, stock indicators, and "Unlock Reward" modals.
   - Personal Voucher Ledger tracking active, redeemed, and expired redemption vouchers.
2. **Offers Tab (`AccountOffersTab.tsx`):**
   - Active promotion cards with copyable coupon codes.
   - Terms, minimum spend, and validity date indicators.
   - Interactive promo code eligibility tester.
3. **Membership Tab (`AccountMembershipTab.tsx`):**
   - Active Pass Card showing included hours left, days remaining, and expiry date.
   - Catalog of available passes with transparent hourly inclusions.
   - In-lounge front desk activation guidance.
4. **Referrals Tab (`AccountReferralsTab.tsx`):**
   - Personal invite code and one-click shareable booking link (`/book?ref=...`).
   - Live metrics: Friends Invited, Completed Matches, Bonus Distributions.
   - Claim Referral Code input for new players.

---

## 11. ADMIN OPERATIONS UI EXTENSIONS

Extended the Admin Control Center (`AdminLayout.tsx` and `App.tsx`):
1. **Rewards Store CMS (`/admin/rewards`):** Create and toggle active status of rewards, adjust XP costs, manage stock limits.
2. **Promotions & Offers CMS (`/admin/offers`):** Create promo codes, configure flat/percentage discount rates, minimum spends, and validity date ranges.
3. **Membership Plans CMS (`/admin/memberships`):** Configure pass plans, duration in days, pricing, and included console hours.
4. **Referral Tracking (`/admin/referrals`):** Real-time conversion tracking across Registered Invites, Qualified Visits, and Rewarded Conversions.
5. **Role Isolation:** Kitchen role is strictly excluded from all 4 admin business modules.

---

## 12. CANDIDATE MIGRATION 08 SPECIFICATION

Authored: `supabase/migrations/20261008000008_rewards_offers_memberships_referrals.sql`.
- **Non-Destructive:** Uses `ADD COLUMN IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`.
- **Security Hardening:** Revokes client `INSERT` on `reward_redemptions` and `referrals`.
- **Atomic Stored Procedures:**
  - `redeem_loyalty_reward(UUID)` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`)
  - `get_or_create_customer_referral_code()` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`)
  - `claim_referral_code(TEXT)` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`)
  - `process_qualifying_referral(UUID)` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`)
- **Zero Mock Seed Data:** Contains 0 insert statements for fake rewards, offers, or plans.
- **Deployment Status:** **CANDIDATE ONLY — NOT APPLIED TO LIVE DATABASE**.

---

## 13. SECURITY & ROLE ISOLATION VALIDATION

- Anonymous users cannot redeem rewards (`UNAUTHORIZED`).
- Customers cannot modify rewards, offers, or memberships catalogue (enforced via RLS).
- Direct XP modification is blocked; XP deductions only occur via server-locked RPC.
- Double-redemption and concurrent race conditions prevented via `SELECT ... FOR UPDATE`.
- Self-referrals strictly blocked.
- Duplicate referral claims rejected idempotently.
- Kitchen role is barred from business configuration navigation.

---

## 14. AUTOMATED TEST SUITES

Created 5 comprehensive test suites in `tests/`:
1. `tests/phase8-12-rewards.test.js` (8 tests)
2. `tests/phase8-12-offers.test.js` (5 tests)
3. `tests/phase8-12-membership.test.js` (5 tests)
4. `tests/phase8-12-referrals.test.js` (6 tests)
5. `tests/phase8-12-security.test.js` (6 tests)

### Full Regression Results:
```text
✔ 214 Previous Architectural Tests Passed
✔ 30 New Phase 8.12 Automated Tests Passed
Total: 244 / 244 Tests Passing (100% Pass Rate)
Duration: 1.18 seconds
```

---

## 15. TYPESCRIPT, LINT & BUILD VERIFICATION

1. **TypeScript (`npx tsc -b`):** 0 errors.
2. **Linter (`npx oxlint .`):** 0 warnings, 0 errors across 128 files.
3. **Production Build (`npm run build`):** Clean build generated in 254ms.
4. **Secret Scan:** Verified 0 leaked gateway secrets, private keys, or credentials across `src/` and `dist/`.

---

## 16. LIVE DATABASE READ-ONLY PREFLIGHT

Executed read-only verification against the live Supabase Mumbai cluster:
- Live database responding normally.
- Migration 07 verified live (`games` table exists, 0 rows).
- Target tables exist with 0 rows (zero fake business data).
- Candidate RPCs confirmed not yet deployed (`PGRST202`).
- 0 destructive SQL commands in Migration 08.
- 0 live mutations executed during preflight.
- Preflight Verdict: **SAFE TO APPLY MIGRATION 08**.

---

## 17. CLIENT DECISIONS REQUIRED

Before live deployment and catalog population, ESPL lounge management must confirm:
1. **Rewards Store Catalog:** Official list of unlockable rewards (e.g. Free Beverage, 30 Min Console Extension, Snack Bar Munchies) and their XP costs.
2. **Promotional Offers & Festive Codes:** Grand opening coupons, discount percentages/amounts, and minimum booking spends.
3. **Membership Passes:** Pass package tiers (e.g. 10 Hours Pre-paid, Monthly VIP) and offline pricing.
4. **Referral Reward XP Rate:** Exact bonus XP to award the referring player upon their friend's first completed booking.

---

## 18. NEXT RECOMMENDED PHASE

With Phase 8.12 complete, candidate Migration 08 validated, and all 244 tests passing, the recommended next step is:
**PHASE 8.12B — APPLY MIGRATION 08 TO LIVE SUPABASE & RUN POST-MIGRATION VERIFICATION** (or proceed to Phase 8.13 Tournaments & Leaderboards if database deployment is batched).
