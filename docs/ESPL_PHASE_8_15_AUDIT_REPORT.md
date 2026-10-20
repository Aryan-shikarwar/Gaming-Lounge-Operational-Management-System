# ESPL DIGITAL PLATFORM — PHASE 8.15 AUDIT REPORT
# WHATSAPP & NOTIFICATION SYSTEM ARCHITECTURAL AUDIT

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Target Cluster:** Supabase PostgreSQL 16 (`https://ecjxhqwncgdayuyxjafh.supabase.co`, `ap-south-1` — Mumbai Region)  
**Execution Date:** 2026-10-09  
**Status:** **AUDIT COMPLETE — ZERO PRODUCTION MUTATIONS EXECUTED**  
**Preceding Active Migrations:** Migrations 01 through 10 (Live Verified on Mumbai Project)

---

## 1. Executive Summary

This audit report evaluates the notification capabilities, messaging touchpoints, security boundaries, database structures, and external communication interfaces of the ESPL digital platform. 

The primary objective is to prepare a production-grade, highly reliable, and compliant notification architecture (centered on Meta WhatsApp Business Cloud API with in-app notifications and extensible fallback channels) without modifying production schemas, creating unauthorized database migrations, altering live data, exposing secrets, or enabling parked payment gateways.

### 1.1 Verified System Baseline
* **Database State:** PostgreSQL 16 on Supabase Mumbai (`ap-south-1`). Migrations `01` through `10` are fully deployed and verified.
* **Test Suite:** 292 of 292 automated tests passing across 29 test suites (`node --test tests/*.test.js`).
* **Static Analysis:** TypeScript (`tsc -b`) compiles with 0 errors. Oxlint (`oxlint`) reports 0 errors and 0 warnings.
* **Payment Posture:** Razorpay payment gateway integration remains strictly **PARKED** for merchant KYC. No live online payments or simulated successes exist.
* **Gaming Hardware Posture:** Physical gaming stations count remains at 0 until physical inventory is registered by the lounge operator.
* **Snack Bar Catalog:** Exactly 13 verified food items across 3 categories (Main Course, Sides, Desserts) exist with authoritative pricing.

---

## 2. Comprehensive Workflow Audit & Notification Trigger Points

Each core user flow across the platform was audited to map available customer contact identifiers, trigger lifecycle events, and identify required notification dispatches.

```
+---------------------------------------------------------------------------------------------------+
|                                 ESPL DOMAIN EVENT TRIGGER MATRIX                                  |
+---------------------+-------------------------------+-------------------+-------------------------+
| Workflow Domain     | Trigger Event                 | Identifier Source | Ideal Delivery Channel  |
+---------------------+-------------------------------+-------------------+-------------------------+
| Customer Booking    | 1. Booking Hold Created (10m) | bookings.phone    | In-App / Optional WA    |
|                     | 2. Booking Confirmed & Paid   | bookings.phone    | WhatsApp + In-App       |
|                     | 3. Hold Expired (Abandoned)   | bookings.phone    | In-App (Hold Dismissal) |
|                     | 4. Booking Cancelled          | bookings.phone    | WhatsApp + In-App       |
+---------------------+-------------------------------+-------------------+-------------------------+
| Digital Passes &    | 5. Digital Pass Issued        | bookings.phone    | WhatsApp (Pass Link)    |
| Check-in Desk       | 6. Ticket Redeemed at Desk    | bookings.phone    | WhatsApp + In-App       |
|                     | 7. Session Countdown Warning  | profiles.phone    | WhatsApp / Lounge Audio |
+---------------------+-------------------------------+-------------------+-------------------------+
| Snack Bar & Food    | 8. Food Order Received (KDS)  | profiles.phone    | In-App Toast + WA       |
| Ordering (KDS)      | 9. Order Preparing in Kitchen | profiles.phone    | In-App Toast            |
|                     | 10. Order Ready for Pickup/Bay| profiles.phone    | WhatsApp + In-App Alert |
|                     | 11. Order Served              | profiles.phone    | In-App                  |
|                     | 12. Order Cancelled (Refunded)| profiles.phone    | WhatsApp + In-App       |
+---------------------+-------------------------------+-------------------+-------------------------+
| Esports Tournaments | 13. Registration Confirmed    | profiles.phone    | WhatsApp + In-App       |
| & Match Brackets    | 14. Bracket / Match Scheduled | profiles.phone    | WhatsApp + In-App       |
|                     | 15. Match Result & Next Round | profiles.phone    | WhatsApp + In-App       |
+---------------------+-------------------------------+-------------------+-------------------------+
| Account & Loyalty   | 16. Member Pass Activated     | profiles.phone    | WhatsApp + In-App       |
|                     | 17. Reward Voucher Issued     | profiles.phone    | WhatsApp + In-App       |
|                     | 18. Referral XP Bonus Credited| profiles.phone    | In-App Toast + WA       |
+---------------------+-------------------------------+-------------------+-------------------------+
```

### 2.1 Customer Booking & Hold Lifecycle
* **Source Files:** `src/pages/BookPage.tsx`, `src/services/bookingDomainService.ts`, `src/features/booking/BookingConfirmedPass.tsx`.
* **Database Procedures:** `create_pending_booking`, `cancel_pending_booking`, `get_booking_by_code`.
* **Current State:**
  * When a customer reserves a gaming bay, a 10-minute atomic hold is recorded in `public.bookings` with `hold_expires_at = now() + interval '10 minutes'`.
  * The form captures `guest_name` and `guest_phone` (normalized 10-digit Indian mobile number).
  * If the user is authenticated, `customer_id` links to `public.profiles`.
  * **Gap Identified:** No notification event is logged upon hold creation, hold expiration, or cancellation. In `BookPage.tsx` line 842, the phone field label is `"Contact / WhatsApp Phone Number"`, but there is **no explicit opt-in checkbox** or consent recording mechanism.

### 2.2 Payment Verification & Digital Ticket Issuance
* **Source Files:** `supabase/migrations/20261007000005_payment_verification_and_ticket_issuance.sql`, `src/services/paymentBoundaryService.ts`.
* **Database Procedures:** `verify_payment_and_issue_ticket` (strictly `service_role` protected).
* **Current State:**
  * Payment verification transitions the booking to `confirmed` and `paid`, records an event in `public.payment_events`, awards loyalty XP, and inserts exactly one ticket into `public.booking_tickets` with an opaque SHA-256 `token_hash`.
  * **Gap Identified:** The database procedure does NOT insert a record into `public.notifications` or enqueue an outbox message. When a booking is confirmed, the customer sees the pass on screen (`BookingConfirmedPass.tsx`), but if they navigate away or close the mobile browser, they receive no WhatsApp notification with their booking reference or ticket access link.

### 2.3 Physical Front Desk Check-in & Station Allocation
* **Source Files:** `src/features/checkin/StaffCheckInView.tsx`, `src/services/checkInService.ts`.
* **Database Procedures:** `redeem_digital_ticket` (strictly `staff`/`manager`/`admin` role protected).
* **Current State:**
  * Front desk staff scans the customer's QR pass; the server validates the 256-bit token against `token_hash`, assigns the station, marks the ticket `redeemed`, and records a check-in in `public.check_ins`.
  * **Gap Identified:** The customer is not notified via message when their check-in is verified or when their assigned station (e.g., `PS5-02`) is confirmed. Furthermore, there is no automated trigger to notify the player when their session has 5 minutes remaining.

### 2.4 Food Ordering & Kitchen Display System (KDS)
* **Source Files:** `supabase/migrations/20261010000010_food_ordering_kitchen.sql`, `src/services/orderService.ts`, `src/pages/KitchenPage.tsx`, `src/pages/admin/AdminKitchenPage.tsx`.
* **Database Procedures:** `create_customer_order`, `transition_order_status`.
* **Current State:**
  * Customer orders food items; prices and item names are snapshotted in `public.order_items`.
  * Kitchen staff transitions orders through linear pipeline: `received` -> `preparing` -> `ready` -> `served`.
  * Transitions are logged in `public.audit_logs`.
  * **Gap Identified:** Crucial customer notification touchpoints are missing. When an order transitions to `ready`, the kitchen display updates in real-time, but a gamer wearing noise-canceling headphones at a PS5 bay or playing at the tournament pool table will NOT hear the counter call. Sending an automated WhatsApp / in-app notification when `status = 'ready'` ("*Your Respawn Burger & Fries is ready for collection at the snack counter!*") is an essential operational requirement.

### 2.5 Esports Tournaments & Brackets
* **Source Files:** `supabase/migrations/20261009000009_tournaments_leaderboards.sql`, `src/services/tournamentsService.ts`, `src/pages/TournamentsPage.tsx`.
* **Database Procedures:** `register_for_tournament`, `submit_match_result`, `generate_single_elimination_bracket`.
* **Current State:**
  * Players register for competitive tournaments; single-elimination bracket trees are deterministically computed.
  * **Gap Identified:** Tournament organizers currently have no automated mechanism to broadcast match start times, bay callouts, or bracket updates to players' phones.

### 2.6 Customer Accounts & Profile Management
* **Source Files:** `src/pages/account/CustomerAccountPage.tsx`, `src/services/customerAccountService.ts`.
* **Current State:**
  * Players can manage their gamer tag, full name, and phone number (`profiles.phone`).
  * **Gap Identified:** There is no "Notification Preferences" tab or toggle in the customer account interface allowing players to manage channel permissions (WhatsApp, Email, In-App) or exercise their legal right to opt out.

---

## 3. Database Schema & Infrastructure Audit

### 3.1 Status of `public.notifications`
Direct inspection of the live Mumbai Supabase database reveals that `public.notifications` was established in Migration 01 (`20261007000001_initial_schema.sql`):
```sql
CREATE TABLE public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('booking', 'tournament', 'reward', 'system')),
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
```
* **Current Row Count:** `0` rows.
* **RLS Policies:**
  * `Users view own notifications`: `SELECT USING (auth.uid() = user_id)`
  * `Users can mark own notifications read`: `UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)`
  * **INSERT Policy:** `NONE`. Regular users cannot insert notifications directly. Only `service_role` or `SECURITY DEFINER` procedures can write to this table.
* **Architectural Deficiencies in Current `notifications` Table:**
  1. **Strict Foreign Key to `profiles(id)`:** Prevents notifying guest booking customers who do not have an authenticated account but have provided a valid mobile phone number (`guest_phone`).
  2. **Single-Channel (In-App Only):** Models only UI popups (`title`, `message`, `is_read`). Has no attributes for external delivery channels (WhatsApp, SMS, Email).
  3. **No External Delivery Lifecycle:** Cannot track message statuses (`queued`, `dispatched`, `delivered`, `read`, `failed`).
  4. **No External Provider Audit:** Lacks fields for provider message IDs (Meta `wamid`), error codes, response payloads, or retry tracking.
  5. **No Idempotency Key:** Vulnerable to duplicate notification creation on retry.

### 3.2 Audit of Other Relevant Tables
* `public.audit_logs`: Intact (row count: `0`). Stores actor actions. Well-suited for logging administrative broadcast actions.
* `public.business_settings`: 4 live keys confirmed (`venue_identity`, `operating_schedule`, `financial_defaults`, `checkin_rules`). No keys exist for `whatsapp_configuration`, `notification_templates`, or `messaging_limits`.
* `public.payment_events`: Intact. Successfully uses `provider_event_id` with `ON CONFLICT DO NOTHING` for idempotency. This exact pattern should be replicated for notification event processing.

---

## 4. Supabase Edge Functions & Secrets Audit

### 4.1 Existing Edge Functions
Inspection of `supabase/functions/` indicates three existing functions:
1. `create-payment-order`: Initializer for Razorpay payment orders (parked).
2. `verify-payment`: Cryptographic verification and authoritative ticket issuance.
3. `razorpay-webhook`: Asynchronous webhook handler.

**Findings:**
* **Zero notification Edge Functions exist.** There is currently no `dispatch-notifications` worker, no `whatsapp-webhook` receiver, and no `admin-send-notification` RPC/endpoint.
* **Existing Best Practices to Emulate:**
  * `razorpay-webhook` demonstrates secure constant-time signature comparison (`constantTimeEquals`), strict POST method validation, and CORS handling.
  * `verify-payment` uses the Supabase service-role client strictly within the isolated server runtime.

### 4.2 Secrets Management & Compliance with `AGENTS.md`
* **Rule 3 Compliance:** Verified that `SUPABASE_SERVICE_ROLE_KEY` and payment secrets are completely absent from the client bundle, Vite configs, and git history.
* **Required WhatsApp Secrets (Server-Side Only):**
  * `WHATSAPP_ACCESS_TOKEN`: Meta Graph API System User access token (Permanent / Long-lived).
  * `WHATSAPP_PHONE_NUMBER_ID`: Meta phone number ID.
  * `WHATSAPP_BUSINESS_ACCOUNT_ID`: Meta WABA ID.
  * `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: Random secret for the Meta webhook challenge handshake.
  * `WHATSAPP_APP_SECRET`: Meta App Secret used to compute HMAC-SHA256 signatures (`X-Hub-Signature-256`) on incoming webhooks.
* **Storage Requirement:** These credentials must reside exclusively in Supabase Vault / Edge Function environment variables, never exposed in client bundles or public repositories.

---

## 5. Meta WhatsApp Business Platform Regulatory & Policy Audit

Integrating with the Meta WhatsApp Business Platform introduces strict technical and regulatory constraints that the ESPL architecture must satisfy:

### 5.1 The 24-Hour Customer Care Window
* **User-Initiated (Service Conversations):** When a customer sends a message to the ESPL WhatsApp number, a 24-hour service window opens. During this window, ESPL can send free-form session messages without using pre-approved templates.
* **Business-Initiated (Utility, Marketing, Authentication):** When ESPL initiates contact outside the 24-hour window (e.g., sending a booking confirmation, ticket pass, or order status alert), ESPL **MUST** use a pre-approved Message Template (HSM - Highly Structured Message).
* **Consequence for ESPL:** All automated transactional notifications (Booking Confirmed, Ticket Issued, Order Ready, Tournament Reminder) MUST be registered as Meta-approved **Utility** templates before launch.

### 5.2 Legal Consent & Opt-Out Obligations
* **Opt-In Requirement:** Meta policy and Indian telecom regulations (TRAI Commercial Communications Regulations) require affirmative, verifiable consent before sending business messages. Implied consent is insufficient.
* **Opt-Out Mechanism:** ESPL must support an immediate opt-out mechanism. If a customer replies with `"STOP"`, `"UNSUBSCRIBE"`, or `"CANCEL"`, the system must:
  1. Detect the keyword via webhook.
  2. Automatically set `whatsapp_opt_in = false` in the customer preference registry.
  3. Respond with a standard opt-out confirmation message.
  4. Block any subsequent automated messages until explicit re-opt-in occurs.
* **Customer Account Management:** Registered players must be able to view and revoke notification permissions from `/account` at any time.

### 5.3 Administrative Broadcast Safeguards
* **Anti-Spam Controls:** Bulk promotional broadcasts (e.g., tournament announcements or holiday specials) must:
  1. Require explicit administrator role (`admin` or `owner`).
  2. Require previewing the approved template and recipient count.
  3. Filter recipients strictly against active consent records (`whatsapp_opt_in = true`).
  4. Require a two-step confirmation modal before execution.
  5. Record an immutable audit log entry in `public.audit_logs`.

---

## 6. Reliability, Deduplication & PII Protection Audit

### 6.1 Duplicate Send Vulnerability (Without Outbox)
If notifications are sent directly within client components or within database triggers making synchronous HTTP requests:
* Network timeouts or client retries will cause duplicate messages to be dispatched, frustrating customers and incurring duplicate provider charges.
* Database rollbacks after an external HTTP dispatch would result in customers receiving confirmation messages for bookings that failed to persist.
* **Required Solution:** The Transactional Outbox Pattern with an idempotent event queue (`notification_outbox` / `notification_logs`) and deduplication hashes (`event_hash` / `idempotency_key`).

### 6.2 Customer PII & QR Pass Leakage
* **Rule 7 Invariant:** Digital passes use high-entropy 256-bit CSPRNG hex tokens hashed via SHA-256 (`token_hash`). The QR code payload contains zero PII (no phone, no email, no sequential code).
* **WhatsApp Message Invariant:** WhatsApp messages must NEVER send raw ticket cryptographic tokens in plaintext or embed sensitive billing metadata. Messages should contain human-readable summaries (Booking Reference `ESPL-BKG-XXXX`, Bay Type, Time Slot) and an authenticated or tokenized short link to view the live pass securely on the web platform.

---

## 7. Audit Summary: Existing vs. Missing vs. Required

| Feature / Component | Existing State | Missing / Gap | Planned Architecture |
|---|---|---|---|
| **In-App Notifications** | `public.notifications` table exists in DB | No frontend notification bell/feed UI; requires `user_id` FK | Expand to support unauthenticated guests; add notification center UI |
| **Notification Outbox** | None | No transactional event queue | `public.notification_outbox` table with atomic enqueue RPC |
| **Delivery Status Ledger** | None | No tracking of provider status (`sent`, `delivered`, `read`, `failed`) | `public.notification_logs` table with provider message IDs & delivery receipts |
| **Consent & Opt-Out** | None (only phone field on booking form) | No opt-in checkbox, no preference table, no `"STOP"` handler | `public.notification_preferences` table + booking consent checkbox + webhook opt-out |
| **Meta Template Registry**| None | No schema for approved Meta HSM templates | `public.notification_templates` configuration table |
| **Edge Functions** | Razorpay payment functions only | No notification dispatch worker or webhook receiver | `dispatch-notifications`, `whatsapp-webhook`, `admin-send-notification` |
| **Provider Abstraction** | Documented in `PROJECT_ARCHITECTURE.md` | No code implementation | `INotificationProvider` interface with `MockConsoleNotificationProvider` & `WhatsAppCloudApiProvider` |
| **Admin Controls** | 14 admin pages (bookings, menu, KDS, audit) | No notification management or broadcast UI | `/admin/notifications` operational view with consent-checked broadcast controls |
| **Automated Tests** | 292 passing tests for existing features | 0 tests for notification dispatch or consent | 25+ comprehensive automated tests for notification pipeline |

---

## 8. Audit Conclusion

The ESPL platform provides robust data models and server-authoritative RPCs across bookings, tickets, kitchen orders, tournaments, and loyalty. However, it currently lacks a reliable, decoupled, and compliant notification infrastructure.

Direct synchronous messaging from frontend components or database triggers must be avoided. The recommended next step is to implement the **Transactional Outbox Pattern** coupled with a **Deno-based Supabase Edge Function worker** and a **pluggable Provider Interface**, allowing local development and testing via mock providers while guaranteeing zero secret leaks and full regulatory compliance when live Meta credentials are provided by the client.
