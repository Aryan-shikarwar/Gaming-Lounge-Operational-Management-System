# ESPL — PHASE 8.12 AUDIT REPORT
## Rewards, Offers, Memberships & Referrals Architecture

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Target Database:** Live Supabase PostgreSQL 16 (`https://ecjxhqwncgdayuyxjafh.supabase.co`, `ap-south-1` — Mumbai Region)  
**Audit Timestamp:** 2026-10-08T17:25:00Z / 2026-10-08T22:55:00+05:30  
**Status:** **AUDIT COMPLETE — READY FOR PHASE 8.12 IMPLEMENTATION**

---

## 1. Executive Summary

Phase 8.12 expands the customer relationship, retention, and promotional surface of the ESPL digital platform:
1. **Rewards Catalogue & Atomic XP Redemption**
2. **Promotions & Offers Engine**
3. **ESPL PRO Membership & Pre-paid Passes**
4. **Referral Architecture with Anti-Abuse Controls**

An in-depth read-only inspection of the live Supabase database and existing repository migrations revealed that **baseline tables for rewards, reward_redemptions, offers, memberships, user_memberships, and referrals were provisioned in Migration 01**. However:
* None of these tables contain production data (all live row counts are exactly **0**).
* There is **zero fake seed data** in production.
* Crucial architectural gaps exist:
  - Direct client `INSERT` is permitted on `reward_redemptions` without verifying XP balance or deducting XP atomically.
  - No atomic server-side stored procedure exists to lock the loyalty account, verify sufficient XP, deduct XP, record a transaction, and issue a redemption voucher in a single database transaction.
  - Referral codes and conversions lack an atomic generation and qualification RPC.
  - Missing non-destructive metadata columns (`slug`, `terms`, `display_order`, `featured`, `benefits_config`, `updated_at`).
  - No business setting key exists for referral reward configuration, requiring a machine-readable `REFERRAL_REWARD_NOT_CONFIGURED` response.

---

## 2. Current Loyalty & XP Architecture

### Live Tables
* `public.loyalty_accounts`:
  - Columns: `id UUID`, `user_id UUID UNIQUE`, `current_xp INT NOT NULL DEFAULT 0`, `lifetime_xp INT NOT NULL DEFAULT 0`, `tier TEXT NOT NULL DEFAULT 'bronze'`, `updated_at TIMESTAMPTZ`.
  - Live count: **0**.
  - Status: Server-authoritative. XP is non-cash status progression.
* `public.loyalty_transactions`:
  - Columns: `id UUID`, `account_id UUID REFERENCES loyalty_accounts`, `xp_change INT NOT NULL`, `action_type TEXT NOT NULL`, `reference_id UUID`, `description TEXT NOT NULL`, `created_at TIMESTAMPTZ`.
  - Migration 07 added: `idx_loyalty_txns_booking_unique` partial unique index on `(account_id, reference_id, action_type)` for `booking_spend`.
  - Supported action types: `'booking_spend'`, `'food_spend'`, `'tournament_entry'`, `'referral_bonus'`, `'reward_redemption'`, `'manual_adjustment'`.
  - Live count: **0**.

### Rules & Invariants
* XP is earned exclusively server-side upon verified booking payment (`FLOOR(booking_amount / xp_rate)`).
* `xp_rate_rupees_per_xp` is stored in `business_settings.financial_defaults` (verified seed default: 10).
* XP is **never** mutated by client-side code.

---

## 3. Existing Reward Capabilities

### Live Table: `public.rewards`
```sql
CREATE TABLE public.rewards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    xp_cost INT NOT NULL CHECK (xp_cost > 0),
    reward_type TEXT NOT NULL CHECK (reward_type IN ('food_item', 'station_time', 'discount_voucher')),
    discount_value NUMERIC(10, 2) DEFAULT 0,
    stock_limit INT DEFAULT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
```
* Live Count: **0**.
* RLS: Active rewards viewable by everyone; admins manage rewards.

### Live Table: `public.reward_redemptions`
```sql
CREATE TABLE public.reward_redemptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reward_id UUID NOT NULL REFERENCES public.rewards(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    voucher_code TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed', 'expired')),
    expires_at TIMESTAMPTZ NOT NULL,
    redeemed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
```
* Live Count: **0**.
* **CRITICAL SECURITY FLAW IN EXISTING POLICY:**
  The existing policy `CREATE POLICY "Users can create redemptions" ON public.reward_redemptions FOR INSERT WITH CHECK (auth.uid() = user_id AND status = 'active');` allows an authenticated user to directly insert a voucher into `reward_redemptions` without locking their loyalty account, verifying sufficient XP, or deducting XP!
* **Remediation Required:**
  1. Drop the direct client `INSERT` policy on `reward_redemptions`.
  2. Implement an atomic, hardened `SECURITY DEFINER` stored procedure `public.redeem_loyalty_reward` that performs atomic validation, row locking (`FOR UPDATE`), balance checks, atomic deduction, ledger recording, and voucher issuance in a single transaction.

---

## 4. Existing Offer & Promotion Capabilities

### Live Table: `public.offers`
```sql
CREATE TABLE public.offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('flat', 'percentage')),
    discount_value NUMERIC(10, 2) NOT NULL CHECK (discount_value > 0),
    min_spend NUMERIC(10, 2) DEFAULT 0,
    valid_from TIMESTAMPTZ NOT NULL,
    valid_until TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_offer_validity CHECK (valid_until > valid_from)
);
```
* Live Count: **0**.
* RLS: Active offers viewable by everyone; admins manage offers.
* Eligibility Requirement:
  - Frontend must never decide discount eligibility independently.
  - Server-authoritative validation service (`validateOfferEligibility`) must check validity dates, active flag, min spend threshold, and booking category rules.

---

## 5. Existing Membership Capabilities

### Live Tables: `public.memberships` & `public.user_memberships`
```sql
CREATE TABLE public.memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    duration_days INT NOT NULL CHECK (duration_days > 0),
    included_hours INT DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.user_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    membership_id UUID NOT NULL REFERENCES public.memberships(id) ON DELETE RESTRICT,
    hours_remaining INT DEFAULT 0 CHECK (hours_remaining >= 0),
    start_date TIMESTAMPTZ NOT NULL,
    end_date TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_membership_dates CHECK (end_date > start_date)
);
```
* Live Counts: **0** for both.
* RLS:
  - `memberships`: Public read, admin write.
  - `user_memberships`: Users read own, staff reads all, staff manages. Direct customer write is blocked.
* Protection:
  - Zero fake plans seeded.
  - Customers cannot self-grant memberships.
  - Honest empty state when no plans are configured.

---

## 6. Existing Referral Capabilities

### Live Table: `public.referrals`
```sql
CREATE TABLE public.referrals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referrer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    referee_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
    referral_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'qualified', 'rewarded')),
    qualifying_booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
    rewarded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_no_self_referral CHECK (referrer_id != referee_id)
);
```
* Live Count: **0**.
* Constraints: Anti-self-referral constraint `chk_no_self_referral` already enforced at the database level!
* Gaps:
  - Referral codes need deterministic or high-entropy format per customer (e.g. `ESPL-REF-<GAMERTAG or SHORTID>`).
  - Stored procedure needed to claim a referral code upon customer signup or booking without client spoofing.
  - Reward qualification logic must be server-side, idempotent, and return `REFERRAL_REWARD_NOT_CONFIGURED` if ESPL has not configured the reward amount in `business_settings`.

---

## 7. Exact Schema Gaps Identified

| Domain | Existing Schema | Gap / Need | Solution |
| :--- | :--- | :--- | :--- |
| **Rewards** | `rewards`, `reward_redemptions` exist | Missing `slug`, `terms`, `display_order`, `featured`, `updated_at`. Direct client insert vulnerability on `reward_redemptions`. | Add non-destructive columns. Revoke client insert on `reward_redemptions`. Introduce `public.redeem_loyalty_reward` RPC. |
| **Offers** | `offers` exists | Missing `slug`, `image_url`, `terms`, `featured`, `display_order`, `updated_at`. | Add non-destructive columns. Introduce server-authoritative eligibility function. |
| **Memberships** | `memberships`, `user_memberships` exist | Missing `slug`, `benefits_config`, `display_order`, `updated_at`. | Add non-destructive columns. Display honest empty state until management configures plans. |
| **Referrals** | `referrals` exists | Missing customer referral code binding helper, atomic qualification RPC, and `referral_program_rules` setting. | Add `public.get_or_create_customer_referral_code` and `public.claim_referral_code` RPCs. Fallback to `REFERRAL_REWARD_NOT_CONFIGURED`. |

---

## 8. Security Gaps & Vulnerability Analysis

1. **Direct Redemption Injection:**
   Existing RLS on `reward_redemptions` allows users to insert rows directly. A malicious user could craft a REST request to generate vouchers with 0 XP deduction.
   *Fix:* Drop direct user INSERT policy. Allow only `service_role` and `public.redeem_loyalty_reward` stored procedure to insert redemption records.
2. **Race Conditions in Redemption:**
   If a user fires 10 concurrent requests to redeem a 500 XP reward while having 500 XP, all could read balance 500 and succeed if no lock is held.
   *Fix:* Enforce `SELECT * FROM public.loyalty_accounts WHERE user_id = auth.uid() FOR UPDATE;`.
3. **Self-Referral & Double Reward:**
   Self-referral is guarded by `chk_no_self_referral`. To prevent duplicate rewards, a partial unique index or atomic transaction guard must guarantee a referee can qualify exactly once.
4. **Kitchen Access Isolation:**
   Kitchen role (`profiles.role = 'kitchen'`) must be strictly prohibited from modifying rewards, offers, membership plans, or referral settings. Only `admin` and `owner` have CMS management rights.

---

## 9. Client Decisions Required (Zero Assumptions)

1. **Reward Catalog:**
   - Specific items redeemable with XP (e.g., Free Fries, 30-min gaming, Brownie).
   - Exact XP costs for each item.
   - Voucher validity window (e.g. 30 days vs 90 days).
2. **Offer Rules:**
   - Active coupon codes (e.g., `ESPLOPEN50`, student discounts).
   - Flat vs. percentage discounts, minimum booking spend.
3. **Membership Plans:**
   - Pricing and duration for passes (Daily, 10-Hour, Monthly).
   - Included gaming hours and station category eligibility.
4. **Referral Program:**
   - XP or discount awarded to referrer upon referee's first booking.
   - Reward (if any) awarded to referee.
   - Currently treated as **UNCONFIGURED** (`REFERRAL_REWARD_NOT_CONFIGURED`).

---

## 10. Proposed Migration 08 Architecture

Candidate migration: `supabase/migrations/20261008000008_rewards_offers_memberships_referrals.sql`
* **Non-destructive:** Alters existing tables using `ADD COLUMN IF NOT EXISTS`.
* **Zero fake data:** Contains 0 seed records.
* **RLS Hardening:** Drops unsafe client insert on `reward_redemptions`.
* **RPCs:**
  - `public.redeem_loyalty_reward(p_reward_id UUID) RETURNS JSONB`
  - `public.get_or_create_referral_code() RETURNS JSONB`
  - `public.apply_referral_code(p_referral_code TEXT) RETURNS JSONB`
* **Safe Search Path:** All functions specify `SECURITY DEFINER` and `SET search_path = public, pg_temp`.

---

## 11. Implementation Plan

1. **Services Layer:**
   - `rewardsService.ts`: Reward catalog querying, redemption execution via RPC, redemption history.
   - `offersService.ts`: Active offers listing, promo code validation & eligibility calculation.
   - `membershipService.ts`: Active membership plans listing, user membership status.
   - `referralService.ts`: Customer referral code resolution, referral stats, referral claiming.
2. **Customer Account UI:**
   - Extend `src/pages/account/CustomerAccountPage.tsx` with dedicated tabs:
     * `rewards`: XP status, available rewards, redemption modals, voucher history.
     * `offers`: Active offers, validity dates, terms, CTA.
     * `membership`: Current status/pass, available plans, honest empty state.
     * `referrals`: Unique code, copyable link, referral stats, qualification status.
3. **Admin Operations UI:**
   - Admin sub-pages or modals in `src/pages/admin/` for:
     * Rewards management (CRUD, active toggle, XP cost).
     * Offers management (CRUD, schedule, discount).
     * Membership plans management.
     * Referrals overview.
4. **Automated Testing Suite:**
   - `tests/phase8-12-rewards.test.js`
   - `tests/phase8-12-offers.test.js`
   - `tests/phase8-12-membership.test.js`
   - `tests/phase8-12-referrals.test.js`
   - `tests/phase8-12-security.test.js`
5. **Quality Pipeline:**
   - `npm test`, `npx tsc -b`, `npx oxlint .`, `npm run build`, secret scan.
6. **Preflight Verification:**
   - Read-only preflight against live Mumbai Supabase database.
   - Output `ESPL_PHASE_8_12_FINAL_PREFLIGHT.md`.
