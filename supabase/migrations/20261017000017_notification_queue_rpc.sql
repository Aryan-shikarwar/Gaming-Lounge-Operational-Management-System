-- ==============================================================================
-- ESPL DIGITAL PLATFORM — MIGRATION 17 (NOTIFICATION QUEUE WORKER PROCEDURES)
-- ==============================================================================
-- Migration: 20261017000017_notification_queue_rpc.sql
-- Description: Atomic Outbox Queue Dequeue, Status Updates, Delivery Logging & Purge RPCs
-- Target Engine: PostgreSQL 16 (Supabase)
-- Status: PREPARED LOCALLY — REQUIRES CLIENT AUTHORIZATION BEFORE HOSTED EXECUTION
--
-- Background:
--   Phase 8.16B deployment report listed `dequeue_notifications_batch`, `update_notification_outbox_status`,
--   `record_notification_delivery_event`, and `purge_old_notification_outbox`, but these four procedures
--   were separated from Migration 11 (`20261011000011_notification_outbox_preferences.sql`).
--   This migration provides the verified procedures for transactionally atomic queue concurrency
--   sequenced safely as Migration 17 to eliminate the numbering collision with Migration 12.
--
-- Security Guarantees:
--   - Non-destructive (CREATE OR REPLACE FUNCTION).
--   - Strict SECURITY DEFINER with SET search_path = public, pg_temp.
--   - Multi-layer execution guards: checks auth.role(), auth.jwt()->>'role', and current_user.
--   - Strict execution grants: REVOKED from PUBLIC, anon, and authenticated; GRANTED to service_role.
--   - Monotonic delivery status progression (prevents out-of-order status downgrades).
--   - Bounded batch sizing (1 to 50 items) and enforced minimum retention periods.
-- ==============================================================================

-- 1. Atomic Outbox Dequeue Procedure using FOR UPDATE SKIP LOCKED
CREATE OR REPLACE FUNCTION public.dequeue_notifications_batch(
    p_batch_size INT DEFAULT 20,
    p_channel TEXT DEFAULT 'whatsapp'
)
RETURNS TABLE (
    id UUID,
    idempotency_key TEXT,
    event_type TEXT,
    recipient_phone TEXT,
    user_id UUID,
    channel TEXT,
    template_id UUID,
    payload JSONB,
    retry_count INT,
    max_retries INT,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_claimed_ids UUID[];
BEGIN
    -- Defensive execution guard: Enforce service_role privilege
    IF COALESCE(auth.role(), '') != 'service_role' 
       AND COALESCE(auth.jwt()->>'role', '') != 'service_role' 
       AND current_user != 'service_role' THEN
        RAISE EXCEPTION 'Only service_role can execute atomic queue dequeue procedures (42501).';
    END IF;

    -- Concurrency-safe batch claiming using FOR UPDATE SKIP LOCKED
    SELECT ARRAY_AGG(sub.id)
    INTO v_claimed_ids
    FROM (
        SELECT o.id
        FROM public.notification_outbox o
        WHERE o.status IN ('pending', 'failed')
          AND o.channel = p_channel
          AND o.next_retry_at <= timezone('utc'::text, now())
          AND o.retry_count < o.max_retries
        ORDER BY o.created_at ASC
        LIMIT LEAST(GREATEST(p_batch_size, 1), 50)
        FOR UPDATE SKIP LOCKED
    ) sub;

    IF v_claimed_ids IS NULL OR ARRAY_LENGTH(v_claimed_ids, 1) = 0 THEN
        RETURN;
    END IF;

    -- Atomically transition status to 'processing' within the same transaction
    UPDATE public.notification_outbox
    SET
        status = 'processing',
        processed_at = timezone('utc'::text, now())
    WHERE id = ANY(v_claimed_ids);

    -- Return the claimed rows to worker
    RETURN QUERY
    SELECT
        o.id,
        o.idempotency_key,
        o.event_type,
        o.recipient_phone,
        o.user_id,
        o.channel,
        o.template_id,
        o.payload,
        o.retry_count,
        o.max_retries,
        o.created_at
    FROM public.notification_outbox o
    WHERE o.id = ANY(v_claimed_ids);
END;
$$;

REVOKE ALL ON FUNCTION public.dequeue_notifications_batch(INT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dequeue_notifications_batch(INT, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.dequeue_notifications_batch(INT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.dequeue_notifications_batch(INT, TEXT) TO service_role;


-- 2. Atomic Status & Retry Update Procedure
CREATE OR REPLACE FUNCTION public.update_notification_outbox_status(
    p_outbox_id UUID,
    p_status TEXT,
    p_retry_count INT DEFAULT NULL,
    p_next_retry_at TIMESTAMPTZ DEFAULT NULL,
    p_error_code TEXT DEFAULT NULL,
    p_error_message TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_rows_updated INT := 0;
BEGIN
    -- Defensive execution guard: Enforce service_role privilege
    IF COALESCE(auth.role(), '') != 'service_role' 
       AND COALESCE(auth.jwt()->>'role', '') != 'service_role' 
       AND current_user != 'service_role' THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHORIZED', 'message', 'Permission denied.');
    END IF;

    -- Validate status value against Migration 11 check constraint
    IF p_status NOT IN ('pending', 'processing', 'dispatched', 'failed', 'suppressed', 'dead_letter') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_STATUS',
            'message', 'Status must be one of: pending, processing, dispatched, failed, suppressed, dead_letter.'
        );
    END IF;

    UPDATE public.notification_outbox
    SET
        status = p_status,
        retry_count = COALESCE(p_retry_count, retry_count),
        next_retry_at = COALESCE(p_next_retry_at, next_retry_at),
        error_code = p_error_code,
        error_message = p_error_message,
        processed_at = timezone('utc'::text, now())
    WHERE id = p_outbox_id;

    GET DIAGNOSTICS v_rows_updated = ROW_COUNT;

    IF v_rows_updated = 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'OUTBOX_NOT_FOUND',
            'message', 'No notification_outbox row found matching the provided UUID.'
        );
    END IF;

    RETURN jsonb_build_object('success', true, 'outbox_id', p_outbox_id, 'status', p_status);
END;
$$;

REVOKE ALL ON FUNCTION public.update_notification_outbox_status(UUID, TEXT, INT, TIMESTAMPTZ, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_notification_outbox_status(UUID, TEXT, INT, TIMESTAMPTZ, TEXT, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.update_notification_outbox_status(UUID, TEXT, INT, TIMESTAMPTZ, TEXT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.update_notification_outbox_status(UUID, TEXT, INT, TIMESTAMPTZ, TEXT, TEXT) TO service_role;


-- 3. Webhook Delivery Receipt & Logging Procedure with Monotonic Progression
CREATE OR REPLACE FUNCTION public.record_notification_delivery_event(
    p_provider_message_id TEXT,
    p_provider_event_id TEXT,
    p_delivery_status TEXT,
    p_event_timestamp TIMESTAMPTZ DEFAULT timezone('utc'::text, now()),
    p_error_code TEXT DEFAULT NULL,
    p_error_message TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_log_id UUID;
    v_current_status TEXT;
    v_current_rank INT := 0;
    v_new_rank INT := 0;
BEGIN
    -- Defensive execution guard: Enforce service_role privilege
    IF COALESCE(auth.role(), '') != 'service_role' 
       AND COALESCE(auth.jwt()->>'role', '') != 'service_role' 
       AND current_user != 'service_role' THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHORIZED', 'message', 'Permission denied.');
    END IF;

    -- Validate status value against Migration 11 check constraint
    IF p_delivery_status NOT IN ('dispatched', 'sent', 'delivered', 'read', 'failed', 'undeliverable', 'suppressed') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_DELIVERY_STATUS',
            'message', 'Invalid delivery_status value.'
        );
    END IF;

    -- Check if event already processed via unique provider_event_id
    IF p_provider_event_id IS NOT NULL THEN
        SELECT id INTO v_log_id
        FROM public.notification_logs
        WHERE provider_event_id = p_provider_event_id;

        IF FOUND THEN
            RETURN jsonb_build_object('success', true, 'idempotent_replay', true, 'message', 'Event already processed.');
        END IF;
    END IF;

    -- Fetch current log entry
    SELECT id, delivery_status INTO v_log_id, v_current_status
    FROM public.notification_logs
    WHERE provider_message_id = p_provider_message_id;

    IF v_log_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'LOG_NOT_FOUND',
            'message', 'No delivery log matching provider_message_id found.'
        );
    END IF;

    -- Compute status ranks: dispatched (1) < sent (2) < delivered (3) < read (4) < terminal (5)
    v_current_rank := CASE v_current_status
        WHEN 'dispatched' THEN 1
        WHEN 'sent' THEN 2
        WHEN 'delivered' THEN 3
        WHEN 'read' THEN 4
        ELSE 5
    END;

    v_new_rank := CASE p_delivery_status
        WHEN 'dispatched' THEN 1
        WHEN 'sent' THEN 2
        WHEN 'delivered' THEN 3
        WHEN 'read' THEN 4
        ELSE 5
    END;

    -- Monotonic Update: Do not downgrade delivery_status if current rank is higher
    UPDATE public.notification_logs
    SET
        delivery_status = CASE 
            WHEN v_new_rank >= v_current_rank AND v_current_status NOT IN ('failed', 'undeliverable') 
            THEN p_delivery_status 
            ELSE delivery_status 
        END,
        provider_event_id = COALESCE(p_provider_event_id, provider_event_id),
        sent_at = CASE WHEN p_delivery_status = 'sent' THEN p_event_timestamp ELSE sent_at END,
        delivered_at = CASE WHEN p_delivery_status = 'delivered' THEN p_event_timestamp ELSE delivered_at END,
        read_at = CASE WHEN p_delivery_status = 'read' THEN p_event_timestamp ELSE read_at END,
        failed_at = CASE WHEN p_delivery_status = 'failed' THEN p_event_timestamp ELSE failed_at END,
        error_code = COALESCE(p_error_code, error_code),
        error_message = COALESCE(p_error_message, error_message),
        updated_at = timezone('utc'::text, now())
    WHERE id = v_log_id;

    RETURN jsonb_build_object(
        'success', true,
        'idempotent_replay', false,
        'log_id', v_log_id,
        'delivery_status', CASE 
            WHEN v_new_rank >= v_current_rank AND v_current_status NOT IN ('failed', 'undeliverable') 
            THEN p_delivery_status 
            ELSE v_current_status 
        END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.record_notification_delivery_event(TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_notification_delivery_event(TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.record_notification_delivery_event(TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.record_notification_delivery_event(TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO service_role;


-- 4. Queue Purge Maintenance Procedure
CREATE OR REPLACE FUNCTION public.purge_old_notification_outbox(
    p_retention_days INT DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_deleted_count INT := 0;
    v_safe_retention INT;
BEGIN
    -- Defensive execution guard: Enforce service_role privilege
    IF COALESCE(auth.role(), '') != 'service_role' 
       AND COALESCE(auth.jwt()->>'role', '') != 'service_role' 
       AND current_user != 'service_role' THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHORIZED', 'message', 'Permission denied.');
    END IF;

    -- Enforce safety threshold: Cannot purge records younger than 7 days
    v_safe_retention := GREATEST(COALESCE(p_retention_days, 30), 7);

    DELETE FROM public.notification_outbox
    WHERE status IN ('dispatched', 'suppressed', 'dead_letter')
      AND processed_at < timezone('utc'::text, now()) - (v_safe_retention || ' days')::interval;

    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

    RETURN jsonb_build_object(
        'success', true,
        'deleted_records', v_deleted_count,
        'retention_days', v_safe_retention
    );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_old_notification_outbox(INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_old_notification_outbox(INT) FROM anon;
REVOKE ALL ON FUNCTION public.purge_old_notification_outbox(INT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.purge_old_notification_outbox(INT) TO service_role;
