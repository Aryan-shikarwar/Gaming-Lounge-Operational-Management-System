# SECURITY ARCHITECTURE & ACCESS CONTROL SPECIFICATION
## ESPL — Esports | Pool Lounge | Snack Bar
**Document Version:** 1.0.0  
**Status:** Approved Security Architecture Specification  
**Classification:** Internal Engineering & Operational Guardrails

---

## 1. Security First Principles

Security is a non-negotiable core requirement of the ESPL digital platform. The physical nature of lounge operations (managing tangible gaming consoles, real currency payments, and physical customer check-ins) demands that the digital platform be resilient against financial spoofing, booking collisions, and unauthorized administrative access.

### The 7 Ironclad Security Rules:
1. **Never Expose Private Keys:** Only `VITE_SUPABASE_ANON_KEY` and public URLs may exist in frontend bundles. The `SUPABASE_SERVICE_ROLE_KEY`, Razorpay Key Secrets, and WhatsApp Access Tokens are stored exclusively in Supabase Vault and executed inside isolated Edge Functions.
2. **Never Trust Frontend Authorization:** Route-based UI hiding is merely a visual convenience. All authorization is authoritatively enforced at the database layer via PostgreSQL Row Level Security (RLS) and server-side JWT claims.
3. **Never Trust Frontend Booking Calculations:** Station rates, addon prices, food prices, and discounts are calculated and verified server-side. The client submits intended IDs and quantities; the server computes the exact payable total.
4. **Never Trust Frontend Payment Declarations:** Bookings are never marked as `paid` based on a frontend callback. The backend requires a cryptographically validated webhook (`HMAC-SHA256`) from the payment gateway before updating `payment_status = 'paid'`.
5. **Never Trust Availability in the Client:** All slot selections undergo atomic conflict resolution (`check_booking_overlap`) in PostgreSQL before a booking record transitions to `confirmed`.
6. **Strict Role-Based Separation:** Administrative routes and mutations are restricted to verified accounts holding `role = 'admin'` or `role = 'staff'`.
7. **Comprehensive Audit Trails:** Every administrative modification (price change, station status toggle, manual booking override, reward issuance) is logged in the immutable `audit_logs` table.

---

## 2. Threat Modeling & Attack Surface Mitigation

| Threat Vector | Potential Impact | Architecture Mitigation Strategy |
| :--- | :--- | :--- |
| **Price Tampering in Browser** | Attacker modifies payload to pay ₹1 for 1 hour of PS5. | Backend database recalculates total using authoritative `pricing_tiers` and `menu_items`. Mismatched totals trigger 400 Bad Request. |
| **Booking Race Condition** | Two customers book PS5-01 at 18:00 simultaneously. | Database atomic exclusion via `check_booking_overlap` inside a serializable transaction. The second request receives HTTP 409 Conflict. |
| **RLS Privilege Escalation** | Customer updates their role from `customer` to `admin`. | RLS policy prevents updating `profiles.role` by anyone other than service role / verified super admins. |
| **Referral Farming / Self-Referral** | Customer creates multiple dummy accounts to claim free food. | Database enforces unique phone/email verification and requires a completed paid booking (`qualifying_booking_id`) before rewards unlock. |
| **Payment Signature Forgery** | Attacker simulates Razorpay webhook with fake `payment.captured`. | Supabase Edge Function computes `crypto.createHmac('sha256', secret)` on the raw webhook body and compares signatures using `timingSafeEqual`. |
| **Frontend Payment Spoofing** | Attacker sends `payment_status: 'paid'` from frontend. | RLS strictly blocks customer updates to `payment_status` and `status = 'confirmed'`. Only service role after HMAC validation can confirm payment. |
| **Payment Webhook Replay** | Attacker resends captured webhook to double-credit loyalty or tickets. | `payment_events.provider_event_id` and `payments.idempotency_key` enforce strict database UNIQUE constraints. Duplicates return HTTP 200 without reprocessing. |
| **Duplicate Booking Submission** | Double-clicks or rapid API calls trigger two bookings. | Client sends idempotency key; database enforces unique booking codes and slot conflict locks. |
| **QR Screenshot Sharing** | Legitimate customer shares pass screenshot with a friend. | QR tokens are strictly single-use (`status = 'redeemed'`). Whichever party scans first redeems the ticket; subsequent scans immediately fail with `ALREADY_REDEEMED`. |
| **QR Token Guessing** | Attacker attempts to forge QR tokens to gain free entry. | Tokens are 256-bit CSPRNG hex strings (>10^77 possibilities). Brute-force is computationally impossible. Database stores only the SHA-256 `token_hash`. |
| **QR Token Replay / Reuse** | Customer scans same QR repeatedly or across multiple days. | Stored function `redeem_digital_ticket` atomically checks `status = 'issued'` and `expires_at > now()`. Reused tokens are rejected. |
| **Simultaneous QR Scans (Race Condition)** | Two staff members scan same QR at the exact same millisecond. | Atomic conditional `UPDATE ... WHERE token_hash = p_token_hash AND status = 'issued'` guarantees row write-lock serialization. Exactly one succeeds; the second receives `ALREADY_REDEEMED`. |
| **Staff Authorization Abuse** | Unauthorized floor staff tries to mark bookings paid or redeem passes. | `redeem_digital_ticket` validates caller role `role IN ('staff', 'manager', 'admin')`. Every redemption records `redeemed_by` and creates an audit log entry. |
| **Ticket Payload Manipulation** | Attacker alters QR payload to change station or duration. | QR code contains ONLY an opaque CSPRNG token (or deep link URL). No pricing, station, or customer data is encoded in the QR. |
| **Refund / Payment Mismatch** | Staff issues refund without updating booking status. | Gateway refund webhooks update `payments.status = 'refunded'`, `payments.refund_amount`, revoke digital ticket (`status = 'revoked'`), and cancel slot. |
| **Stored XSS in Reviews / Inquiries** | Script injection via guest name or special instructions. | Strict Zod validation and React’s default JSX contextual escaping. Content Security Policy (CSP) headers applied. |

---

## 3. Role-Based Access Control (RBAC) Architecture

### 3.1 Role Hierarchy

```
[ANONYMOUS (Public)]
  ├── View Station Catalogue & Rates
  ├── View Food Menu & Pricing
  ├── View Upcoming Tournaments & Leaderboards
  └── Submit Event Inquiry Form

[AUTHENTICATED (Customer)]
  ├── Inherits Anonymous
  ├── Create & Manage Own Bookings
  ├── Manage Personal Profile & Gamer Tag
  ├── Earn & Redeem XP Points
  └── Access Personal Digital QR Passes & Receipts

[STAFF (Front-Desk / Floor Operations)]
  ├── View Live Station Occupancy Grid
  ├── Check-in Customers via QR Code Scanner
  ├── Punch Walk-in Bookings
  ├── Operate Kitchen Display System (KDS)
  └── Mark Station Maintenance / Ready

[ADMIN / OWNER]
  ├── Inherits Staff
  ├── Full Fleet & Station Management (CRUD)
  ├── Menu Item & Pricing Tier Management (CMS)
  ├── Financial & Revenue Analytics
  ├── Tournament Creation & Bracket Admin
  └── Business Settings & Audit Log Inspection
```

### 3.2 Supabase Custom Claims & JWT Structure
When a user signs in, their profile role is resolved and added to the JWT session claims:
```json
{
  "sub": "b2f69e8a-0982-4ad5-932c-350711910bc8",
  "email": "owner@esplgaming.in",
  "app_metadata": {
    "provider": "email"
  },
  "user_metadata": {
    "role": "admin",
    "gamer_tag": "ESPL_Boss"
  }
}
```

---

## 4. Row Level Security (RLS) Policy Specifications

### 4.1 Helper Security Functions
```sql
-- Secure helper to verify if the executing user is staff or admin
CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role IN ('staff', 'admin')
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- Secure helper to verify if the executing user is admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;
```

### 4.2 Core Table Policies

#### `profiles` Policies
```sql
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Anyone can view basic public profile info (for leaderboards/gamer tags)
CREATE POLICY "Public profiles are viewable by everyone"
    ON public.profiles FOR SELECT
    USING (true);

-- Users can only update their own profile fields (excluding role)
CREATE POLICY "Users can update own profile except role"
    ON public.profiles FOR UPDATE
    USING (auth.uid() = id)
    WITH CHECK (
        auth.uid() = id 
        AND role = (SELECT role FROM public.profiles WHERE id = auth.uid())
    );

-- Only admins can change user roles
CREATE POLICY "Admins can update user roles"
    ON public.profiles FOR UPDATE
    USING (public.is_admin());
```

#### `bookings` Policies
```sql
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

-- Customers can view their own bookings; Staff/Admin can view all
CREATE POLICY "Users view own bookings, staff views all"
    ON public.bookings FOR SELECT
    USING (
        auth.uid() = customer_id 
        OR public.is_staff_or_admin()
    );

-- Authenticated customers can insert pending unpaid bookings; Staff for walk-ins
CREATE POLICY "Customers create pending unpaid bookings"
    ON public.bookings FOR INSERT
    WITH CHECK (
        (auth.uid() = customer_id OR customer_id IS NULL)
        AND status = 'pending'
        AND payment_status = 'unpaid'
    );

-- Staff can update any booking; Customers can only cancel their own pending unpaid bookings
CREATE POLICY "Staff update all bookings"
    ON public.bookings FOR UPDATE
    USING (public.is_staff_or_admin());

CREATE POLICY "Customers cancel own pending bookings"
    ON public.bookings FOR UPDATE
    USING (auth.uid() = customer_id AND status = 'pending')
    WITH CHECK (
        auth.uid() = customer_id 
        AND status = 'cancelled' 
        AND payment_status = 'unpaid'
    );
```

#### `stations` & `pricing_tiers` Policies
```sql
ALTER TABLE public.stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_tiers ENABLE ROW LEVEL SECURITY;

-- Anyone can read stations and pricing
CREATE POLICY "Stations viewable by everyone" ON public.stations FOR SELECT USING (true);
CREATE POLICY "Pricing tiers viewable by everyone" ON public.pricing_tiers FOR SELECT USING (true);

-- Only admins can modify stations and pricing
CREATE POLICY "Admins manage stations" ON public.stations FOR ALL USING (public.is_admin());
CREATE POLICY "Admins manage pricing" ON public.pricing_tiers FOR ALL USING (public.is_admin());
```

#### `menu_items` Policies
```sql
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;

-- Public can view active menu items
CREATE POLICY "Menu viewable by public" ON public.menu_items FOR SELECT USING (true);

-- Admins and staff can manage menu items
CREATE POLICY "Staff manage menu" ON public.menu_items FOR ALL USING (public.is_staff_or_admin());
```

#### `audit_logs` Policies
```sql
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Only admins can view audit logs; Only verified staff/admin can insert audit events
CREATE POLICY "Admins view audit logs" ON public.audit_logs FOR SELECT USING (public.is_admin());
CREATE POLICY "Staff insert audit logs" ON public.audit_logs FOR INSERT WITH CHECK (public.is_staff_or_admin());
```

---

## 5. Environment Variables & Secret Separation

```
[FRONTEND CLIENT: Vite Bundle]
  ├── VITE_SUPABASE_URL         (Public URL, Safe)
  ├── VITE_SUPABASE_ANON_KEY    (Public Anonymous Key, Safe with RLS)
  └── VITE_APP_ENV              ('production' | 'staging' | 'development')

[SERVERLESS / EDGE / VAULT: Never in Client]
  ├── SUPABASE_SERVICE_ROLE_KEY (Bypasses RLS - STRICTLY SERVER-SIDE)
  ├── RAZORPAY_KEY_ID           (Public key for Razorpay checkout script)
  ├── RAZORPAY_KEY_SECRET       (HMAC signature key - STRICTLY SERVER-SIDE)
  ├── RAZORPAY_WEBHOOK_SECRET   (Webhook verification key - STRICTLY SERVER-SIDE)
  ├── WHATSAPP_ACCESS_TOKEN     (Meta Graph API token - STRICTLY SERVER-SIDE)
  └── WHATSAPP_PHONE_NUMBER_ID  (Meta phone entity - STRICTLY SERVER-SIDE)
```

---

## 6. Input Sanitization & Type Safety
* All data entry points are validated at the frontend using **Zod** schemas matching PostgreSQL constraints.
* Prevents malformed emails, invalid Indian phone numbers, negative durations, or past dates before network dispatch.
* Database triggers and constraints reject any malformed data that bypasses the client.

---

## 7. Phase 6 Booking Engine Security Architecture & Privilege Boundaries

### 7.1 Server-Authoritative Price Computation
* The frontend calculation displayed to the user is strictly informational for UX preview.
* The authoritative reservation total is calculated server-side in `create_pending_booking` by fetching active records from `pricing_tiers`, `addons`, and `menu_items`.
* Client-side price tampering (e.g. attempting to submit `total_amount = 1`) is discarded by the database RPC.

### 7.2 Customer Role Privilege Bounds
* **Status Transitions:** Customers cannot mutate `status` to `'confirmed'`, `'checked_in'`, `'in_progress'`, or `'completed'`. Only privileged staff roles or server-side webhook processors can execute these transitions.
* **Payment State Mutation:** Customers cannot mutate `payment_status` to `'paid'`. The payment state transition requires cryptographic webhook verification recorded in `payment_events`.
* **Station Assignment:** Customers cannot self-assign a physical `station_id`. Stations are dynamically allocated at physical lounge check-in by front desk staff.
* **Cancellation Boundaries:** Customers can only cancel their own pending/unpaid bookings via `cancel_pending_booking`.

### 7.3 Reservation Hold Enforcement
* Each pending reservation is assigned an authoritative `hold_expires_at` timestamp set exactly 10 minutes from creation.
* The frontend countdown timer is purely UX. The backend checks `now() > hold_expires_at` to mark holds expired and reclaim capacity.
* Double-booking and concurrent hold requests are prevented by PostgreSQL exclusion constraints and atomic capacity checks.

### 7.4 Zero Secrets in Frontend
* No Razorpay secret keys, webhook secrets, or Supabase service-role keys are bundled in client code. Only public anon keys are exposed.

### 7.5 Category-Level Concurrency Serialization
* Online bookings reserve category capacity before station assignment (`station_id = NULL`).
* To prevent concurrent calls from oversubscribing category capacity, `create_pending_booking` executes `SELECT ... FROM public.station_categories WHERE slug = p_category_slug AND is_active = true FOR UPDATE;`.
* This row lock serializes simultaneous booking transactions on the same category, ensuring every transaction reads committed active bookings and accurately respects physical station capacity.

### 7.6 Booking Privacy & Guest Phone Verification
* `get_booking_by_code` and `cancel_pending_booking` require strict verification:
  1. Staff or admin role, OR
  2. Authenticated user matching `customer_id`, OR
  3. Valid guest phone number matching `guest_phone` (normalized last 10 digits).
* Unauthenticated callers without phone verification are immediately rejected with `UNAUTHORIZED`, preventing public scraping of player names or phone numbers.

### 7.7 Staff Identity Derivation & Anti-Spoofing in Ticket Redemption
* `redeem_digital_ticket` derives the actor identity directly from `auth.uid()`.
* If a caller passes an arbitrary `p_staff_id` that does not match `auth.uid()`, the request is rejected with `PRIVILEGE_ESCALATION_ATTEMPT`.
* The authenticated user must possess an active `staff`, `manager`, or `admin` role in `public.profiles`.

### 7.8 Secure Function Execution Path
* All `SECURITY DEFINER` functions explicitly configure `SET search_path = public, pg_temp;` to mitigate search-path hijacking attacks.

---

## 8. Phase 7 Customer Booking, Payment Boundary & QR Security Specification

### 8.1 Zero Client-Side Payment Confirmation
* The frontend must NEVER be able to mark payment as 'paid' or mark bookings as 'confirmed' directly.
* All payment verifications require cryptographic server-side validation (`PaymentBoundaryService.verifyPayment` enforces server webhook requirement and returns `success: false` for client self-certification attempts).
* In the absence of live production payment credentials, the system safely maintains the pending hold state without pretending payment succeeded.

### 8.2 Safe Payment Gateway Boundary
* `PaymentBoundaryService.createPaymentOrder` strictly enforces boundary safety:
  - If `VITE_RAZORPAY_KEY_ID` is present, initializes order with public key.
  - If credentials are not yet configured in Phase 7, cleanly returns `gateway_pending` status and preserves the 10-minute server hold.
* Private backend keys (`RAZORPAY_KEY_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`) are NEVER present in client code or `.env.example`.

### 8.3 Digital Ticket & Opaque QR Code Privacy Protection
* The customer-facing QR ticket represents ONLY the opaque ticket token or ticket reference lookup URI (`espl:ticket:<reference>`).
* The `QrCodeView` presentation component enforces strict payload safety (`assertSafeQrPayload`):
  - Strictly rejects embedding customer emails (`/@/`).
  - Strictly rejects embedding phone numbers or card numbers (`/\b\d{10,19}\b/`).
  - Strictly rejects embedding Supabase tokens (`sbp_`, `eyJh`) or Razorpay keys (`rzp_`).
* Token hashes are never exposed on client; tickets are validated exclusively via server-side SHA-256 pre-image matching in `redeem_digital_ticket`.

### 8.4 Hold Expiration Security Invariant
* The client-side countdown timer is purely visual UX.
* Authorization to proceed to payment is conditioned on authoritative server timestamp: if `hold_expires_at < now()`, payment handoff is blocked on client and rejected by server.
* Expired holds immediately release category capacity back to available lounge inventory.

### 8.5 Zero Sensitive Data Logging
* No customer phone numbers, emails, payment tokens, or session IDs are printed to browser `console.log`.
* All customer input fields feature proper HTML attributes (`type="tel"`, `inputMode="tel"`, `autoComplete="tel"`) to secure mobile input handling.

---

## 9. Phase 8 Production Payment Architecture, Secure Verification & Digital Ticket Issuance

### 9.1 Core Security Invariant: Server-Authoritative Payment
The client NEVER decides that a payment succeeded. Frontend callbacks (`handler` responses from modal SDKs) are treated strictly as unverified client input. The authoritative lifecycle transition:
```
BOOKING HOLD (pending)
  ──> PAYMENT PENDING (payment_pending)
  ──> VERIFIED PAYMENT (cryptographic HMAC-SHA256 verification or server-to-server webhook)
  ──> DATABASE TRANSACTION (atomic lock, payment marked paid)
  ──> CONFIRMED BOOKING (status = 'confirmed')
  ──> DIGITAL TICKET ISSUANCE (high-entropy credential token, exactly once)
```

Alternative terminal paths:
- `pending` ──> `expired` (10-minute hold window lapses)
- `pending` ──> `cancelled` (user cancels slot hold)
- `payment_pending` ──> `expired` (payment not completed before hold expiry)
- `payment_pending` ──> `cancelled` (user dismisses/cancels checkout)
- `confirmed` ──> `cancelled` (authorized staff cancellation/refund)
- `confirmed` ──> `no_show` (customer failed to arrive)

### 9.2 Cryptographic Signature Verification & Constant-Time Comparison
- Webhook and callback signatures use `HMAC-SHA256` computed over `order_id + "|" + payment_id` using the secret key from Supabase Vault (`RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET`).
- Verification uses constant-time string comparison (`constantTimeEquals`) to prevent timing side-channel attacks.
- Zero secret credentials in client code: `VITE_RAZORPAY_KEY_ID` is public-only; secret keys are accessible only in isolated Edge Functions.

### 9.3 Idempotency & Webhook Resilience
- All incoming webhooks and verification requests enforce idempotency via `payment_events.provider_event_id` and `payments.idempotency_key`.
- Repeated callbacks or duplicate webhook notifications immediately return the existing result (`is_duplicate: true`, `already_processed: true`) without creating duplicate tickets, awarding duplicate XP, or corrupting state.
- Webhook processing does not depend on the customer keeping the browser open. If a customer closes the browser, the asynchronous webhook validates payment and confirms the reservation.

### 9.4 High-Entropy Ticket Credential Model
- Digital tickets do not encode sequential IDs (`ESPL-BKG-XXXX`, `ESPL-TCK-XXXX`), customer phone numbers, emails, or raw database UUIDs.
- Each ticket is issued with a 256-bit CSPRNG hex token (`verification_token`, 64 characters, $> 10^{77}$ combinations).
- The database stores only the SHA-256 hash (`token_hash`). Plaintext tokens are returned only over TLS to the client pass.
- At lounge check-in, `redeem_digital_ticket` hashes the scanned token and verifies against `token_hash` inside an atomic transaction.

### 9.5 Loyalty XP Award Boundary
- XP is never awarded on booking creation, modal opening, or failed payments.
- XP is awarded strictly inside the authoritative payment confirmation transaction, exactly once per paid booking.
- Duplicate verification or duplicate webhooks bypass the XP award logic via the idempotency return guard.

### 9.6 Transactional Consistency & Recovery Strategy
- If payment verification succeeds but ticket creation fails, the booking remains locked in `payment_pending` with payment recorded as `paid`. The idempotent webhook retry safely detects the paid status, completes ticket issuance, and recovers cleanly without charging the customer again.

### 9.7 Status Matrix & Operational Boundaries
- **IMPLEMENTED:**
  - Supabase Edge Functions (`create-payment-order`, `verify-payment`, `razorpay-webhook`).
  - Proposed Migration 05 (`initiate_payment_order`, `verify_payment_and_issue_ticket`).
  - Proposed Migration 06 (`redeem_digital_ticket` with station allocation concurrency locking).
  - Client payment boundary service with bounded polling (2500ms intervals, up to 15 attempts / ~37.5s, stopping on terminal state).
  - Enhanced QR security guard rejecting emails, phone numbers, cards, secrets, database UUIDs, and predictable booking references.
  - Complete 111/111 automated test suite covering all security, concurrency, and authorization points.
- **CONFIGURATION REQUIRED (POST-HANDOFF):**
  - Supabase Vault secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
  - Frontend environment: `VITE_RAZORPAY_KEY_ID` (public key identifier).
  - Deployment of Supabase Edge Functions to live Mumbai project.
- **CLIENT DECISION REQUIRED:**
  - Physical station inventory count (currently 0, unconfigured).
  - Operating hours and weekly schedule.
  - Check-in timing rules (grace period and early check-in buffer).
  - Formal cancellation and refund window policy.
- **FUTURE WORK:**
  - Phase 9 Customer Loyalty & Tournament Foundation.

---

## 10. Phase 8.2 Payment Security Gate Remediation & Verification

### 10.1 Summary of Remediated Blockers
During the Phase 8.1 deployment gate audit, several critical security and concurrency blockers were identified. These have been remediated locally in preparation for client credential provisioning and migration approval:

1. **Blocker 1 — Strict Lockdown of `verify_payment_and_issue_ticket`:**
   - Explicit SQL revocation: `REVOKE EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket(...) FROM PUBLIC, anon, authenticated;`.
   - Explicit service-role grant: `GRANT EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket(...) TO service_role;`.
   - Internal defensive authorization check within the `SECURITY DEFINER` function:
     `IF current_user != 'service_role' AND COALESCE(auth.role(), '') != 'service_role' THEN RETURN UNAUTHORIZED`.
   - Hardened `SET search_path = public, pg_temp;`. Function is completely inaccessible via customer-facing PostgREST RPC.

2. **Blocker 2 — Secured `initiate_payment_order`:**
   - Anonymous callers cannot transition arbitrary bookings to `payment_pending` by simply guessing booking codes.
   - Enforces the 3-branch authorization model from Migration 04:
     1. Authenticated booking owner (`auth.uid() = customer_id`).
     2. Authorized staff/manager/admin (`profiles.role IN ('staff', 'manager', 'admin')`).
     3. Verified guest phone matching the booking's stored normalized phone (last 10 digits).
   - Reject with `UNAUTHORIZED` if none of these 3 conditions match.

3. **Blocker 3 — Payment Event Ledger Idempotency:**
   - In Migration 05, insertion into `public.payment_events` uses `ON CONFLICT (provider_event_id) DO NOTHING;`.
   - Webhook retries safely recognize duplicate events without database transaction abortion or error leakage.

4. **Blocker 4 & 5 — Unified Atomic Payment Confirmation Path:**
   - Eliminated independent, sequential PostgREST mutations (`.update()`, `.insert()`) in Edge Functions.
   - Both `verify-payment` (client callback) and `razorpay-webhook` (asynchronous server event) delegate 100% of their database mutation to a single atomic database RPC: `verify_payment_and_issue_ticket` executed via the `service_role` client.
   - Guarantees single-transaction atomicity: payment record update, booking status confirmation, ticket issuance, payment event logging, and loyalty XP award succeed or roll back together.

5. **Blocker 6 — Transactional Rollback & Recovery Safety:**
   - If an error occurs during digital ticket issuance or event logging, the entire PostgreSQL transaction rolls back.
   - Bookings are never left in an inconsistent state (`confirmed` without a ticket).
   - An idempotent retry of the verified payment safely re-executes the transaction and completes ticket issuance without double-charging the customer or generating duplicate tickets.

6. **Blocker 7 — Physical Station Allocation Concurrency Protection:**
   - Migration 04 lacked row-level locking on stations during check-in.
   - Formulated Proposed Migration 06 (`20261007000006_station_allocation_concurrency.sql`):
     - Acquires exclusive row lock: `SELECT ... FROM public.stations WHERE id = p_station_id AND is_active = true FOR UPDATE;`.
     - Validates station availability against active sessions: returns `STATION_OCCUPIED` if an active check-in exists.
     - Handles slot schedule overlap: catches `exclusion_violation` and returns `STATION_SLOT_CONFLICT`.
   - In compliance with Phase 8.2 rules, Migration 06 is prepared locally and **NOT applied to the live database**.

7. **Blocker 8 — Dynamic Check-in Grace Window Configuration (Phase 8.4 Remediated):**
   - Removed hardcoded 30-minute ticket expiration grace period from Migration 05.
   - Procedural lookup against authoritative `business_settings.checkin_rules->>'qr_expiration_grace_minutes'` with safe defensive fallback, preserving the `[TO BE CONFIRMED BY CLIENT]` status.

8. **Blocker 9 — Strict Payment Integrity:**
   - Payment order amounts and currency (`INR`) originate strictly from the authoritative database booking record.
   - Cryptographic signatures undergo constant-time verification (`constantTimeEquals`).

9. **Blocker 10 — High-Entropy 256-Bit Ticket Credentials:**
   - Tickets are issued with 256-bit CSPRNG hex tokens (64 characters).
   - The database stores only the SHA-256 hash (`token_hash`).
   - Plaintext tokens are returned strictly over TLS to authorized customer clients for QR rendering.
   - Redemptions require computing SHA-256 over the scanned token; predictable references (`ESPL-TCK-XXXX`) cannot redeem passes.

10. **Blocker 11 — Loyalty XP Anti-Duplication & Ledger Atomicity (Phase 8.4 Remediated):**
    - XP calculation, `loyalty_accounts` atomic upsert (`current_xp`, `lifetime_xp`), and `loyalty_transactions` immutable ledger insertion occur strictly inside the successful first-pass database transaction.
    - Duplicate webhooks or repeated verification calls return `is_duplicate: true` before XP logic is reached.
    - Secondary idempotency guard verifies no existing ledger transaction before mutating loyalty balances.
    - Abandoned checkouts or failed payments award 0 XP.

11. **Blocker 12 — Future Refund & ESPL Credit Architecture:**
    - Architectural boundary designed for future support of full refunds, partial refunds, ESPL credit, and rescheduling.
    - Documented as requiring a formal client policy decision and dedicated data-model phase; no premature or incomplete wallet implementation was created.

12. **Blocker 13 — Future Counter Payment Architecture:**
    - Unpaid online bookings are never treated as paid without payment proof.
    - Future counter flow documented: staff-authorized cash/UPI payment recording -> booking confirmation -> ticket issuance -> immediate check-in.

### 10.2 Production Deployment Prerequisites
Before applying migrations or deploying Edge Functions to the live Mumbai Supabase environment:
1. **Client Provisioning of Razorpay Credentials:**
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` must be configured in Supabase Vault.
   - `VITE_RAZORPAY_KEY_ID` (public identifier) added to frontend hosting environment.
2. **Migration Deployment Order:**
   - Apply Migration 05 (`payment_verification_and_ticket_issuance.sql`).
   - Apply Migration 06 (`station_allocation_concurrency.sql`).
3. **Edge Function Deployment:**
   - Deploy `create-payment-order`, `verify-payment`, `razorpay-webhook` via Supabase CLI.


