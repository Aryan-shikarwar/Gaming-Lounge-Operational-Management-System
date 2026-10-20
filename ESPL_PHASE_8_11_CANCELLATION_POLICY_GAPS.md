# ESPL Phase 8.11 — Cancellation, Reschedule & ESPL Credit Architectural Gap Analysis

**Status:** Authoritative Architectural Audit  
**Date:** October 2026  
**Context:** ESPL Gaming Lounge (Birsanagar, Jamshedpur) Platform Architecture  

---

## 1. Executive Summary

This document evaluates the existing cancellation, refund, reschedule, and store credit capabilities of the ESPL platform, contrasts them with current database invariants and business configurations, and outlines the precise business decisions required from ESPL leadership before automated customer-facing refund or credit mechanisms can be safely engineered.

In strict compliance with **Rule 4 ("Zero Fake Business Information")** and **Rule 5 ("Client-Provided Content is Authoritative")**, the system intentionally refrains from assuming or fabricating arbitrary cancellation fee percentages, refund windows, reschedule limits, or store credit wallets.

---

## 2. What is Already Implemented

| Domain | Mechanism | Authoritative Behavior | Security / Invariant |
| :--- | :--- | :--- | :--- |
| **Pending Unpaid Slot Hold** | `cancel_pending_booking` RPC & Service | Customer can cancel a 10-minute reservation hold before payment is finalized. | Reallocates slot capacity immediately; allowed only when `status = 'pending'` and `payment_status = 'unpaid'`. |
| **Hold Expiration** | Automated 10-min timeout | When `hold_expires_at < now()`, slot hold lapses automatically. | Protected by exclusion constraint and background slot calculation. |
| **Booking Status Transitions** | Database ENUM (`bookings.status`) | Supported values: `'pending'`, `'payment_pending'`, `'confirmed'`, `'checked_in'`, `'in_progress'`, `'completed'`, `'cancelled'`, `'no_show'`, `'expired'`. | Audit history recorded via `booking_status_history` trigger. |
| **Ticket Status Synchronization** | Foreign key cascade | When booking is marked `cancelled` or `expired`, ticket cannot be redeemed at the reception desk. | `redeem_digital_ticket` rejects tickets with status `'cancelled'` or `'expired'`. |
| **Staff Manual Cancellation** | Admin / Staff Lounge View | Lounge staff/admin can mark a booking as cancelled or no-show if a customer calls or fails to appear. | Strictly restricted to role `'staff'`, `'manager'`, `'admin'`, or `'owner'`. |

---

## 3. What is Missing / Gaps Identified

### Gap A: Verified Cancellation Policy for Confirmed (Paid) Bookings
- **Current State:** Once a booking is `'confirmed'` and `'paid'`, there is no automated self-service cancellation flow.
- **Why It Is Parked:** ESPL leadership has not specified:
  1. Minimum cancellation notice window (e.g., 2 hours prior to start time? 24 hours prior?).
  2. Refund deduction percentage (e.g., 100% full refund, 90% minus gateway fee, 50% partial refund, or strictly non-refundable).
  3. Processing method (direct gateway refund back to source UPI/card vs. in-person counter refund).

### Gap B: Online Rescheduling Logic
- **Current State:** Rescheduling cannot be performed autonomously by the customer.
- **Why It Is Parked:**
  1. What notice is required to reschedule? (e.g., can a customer reschedule 15 minutes before the slot starts?).
  2. Maximum reschedule count per reservation (e.g., allowed once, twice?).
  3. Rate differences (e.g., rescheduling from a weekday slot to a weekend peak slot with different pricing).
  4. Rescheduling across different categories (e.g., PS4 to PS5).

### Gap C: Store Credit / "ESPL Credit" Wallet System
- **Current State:** The database currently has **zero** wallet or store credit tables. The only rewards entity is `loyalty_accounts` / `loyalty_transactions` which tracks **XP points**.
- **Crucial Invariant:** **XP points are NOT cash** and must never be convertible into withdrawable currency or used as general INR tender without financial regulatory clearance.
- **Why Store Credit is Parked:** Creating a stored-value customer wallet requires explicit KYC considerations, account balance expiration rules, and accounting controls.

### Gap D: No-Show Operational Rules
- **Current State:** `no_show` status exists in database types, but automated marking is not yet configured.
- **Why It Is Parked:**
  1. How many minutes past scheduled start time before a customer is considered a no-show? (e.g., 15 minutes? 30 minutes?).
  2. What happens to assigned station capacity upon no-show? (Can staff re-assign the station to a walk-in guest immediately?).
  3. Are no-show fees or penalties assessed?

---

## 4. Exact Client Decisions Required from ESPL Leadership

Before Phase 9 or production deployment of self-service cancellation/reschedule, ESPL owners must authoritatively specify:

1. **Cancellation Refund Policy:**
   - [ ] Non-refundable once confirmed
   - [ ] Full refund if cancelled > `X` hours in advance (specify `X`)
   - [ ] Partial refund (specify % and minimum notice window)
   - [ ] Zero cash refunds; lounge credit / reschedule voucher only

2. **Reschedule Policy:**
   - [ ] Permitted self-service up to `X` hours before slot start time
   - [ ] Permitted only by contacting lounge reception staff
   - [ ] Fee for rescheduling (or free up to `N` times)

3. **No-Show Threshold:**
   - [ ] Station hold released after 15 minutes of unannounced absence
   - [ ] Station hold released after 30 minutes
   - [ ] Zero refund / zero credit on no-show

4. **Store Credit ("ESPL Credit"):**
   - [ ] Should ESPL introduce an in-app INR wallet balance for cancelled bookings?
   - [ ] Should credit expire after a specific timeframe (e.g., 90 days)?
   - [ ] Or should refunds strictly return to the original payment source via Razorpay?

---

## 5. Recommended Future Database Schema (Candidate for Post-Launch Phase)

When ESPL leadership authorizes an automated cancellation/credit system, the following schema expansion is recommended:

```sql
-- 1. ESPL Customer Store Credit Wallets (Strictly separate from Loyalty XP)
CREATE TABLE public.customer_credits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    balance_paise BIGINT NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_customer_credit_user UNIQUE (user_id)
);

-- 2. Store Credit Audit Ledger (Immutable)
CREATE TABLE public.customer_credit_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    credit_id UUID NOT NULL REFERENCES public.customer_credits(id) ON DELETE CASCADE,
    amount_paise BIGINT NOT NULL, -- positive for credit, negative for debit
    action_type TEXT NOT NULL CHECK (action_type IN ('booking_cancellation_refund', 'staff_goodwill_credit', 'booking_payment_debit', 'expired_credit')),
    reference_id UUID, -- References booking_id
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 3. Business Policy Configuration
-- Key: 'cancellation_policy'
-- Value: {
--   "allow_customer_cancellation": true,
--   "min_notice_hours": 2,
--   "refund_type": "store_credit", -- or 'gateway_refund'
--   "cancellation_fee_percentage": 10,
--   "no_show_grace_minutes": 15
-- }
```

---

## 6. Current Operational Guidance for Staff

Until leadership finalizes the policies above:
1. Online customers wishing to cancel or reschedule a paid booking must contact ESPL Lounge Reception directly via telephone or in person.
2. Reception staff can inspect the booking in the Admin Operations Dashboard and perform any necessary manual station reassignment or manual resolution.
3. No automated false promises of refunds are displayed in the customer UI.
