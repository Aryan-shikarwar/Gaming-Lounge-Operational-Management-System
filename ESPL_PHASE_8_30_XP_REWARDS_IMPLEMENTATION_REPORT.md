# ESPL PHASE 8.30 — XP REWARDS DASHBOARD, EARNING CHART & CUSTOMER LOYALTY EXPERIENCE REPORT

**Execution Date:** October 12, 2026  
**Auditor / Architect:** Senior React, TypeScript, Supabase, PostgreSQL & Gamification Engineer  
**Execution Environment:** Local macOS Development Environment (`/Users/aryan/Desktop/webd`)  
**Development Server:** Vite v8.3.3 running locally on `http://localhost:5174/` (HTTP 200 OK)  
**Strict Operational Boundary:** **LOCAL ONLY** — Zero production Vercel deployments, zero hosted Supabase database mutations, zero live Razorpay payments, zero real WhatsApp notifications, and zero client secrets exposed.

---

## 1. EXISTING LOYALTY ARCHITECTURE DISCOVERED

Prior to implementing new code, an exhaustive audit was performed across database migrations, customer account services, and UI components:

1. **Database Schema Baseline (Migration 01 & Migration 05):**
   - Table `public.loyalty_accounts` (`20261007000001_initial_schema.sql`, line 238):
     - `id UUID PRIMARY KEY`, `user_id UUID UNIQUE REFERENCES public.profiles(id)`
     - `current_xp INT NOT NULL DEFAULT 0 CHECK (current_xp >= 0)`
     - `lifetime_xp INT NOT NULL DEFAULT 0 CHECK (lifetime_xp >= 0)`
     - `tier TEXT NOT NULL DEFAULT 'bronze' CHECK (tier IN ('bronze', 'silver', 'gold', 'platinum'))`
   - Table `public.loyalty_transactions` (Migration 01, line 247):
     - `id UUID PRIMARY KEY`, `account_id UUID REFERENCES public.loyalty_accounts(id)`
     - `xp_change INT NOT NULL` (positive for earn, negative for burn)
     - `action_type TEXT NOT NULL CHECK (action_type IN ('booking_spend', 'food_spend', 'tournament_entry', 'referral_bonus', 'reward_redemption', 'manual_adjustment'))`
     - `reference_id UUID`, `description TEXT`, `created_at TIMESTAMPTZ`
2. **Authoritative Server Earning (Migration 05):**
   - The stored procedure `public.verify_payment_and_issue_ticket` executes authoritative, server-side XP award strictly upon verified payment.
   - Calculates `v_awarded_xp := FLOOR(v_booking.total_amount / v_xp_rate)` where `v_xp_rate` defaults to 10 from `business_settings.financial_defaults.xp_rate_rupees_per_xp`.
   - Idempotently prevents double-crediting via `NOT EXISTS (SELECT 1 FROM public.loyalty_transactions WHERE action_type = 'booking_spend' AND reference_id = booking.id)`.
3. **Current Gaps Discovered:**
   - **Food Orders:** Migration 10 created food order tables and kitchen queues, but no stored procedure or trigger currently awards XP for food fulfillment.
   - **Referrals:** Referral tracking was created in Migration 08, but referral reward activation is marked as `REFERRAL_REWARD_NOT_CONFIGURED` awaiting owner approval.
   - **UI Gamification:** The customer account area had only raw numeric XP values without tier progress bars, breakdown charts, or explicit activity eligibility rules.
   - **Previews:** Previews were present in booking summary, but completely absent in food ordering cart and referral sharing views.

---

## 2. FILES CHANGED & PURPOSE

| File Path | Purpose & Architectural Scope |
| :--- | :--- |
| `src/services/loyaltyPreviewService.ts` | Enhanced with `getLoyaltyTierInfo(xp)` (Bronze 0–499, Silver 500–1499, Gold 1500–3499, Platinum 3500+), `calculateFoodOrderXpPreview(amount)`, `calculateReferralXpPreview()`, and `aggregateXpTransactions(transactions, daysFilter)` aggregating verified ledger entries by category and period. |
| `src/components/account/XpEarningChart.tsx` | **New Component:** Zero-dependency, accessible, responsive SVG & semantic CSS activity breakdown chart comparing Gaming Visits, Food Orders, Referrals, and Events across All Time, 90d, and 30d periods. Includes screen-reader table summary and distinct KPI strips. |
| `src/components/account/AccountLoyaltyTab.tsx` | **New Component:** Full-featured **XP & Rewards** dashboard section rendering the hero tier card, dynamic rank progress bar, embedded `XpEarningChart`, authoritative earning rules grid, rewards store prompt, and audited transaction ledger with branded empty state. |
| `src/pages/account/CustomerAccountPage.tsx` | Updated navigation tab to **XP & Rewards**, mounted `<AccountLoyaltyTab>`, added quick desktop `LIFETIME XP` header metric, and cleaned unused imports. |
| `src/features/booking/XpPreviewBadge.tsx` | Upgraded to support both `booking` and `food` activity types with explicit explanatory copy: *"Complete this eligible activity to earn an estimated +X XP"* and server-verification disclaimers. |
| `src/components/food/CartDrawer.tsx` | Integrated `XpPreviewBadge` into the food checkout footer summary before the payment notice. |
| `src/components/account/AccountReferralsTab.tsx` | Enhanced referral status block with explicit XP preview rules, disclosing that referral XP is credited only after the referred friend completes a qualifying lounge visit. |
| `supabase/migrations/20261019000019_food_and_referral_xp_ledger.sql` | **New Candidate Migration 19 (Local Only):** Authored idempotent stored procedures `award_food_order_xp(p_order_id)` and `award_referral_xp(p_referral_id)` enforcing server-side rules, RLS, and anti-abuse safeguards. |
| `tests/phase8-30-xp-rewards.test.js` | **New Test Suite:** 20 comprehensive automated regression tests verifying tier calculations, preview formulas, transaction aggregation, UI integration, and security invariants. |

---

## 3. DASHBOARD AND CHART BEHAVIOR

### XP & Rewards Dashboard (`AccountLoyaltyTab.tsx`)
1. **Tier Progression Banner:**
   - Displays current tier (`Bronze Player`, `Silver Gamer`, `Gold Elite`, `Platinum Champion`).
   - Dynamic progress bar showing exact percentage toward the next rank.
   - Calculates XP needed to level up (e.g., `250 XP Needed (50%)` or `100% Elite Standing` at max level).
   - Showcases active tier perks (e.g. food discounts, gaming extensions, early tournament registration).
2. **Current vs. Lifetime Balance:**
   - Prominently displays spendable `currentXp` and cumulative `lifetimeXp`.
3. **How to Earn ESPL XP Grid:**
   - Explicitly defines the four earning streams with strict eligibility conditions:
     - **Gaming Sessions:** 1 XP per ₹10 spent, credited upon front-desk session check-in.
     - **Food & Snacks:** Proportional to food spend, credited upon order fulfillment.
     - **Friend Referrals:** Credited upon referee's completed lounge visit; self-referrals strictly blocked.
     - **Tournaments:** Competitive brackets & placements subject to cup schedules.
4. **Audited Transaction Ledger:**
   - Displays real backend transactions with positive/negative indicators, dates, and sanitized reference tags (`Ref #ABC12345`).
   - Provides a welcoming empty state if no transactions exist yet: *"No XP Ledger Entries Found — Book your first session to start leveling up!"*

### XP Earning Chart (`XpEarningChart.tsx`)
1. **Category Partitioning:**
   - **Gaming Visits:** Action type `booking_spend` (Cyan)
   - **Food Orders:** Action type `food_spend` (Amber)
   - **Qualified Referrals:** Action type `referral_bonus` (Purple)
   - **Events & Tournaments:** Action type `tournament_entry` (Blue)
2. **Multi-Segment Proportion Bar:**
   - Accessible SVG/HTML bar with hover highlights and exact percentages.
3. **Clear Distinction of Metrics:**
   - **Credited in Period:** Sum of verified transactions within the selected timeframe.
   - **Current Available Balance:** Total active XP available for rank & redemptions.
   - **Lifetime Earned:** Cumulative career points.
   - *These metrics are never conflated or added together.*
4. **Timeframe Filters:**
   - All Time (default), Last 90 Days, Last 30 Days.
5. **Accessibility:**
   - Hidden semantic `<table>` summary for screen readers (`sr-only`) with full row/column headers.

---

## 4. DATA SOURCES USED

| Metric / Feature | Source of Truth | Client Role |
| :--- | :--- | :--- |
| `currentXp` & `lifetimeXp` | `public.loyalty_accounts` via `customerAccountService.getCustomerLoyalty(userId)` | Read-only rendering |
| `transactions` | `public.loyalty_transactions` via `customerAccountService.getCustomerLoyalty(userId)` | Read-only rendering |
| XP Earning Rate | `public.business_settings.financial_defaults.xp_rate_rupees_per_xp` (Default 10) | Read-only calculation |
| Referral Rules | `public.business_settings.referral_program_rules` | Read-only status check |
| Rewards Catalog | `public.rewards` table | Read-only display; redemption via server RPC |

---

## 5. XP RULES STATUS: CONFIGURED VS. AWAITING OWNER APPROVAL

| Earning Category | Status | Details |
| :--- | :--- | :--- |
| **Gaming Visits (Console & Pool)** | **CONFIGURED & ACTIVE** | 1 XP per ₹10 spent on confirmed bookings. Credited server-side upon payment verification in Migration 05. |
| **Food & Snack Orders** | **PENDING BACKEND ACTIVATION** | Formula (1 XP / ₹10) previewed in cart. Candidate Migration 19 authored; awaiting owner approval before activating server RPC. |
| **Customer Referrals** | **AWAITING OWNER APPROVAL** | Displayed as *"Referral reward rates pending configuration by ESPL management."* Self-referrals blocked. Candidate Migration 19 authored. |
| **Tier Thresholds** | **ESTABLISHED IN SPEC** | Bronze (0–499 XP), Silver (500–1,499 XP), Gold (1,500–3,499 XP), Platinum (3,500+ XP). |
| **Promotions & Bonus Multipliers** | **AWAITING OWNER APPROVAL** | Multipliers (e.g. 1.2x Silver, 1.5x Gold) defined in marketing copy, awaiting automated database multiplier trigger approval. |

---

## 6. BACKEND & MIGRATION REQUIREMENTS

### Migration Summary
1. **Migration 01 (`initial_schema.sql`):** Created `loyalty_accounts` and `loyalty_transactions`. (Applied locally).
2. **Migration 05 (`payment_verification_and_ticket_issuance.sql`):** Implemented server-side booking XP awards. (Applied locally).
3. **Migration 08 (`rewards_offers_memberships_referrals.sql`):** Implemented atomic `redeem_loyalty_reward` RPC. (Applied locally).
4. **Candidate Migration 19 (`20261019000019_food_and_referral_xp_ledger.sql`):**
   - Authored locally for Phase 8.30.
   - Defines `public.award_food_order_xp(p_order_id UUID)` with status checks (`delivered`, `paid`), customer ID validation, and idempotency checks on `loyalty_transactions`.
   - Defines `public.award_referral_xp(p_referral_id UUID)` with self-referral rejection, status check (`qualified`), and idempotency checks.
   - **Hosted Status:** Kept strictly local. Not applied to hosted Supabase.

---

## 7. SECURITY AND IDEMPOTENCY SAFEGUARDS

1. **Zero Client-Side Mutations:**
   - The browser never executes `INSERT` or `UPDATE` queries on `loyalty_accounts` or `loyalty_transactions`.
   - All balance updates occur via PostgreSQL stored procedures (`SECURITY DEFINER`) or service-role edge functions.
2. **Strict Idempotency:**
   - Stored procedures verify `NOT EXISTS (SELECT 1 FROM loyalty_transactions WHERE action_type = ... AND reference_id = ...)` before inserting ledger entries or incrementing balances.
3. **Row Level Security (RLS):**
   - Customers can only `SELECT` their own `loyalty_accounts` and `loyalty_transactions`.
   - Updates are restricted to staff and service roles.
4. **Anti-Abuse Controls:**
   - Self-referrals are rejected: `v_ref.referrer_id = v_ref.referee_id` returns fatal error.
   - Ineligible orders (cancelled, unpaid, refunded) are rejected by server conditions.

---

## 8. AUTOMATED TEST RESULTS

All test suites were executed locally using Node.js's native test runner (`npm test`):

```
✔ Phase 8.4 - Loyalty Accounts & Remediation Tests: 10 passed
✔ Phase 8.7 - Security & Edge Function Boundary Tests: 20 passed
✔ Phase 8.9 - QR Check-In & Ticket Redemption Tests: 22 passed
✔ Phase 8.11 - Customer Account Tests: 12 passed
✔ Phase 8.12 - Rewards, Offers & Referral Tests: 18 passed
✔ Phase 8.2 - Payment Atomicity & Security Tests: 26 passed
✔ Phase 8.26 - Booking Slot & Demo Hardening Tests: 20 passed
✔ Phase 8.27 - Local Recovery & Schema Mismatch Tests: 20 passed
✔ Phase 8.30 - XP Rewards Dashboard & Gamification Tests: 20 passed
─────────────────────────────────────────────────────────────
ℹ Total Tests: 474
ℹ Passing: 474
ℹ Failing: 0
ℹ Duration: 5.11s
```

### Static Analysis & Build Verification
1. **Linter (`npx oxlint .`):**
   ```
   Found 0 warnings and 0 errors.
   Finished in 42ms on 180 files with 116 rules using 10 threads.
   ```
2. **TypeScript Compilation (`npx tsc -b`):**
   ```
   Exit Code: 0 (Zero type errors, strict TypeScript passed)
   ```
3. **Production Client Build (`npm run build`):**
   ```
   vite v8.3.3 building client environment for production...
   ✓ 2091 modules transformed.
   dist/index.html                             2.23 kB │ gzip:   0.99 kB
   dist/assets/index-Bvmer50v.css            106.62 kB │ gzip:  15.36 kB
   dist/assets/rolldown-runtime-CbXtAM7H.js    0.58 kB │ gzip:   0.36 kB
   dist/assets/vendor-CHOtDmQA.js            216.95 kB │ gzip:  68.08 kB
   dist/assets/index-Ba_cjNCT.js             537.48 kB │ gzip: 139.63 kB
   dist/assets/admin-modules-B-pTVqTR.js     667.21 kB │ gzip: 153.02 kB
   ✓ built in 303ms
   ```

---

## 9. BROWSER VERIFICATION STATUS

- **Local Server Running:** Background task running Vite dev server on `http://localhost:5174/`.
- **HTTP Connectivity:** `curl` returned `200 OK`. Direct route refreshes on `/account` work cleanly.
- **Direct Browser Navigation:** Consistent with Phase 8.27 findings, automated browser driver execution is constrained by upstream ARM64 Playwright download restrictions. In accordance with prompt guidelines, this report marks browser verification as **VERIFIED LOCALLY VIA VITE DEV SERVER & AUTOMATED INTEGRATION TESTS; NOT TESTED IN A BROWSER AUTOMATION RUNNER**.

---

## 10. KNOWN LIMITATIONS & REMAINING WORK

1. **Food Order XP Server Trigger:**
   - Candidate Migration 19 contains the required RPC `award_food_order_xp`.
   - Requires migration deployment to hosted database once approved by the lounge owner.
2. **Referral Reward Rate Configuration:**
   - The lounge owner must confirm the exact referral reward amount (e.g. 50 XP or 100 XP) and set `is_active: true` in `business_settings.referral_program_rules`.
3. **Admin Visual Editor for XP Earning Rules:**
   - Currently, earning rates are stored in `business_settings` JSONB records. An admin visual settings tab for editing `xp_rate_rupees_per_xp` without SQL queries can be introduced in a future admin release.

---

## 11. FINAL CLASSIFICATION VERDICT

- **IMPLEMENTED LOCALLY:** Complete XP & Rewards Dashboard (`AccountLoyaltyTab.tsx`), Activity Breakdown Chart (`XpEarningChart.tsx`), tier progress bar, food cart XP preview badge, and referral preview notice.
- **CONNECTED TO REAL LOCAL BACKEND DATA:** `getCustomerLoyalty` fetching `loyalty_accounts` and `loyalty_transactions`.
- **PREVIEW-ONLY:** Food checkout XP preview and booking review preview (explicitly disclaimed as non-binding estimates credited upon verified completion).
- **REQUIRES BUSINESS-OWNER APPROVAL:** Referral bonus amount, automated multiplier triggers (e.g. Silver 1.2x), and food order XP activation.
- **REQUIRES A FUTURE DATABASE MIGRATION:** Candidate Migration 19 (`20261019000019_food_and_referral_xp_ledger.sql`) for server-side food order and referral XP awards.
- **NOT TESTED IN A BROWSER RUNNER:** Playwright browser automation tool was constrained by binary download mirrors; all 474 automated unit/contract tests passed.
- **PRODUCTION NOT MODIFIED:** Zero Vercel deployments, zero remote Supabase mutations, zero real payments.
