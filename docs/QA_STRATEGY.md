# QUALITY ASSURANCE (QA) & VERIFICATION STRATEGY
## ESPL — Esports | Pool Lounge | Snack Bar
**Document Version:** 1.0.0  
**Status:** Approved QA & Testing Blueprint  
**Classification:** Engineering Quality Standards

---

## 1. Testing Philosophy & Pyramid

The ESPL platform manages real-world physical assets and financial transactions. Our QA philosophy balances speed, comprehensive coverage, and zero-defect reliability across devices.

```
                  / \
                 / E2E \           (Critical User Flows: Booking, Pass, Auth)
                /-------\
               / Integr. \         (RLS Policies, Conflict Stored Procs, Cart)
              /-----------\
             /  Unit Tests \       (Price Calc, Date Formatters, Zod Schemas)
            /---------------\
           / Static / Lint   \     (TypeScript Strict, ESLint, Prettier, A11y)
          +-------------------+
```

---

## 2. Multi-Device & Responsive Viewport Matrix

All user interfaces must pass visual and interaction checks without horizontal scrollbar emergence, text clipping, or button overlap at the following reference viewports:

| Device Category | Target Viewport | Critical Inspection Points |
| :--- | :--- | :--- |
| **Ultra-Compact Mobile** | **320px × 568px** (iPhone SE 1st gen) | No horizontal overflow; single-column cards; 44px touch targets; hamburger menu fits viewport. |
| **Modern Compact Phone** | **360px × 800px** (Galaxy A / Pixel compact) | Padding consistency; dialogs and bottom sheets scroll smoothly without cutoff. |
| **Mainstream Phone** | **390px × 844px** (iPhone 13/14/15/16) | Optimal typography hierarchy; crisp hero display; thumb-friendly bottom nav actions. |
| **Large Phablet** | **430px × 932px** (iPhone Pro Max, Ultra) | Controlled line-lengths; grid alignment. |
| **Tablet Portrait** | **768px × 1024px** (iPad mini / 10.2") | 2-column station cards; fluid navigation bar; responsive food menu grid. |
| **Tablet Landscape / Laptop**| **1024px × 768px** (Small laptops, iPad Pro) | Full desktop navigation bar; 3-column station catalogue; modal dialog centering. |
| **Standard Desktop** | **1280px × 800px** / **1440px × 900px** | Container max-width constraints (max 1280px); hover glow effects active; high-res image fidelity. |
| **Ultra-wide Workstation** | **1920px × 1080px+** | Controlled layout framing without excessive lateral stretching; centered content margins. |

---

## 3. Accessibility (A11y) Quality Standards

1. **WCAG 2.1 AA Compliance:** Minimum color contrast ratio of 4.5:1 for normal text and 3:1 for large text / UI components against dark backgrounds.
2. **Keyboard Traversal:** Full Tab navigation through all interactive elements (links, buttons, form inputs, modal dialogs) with distinct, high-contrast focus rings (`focus-visible:ring-2 focus-visible:ring-cyan-400`).
3. **Screen Reader Semantics:** Explicit `aria-label` tags for icon buttons, `aria-expanded` on accordion and mobile drawers, and semantic HTML5 (`<header>`, `<main>`, `<nav>`, `<section>`, `<footer>`).
4. **Motion Preference:** `@media (prefers-reduced-motion: reduce)` respected across all animations and transitions.

---

## 4. Performance & Core Web Vitals Benchmarks

| Metric | Target | Measurement Condition |
| :--- | :--- | :--- |
| **Largest Contentful Paint (LCP)** | < 2.0s | Mobile 4G Fast simulation |
| **Interaction to Next Paint (INP)** | < 100ms | Input responsiveness on low-end mobile devices |
| **Cumulative Layout Shift (CLS)** | < 0.05 | Zero visual jumping during image loading |
| **First Contentful Paint (FCP)** | < 1.2s | Initial asset delivery |
| **Lighthouse Score Targets** | >= 95 in all categories | Mobile & Desktop runs |

---

## 5. Critical Verification Checklist for Every Release

- [ ] **TypeScript Build:** `npm run build` succeeds with zero errors.
- [ ] **Console Cleanliness:** Zero uncaught exceptions, React warnings, or key errors in browser console.
- [ ] **Horizontal Overflow:** `document.documentElement.scrollWidth <= window.innerWidth` across all viewports.
- [ ] **Client Data Authenticity:** Confirmed rates (PS5 ₹70/₹120, PS4 ₹60/₹100, Pool ₹100/₹180, Controller ₹30, Wheel ₹50) and confirmed food items match 100% with client materials.
- [ ] **Placeholder Honesty:** Unconfirmed items (opening hours, contact phone, direct review quotes) are explicitly flagged as configurable or awaiting confirmation, never faked.

---

## 6. Automated Testing Matrix & Phase 6/7 Test Suites

All automated tests execute via Node.js native test runner (`node --test tests/*.test.js`). 65/65 tests are currently passing across all test suites.

### Phase 6 Booking Engine Test Coverage (`tests/phase6-booking-engine.test.js`)
1. **Valid Booking Creation Logic:** Correctly computes total from authoritative pricing tiers (e.g., PS5 1h ₹120 + controller ₹30 + wheel ₹50 + burger ₹140 = ₹340).
2. **Invalid Category Rejection:** Rejects unauthorized categories ('xbox', 'switch', etc.).
3. **Invalid Duration Rejection:** Rejects durations other than [30, 60] minutes.
4. **Invalid Addon Compatibility:** Blocks steering wheel on PS4 or Pool table (PS5 only).
5. **Invalid Food Items / Negative Quantities:** Blocks non-existent menu items or invalid quantities.
6. **Price Tampering Protection:** Discards client-side price payload in favor of authoritative server calculation.
7. **Pending Booking Hold:** Validates initial state `status = 'pending'`, `payment_status = 'unpaid'`, with exact 10-minute hold window.
8. **Hold Expiration Logic:** Recognizes expired timestamps, transitions status to `'expired'`, and releases capacity.
9. **Customer Cancellation Rules:** Only allows cancellation of pending/unpaid bookings; rejects cancellation of active/confirmed/completed passes.
10. **Confirmation Privilege Guard:** Prevents customer role from mutating status to `'confirmed'` directly.
11. **Payment Mutation Guard:** Prevents customer role from modifying `payment_status` to `'paid'`.
12. **Station Allocation Guard:** `station_id` is nullable during booking; customer cannot self-assign physical stations.
13. **Availability Handling (Zero vs Active Stations):** Safely reports unconfigured/exhausted capacity without crashing or inventing inventory.
14. **Overlapping Booking Protection:** Validates PostgreSQL GiST exclusion intervals and half-open `[)` boundaries.
15. **Concurrent Booking Attempts:** Simulates atomic capacity competition where category row lock guarantees exactly one winner.
16. **Row-Level Security (RLS) Isolation:** Verifies RLS policies on `booking_tickets`, `check_ins`, and `payment_events`.
17. **Stored Procedures & Migration Completeness:** Verifies signatures of `create_pending_booking`, `get_category_slot_availability`, `cancel_pending_booking`, `get_booking_by_code`, and `redeem_digital_ticket`.

### Phase 7 Customer Booking Experience & Payment Boundary Test Coverage (`tests/phase7-customer-booking.test.js`)
1. **A. Booking Selection:** Verifies authoritative category and duration rates (PS5 ₹70/₹120, PS4 ₹60/₹100, Pool ₹100/₹180).
2. **B. Availability States:** Verifies past slot identification, future slot viability, and capacity exhaustion (`isAvailable: false`).
3. **C. Unavailable Inventory:** Verifies safe handling of 0 physical stations with clear configuration-pending notice.
4. **D. Hold Countdown:** Verifies arithmetic calculation of remaining seconds from authoritative `hold_expires_at` timestamp.
5. **E. Expired Hold Behavior:** Detects past timestamps, disables payment continuation, and prompts for slot rebooking.
6. **F. Customer Validation:** Enforces minimum 2-character gamer name, 10-digit Indian phone regex, and optional email format.
7. **G. Authoritative Pricing Integrity:** Tests `calculateEstimatedPrice` across all categories and durations against baseline rates.
8. **H. Add-on Configuration & Exclusivity:** Verifies extra controller (+₹30) and steering wheel (+₹50 on PS5 only; ignored on Pool).
9. **I. Loyalty XP Preview:** Verifies natural preview calculation based on financial default (`rupees_per_xp = 10`) without client awards.
10. **J. Payment Pending Boundary State:** Verifies clean `gateway_pending` handoff descriptor with zero fake payment success.
11. **K. Payment Failure State:** Verifies rejection of client-side payment self-certification; server webhook required.
12. **L. Confirmation State:** Verifies confirmed pass view is rendered strictly when backend reports `status === 'confirmed'`.
13. **M. Ticket Presentation & Arrival Instructions:** Verifies configurable venue address from `LOUNGE_BUSINESS_INFO` / `ESPL_BUSINESS_INFO` and 10-minute early arrival instruction.
14. **N. QR Code Presentation:** Generates valid high-contrast base64 vector QR matrix for opaque ticket token payload.
15. **O. Zero Fake Payment Success:** Verifies that payment boundary service contains zero client-side confirmation or auto-paid mutations.
16. **P. Security Boundaries:** Verifies QR payload guard rejects embedding customer emails, phone numbers, or private API secrets.
### Phase 8 Production Payment Architecture & Verification Test Coverage (`tests/phase8-payment-architecture.test.js`)
1. **A. Client Payment Mutation Guard:** RLS forbids customer updates to `payments.status = 'paid'`; client service rejects self-certification.
2. **B. Booking Confirmation Authority:** Server transaction required; client cannot update booking status to `'confirmed'`.
3. **C. Ticket Issuance Boundary:** RLS forbids direct client insertion into `booking_tickets`.
4. **D. Authoritative Amount Validation:** Server procedures and edge functions reject amount mismatches against booking total (`AMOUNT_MISMATCH`).
5. **E. Currency Invariant:** Requires authoritative INR currency.
6. **F. Cryptographic HMAC Signature Verification:** Verifies HMAC-SHA256 signatures with constant-time equality check; rejects tampered signatures and wrong secrets.
7. **G. Provider Order ID Verification:** Rejects verification attempts with mismatched provider order IDs.
8. **H. Payment Idempotency:** Duplicate payment events return `is_duplicate: true` with existing ticket without re-executing state changes.
9. **I. Webhook Idempotency:** Asynchronous webhooks check `provider_event_id` in `payment_events` and return `already_processed` on repeat delivery.
10. **J. Payment Failure Handling:** `payment.failed` event updates payment to `failed` and never confirms booking.
11. **K. Abandoned Payment Handling:** Modal dismissal or payment window timeout preserves the pending hold without confirming.
12. **L. Authoritative Confirmation Transition:** Verified payments transition booking to `confirmed` and `payment_status` to `paid`.
13. **M. Single Ticket Issuance:** Verified payments issue exactly one active digital ticket in `booking_tickets`.
14. **N. Ticket Anti-Duplication:** Repeated verification calls retrieve the existing ticket reference without inserting duplicates.
15. **O. Loyalty XP Anti-Duplication:** XP award logic is executed strictly behind the idempotency return guard.
16. **P. Payment Event Ledger RLS Isolation:** Customers and anonymous callers cannot read `payment_events`.
17. **Q. QR PII Protection:** Enhanced QR guard rejects customer emails, phone numbers, credit cards, and private secrets.
18. **R. Predictable Credential Rejection:** Rejects database UUIDs, short references, and predictable sequential booking codes; accepts 256-bit CSPRNG hex tokens.
19. **S. Check-in Ticket Redemption Guard:** Requires authenticated staff caller (`auth.uid()`) and matches SHA-256 token hash.
20. **T. Frontend Secret Scan:** Verifies zero presence of `RAZORPAY_KEY_SECRET` or `SUPABASE_SERVICE_ROLE_KEY` in frontend bundles and environment templates.

### Phase 8.2 Security & Concurrency Remediation Test Coverage (`tests/phase8-remediation.test.js`)
All 26 required remediation scenarios are verified via native Node.js test runner (`npm test` — 111/111 passing):
1. **Test 1:** Anonymous caller cannot execute `verify_payment_and_issue_ticket` (`REVOKE` + defensive internal guard).
2. **Test 2:** Authenticated customer cannot execute `verify_payment_and_issue_ticket` (`REVOKE` + defensive check).
3. **Test 3:** Service-role execution allowed (`GRANT TO service_role`, `search_path = public, pg_temp`).
4. **Test 4:** Unauthorized `initiate_payment_order` rejected (anonymous caller without phone cannot alter booking).
5. **Test 5:** Owner `initiate_payment_order` allowed (`auth.uid() = customer_id`).
6. **Test 6:** Valid guest phone `initiate_payment_order` allowed (normalized 10-digit match).
7. **Test 7:** Invalid guest phone rejected (normalized phone mismatch).
8. **Test 8:** Duplicate `provider_event_id` safe (`ON CONFLICT (provider_event_id) DO NOTHING`).
9. **Test 9:** Duplicate webhook safe (receiver checks `provider_event_id`, returns `already_processed`).
10. **Test 10:** Duplicate verification safe (procedure returns `is_duplicate: true` with existing ticket).
11. **Test 11:** Payment + booking + ticket atomicity in single RPC (zero independent PostgREST mutations in edge functions).
12. **Test 12:** Simulated ticket insertion failure rolls back confirmation (booking/payment remain in clean initial state).
13. **Test 13:** Retry after rollback succeeds cleanly (subsequent valid attempt succeeds without duplicate charge).
14. **Test 14:** Duplicate XP prevented on duplicate webhook / verification (XP logic behind idempotency guard).
15. **Test 15:** Station double-assignment rejected (Proposed Migration 06 `FOR UPDATE` lock).
16. **Test 16:** Occupied station rejected (`STATION_OCCUPIED` error code returned).
17. **Test 17:** QR credential remains 256-bit CSPRNG token (64 hex characters, SHA-256 hash in database).
18. **Test 18:** Predictable ticket reference cannot redeem (`redeem_digital_ticket` verifies strictly by `token_hash`).
19. **Test 19:** Invalid signature rejected (HMAC-SHA256 constant-time verification).
20. **Test 20:** Wrong amount rejected (`AMOUNT_MISMATCH`).
21. **Test 21:** Wrong currency rejected (`INR` enforced).
22. **Test 22:** Wrong order rejected (order ID tampering rejected).
23. **Test 23:** Frontend cannot mark paid (RLS and service boundary).
24. **Test 24:** Frontend cannot confirm booking (RLS and server transaction).
25. **Test 25:** Frontend cannot issue ticket (RLS restricts direct INSERT).
26. **Test 26:** Payment secret absent from bundle (zero backend secrets in frontend bundle or `.env.example`).



