# ESPL DIGITAL PLATFORM — PHASE 8.15 IMPLEMENTATION PLAN
# WHATSAPP & MULTI-CHANNEL NOTIFICATION ARCHITECTURE

**Project:** ESPL — Esports | Pool Lounge | Snack Bar  
**Physical Address:** 2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004  
**Target Cluster:** Supabase PostgreSQL 16 (`https://ecjxhqwncgdayuyxjafh.supabase.co`, `ap-south-1` — Mumbai Region)  
**Execution Date:** 2026-10-09  
**Status:** **ARCHITECTURAL BLUEPRINT & SPECIFICATION — ZERO CODE/DATABASE MUTATIONS IN THIS PHASE**

---

## 1. System Architecture Blueprint

### 1.1 The Transactional Outbox Pattern
To prevent race conditions, duplicate dispatches, transaction rollbacks after external side effects, and frontend connection latency, ESPL adopts the **Transactional Outbox Pattern**:

```
+---------------------------------------------------------------------------------------------------+
|                            TRANSACTIONAL OUTBOX ARCHITECTURE OVERVIEW                             |
+---------------------------------------------------------------------------------------------------+

 1. DOMAIN MUTATIONS                   2. TRANSACTIONAL COMMIT           3. DECOUPLED DISPATCH WORKER
+--------------------+                 +---------------------+          +---------------------------+
| Booking Confirmed  |                 | PostgreSQL Database |          | Supabase Edge Function:   |
| Ticket Issued      | --(Atomic RPC)->| - Domain Tables     |          | 'dispatch-notifications'  |
| Order Ready (KDS)  |                 | - notification_     |          | - Cron / DB Webhook       |
| Tournament Match   |                 |   outbox            |          | - Reads outbox queue      |
+--------------------+                 +---------------------+          +---------------------------+
                                                  |                                   |
                                                  |                                   v
 5. INBOUND WEBHOOK & RECEIPT                     | 4. DELIVERY STATUS          +---------------------------+
+--------------------+                            | + IDEMPOTENCY LEDGER        | INotificationProvider     |
| Meta WhatsApp API  |                            v                             | Interface:                |
| - Delivery Status  |                  +---------------------+                 | - MockConsoleProvider     |
|   (sent/delivered) |-(X-Hub-Sig-256)->| notification_logs   |<-(Record Sent)--| - WhatsAppCloudApiProvider|
| - Customer Replies |                  | - provider_msg_id   |                 +---------------------------+
|   ("STOP" Opt-out) |                  | - delivery_status   |                               |
+--------------------+                  +---------------------+                               v
          |                                                                     +---------------------------+
          v                                                                     | Meta Graph API v21.0      |
+--------------------+                                                          | (WhatsApp Cloud API)      |
| 'whatsapp-webhook' |                                                          +---------------------------+
| - Verifies HMAC    |
| - Updates status   |
| - Records opt-out  |
+--------------------+
```

#### Step-by-Step Execution Sequence:
1. **Atomic Enqueue:** When an authoritative database procedure executes (e.g. `verify_payment_and_issue_ticket`, `transition_order_status`, `register_for_tournament`), a row is inserted into `public.notification_outbox` in the *same PostgreSQL transaction*. If the transaction aborts, no outbox row is created.
2. **Worker Fetch with Row Locking:** The `dispatch-notifications` Edge Function (or scheduled cron / pg_net worker) queries pending outbox records using `SELECT ... FOR UPDATE SKIP LOCKED` to prevent concurrent workers from processing the same event.
3. **Consent & Preference Verification:** The worker queries `public.notification_preferences` for the recipient's phone number or customer ID. If the customer has explicitly opted out of WhatsApp, WhatsApp delivery is suppressed, and only in-app notifications are produced.
4. **Provider Dispatch via Abstraction Layer:** The worker formats the payload according to the registered template and invokes `INotificationProvider.sendTemplateMessage()`.
5. **Ledger Recording & Outbox Cleanup:** Upon receiving the provider response:
   * A permanent record is inserted into `public.notification_logs` containing `provider_message_id` (Meta `wamid`), `recipient_phone`, `template_name`, `delivery_status = 'dispatched'`, and timestamp.
   * The outbox record is marked `processed` or archived.
6. **Asynchronous Delivery Tracking & Opt-Out:**
   * Meta sends webhook callbacks to `supabase/functions/whatsapp-webhook`.
   * The webhook validates HMAC-SHA256 signatures (`X-Hub-Signature-256`), updates delivery receipts (`sent`, `delivered`, `read`, `failed`), and automatically records opt-outs if a customer replies with `"STOP"`.

---

### 1.2 Provider Abstraction Layer

To ensure developer ergonomics, clean separation of concerns, testability, and zero vendor lock-in, all messaging interactions route through an abstract interface:

```typescript
// Proposed Interface Contract: src/services/notifications/types.ts

export type NotificationChannel = 'whatsapp' | 'in_app' | 'sms' | 'email';
export type DeliveryStatus = 'pending' | 'dispatched' | 'sent' | 'delivered' | 'read' | 'failed' | 'suppressed';

export interface TemplateMessageParams {
  recipientPhone: string;          // E.164 format (+91XXXXXXXXXX)
  templateName: string;            // Approved Meta Template Name
  languageCode: string;            // 'en' | 'hi'
  components: {
    type: 'header' | 'body' | 'button';
    parameters: Array<{
      type: 'text' | 'currency' | 'date_time';
      text?: string;
      currency?: { fallback_value: string; code: string; amount_1000: number };
      date_time?: { fallback_value: string };
    }>;
  }[];
  idempotencyKey: string;
}

export interface SendResult {
  success: boolean;
  providerMessageId?: string;      // Meta wamid or mock ID
  status: DeliveryStatus;
  errorCode?: string;
  errorMessage?: string;
  rawResponse?: Record<string, unknown>;
}

export interface INotificationProvider {
  name: string;
  sendTemplateMessage(params: TemplateMessageParams): Promise<SendResult>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string, secret: string): boolean;
  parseWebhookEvent(body: unknown): WebhookEventResult[];
}
```

#### Supported Concrete Drivers:
1. **`MockConsoleNotificationProvider`:**
   * Used in local development, continuous integration, test suites, and staging.
   * Validates parameters against template specs, logs formatted output to console, returns deterministic mock `wamid.MOCK_<uuid>`, and simulates delivery success.
2. **`WhatsAppCloudApiProvider`:**
   * Production driver connecting to Meta Graph API v21.0 (`https://graph.facebook.com/v21.0/{phone_number_id}/messages`).
   * Uses `WHATSAPP_ACCESS_TOKEN` stored exclusively in Supabase Vault / server environment.
3. **Future Extension Drivers:**
   * `TwilioNotificationProvider` or `SmsCountryProvider` for SMS fallback if required.

---

## 2. Proposed Database Design (Candidate Migration 11 Specification)

> [!IMPORTANT]
> **DO NOT APPLY OR CREATE MIGRATION FILE IN THIS PHASE.**  
> The following schema design is the architectural blueprint for the candidate migration to be authored in Phase 8.16.

```
+---------------------------------------------------------------------------------------------------+
|                         PROPOSED NOTIFICATION SCHEMA ENTITY RELATIONSHIPS                         |
+---------------------------------------------------------------------------------------------------+

    +-------------------------------+
    | public.profiles               |
    | id (UUID, PK)                 |
    +-------------------------------+
               |
               | 0..1 (Optional for guest bookings)
               v
    +-------------------------------+           +-------------------------------+
    | notification_preferences      |           | notification_templates        |
    | id (UUID, PK)                 |           | id (UUID, PK)                 |
    | phone (TEXT, UNIQUE)          |           | template_name (TEXT, UNIQUE)  |
    | user_id (UUID, FK profiles)   |           | category (utility/marketing)  |
    | whatsapp_opt_in (BOOLEAN)     |           | language (TEXT)               |
    | opt_in_source (TEXT)          |           | body_template (TEXT)          |
    | opt_out_at (TIMESTAMPTZ)      |           | variables (JSONB)             |
    +-------------------------------+           +-------------------------------+
               ^                                               ^
               |                                               |
               +-----------------------+   +-------------------+
                                       |   |
                                +-------------------------------+
                                | notification_outbox           |
                                | id (UUID, PK)                 |
                                | idempotency_key (TEXT, UNIQUE)|
                                | recipient_phone (TEXT)        |
                                | user_id (UUID, FK profiles)   |
                                | template_id (UUID, FK)        |
                                | payload (JSONB)               |
                                | status (pending/processing)   |
                                | retry_count (INT)             |
                                | next_retry_at (TIMESTAMPTZ)   |
                                +-------------------------------+
                                               |
                                               v (Dispatched)
                                +-------------------------------+
                                | notification_logs             |
                                | id (UUID, PK)                 |
                                | outbox_id (UUID, NULLABLE)    |
                                | provider_message_id (TEXT, UQ)|
                                | recipient_phone (TEXT)        |
                                | template_name (TEXT)          |
                                | delivery_status (TEXT)        |
                                | sent_at (TIMESTAMPTZ)         |
                                | delivered_at (TIMESTAMPTZ)    |
                                | read_at (TIMESTAMPTZ)         |
                                | failed_reason (TEXT)          |
                                +-------------------------------+
```

### 2.1 Table Specifications

#### 1. `public.notification_preferences`
* **Purpose:** Stores customer consent, opt-in/opt-out status across communication channels, and legal compliance audit timestamps.
* **Columns:**
  * `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  * `phone TEXT UNIQUE NOT NULL`: E.164 normalized mobile number (`+91XXXXXXXXXX`).
  * `user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL`: Optional link to authenticated account.
  * `whatsapp_opt_in BOOLEAN NOT NULL DEFAULT true`: Consent flag.
  * `in_app_opt_in BOOLEAN NOT NULL DEFAULT true`: In-app notification flag.
  * `opt_in_source TEXT NOT NULL CHECK (opt_in_source IN ('booking_checkout', 'account_portal', 'tournament_registration', 'admin_manual'))`
  * `opt_in_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `opt_out_at TIMESTAMPTZ`: Timestamp when customer revoked consent.
  * `opt_out_reason TEXT`: e.g. `'user_account_toggle'`, `'whatsapp_inbound_stop'`.
  * `updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
* **Indexes:**
  * `CREATE INDEX idx_notif_pref_phone ON public.notification_preferences(phone);`
  * `CREATE INDEX idx_notif_pref_user_id ON public.notification_preferences(user_id);`
* **RLS Policies:**
  * Customers can SELECT and UPDATE their own record (`user_id = auth.uid()`).
  * Staff/Admins can view preferences for operational verification (`is_staff_or_admin()`).
  * Service role has full management privileges.

#### 2. `public.notification_templates`
* **Purpose:** Catalog of registered Meta Message Templates (HSM), parameter structures, and internal event bindings.
* **Columns:**
  * `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  * `template_name TEXT UNIQUE NOT NULL`: e.g. `'espl_booking_confirmed_v1'`.
  * `category TEXT NOT NULL CHECK (category IN ('utility', 'marketing', 'authentication'))`
  * `language TEXT NOT NULL DEFAULT 'en'`
  * `meta_template_id TEXT`: Meta registered template identifier.
  * `meta_status TEXT NOT NULL DEFAULT 'approved' CHECK (meta_status IN ('pending', 'approved', 'rejected', 'paused'))`
  * `header_type TEXT CHECK (header_type IN ('none', 'text', 'image', 'document', 'video'))`
  * `body_text TEXT NOT NULL`: Template body text with placeholders (e.g. `"Hi {{1}}, your booking {{2}} at ESPL is confirmed!"`).
  * `variables JSONB NOT NULL DEFAULT '[]'::jsonb`: Array of variable metadata and mappings.
  * `is_active BOOLEAN NOT NULL DEFAULT true`
  * `created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
* **RLS Policies:**
  * Viewable by authenticated users & staff.
  * Modifiable strictly by administrators (`is_admin()`).

#### 3. `public.notification_outbox`
* **Purpose:** High-throughput transactional queue for outbound messages. Decouples transactional RPCs from network latency.
* **Columns:**
  * `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  * `idempotency_key TEXT UNIQUE NOT NULL`: Deterministic hash (`sha256(domain_event + resource_id + trigger_time)`).
  * `recipient_phone TEXT NOT NULL`: E.164 formatted number.
  * `user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL`
  * `channel TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'in_app', 'sms', 'email'))`
  * `template_name TEXT NOT NULL REFERENCES public.notification_templates(template_name)`
  * `payload JSONB NOT NULL`: Key-value substitutions for template variables.
  * `status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'dispatched', 'failed', 'suppressed', 'dead_letter'))`
  * `retry_count INT NOT NULL DEFAULT 0 CHECK (retry_count >= 0)`
  * `max_retries INT NOT NULL DEFAULT 3`
  * `next_retry_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `error_message TEXT`
  * `created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `processed_at TIMESTAMPTZ`
* **Indexes:**
  * `CREATE INDEX idx_notif_outbox_queue ON public.notification_outbox(status, next_retry_at) WHERE status IN ('pending', 'failed');`
  * `CREATE INDEX idx_notif_outbox_idempotency ON public.notification_outbox(idempotency_key);`
* **RLS Policies:**
  * Strictly locked to `service_role`. No public or anonymous access permitted.

#### 4. `public.notification_logs`
* **Purpose:** Permanent, immutable audit ledger of all message delivery attempts, provider message IDs, timestamps, and delivery receipts.
* **Columns:**
  * `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
  * `outbox_id UUID REFERENCES public.notification_outbox(id) ON DELETE SET NULL`
  * `idempotency_key TEXT NOT NULL`
  * `provider TEXT NOT NULL DEFAULT 'meta_whatsapp'`
  * `provider_message_id TEXT UNIQUE`: Meta `wamid.HBg...` (used for matching inbound delivery receipts).
  * `recipient_phone TEXT NOT NULL`
  * `user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL`
  * `template_name TEXT NOT NULL`
  * `category TEXT NOT NULL CHECK (category IN ('utility', 'marketing', 'authentication'))`
  * `delivery_status TEXT NOT NULL DEFAULT 'dispatched' CHECK (delivery_status IN ('dispatched', 'sent', 'delivered', 'read', 'failed', 'undeliverable'))`
  * `dispatched_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())`
  * `sent_at TIMESTAMPTZ`
  * `delivered_at TIMESTAMPTZ`
  * `read_at TIMESTAMPTZ`
  * `failed_at TIMESTAMPTZ`
  * `failure_reason TEXT`
  * `provider_payload JSONB DEFAULT '{}'::jsonb`
* **Indexes:**
  * `CREATE INDEX idx_notif_logs_provider_msg_id ON public.notification_logs(provider_message_id);`
  * `CREATE INDEX idx_notif_logs_user_id ON public.notification_logs(user_id);`
  * `CREATE INDEX idx_notif_logs_phone ON public.notification_logs(recipient_phone);`
  * `CREATE INDEX idx_notif_logs_created_at ON public.notification_logs(dispatched_at DESC);`
* **RLS Policies:**
  * Customers can SELECT their own delivery logs (`user_id = auth.uid()`).
  * Admins can view all delivery logs (`is_admin()`).
  * Insertions and updates restricted to `service_role`.

---

## 3. Proposed API & Edge Function Contracts

Three server-side Edge Functions are required to implement the complete notification lifecycle:

```
+---------------------------------------------------------------------------------------------------+
|                                EDGE FUNCTION ARCHITECTURE MATRIX                                  |
+--------------------------+-----------------------+-----------------------+------------------------+
| Edge Function Name       | Trigger / Method      | Authorization         | Primary Responsibility |
+--------------------------+-----------------------+-----------------------+------------------------+
| dispatch-notifications   | POST (Cron / Webhook) | service_role / Secret | Dequeues outbox, calls |
|                          |                       |                       | Meta WhatsApp API      |
+--------------------------+-----------------------+-----------------------+------------------------+
| whatsapp-webhook         | GET (Handshake)       | hub.verify_token      | Verifies webhook URL   |
|                          | POST (Event Callback) | X-Hub-Signature-256   | Processes status & opt |
+--------------------------+-----------------------+-----------------------+------------------------+
| admin-send-notification  | POST                  | JWT (admin/owner role)| Sends ad-hoc / testWA  |
|                          |                       |                       | or triggers campaign   |
+--------------------------+-----------------------+-----------------------+------------------------+
```

### 3.1 Function 1: `dispatch-notifications` (Worker)
* **Runtime:** Deno (Supabase Edge Function).
* **Endpoint:** `POST https://<project>.supabase.co/functions/v1/dispatch-notifications`
* **Authentication:** `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>` or custom internal cron bearer secret. Rejects `anon` and standard `authenticated` callers.
* **Request Body:**
  ```json
  {
    "batchSize": 25,
    "dryRun": false
  }
  ```
* **Execution Invariants:**
  1. Claims up to `batchSize` records from `notification_outbox` where `status IN ('pending', 'failed') AND next_retry_at <= now() ORDER BY created_at ASC FOR UPDATE SKIP LOCKED`.
  2. Sets `status = 'processing'`.
  3. Checks `notification_preferences.whatsapp_opt_in`:
     * If opted out: Marks `status = 'suppressed'`, logs reason, skips provider call.
  4. Formats template parameters according to template schema.
  5. Invokes `INotificationProvider.sendTemplateMessage()`.
  6. On 200 OK from provider:
     * Inserts into `public.notification_logs` with `provider_message_id`.
     * Marks outbox row `status = 'dispatched'`, `processed_at = now()`.
  7. On Provider Error (429 Rate Limit, 500 Network):
     * Increments `retry_count`.
     * If `retry_count < max_retries`: Sets `status = 'failed'`, `next_retry_at = now() + (2 ^ retry_count * 30 seconds)`.
     * If `retry_count >= max_retries`: Sets `status = 'dead_letter'`, records `error_message`.
* **Response Format:**
  ```json
  {
    "success": true,
    "processedCount": 12,
    "dispatchedCount": 11,
    "suppressedCount": 1,
    "failedCount": 0
  }
  ```

### 3.2 Function 2: `whatsapp-webhook` (Meta Inbound Receiver)
* **Runtime:** Deno (Supabase Edge Function).
* **Endpoint:** `GET / POST https://<project>.supabase.co/functions/v1/whatsapp-webhook`
* **GET Handshake (Verification Request):**
  * Meta calls: `GET ?hub.mode=subscribe&hub.challenge=1158201444&hub.verify_token=<TOKEN>`
  * Validates `hub.verify_token === Deno.env.get("WHATSAPP_WEBHOOK_VERIFY_TOKEN")`.
  * If valid: Returns `200 OK` with raw `hub.challenge` string in response body.
  * If invalid: Returns `403 Forbidden`.
* **POST Event Callback (Delivery Receipts & Inbound Messages):**
  * Header Verification: Validates `X-Hub-Signature-256` header:
    ```typescript
    const expectedSignature = 'sha256=' + hmacSha256(rawBody, Deno.env.get("WHATSAPP_APP_SECRET"));
    if (!constantTimeEquals(expectedSignature, signatureHeader)) {
      return new Response("Invalid Signature", { status: 401 });
    }
    ```
  * Event Branch A (Status Receipts):
    * Updates `notification_logs`:
      * `status === 'sent'` $\rightarrow$ `sent_at = timestamp, delivery_status = 'sent'`
      * `status === 'delivered'` $\rightarrow$ `delivered_at = timestamp, delivery_status = 'delivered'`
      * `status === 'read'` $\rightarrow$ `read_at = timestamp, delivery_status = 'read'`
      * `status === 'failed'` $\rightarrow$ `failed_at = timestamp, delivery_status = 'failed', failure_reason = errors[0].title`
  * Event Branch B (Inbound Customer Messages / Opt-Out):
    * Checks incoming message body:
    * If message text matches `/^(stop|unsubscribe|cancel|optout|halt)$/i`:
      * Upserts `notification_preferences` for customer phone: `whatsapp_opt_in = false, opt_out_at = now(), opt_out_reason = 'whatsapp_inbound_stop'`.
      * Sends an automated acknowledgment: *"You have been unsubscribed from ESPL WhatsApp notifications. Reply START to re-subscribe anytime."*
    * If message text matches `/^(start|unstop|subscribe)$/i`:
      * Re-enables `whatsapp_opt_in = true`.
  * Always returns `200 OK` promptly to acknowledge receipt to Meta within 3 seconds.

### 3.3 Function 3: `admin-send-notification` (Authorized Operator Dispatch)
* **Runtime:** Deno (Supabase Edge Function).
* **Endpoint:** `POST https://<project>.supabase.co/functions/v1/admin-send-notification`
* **Authorization:** Requires caller JWT with verified `role IN ('admin', 'owner')` in `public.profiles`.
* **Payload Validation:**
  ```json
  {
    "target": "single",
    "recipientPhone": "+919876543210",
    "templateName": "espl_booking_confirmed_v1",
    "parameters": {
      "customer_name": "Aryan",
      "booking_code": "ESPL-BKG-8842",
      "bay_name": "PlayStation 5 Bay 02",
      "slot_time": "18:00 - 19:00"
    }
  }
  ```
* **Security & Anti-Spam Controls:**
  1. Rejects unauthenticated callers (`401`).
  2. Rejects unauthorized roles (`403`).
  3. Validates recipient phone number format against E.164.
  4. Checks if recipient has opted out (`422 Consent Revoked`).
  5. Rate-limits admin dispatches (maximum 60 requests per minute per admin).
  6. Records immutable administrative entry in `public.audit_logs`.

---

## 4. Comprehensive Automated Test Plan

A 26-scenario test suite (`tests/phase8-15-notifications.test.js`) will validate all notification safety invariants:

### Suite 1: Unauthorized Access & Privilege Escalation (Tests 1–4)
1. **Anon Caller Rejection:** Verifies `dispatch-notifications` rejects unauthenticated callers with `401`.
2. **Customer Caller Rejection:** Verifies authenticated customers cannot invoke `dispatch-notifications` or `admin-send-notification` (`403 Forbidden`).
3. **Staff Caller Rejection:** Verifies front desk staff cannot send bulk promotional broadcasts.
4. **Service Role Authorization:** Verifies that only `service_role` can claim and update `notification_outbox`.

### Suite 2: Customer Consent & Opt-Out Enforcement (Tests 5–8)
5. **Opt-Out Suppression:** Verifies that if `whatsapp_opt_in === false`, messages are suppressed and marked `suppressed` in outbox without calling Meta API.
6. **Inbound "STOP" Detection:** Verifies that receiving an inbound `"STOP"` message automatically marks `whatsapp_opt_in = false` in `notification_preferences`.
7. **Re-subscription ("START"):** Verifies that `"START"` safely re-enables consent.
8. **Guest Booking Consent:** Verifies that booking checkout consent captures `opt_in_source = 'booking_checkout'`.

### Suite 3: Deduplication & Idempotent Retries (Tests 9–12)
9. **Duplicate Outbox Rejection:** Verifies that duplicate `idempotency_key` throws a unique constraint violation and does not create duplicate queue entries.
10. **Re-entrant Worker Safety:** Verifies that concurrent worker execution with `SKIP LOCKED` does not process the same outbox item twice.
11. **Idempotent Webhook Status:** Verifies that repeated delivery callbacks from Meta do not overwrite existing timestamps or corrupt the ledger.
12. **Double-Click Admin Broadcast Protection:** Verifies that an identical admin broadcast payload within 60 seconds is deduplicated.

### Suite 4: Provider Failure & Exponential Backoff (Tests 13–16)
13. **Transient Network Failure:** Verifies that a network timeout marks the outbox item `failed` and sets `next_retry_at = now() + 30 seconds`.
14. **Exponential Backoff Progression:** Verifies retry interval doubles on subsequent attempts (30s, 60s, 120s).
15. **Dead-Letter Queue:** Verifies that exceeding `max_retries = 3` transitions the record to `dead_letter` and halts automatic retries.
16. **Rate Limit 429 Handling:** Verifies HTTP 429 response from Meta backs off gracefully according to `Retry-After` header.

### Suite 5: Cryptographic Webhook Security (Tests 17–19)
17. **Handshake Challenge Validation:** Verifies GET handshake matches `hub.verify_token` and returns `hub.challenge`.
18. **HMAC-SHA256 Signature Verification:** Verifies valid `X-Hub-Signature-256` payload succeeds.
19. **Tampered Payload Rejection:** Verifies that modifying a single character of the webhook body causes signature verification to fail (`401`).

### Suite 6: PII Protection & Secret Boundary Invariants (Tests 20–23)
20. **Zero Secrets in Frontend Bundle:** Scans the entire client bundle to ensure zero Meta tokens, App secrets, or service keys exist.
21. **No QR Token Leakage in Message:** Verifies template payloads contain human-readable references, never raw 256-bit CSPRNG verification tokens.
22. **Sanitized Error Responses:** Verifies error responses return safe error codes without leaking internal SQL or provider headers.
23. **Redacted Console Logging:** Verifies worker logs mask recipient phone numbers (e.g. `+9198765****0`).

### Suite 7: Admin Campaign Safeguards & Confirmation Gates (Tests 24–26)
24. **Audience Preview Guard:** Verifies admin cannot broadcast without first fetching audience count and opted-in recipient total.
25. **Immutable Audit Record:** Verifies every administrative message dispatch logs an entry in `public.audit_logs`.
26. **Template Parameter Validation:** Verifies dispatches with missing required template variables are rejected before provider dispatch.

---

## 5. Owner Decisions & External Setup Checklist

Before production WhatsApp messages can be transmitted to live customer phones, the business owner must complete the following external administrative configurations. No developer or AI agent can complete these on behalf of the owner:

```
+---------------------------------------------------------------------------------------------------+
|                        OWNER EXTERNAL PREREQUISITES & DECISION CHECKLIST                          |
+----+------------------------------------+---------------------------------------------------------+
| #  | Requirement Item                   | Current Status / Owner Action Required                 |
+----+------------------------------------+---------------------------------------------------------+
| 1  | Meta Business Manager Account      | [ACTION REQUIRED] Create / verify Meta Business Manager |
|    |                                    | for ESPL legal entity.                                  |
+----+------------------------------------+---------------------------------------------------------+
| 2  | WhatsApp Business Account (WABA)   | [ACTION REQUIRED] Create WABA under Meta Business Mgr. |
+----+------------------------------------+---------------------------------------------------------+
| 3  | Dedicated Business Phone Number    | [ACTION REQUIRED] Provide clean, dedicated phone number |
|    |                                    | (cannot be currently registered on WhatsApp app).       |
+----+------------------------------------+---------------------------------------------------------+
| 4  | Display Name Approval              | [ACTION REQUIRED] Submit display name: "ESPL Lounge"    |
|    |                                    | matching signage and business registration.             |
+----+------------------------------------+---------------------------------------------------------+
| 5  | Meta Cloud API App in Developers   | [ACTION REQUIRED] Create Meta Developer App and link    |
|    |                                    | WhatsApp product.                                       |
+----+------------------------------------+---------------------------------------------------------+
| 6  | Permanent System User Token        | [ACTION REQUIRED] Generate permanent System User token  |
|    |                                    | and store securely in Supabase Vault.                   |
+----+------------------------------------+---------------------------------------------------------+
| 7  | Message Template (HSM) Approvals   | [ACTION REQUIRED] Submit 5 transactional templates      |
|    |                                    | (Booking, Ticket, KDS, Tournament, Session Alert).      |
+----+------------------------------------+---------------------------------------------------------+
| 8  | Meta Conversation Pricing Model    | [DECISION REQUIRED] Review Meta per-conversation rates  |
|    |                                    | for India (Utility vs Marketing conversation tiers).    |
+----+------------------------------------+---------------------------------------------------------+
| 9  | Terms & Consent Copy Approval      | [DECISION REQUIRED] Approve exact opt-in wording for    |
|    |                                    | booking form and account settings.                      |
+----+------------------------------------+---------------------------------------------------------+
```

### 5.1 Meta Message Templates to be Registered

The following 5 standard **Utility** templates must be submitted to the Meta Business Manager:

#### Template 1: Booking Confirmation (`espl_booking_confirmed_v1`)
* **Category:** UTILITY
* **Language:** English (`en`)
* **Body:**
  > *"Hi {{1}}, your booking at ESPL is confirmed! 🎮\n\nBooking Code: {{2}}\nStation / Bay: {{3}}\nDate & Time: {{4}}\nTotal Paid: ₹{{5}}\n\nView your live digital pass here: {{6}}\n\nSee you at ESPL Lounge!"*
* **Buttons:** `[View Pass (URL: https://espl.in/book?ref={{2}})]`

#### Template 2: Food Order Ready (`espl_food_order_ready_v1`)
* **Category:** UTILITY
* **Language:** English (`en`)
* **Body:**
  > *"Hey {{1}}, your snack bar order {{2}} is freshly prepared and READY! 🍔🍟\n\nPlease collect it from the Snack Bar counter (or your gaming bay).\n\nEnjoy your meal!"*

#### Template 3: Check-in & Bay Allocation (`espl_checkin_confirmed_v1`)
* **Category:** UTILITY
* **Language:** English (`en`)
* **Body:**
  > *"Welcome to ESPL, {{1}}! 🕹️\n\nYour session has started at Station {{2}}.\nSession Duration: {{3}} minutes.\n\nNeed extra controllers or snacks? Order right from your phone!"*

#### Template 4: Session Countdown Reminder (`espl_session_ending_v1`)
* **Category:** UTILITY
* **Language:** English (`en`)
* **Body:**
  > *"Heads up {{1}}! Your gaming session on Station {{2}} ends in {{3}} minutes. ⏱️\n\nWant to extend your game time? Visit the front desk or extend your session via your ESPL Account portal."*

#### Template 5: Tournament Match Callout (`espl_tournament_match_call_v1`)
* **Category:** UTILITY
* **Language:** English (`en`)
* **Body:**
  > *"Esports Alert: {{1}}! 🏆\nYour match for {{2}} is starting in 10 minutes at Station {{3}}.\nOpponent: {{4}}.\n\nPlease report to the tournament area immediately."*

---

## 6. Phased Implementation Roadmap & Acceptance Criteria

```
+---------------------------------------------------------------------------------------------------+
|                               PHASED IMPLEMENTATION ROADMAP                                       |
+---------------------+----------------------------------------------------+------------------------+
| Phase               | Scope & Deliverables                               | Verification Gate      |
+---------------------+----------------------------------------------------+------------------------+
| PHASE 8.16          | Database Foundation (Candidate Migration 11)       | - Preflight verified   |
|                     | - notification_preferences                         | - 0 live row mutations |
|                     | - notification_templates                           | - Clean RLS audit      |
|                     | - notification_outbox                              |                        |
|                     | - notification_logs                                |                        |
+---------------------+----------------------------------------------------+------------------------+
| PHASE 8.17          | Edge Functions & Worker Implementation             | - 26 automated tests   |
|                     | - dispatch-notifications (Deno worker)             | - Mock provider clean  |
|                     | - whatsapp-webhook (Meta handshake + receipts)     | - Zero secret leaks    |
|                     | - Provider abstraction & MockConsoleProvider       |                        |
+---------------------+----------------------------------------------------+------------------------+
| PHASE 8.18          | Domain Integration & Atomic Enqueue Triggers       | - End-to-end tests     |
|                     | - Hook verify_payment_and_issue_ticket to outbox   | - TypeScript 0 errors  |
|                     | - Hook transition_order_status (KDS) to outbox     | - Oxlint 0 warnings    |
|                     | - Hook register_for_tournament to outbox           |                        |
+---------------------+----------------------------------------------------+------------------------+
| PHASE 8.19          | Frontend UX & Admin Controls Hub                   | - Responsive UI (320px)|
|                     | - Booking form WhatsApp opt-in checkbox            | - WCAG 2.1 AA access   |
|                     | - Customer Account notification preferences tab    | - Build bundle clean   |
|                     | - /admin/notifications operational dashboard       |                        |
+---------------------+----------------------------------------------------+------------------------+
```

### Acceptance Criteria for Phase 8.16:
1. Candidate Migration 11 authored with exact DDL, constraints, indexes, and RLS.
2. Complete read-only preflight proves backward compatibility with Migrations 01–10.
3. Zero mutations applied until explicit owner deployment authorization.

---

## 7. Immediate Next Step & Resumption Prompt

To proceed with Phase 8.16, submit the following exact prompt:

```text
# ESPL PHASE 8.16 — CANDIDATE MIGRATION 11: NOTIFICATION OUTBOX, PREFERENCES & LEDGER

Migrations 01–10 are live-verified on the Mumbai Supabase project. Phase 8.15 audit and implementation plan are approved.

Execute Phase 8.16:
1. Author Candidate Migration 11: supabase/migrations/20261011000011_notification_outbox_preferences.sql
2. Define notification_preferences, notification_templates, notification_outbox, and notification_logs.
3. Include strict Row-Level Security (RLS) policies and SECURITY DEFINER helpers with SET search_path = public, pg_temp.
4. DO NOT apply the migration to the live Mumbai Supabase database.
5. Create comprehensive preflight validation tests in tests/phase8-16-preflight.test.js.
6. Verify all 292 existing tests pass, TypeScript compiles cleanly, oxlint passes, and calculate SHA-256 and byte size.
```
