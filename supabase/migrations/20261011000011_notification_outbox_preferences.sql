-- ==============================================================================
-- ESPL DIGITAL PLATFORM — CANDIDATE MIGRATION 11
-- ==============================================================================
-- File: supabase/migrations/20261011000011_notification_outbox_preferences.sql
-- Description: Notification Foundation Schema (Preferences, Templates, Outbox Queue & Audit Ledger)
-- Engine: PostgreSQL 16 (Supabase)
-- Status: CANDIDATE ONLY — DO NOT APPLY TO LIVE DATABASE WITHOUT AUTHORIZATION GATE
--
-- Safety Guarantees:
--   - Non-destructive (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
--   - Zero modifications or deletions of migrations 01 through 10.
--   - Preserves public.notifications from Migration 01 intact.
--   - Strict Row Level Security (RLS) on all 4 tables.
--   - Least-privilege SECURITY DEFINER procedures with SET search_path = public, pg_temp.
--   - Strict execution grants: public and anon execution revoked.
--   - Defaults to NO marketing consent; missing preference records are NOT interpreted as consent.
--   - Client-side insertion/modification of queue entries completely blocked.
--   - Zero hardcoded secrets, phone tokens, or provider access tokens.
-- ==============================================================================

-- ==============================================================================
-- 1. NOTIFICATION PREFERENCES TABLE
-- ==============================================================================
-- Stores channel-specific consent, legal compliance timestamps, and customer/guest opt-out states.
-- Invariants:
--   - Missing preference record = NO consent for external channels (WhatsApp/SMS).
--   - Defaults to NO marketing consent (whatsapp_marketing_opt_in = false).
--   - Customers cannot grant or alter consent on behalf of other customers.
--   - Supports authenticated customers (user_id) and guest recipients (recipient_phone).

CREATE TABLE IF NOT EXISTS public.notification_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    recipient_phone TEXT,
    whatsapp_transactional_opt_in BOOLEAN NOT NULL DEFAULT false,
    whatsapp_marketing_opt_in BOOLEAN NOT NULL DEFAULT false,
    in_app_opt_in BOOLEAN NOT NULL DEFAULT true,
    sms_opt_in BOOLEAN NOT NULL DEFAULT false,
    email_opt_in BOOLEAN NOT NULL DEFAULT false,
    consent_source TEXT NOT NULL CHECK (consent_source IN (
        'booking_checkout',
        'account_portal',
        'tournament_registration',
        'kds_order',
        'admin_recorded',
        'inbound_message'
    )),
    consent_timestamp TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    opt_out_timestamp TIMESTAMPTZ,
    opt_out_channel TEXT CHECK (opt_out_channel IS NULL OR opt_out_channel IN ('whatsapp', 'marketing', 'sms', 'email', 'all')),
    opt_out_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_pref_recipient_present CHECK (user_id IS NOT NULL OR recipient_phone IS NOT NULL),
    CONSTRAINT chk_pref_phone_format CHECK (recipient_phone IS NULL OR recipient_phone ~ '^\+?[1-9][0-9]{9,14}$'),
    CONSTRAINT uq_notif_pref_user UNIQUE (user_id),
    CONSTRAINT uq_notif_pref_phone UNIQUE (recipient_phone)
);

CREATE INDEX IF NOT EXISTS idx_notif_pref_user_id ON public.notification_preferences(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notif_pref_phone ON public.notification_preferences(recipient_phone) WHERE recipient_phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notif_pref_wa_consent ON public.notification_preferences(whatsapp_transactional_opt_in, whatsapp_marketing_opt_in);

-- ==============================================================================
-- 2. NOTIFICATION TEMPLATES TABLE
-- ==============================================================================
-- Catalog of provider-specific message templates (e.g. Meta HSM), parameter bindings, and approval metadata.
-- Invariants:
--   - Locally created templates default to 'draft' (NEVER treated as Meta-approved by default).
--   - Template modifications restricted strictly to administrators (is_admin()).

CREATE TABLE IF NOT EXISTS public.notification_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_code TEXT UNIQUE NOT NULL,
    provider TEXT NOT NULL DEFAULT 'meta_whatsapp' CHECK (provider IN ('meta_whatsapp', 'in_app', 'mock', 'twilio_sms', 'email')),
    channel TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'in_app', 'sms', 'email')),
    purpose TEXT NOT NULL CHECK (purpose IN ('transactional', 'marketing', 'operational', 'security')),
    category TEXT NOT NULL CHECK (category IN ('utility', 'marketing', 'authentication')),
    meta_template_name TEXT NOT NULL,
    locale TEXT NOT NULL DEFAULT 'en' CHECK (locale ~ '^[a-z]{2}(_[A-Z]{2})?$'),
    approval_status TEXT NOT NULL DEFAULT 'draft' CHECK (approval_status IN ('draft', 'pending_approval', 'approved', 'rejected', 'paused', 'disabled')),
    header_type TEXT NOT NULL DEFAULT 'none' CHECK (header_type IN ('none', 'text', 'image', 'document', 'video')),
    body_template TEXT NOT NULL,
    permitted_variables JSONB NOT NULL DEFAULT '[]'::jsonb,
    description TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_notif_templates_code ON public.notification_templates(template_code);
CREATE INDEX IF NOT EXISTS idx_notif_templates_status ON public.notification_templates(approval_status, is_active);

-- ==============================================================================
-- 3. NOTIFICATION OUTBOX QUEUE TABLE
-- ==============================================================================
-- High-throughput transactional queue for asynchronous notification dispatch.
-- Invariants:
--   - Strict unique idempotency_key prevents duplicate queue entries.
--   - Minimal payload snapshot only; zero sensitive auth secrets or raw QR tokens stored.
--   - Client-side insertion/mutation completely blocked via RLS.
--   - Only service_role or server-side SECURITY DEFINER procedures can enqueue/dequeue.

CREATE TABLE IF NOT EXISTS public.notification_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key TEXT UNIQUE NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN (
        'booking_confirmed',
        'booking_cancelled',
        'pass_issued',
        'ticket_checkin',
        'session_ending_warning',
        'food_order_ready',
        'food_order_cancelled',
        'tournament_registered',
        'tournament_match_call',
        'membership_activated',
        'reward_redeemed',
        'admin_broadcast'
    )),
    recipient_phone TEXT,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    channel TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'in_app', 'sms', 'email')),
    template_id UUID NOT NULL REFERENCES public.notification_templates(id) ON DELETE RESTRICT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'dispatched', 'failed', 'suppressed', 'dead_letter')),
    retry_count INT NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
    max_retries INT NOT NULL DEFAULT 3 CHECK (max_retries >= 0 AND max_retries <= 10),
    next_retry_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    error_code TEXT,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    processed_at TIMESTAMPTZ,
    CONSTRAINT chk_outbox_recipient CHECK (recipient_phone IS NOT NULL OR user_id IS NOT NULL),
    CONSTRAINT chk_outbox_phone_format CHECK (recipient_phone IS NULL OR recipient_phone ~ '^\+?[1-9][0-9]{9,14}$')
);

CREATE INDEX IF NOT EXISTS idx_notif_outbox_queue ON public.notification_outbox(status, next_retry_at) WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS idx_notif_outbox_created_at ON public.notification_outbox(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_outbox_user_id ON public.notification_outbox(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notif_outbox_idempotency ON public.notification_outbox(idempotency_key);

-- ==============================================================================
-- 4. NOTIFICATION LOGS & AUDIT LEDGER TABLE
-- ==============================================================================
-- Immutable ledger recording delivery attempts, provider message IDs, timestamps, and delivery receipts.
-- Invariants:
--   - Tracks provider_message_id (Meta wamid) for delivery receipt binding.
--   - provider_event_id deduplicates asynchronous webhook status callbacks.
--   - Stores sanitized payloads only; never stores access tokens or raw ticket verification tokens.

CREATE TABLE IF NOT EXISTS public.notification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    outbox_id UUID REFERENCES public.notification_outbox(id) ON DELETE SET NULL,
    idempotency_key TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'meta_whatsapp' CHECK (provider IN ('meta_whatsapp', 'in_app', 'mock', 'twilio_sms', 'email')),
    provider_message_id TEXT UNIQUE,
    provider_event_id TEXT UNIQUE,
    recipient_phone TEXT,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    template_code TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('transactional', 'marketing', 'operational', 'security')),
    delivery_status TEXT NOT NULL DEFAULT 'dispatched' CHECK (delivery_status IN ('dispatched', 'sent', 'delivered', 'read', 'failed', 'undeliverable', 'suppressed')),
    sanitized_payload JSONB DEFAULT '{}'::jsonb,
    attempt_count INT NOT NULL DEFAULT 1 CHECK (attempt_count > 0),
    dispatched_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    sent_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    read_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ,
    error_code TEXT,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_logs_recipient CHECK (recipient_phone IS NOT NULL OR user_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_notif_logs_provider_msg_id ON public.notification_logs(provider_message_id) WHERE provider_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notif_logs_provider_event_id ON public.notification_logs(provider_event_id) WHERE provider_event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notif_logs_idempotency_key ON public.notification_logs(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_notif_logs_user_id ON public.notification_logs(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notif_logs_dispatched_at ON public.notification_logs(dispatched_at DESC);

-- ==============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

-- 5.1 notification_preferences RLS
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users view own notification preferences" ON public.notification_preferences
    FOR SELECT USING (auth.uid() IS NOT NULL AND auth.uid() = user_id);

DROP POLICY IF EXISTS "Staff view all notification preferences" ON public.notification_preferences;
CREATE POLICY "Staff view all notification preferences" ON public.notification_preferences
    FOR SELECT USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "Users update own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users update own notification preferences" ON public.notification_preferences
    FOR UPDATE USING (auth.uid() IS NOT NULL AND auth.uid() = user_id)
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND auth.uid() = user_id
        AND (
            recipient_phone IS NULL
            OR recipient_phone = (SELECT phone FROM public.profiles WHERE id = auth.uid())
        )
    );

DROP POLICY IF EXISTS "Admins update notification preferences" ON public.notification_preferences;
CREATE POLICY "Admins update notification preferences" ON public.notification_preferences
    FOR UPDATE USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users insert own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users insert own notification preferences" ON public.notification_preferences
    FOR INSERT WITH CHECK (
        auth.uid() IS NOT NULL
        AND auth.uid() = user_id
        AND (
            recipient_phone IS NULL
            OR recipient_phone = (SELECT phone FROM public.profiles WHERE id = auth.uid())
        )
    );

DROP POLICY IF EXISTS "Staff insert notification preferences" ON public.notification_preferences;
CREATE POLICY "Staff insert notification preferences" ON public.notification_preferences
    FOR INSERT WITH CHECK (public.is_staff_or_admin());

DROP POLICY IF EXISTS "Admins delete notification preferences" ON public.notification_preferences;
CREATE POLICY "Admins delete notification preferences" ON public.notification_preferences
    FOR DELETE USING (public.is_admin());

-- 5.2 notification_templates RLS
ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff view notification templates" ON public.notification_templates;
CREATE POLICY "Staff view notification templates" ON public.notification_templates
    FOR SELECT USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "Admins manage notification templates" ON public.notification_templates;
CREATE POLICY "Admins manage notification templates" ON public.notification_templates
    FOR ALL USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- 5.3 notification_outbox RLS
-- Strict Lockout: Zero client-side insert, update or select permitted.
ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins view notification outbox" ON public.notification_outbox;
CREATE POLICY "Admins view notification outbox" ON public.notification_outbox
    FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Admins delete notification outbox" ON public.notification_outbox;
CREATE POLICY "Admins delete notification outbox" ON public.notification_outbox
    FOR DELETE USING (public.is_admin());

-- 5.4 notification_logs RLS
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own notification logs" ON public.notification_logs;
CREATE POLICY "Users view own notification logs" ON public.notification_logs
    FOR SELECT USING (auth.uid() IS NOT NULL AND auth.uid() = user_id);

DROP POLICY IF EXISTS "Staff view all notification logs" ON public.notification_logs;
CREATE POLICY "Staff view all notification logs" ON public.notification_logs
    FOR SELECT USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "Admins delete notification logs" ON public.notification_logs;
CREATE POLICY "Admins delete notification logs" ON public.notification_logs
    FOR DELETE USING (public.is_admin());

-- ==============================================================================
-- 6. DEFENSIVE SECURITY DEFINER PROCEDURES & EXECUTION GUARDS
-- ==============================================================================

-- 6.1 Transactional Enqueue Procedure
-- Restricts execution strictly to service_role and internal database functions.
CREATE OR REPLACE FUNCTION public.enqueue_notification(
    p_idempotency_key TEXT,
    p_event_type TEXT,
    p_template_code TEXT,
    p_recipient_phone TEXT DEFAULT NULL,
    p_user_id UUID DEFAULT NULL,
    p_channel TEXT DEFAULT 'whatsapp',
    p_payload JSONB DEFAULT '{}'::jsonb,
    p_max_retries INT DEFAULT 3
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_template RECORD;
    v_outbox_id UUID;
    v_normalized_phone TEXT := NULL;
BEGIN
    -- Defend: Idempotency key is mandatory
    IF p_idempotency_key IS NULL OR trim(p_idempotency_key) = '' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_IDEMPOTENCY_KEY',
            'message', 'p_idempotency_key is required for reliable deduplication.'
        );
    END IF;

    -- Defend: Recipient must be provided
    IF (p_recipient_phone IS NULL OR trim(p_recipient_phone) = '') AND p_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'MISSING_RECIPIENT',
            'message', 'Either p_recipient_phone or p_user_id must be provided.'
        );
    END IF;

    -- Normalize recipient phone if provided
    IF p_recipient_phone IS NOT NULL AND trim(p_recipient_phone) <> '' THEN
        v_normalized_phone := trim(p_recipient_phone);
        IF v_normalized_phone !~ '^\+?[1-9][0-9]{9,14}$' THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'INVALID_PHONE_FORMAT',
                'message', 'Recipient phone number must adhere to E.164 standard.'
            );
        END IF;
    END IF;

    -- Validate template existence and active state
    SELECT id, approval_status, is_active INTO v_template
    FROM public.notification_templates
    WHERE template_code = p_template_code;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'TEMPLATE_NOT_FOUND',
            'message', 'Notification template code does not exist.'
        );
    END IF;

    IF NOT v_template.is_active THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'TEMPLATE_INACTIVE',
            'message', 'Target notification template is disabled.'
        );
    END IF;

    -- Atomic Insert with Idempotency Protection
    INSERT INTO public.notification_outbox (
        idempotency_key,
        event_type,
        recipient_phone,
        user_id,
        channel,
        template_id,
        payload,
        status,
        max_retries,
        created_at
    )
    VALUES (
        trim(p_idempotency_key),
        p_event_type,
        v_normalized_phone,
        p_user_id,
        p_channel,
        v_template.id,
        COALESCE(p_payload, '{}'::jsonb),
        'pending',
        COALESCE(p_max_retries, 3),
        timezone('utc'::text, now())
    )
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING id INTO v_outbox_id;

    IF v_outbox_id IS NULL THEN
        -- Key already exists: return existing record ID for idempotency
        SELECT id INTO v_outbox_id
        FROM public.notification_outbox
        WHERE idempotency_key = trim(p_idempotency_key);

        RETURN jsonb_build_object(
            'success', true,
            'idempotent_replay', true,
            'outbox_id', v_outbox_id,
            'message', 'Event already enqueued idempotently.'
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'idempotent_replay', false,
        'outbox_id', v_outbox_id,
        'message', 'Notification enqueued successfully.'
    );
END;
$$;

-- Restrict execution permissions strictly to service_role
REVOKE EXECUTE ON FUNCTION public.enqueue_notification FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enqueue_notification FROM anon;
REVOKE EXECUTE ON FUNCTION public.enqueue_notification FROM authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_notification TO service_role;

-- 6.2 Record or Update Consent Procedure
-- Enforces strict caller authorization:
--   - Non-staff authenticated customers can ONLY manage consent for their own authenticated account.
--   - Customers CANNOT pass p_user_id = NULL or set consent on arbitrary guest phone numbers.
--   - Customer phone number must match their verified profile phone (preventing phone hijacking).
--   - Walk-in guest consent is permitted exclusively for verified staff (is_staff_or_admin()) or service_role.
CREATE OR REPLACE FUNCTION public.record_notification_consent(
    p_phone TEXT DEFAULT NULL,
    p_user_id UUID DEFAULT NULL,
    p_whatsapp_transactional BOOLEAN DEFAULT false,
    p_whatsapp_marketing BOOLEAN DEFAULT false,
    p_source TEXT DEFAULT 'booking_checkout'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_is_staff BOOLEAN := false;
    v_is_service BOOLEAN := false;
    v_profile_phone TEXT := NULL;
    v_normalized_phone TEXT := NULL;
    v_target_user_id UUID := NULL;
    v_pref_id UUID;
BEGIN
    IF v_caller_id IS NOT NULL THEN
        v_is_staff := public.is_staff_or_admin();
    END IF;

    -- Verify service_role caller identity via JWT claims and session role
    v_is_service := (COALESCE(auth.role(), '') = 'service_role' OR COALESCE(auth.jwt()->>'role', '') = 'service_role');

    -- Normalize recipient phone if provided
    IF p_phone IS NOT NULL AND trim(p_phone) <> '' THEN
        v_normalized_phone := trim(p_phone);
        IF v_normalized_phone !~ '^\+?[1-9][0-9]{9,14}$' THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'INVALID_PHONE_FORMAT',
                'message', 'Phone number must adhere to E.164 format.'
            );
        END IF;
    END IF;

    -- Authorization Boundary:
    IF NOT v_is_staff AND NOT v_is_service THEN
        -- Non-staff authenticated customer workflow
        IF v_caller_id IS NULL THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'UNAUTHORIZED',
                'message', 'Authentication required to manage notification preferences.'
            );
        END IF;

        -- Guard: Cannot manage guest records or third-party user accounts
        IF p_user_id IS NULL OR p_user_id <> v_caller_id THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'UNAUTHORIZED',
                'message', 'Non-staff customers can only manage notification consent for their own authenticated account.'
            );
        END IF;

        v_target_user_id := v_caller_id;

        -- Verify phone matches caller profile phone (prevent phone hijacking)
        SELECT phone INTO v_profile_phone
        FROM public.profiles
        WHERE id = v_caller_id;

        IF v_normalized_phone IS NOT NULL AND v_profile_phone IS NOT NULL AND v_normalized_phone <> v_profile_phone THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'UNAUTHORIZED',
                'message', 'Phone number must match your verified account profile.'
            );
        END IF;

        IF v_normalized_phone IS NULL THEN
            v_normalized_phone := v_profile_phone;
        END IF;
    ELSE
        -- Authorized Staff or Service Role workflow
        v_target_user_id := p_user_id;

        IF v_target_user_id IS NULL AND v_normalized_phone IS NULL THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'MISSING_IDENTIFIER',
                'message', 'Either phone number or user ID must be provided.'
            );
        END IF;
    END IF;

    -- Upsert preference record
    IF v_target_user_id IS NOT NULL THEN
        INSERT INTO public.notification_preferences (
            user_id,
            recipient_phone,
            whatsapp_transactional_opt_in,
            whatsapp_marketing_opt_in,
            consent_source,
            consent_timestamp,
            updated_at
        )
        VALUES (
            v_target_user_id,
            v_normalized_phone,
            COALESCE(p_whatsapp_transactional, false),
            COALESCE(p_whatsapp_marketing, false),
            p_source,
            timezone('utc'::text, now()),
            timezone('utc'::text, now())
        )
        ON CONFLICT (user_id) DO UPDATE SET
            recipient_phone = COALESCE(EXCLUDED.recipient_phone, public.notification_preferences.recipient_phone),
            whatsapp_transactional_opt_in = EXCLUDED.whatsapp_transactional_opt_in,
            whatsapp_marketing_opt_in = EXCLUDED.whatsapp_marketing_opt_in,
            consent_source = EXCLUDED.consent_source,
            consent_timestamp = timezone('utc'::text, now()),
            opt_out_timestamp = NULL,
            opt_out_reason = NULL,
            updated_at = timezone('utc'::text, now())
        RETURNING id INTO v_pref_id;
    ELSE
        -- Guest phone preference (Staff or Service Role only)
        INSERT INTO public.notification_preferences (
            recipient_phone,
            whatsapp_transactional_opt_in,
            whatsapp_marketing_opt_in,
            consent_source,
            consent_timestamp,
            updated_at
        )
        VALUES (
            v_normalized_phone,
            COALESCE(p_whatsapp_transactional, false),
            COALESCE(p_whatsapp_marketing, false),
            p_source,
            timezone('utc'::text, now()),
            timezone('utc'::text, now())
        )
        ON CONFLICT (recipient_phone) DO UPDATE SET
            whatsapp_transactional_opt_in = EXCLUDED.whatsapp_transactional_opt_in,
            whatsapp_marketing_opt_in = EXCLUDED.whatsapp_marketing_opt_in,
            consent_source = EXCLUDED.consent_source,
            consent_timestamp = timezone('utc'::text, now()),
            opt_out_timestamp = NULL,
            opt_out_reason = NULL,
            updated_at = timezone('utc'::text, now())
        RETURNING id INTO v_pref_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'preference_id', v_pref_id,
        'whatsapp_transactional_opt_in', COALESCE(p_whatsapp_transactional, false),
        'whatsapp_marketing_opt_in', COALESCE(p_whatsapp_marketing, false)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_notification_consent FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.record_notification_consent FROM anon;
GRANT EXECUTE ON FUNCTION public.record_notification_consent TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_notification_consent TO service_role;

-- 6.3 Inbound Opt-Out Handler Procedure
-- Revokes consent immediately upon customer request or staff/service action.
-- Enforces strict caller authorization:
--   - Non-staff authenticated customers can ONLY opt out their own authenticated account.
--   - Customers CANNOT target arbitrary guest phone numbers or other user accounts.
--   - Guest phone opt-outs are permitted exclusively for verified staff or service_role (e.g. verified webhook).
CREATE OR REPLACE FUNCTION public.record_notification_opt_out(
    p_phone TEXT DEFAULT NULL,
    p_user_id UUID DEFAULT NULL,
    p_channel TEXT DEFAULT 'whatsapp',
    p_reason TEXT DEFAULT 'inbound_stop'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_is_staff BOOLEAN := false;
    v_is_service BOOLEAN := false;
    v_normalized_phone TEXT := NULL;
    v_rows_updated INT := 0;
BEGIN
    IF v_caller_id IS NOT NULL THEN
        v_is_staff := public.is_staff_or_admin();
    END IF;

    -- Verify service_role caller identity via JWT claims and session role
    v_is_service := (COALESCE(auth.role(), '') = 'service_role' OR COALESCE(auth.jwt()->>'role', '') = 'service_role');

    IF p_phone IS NOT NULL AND trim(p_phone) <> '' THEN
        v_normalized_phone := trim(p_phone);
    END IF;

    -- Authorization Boundary:
    IF NOT v_is_staff AND NOT v_is_service THEN
        -- Non-staff authenticated customer workflow
        IF v_caller_id IS NULL THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'UNAUTHORIZED',
                'message', 'Authentication required to manage opt-out preferences.'
            );
        END IF;

        -- Guard: Cannot target guest phone numbers or other users
        IF p_user_id IS NULL OR p_user_id <> v_caller_id THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'UNAUTHORIZED',
                'message', 'Non-staff customers can only manage opt-out for their own authenticated account.'
            );
        END IF;

        -- Update strictly scoped to caller's user_id (ignoring any passed guest phone)
        UPDATE public.notification_preferences
        SET
            whatsapp_transactional_opt_in = CASE WHEN p_channel IN ('whatsapp', 'all') THEN false ELSE whatsapp_transactional_opt_in END,
            whatsapp_marketing_opt_in = CASE WHEN p_channel IN ('whatsapp', 'marketing', 'all') THEN false ELSE whatsapp_marketing_opt_in END,
            sms_opt_in = CASE WHEN p_channel IN ('sms', 'all') THEN false ELSE sms_opt_in END,
            email_opt_in = CASE WHEN p_channel IN ('email', 'all') THEN false ELSE email_opt_in END,
            opt_out_timestamp = timezone('utc'::text, now()),
            opt_out_channel = p_channel,
            opt_out_reason = trim(p_reason),
            updated_at = timezone('utc'::text, now())
        WHERE user_id = v_caller_id;

        GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
    ELSE
        -- Authorized Staff or Service Role workflow
        IF p_user_id IS NOT NULL THEN
            UPDATE public.notification_preferences
            SET
                whatsapp_transactional_opt_in = CASE WHEN p_channel IN ('whatsapp', 'all') THEN false ELSE whatsapp_transactional_opt_in END,
                whatsapp_marketing_opt_in = CASE WHEN p_channel IN ('whatsapp', 'marketing', 'all') THEN false ELSE whatsapp_marketing_opt_in END,
                sms_opt_in = CASE WHEN p_channel IN ('sms', 'all') THEN false ELSE sms_opt_in END,
                email_opt_in = CASE WHEN p_channel IN ('email', 'all') THEN false ELSE email_opt_in END,
                opt_out_timestamp = timezone('utc'::text, now()),
                opt_out_channel = p_channel,
                opt_out_reason = trim(p_reason),
                updated_at = timezone('utc'::text, now())
            WHERE user_id = p_user_id;

            GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
        ELSIF v_normalized_phone IS NOT NULL THEN
            UPDATE public.notification_preferences
            SET
                whatsapp_transactional_opt_in = CASE WHEN p_channel IN ('whatsapp', 'all') THEN false ELSE whatsapp_transactional_opt_in END,
                whatsapp_marketing_opt_in = CASE WHEN p_channel IN ('whatsapp', 'marketing', 'all') THEN false ELSE whatsapp_marketing_opt_in END,
                sms_opt_in = CASE WHEN p_channel IN ('sms', 'all') THEN false ELSE sms_opt_in END,
                email_opt_in = CASE WHEN p_channel IN ('email', 'all') THEN false ELSE email_opt_in END,
                opt_out_timestamp = timezone('utc'::text, now()),
                opt_out_channel = p_channel,
                opt_out_reason = trim(p_reason),
                updated_at = timezone('utc'::text, now())
            WHERE recipient_phone = v_normalized_phone;

            GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
        ELSE
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'MISSING_IDENTIFIER',
                'message', 'Either phone number or user ID must be provided.'
            );
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'records_updated', v_rows_updated,
        'opt_out_timestamp', timezone('utc'::text, now()),
        'opt_out_channel', p_channel,
        'reason', p_reason
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_notification_opt_out FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.record_notification_opt_out FROM anon;
GRANT EXECUTE ON FUNCTION public.record_notification_opt_out TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_notification_opt_out TO service_role;

-- 6.4 Dedicated Service-Role Functions for Webhooks & Backend Guest Operations
-- Strict Least Privilege: Revoked from PUBLIC, anon, and authenticated. Granted strictly to service_role.

CREATE OR REPLACE FUNCTION public.service_record_guest_notification_opt_out(
    p_phone TEXT,
    p_channel TEXT DEFAULT 'whatsapp',
    p_reason TEXT DEFAULT 'inbound_stop'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_normalized_phone TEXT := NULL;
    v_rows_updated INT := 0;
BEGIN
    -- Defensive execution guard: Enforce service_role privilege
    IF COALESCE(auth.role(), '') != 'service_role' AND current_user != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Only service_role can execute authoritative service procedures.'
        );
    END IF;

    IF p_phone IS NULL OR trim(p_phone) = '' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_PHONE_FORMAT',
            'message', 'A valid phone number is required.'
        );
    END IF;

    v_normalized_phone := trim(p_phone);

    UPDATE public.notification_preferences
    SET
        whatsapp_transactional_opt_in = CASE WHEN p_channel IN ('whatsapp', 'all') THEN false ELSE whatsapp_transactional_opt_in END,
        whatsapp_marketing_opt_in = CASE WHEN p_channel IN ('whatsapp', 'marketing', 'all') THEN false ELSE whatsapp_marketing_opt_in END,
        sms_opt_in = CASE WHEN p_channel IN ('sms', 'all') THEN false ELSE sms_opt_in END,
        email_opt_in = CASE WHEN p_channel IN ('email', 'all') THEN false ELSE email_opt_in END,
        opt_out_timestamp = timezone('utc'::text, now()),
        opt_out_channel = p_channel,
        opt_out_reason = trim(p_reason),
        updated_at = timezone('utc'::text, now())
    WHERE recipient_phone = v_normalized_phone;

    GET DIAGNOSTICS v_rows_updated = ROW_COUNT;

    RETURN jsonb_build_object(
        'success', true,
        'records_updated', v_rows_updated,
        'opt_out_timestamp', timezone('utc'::text, now()),
        'opt_out_channel', p_channel,
        'reason', p_reason
    );
END;
$$;

REVOKE ALL ON FUNCTION public.service_record_guest_notification_opt_out(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.service_record_guest_notification_opt_out(TEXT, TEXT, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.service_record_guest_notification_opt_out(TEXT, TEXT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.service_record_guest_notification_opt_out(TEXT, TEXT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.service_record_guest_notification_consent(
    p_phone TEXT,
    p_whatsapp_transactional BOOLEAN DEFAULT false,
    p_whatsapp_marketing BOOLEAN DEFAULT false,
    p_source TEXT DEFAULT 'booking_checkout'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_normalized_phone TEXT := NULL;
    v_pref_id UUID;
BEGIN
    -- Defensive execution guard: Enforce service_role privilege
    IF COALESCE(auth.role(), '') != 'service_role' AND current_user != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Only service_role can execute authoritative service procedures.'
        );
    END IF;

    IF p_phone IS NULL OR trim(p_phone) = '' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_PHONE_FORMAT',
            'message', 'Phone number must adhere to E.164 format.'
        );
    END IF;

    v_normalized_phone := trim(p_phone);
    IF v_normalized_phone !~ '^\+?[1-9][0-9]{9,14}$' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_PHONE_FORMAT',
            'message', 'Phone number must adhere to E.164 format.'
        );
    END IF;

    INSERT INTO public.notification_preferences (
        recipient_phone,
        whatsapp_transactional_opt_in,
        whatsapp_marketing_opt_in,
        consent_source,
        consent_timestamp,
        updated_at
    )
    VALUES (
        v_normalized_phone,
        COALESCE(p_whatsapp_transactional, false),
        COALESCE(p_whatsapp_marketing, false),
        p_source,
        timezone('utc'::text, now()),
        timezone('utc'::text, now())
    )
    ON CONFLICT (recipient_phone) DO UPDATE SET
        whatsapp_transactional_opt_in = EXCLUDED.whatsapp_transactional_opt_in,
        whatsapp_marketing_opt_in = EXCLUDED.whatsapp_marketing_opt_in,
        consent_source = EXCLUDED.consent_source,
        consent_timestamp = timezone('utc'::text, now()),
        opt_out_timestamp = NULL,
        opt_out_reason = NULL,
        updated_at = timezone('utc'::text, now())
    RETURNING id INTO v_pref_id;

    RETURN jsonb_build_object(
        'success', true,
        'preference_id', v_pref_id,
        'whatsapp_transactional_opt_in', COALESCE(p_whatsapp_transactional, false),
        'whatsapp_marketing_opt_in', COALESCE(p_whatsapp_marketing, false)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.service_record_guest_notification_consent(TEXT, BOOLEAN, BOOLEAN, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.service_record_guest_notification_consent(TEXT, BOOLEAN, BOOLEAN, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.service_record_guest_notification_consent(TEXT, BOOLEAN, BOOLEAN, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.service_record_guest_notification_consent(TEXT, BOOLEAN, BOOLEAN, TEXT) TO service_role;

-- ==============================================================================
-- 7. INITIAL SEED TEMPLATES (EXCLUSIVELY MARKED AS 'draft')
-- ==============================================================================
-- Invariant: Locally created templates are NOT treated as Meta-approved by default.
-- All 5 core transactional templates start in 'draft' status until verified via Meta WABA.

INSERT INTO public.notification_templates (
    template_code,
    provider,
    channel,
    purpose,
    category,
    meta_template_name,
    locale,
    approval_status,
    header_type,
    body_template,
    permitted_variables,
    description
)
VALUES
(
    'espl_booking_confirmed',
    'meta_whatsapp',
    'whatsapp',
    'transactional',
    'utility',
    'espl_booking_confirmed_v1',
    'en',
    'draft',
    'none',
    'Hi {{customer_name}}, your booking at ESPL is confirmed! 🎮\n\nBooking Code: {{booking_code}}\nStation: {{station_name}}\nDate & Time: {{slot_time}}\nTotal Paid: ₹{{amount}}\n\nView pass: {{pass_url}}\n\nSee you at ESPL!',
    '["customer_name", "booking_code", "station_name", "slot_time", "amount", "pass_url"]'::jsonb,
    'Transactional booking confirmation sent upon verified payment or front desk issuance.'
),
(
    'espl_food_order_ready',
    'meta_whatsapp',
    'whatsapp',
    'transactional',
    'utility',
    'espl_food_order_ready_v1',
    'en',
    'draft',
    'none',
    'Hey {{customer_name}}, your snack bar order {{order_code}} is freshly prepared and READY! 🍔🍟\n\nPlease collect it from the Snack Bar counter.\n\nEnjoy your meal!',
    '["customer_name", "order_code", "delivery_location"]'::jsonb,
    'Kitchen KDS notification sent when order transitions to ready status.'
),
(
    'espl_checkin_confirmed',
    'meta_whatsapp',
    'whatsapp',
    'operational',
    'utility',
    'espl_checkin_confirmed_v1',
    'en',
    'draft',
    'none',
    'Welcome to ESPL, {{customer_name}}! 🕹️\n\nYour session has started at Station {{station_name}}.\nSession Duration: {{duration_minutes}} minutes.\n\nEnjoy your game!',
    '["customer_name", "station_name", "duration_minutes"]'::jsonb,
    'Sent when staff scans and redeems digital pass at front counter.'
),
(
    'espl_session_ending',
    'meta_whatsapp',
    'whatsapp',
    'operational',
    'utility',
    'espl_session_ending_v1',
    'en',
    'draft',
    'none',
    'Heads up {{customer_name}}! Your gaming session on Station {{station_name}} ends in {{remaining_minutes}} minutes. ⏱️\n\nWant to extend your game time? Visit the front counter.',
    '["customer_name", "station_name", "remaining_minutes"]'::jsonb,
    'Automated courtesy alert sent 5-10 minutes prior to session expiration.'
),
(
    'espl_tournament_match_call',
    'meta_whatsapp',
    'whatsapp',
    'operational',
    'utility',
    'espl_tournament_match_call_v1',
    'en',
    'draft',
    'none',
    'Esports Alert: {{player_name}}! 🏆\nYour match for {{tournament_title}} starts in 10 minutes at Station {{station_name}}.\nOpponent: {{opponent_name}}.\n\nPlease report to the tournament area.',
    '["player_name", "tournament_title", "station_name", "opponent_name"]'::jsonb,
    'Match callout alert for tournament participants.'
)
ON CONFLICT (template_code) DO NOTHING;

-- End of Candidate Migration 11
