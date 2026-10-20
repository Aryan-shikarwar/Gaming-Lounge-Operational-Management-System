# ESPL — PHASE 8.7 RAZORPAY & EDGE FUNCTIONS PRE-DEPLOYMENT REPORT

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Architectural Baseline:** React 19 + TypeScript + Vite + Tailwind CSS + Supabase (PostgreSQL 16, Auth, Storage, RLS, Edge Functions)  
**Execution Timestamp:** 2026-10-07T15:35:00Z / 2026-10-07T21:05:00+05:30  
**Phase Status:** **READY FOR TEST-CREDENTIAL CONFIGURATION**

---

## 1. Repository Audit
A complete repository and architecture audit was performed across all payment, booking, ticket, and migration components:

| Component | File Path | Status | Verification Summary |
| :--- | :--- | :---: | :--- |
| Edge Function: Order Creation | `supabase/functions/create-payment-order/index.ts` | **HARDENED** | Method enforcement (POST/OPTIONS), safe CORS headers, malformed JSON trapping, strict INR currency guard, client amount disregarded, authoritative price from DB via `initiate_payment_order` contract, fallback for unconfigured credentials (`gateway_pending`, `isLiveGatewayReady: false`). |
| Edge Function: Payment Verification | `supabase/functions/verify-payment/index.ts` | **HARDENED** | Method enforcement, constant-time HMAC-SHA256 signature verification (`constantTimeEquals`), currency guard (`INR`), 256-bit CSPRNG token generation, zero direct table mutations (100% delegated to atomic `verify_payment_and_issue_ticket` service-role RPC), sanitized responses. |
| Edge Function: Webhook Receiver | `supabase/functions/razorpay-webhook/index.ts` | **HARDENED** | Method enforcement (POST only), constant-time HMAC-SHA256 verification against raw body, `payment_events` idempotency check (`provider_event_id`), delegation to atomic RPC `verify_payment_and_issue_ticket`, `payment.failed` event recording without booking confirmation, sanitized errors. |
| Frontend Payment Boundary | `src/services/paymentBoundaryService.ts` | **VERIFIED** | Integrates with Edge Function boundaries; strictly blocks client self-certification; never marks payment `paid`; provides bounded polling (`pollBookingPaymentStatus`) for authoritative server confirmation; zero secrets in bundle. |
| Booking Domain Service | `src/services/bookingDomainService.ts` | **VERIFIED** | Authoritative booking retrieval and hold calculation; strictly avoids client price mutation. |
| Ticket Credential Security | `src/lib/ticketSecurity.ts` | **VERIFIED** | 256-bit CSPRNG token generator; SHA-256 hash generation; `assertSafeQrPayload` rejects customer PII (email, phone, credit cards), secrets, database UUIDs, and sequential codes. |
| Database Migration 05 | `supabase/migrations/20261007000005_payment_verification_and_ticket_issuance.sql` | **LIVE** | Authoritative procedures `initiate_payment_order` and `verify_payment_and_issue_ticket`; service-role lockdown active; table constraints verified. |
| Database Migration 06 | `supabase/migrations/20261007000006_station_allocation_concurrency.sql` | **LIVE** | Exclusive row lock on stations (`SELECT ... FOR UPDATE`); active check-in collision trap (`STATION_OCCUPIED`); exclusion violation trap (`STATION_SLOT_CONFLICT`). |
| Environment Config Template | `.env.example` | **VERIFIED** | Client-safe variables documented (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_RAZORPAY_KEY_ID`); private backend keys explicitly banned. |
| Test Suites | `tests/*.test.js` | **EXPANDED** | 10 test suites covering 141 tests (100% passing). |

---

## 2. Edge Function Audit

### A. `create-payment-order` (`supabase/functions/create-payment-order/index.ts`)
* **Caller Authorization:** Evaluates caller identity matching the Migration 05 contract (`customer_id = auth.uid()`, staff/manager/admin role, or verified 10-digit guest phone number). Unauthorized requests are rejected with HTTP 401 (`UNAUTHORIZED`).
* **Price Authority:** Client-supplied amount is completely ignored. The authoritative total is retrieved directly from the database record (`booking.total_amount`).
* **Currency Enforcement:** Client request currency must strictly be `'INR'`. Any non-INR currency returns HTTP 400 (`INVALID_CURRENCY`).
* **Slot Hold Validation:** Checks `hold_expires_at`. If expired, returns HTTP 410 (`HOLD_EXPIRED`). Status must be `'pending'` or `'payment_pending'`.
* **Zero Secrets Leaked:** Secret keys (`RAZORPAY_KEY_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`) are kept strictly in backend memory and never returned in JSON payloads.
* **CORS & Preflight:** Handles `OPTIONS` with appropriate `Access-Control-Allow-Origin`, `Access-Control-Allow-Headers`, and `Access-Control-Allow-Methods` headers.
* **Unconfigured Gateway Graceful Fallback:** If `RAZORPAY_KEY_ID` or `RAZORPAY_KEY_SECRET` is not set, safely returns an unconfirmed boundary order (`gateway_pending`, `isLiveGatewayReady: false`) without failing or faking payment success.

### B. `verify-payment` (`supabase/functions/verify-payment/index.ts`)
* **No Direct Mutations:** Does NOT execute direct `UPDATE` or `INSERT` on `bookings`, `booking_tickets`, or `loyalty_accounts`. All state transitions are delegated to the atomic database stored procedure `verify_payment_and_issue_ticket`.
* **Cryptographic HMAC-SHA256:** Verifies `${razorpayOrderId}|${razorpayPaymentId}` against `razorpaySignature` using `RAZORPAY_KEY_SECRET`.
* **Timing-Attack Resistance:** Employs bitwise constant-time string comparison (`constantTimeEquals`).
* **High-Entropy Digital Pass:** Generates a 256-bit CSPRNG token (`crypto.getRandomValues(new Uint8Array(32))`), computes its SHA-256 digest (`tokenHash`), and stores only the hash in PostgreSQL. The plaintext verification token is returned strictly to the paying customer over TLS.
* **Idempotency:** When invoked repeatedly for an already paid booking, returns `isDuplicate: true` with the previously issued ticket reference without re-running issuance or re-awarding XP.

### C. `razorpay-webhook` (`supabase/functions/razorpay-webhook/index.ts`)
* **Asynchronous Webhook Signature Verification:** Validates `X-Razorpay-Signature` against the raw request body using `RAZORPAY_WEBHOOK_SECRET` in constant time.
* **Event Idempotency:** Checks `payment_events` for existing `provider_event_id`. If `is_processed` is true, returns HTTP 200 with `{ status: "already_processed" }`.
* **Atomic Processing:** Delegates `order.paid` and `payment.captured` events to `verify_payment_and_issue_ticket` with the webhook event ID as `idempotency_key`.
* **Failure Safety:** `payment.failed` event updates payment to `failed` and logs to `payment_events`; NEVER marks the booking `confirmed`.

---

## 3. Live Database Contract Verification
All RPC contracts implemented in the Edge Functions were cross-referenced against the live PostgreSQL 16 database at `https://ecjxhqwncgdayuyxjafh.supabase.co`:

1. **`public.initiate_payment_order`**:
   - Signature: `(p_booking_code TEXT, p_guest_phone TEXT, p_provider TEXT)`
   - Verified live: Callable, executes row lock `FOR UPDATE`, enforces authorization, returns structured JSONB.
2. **`public.verify_payment_and_issue_ticket`**:
   - Signature: `(p_booking_code TEXT, p_provider_order_id TEXT, p_provider_payment_id TEXT, p_provider_signature TEXT, p_token_hash TEXT, p_ticket_reference TEXT, p_idempotency_key TEXT, p_amount NUMERIC)`
   - Verified live: Revoked from `PUBLIC`, `anon`, and `authenticated`; callable exclusively by `service_role`.
3. **`public.redeem_digital_ticket`**:
   - Signature: `(p_token_hash TEXT, p_station_id UUID, p_staff_id UUID, p_notes TEXT)`
   - Verified live: Enforces `auth.uid()`, validates staff role in `profiles`, applies `FOR UPDATE` row lock on `stations`.
4. **Authoritative Table Structure**:
   - `bookings`: 17 columns verified.
   - `payments`: 12 columns verified. Idempotency key UNIQUE.
   - `payment_events`: 8 columns verified. `provider_event_id` UNIQUE.
   - `booking_tickets`: 11 columns verified. `token_hash` UNIQUE.
   - `check_ins`: 8 columns verified.
   - `loyalty_accounts`: 6 columns verified. `user_id` UNIQUE.
   - `loyalty_transactions`: 7 columns verified. Action type `'booking_spend'` valid.

---

## 4. Security Audit
* **Client Boundary Security:** The frontend cannot mark payments as `paid`, confirm bookings, insert tickets, or award loyalty XP.
* **Cryptographic Constant-Time Comparison:** Prevents HMAC timing side channels.
* **PII & Secrets in QR Passes:** `assertSafeQrPayload` actively prevents encoding customer emails, phones, credit cards, or internal API keys.
* **Service Role Confinement:** Service role key is confined strictly to Supabase Edge Function execution context (`Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")`). Zero frontend leaks.
* **Error Sanitization:** Edge Functions map unhandled exceptions to generic HTTP 500 error payloads, preventing stack trace or internal schema exposure.

---

## 5. Secret / Configuration Matrix

To ensure total separation of concerns, configuration variables are categorized as follows:

### Category 1: Frontend-Safe Variables (Client Bundle / `.env`)
These public parameters are safe to include in the client build and `.env`:
* `VITE_SUPABASE_URL` — Public Supabase project URL (`https://ecjxhqwncgdayuyxjafh.supabase.co`)
* `VITE_SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_ANON_KEY` — Public anon key (protected by PostgreSQL RLS)
* `VITE_RAZORPAY_KEY_ID` — Public Gateway Key ID (e.g., `rzp_test_...` or `rzp_live_...`). Required for Razorpay Checkout modal initialization.
* `VITE_APP_ENV` — Application mode (`development` | `staging` | `production`)

### Category 2: Supabase Edge Function Secrets (Platform Vault)
Configured via `supabase secrets set` or the Supabase Project Dashboard (Settings → Edge Functions → Secrets). These are NEVER exposed to the browser:
* `SUPABASE_URL` — Automatically provided by Supabase runtime.
* `SUPABASE_ANON_KEY` — Automatically provided by Supabase runtime.
* `SUPABASE_SERVICE_ROLE_KEY` — Automatically provided by Supabase runtime.
* `RAZORPAY_KEY_ID` — Backend key identifier matching the gateway.
* `RAZORPAY_KEY_SECRET` — Razorpay API Secret Key used for HMAC-SHA256 signature verification.
* `RAZORPAY_WEBHOOK_SECRET` — Webhook Secret used to authenticate inbound Razorpay webhook events.

### Category 3: Razorpay TEST Credentials (Awaiting Configuration)
To be configured for pre-production sandbox verification:
* `RAZORPAY_KEY_ID` (Format: `rzp_test_XXXXXXXXXXXXXXXX`)
* `RAZORPAY_KEY_SECRET` (Private alphanumeric string)
* `RAZORPAY_WEBHOOK_SECRET` (Secret configured in Razorpay Webhook settings)

### Category 4: Future Razorpay LIVE Credentials (Phase 9+ Production)
To be configured only after end-to-end sandbox validation is approved:
* `RAZORPAY_KEY_ID` (Format: `rzp_live_XXXXXXXXXXXXXXXX`)
* `RAZORPAY_KEY_SECRET` (Production private API secret)
* `RAZORPAY_WEBHOOK_SECRET` (Production webhook signing secret)

---

## 6. Frontend Payment Boundary Audit
* **Payment Order Handoff:** `PaymentBoundaryService.createPaymentOrder` delegates directly to `${supabaseUrl}/functions/v1/create-payment-order`.
* **Verification Handoff:** `PaymentBoundaryService.verifyPayment` delegates directly to `${supabaseUrl}/functions/v1/verify-payment`.
* **Authoritative Polling:** `PaymentBoundaryService.pollBookingPaymentStatus` polls the server up to 15 times (~37 seconds) and only treats the payment as confirmed when `status === 'confirmed'` and `paymentStatus === 'paid'` from the server.
* **Modal Safety (`PaymentBoundaryModal.tsx`):**
  - Displays hold countdown.
  - Never transitions to "Payment Successful" on client callback alone.
  - Displays cryptographic verification state during server handoff.
  - Handles dismissal gracefully without mutating hold state.

---

## 7. Ticket Security Audit
* **Token Entropy:** Verification credentials use 256-bit cryptographically secure pseudorandom numbers generated via `crypto.getRandomValues(new Uint8Array(32))` (64 hex characters).
* **Hash Storage:** Only the SHA-256 digest is persisted in `booking_tickets.token_hash`. Plaintext tokens are never stored in the database.
* **QR Payload:** The QR matrix encodes only the opaque verification token or token reference; customer PII (email, phone, cards) and system secrets are strictly barred.
* **Predictable IDs Barred:** Predictable booking codes (`ESPL-BKG-XXXX`) cannot be redeemed directly as bearer passes.

---

## 8. Test Results
Comprehensive test execution across the complete platform test suite:

* **Command:** `node --test tests/*.test.js`
* **Test Suites Evaluated:**
  1. `tests/backend-foundation.test.js`
  2. `tests/booking-concurrency.test.js`
  3. `tests/live-connection.test.js`
  4. `tests/phase5-tickets-checkins.test.js`
  5. `tests/phase6-booking-engine.test.js`
  6. `tests/phase7-customer-booking.test.js`
  7. `tests/phase8-payment-architecture.test.js`
  8. `tests/phase8-remediation.test.js`
  9. `tests/phase8-4-remediation.test.js`
  10. `tests/phase8-7-edge-functions-razorpay.test.js` (NEW: 20 scenarios)

### Phase 8.7 Specific Tests Breakdown:
1. `Test 1: Unauthorized create-payment-order is rejected` — **PASS**
2. `Test 2: Authorized create-payment-order accepts caller and binds authoritative amount` — **PASS**
3. `Test 3: Amount tampering is prevented (Client amount completely ignored)` — **PASS**
4. `Test 4: Currency tampering is rejected (Non-INR currencies return 400)` — **PASS**
5. `Test 5: Invalid request body (malformed JSON or empty bookingCode) returns 400` — **PASS**
6. `Test 6: Missing gateway credentials safely handled without faking success` — **PASS**
7. `Test 7: Valid Razorpay signature verifies cryptographically` — **PASS**
8. `Test 8: Invalid Razorpay signature is rejected with 400` — **PASS**
9. `Test 9: Tampered signature or order ID rejected via constant-time comparison` — **PASS**
10. `Test 10: Duplicate payment verification returns existing ticket idempotently` — **PASS**
11. `Test 11: Duplicate webhook delivery handled idempotently via payment_events` — **PASS**
12. `Test 12: Payment failure records failure without confirming booking` — **PASS**
13. `Test 13: Frontend cannot independently confirm payment (Client self-cert blocked)` — **PASS**
14. `Test 14: Frontend cannot insert booking_tickets directly (RLS protected)` — **PASS**
15. `Test 15: Frontend cannot award XP directly (Strict server-side ledger)` — **PASS**
16. `Test 16: verify_payment_and_issue_ticket is strictly service_role protected` — **PASS**
17. `Test 17: Zero payment or service-role secrets in client codebase or example config` — **PASS**
18. `Test 18: Edge Functions configure safe CORS preflight and headers` — **PASS**
19. `Test 19: Edge Functions return sanitized error codes without exposing internals` — **PASS**
20. `Test 20: Ticket verification tokens are 256-bit CSPRNG; QR payloads contain zero PII` — **PASS**

* **Total Tests:** **141 passing**
* **Failures:** **0**
* **Skipped / Todo:** **0**
* **Duration:** ~1.35 seconds

---

## 9. TypeScript Result
* **Command:** `npx tsc -b`
* **Output:** Clean (0 errors, 0 warnings).

---

## 10. Lint Result
* **Command:** `npx oxlint .`
* **Output:** Finished in 25ms on 84 files with 116 rules. **0 warnings, 0 errors**.

---

## 11. Build Result
* **Command:** `npm run build` (`tsc -b && vite build`)
* **Output:** Clean production bundle built in 248ms:
  ```
  dist/index.html                             2.23 kB │ gzip:  1.00 kB
  dist/assets/index-B2bIG-o2.css             74.98 kB │ gzip: 11.61 kB
  dist/assets/rolldown-runtime-CbXtAM7H.js    0.58 kB │ gzip:  0.36 kB
  dist/assets/index-DjZ3RlBf.js             202.83 kB │ gzip: 51.79 kB
  dist/assets/supabase-Bl13M3oS.js          214.17 kB │ gzip: 55.01 kB
  dist/assets/vendor-BA4zYH10.js            267.67 kB │ gzip: 85.72 kB
  ```

---

## 12. Deployment Readiness
The Edge Functions are 100% hardened and code-complete:
* `supabase/functions/create-payment-order/index.ts` — Ready for deployment.
* `supabase/functions/verify-payment/index.ts` — Ready for deployment.
* `supabase/functions/razorpay-webhook/index.ts` — Ready for deployment.

**Deployment Hold:**  
Edge Functions are NOT yet deployed to Supabase Cloud because doing so requires configuring backend secrets in the Supabase Vault. In accordance with strict Phase 8.7 scope constraints, deployment has been halted prior to credential provisioning.

---

## 13. Exact Remaining Blockers
There are **zero code or schema blockers**. The remaining operational requirements are:
1. **Razorpay Test Account Credentials:** Need test-mode `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` provided securely via Supabase Dashboard / CLI secrets (never in chat or git).
2. **Supabase Edge Function Deployment:** Deployment of the 3 functions using the Supabase CLI (`supabase functions deploy ...`).
3. **Webhook URL Registration:** Registering the deployed `razorpay-webhook` endpoint URL (`https://ecjxhqwncgdayuyxjafh.supabase.co/functions/v1/razorpay-webhook`) in the Razorpay Dashboard with events `order.paid`, `payment.captured`, and `payment.failed`.

---

## 14. Exact Next Action (Checklist for User)

When ready to proceed to Edge Function deployment and test verification:

### Step 1: Obtain Razorpay Test Keys
1. Log in to [Razorpay Dashboard](https://dashboard.razorpay.com/).
2. Switch to **Test Mode** (toggle in header).
3. Navigate to **Account & Settings → API Keys → Generate Key**.
4. Note your:
   - `Key Id` (`rzp_test_...`)
   - `Key Secret`

### Step 2: Configure Supabase Edge Function Secrets
In your terminal (or in the Supabase Project Dashboard under **Project Settings → Edge Functions → Secrets**):
```bash
supabase secrets set \
  RAZORPAY_KEY_ID="rzp_test_YOUR_KEY_ID" \
  RAZORPAY_KEY_SECRET="YOUR_KEY_SECRET" \
  RAZORPAY_WEBHOOK_SECRET="YOUR_WEBHOOK_SECRET"
```
*(Do NOT paste these secrets in chat or commit them to Git!)*

### Step 3: Deploy Edge Functions
Deploy the 3 functions via Supabase CLI:
```bash
supabase functions deploy create-payment-order
supabase functions deploy verify-payment
supabase functions deploy razorpay-webhook
```

### Step 4: Configure Frontend Public Test Key
Add only the public test key ID to your local `.env`:
```bash
VITE_RAZORPAY_KEY_ID=rzp_test_YOUR_KEY_ID
```

---

# Final Status

**READY FOR TEST-CREDENTIAL CONFIGURATION**

* **Edge Functions hardened and audited.**
* **Live database contracts verified intact.**
* **141/141 automated tests passing.**
* **Production business data remains strictly zero.**
* **Zero secrets present in frontend code or Git.**
* **Edge Functions remain undeployed pending credential configuration.**
* **No real payments processed; Phase 9 has not started.**
