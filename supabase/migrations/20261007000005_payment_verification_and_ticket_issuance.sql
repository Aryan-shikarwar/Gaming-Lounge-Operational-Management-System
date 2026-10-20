-- ==============================================================================
-- MIGRATION 20261007000005: PAYMENT VERIFICATION & DIGITAL TICKET ISSUANCE (REMEDIATED)
-- 
-- STATUS: PROPOSED MASTER ARCHITECTURE — NOT APPLIED TO LIVE DATABASE
-- IN ACCORDANCE WITH PHASE 8.2 SAFETY RULES, THIS MIGRATION IS DOCUMENTED FOR REVIEW.
-- IT MUST NOT BE APPLIED AUTOMATICALLY TO THE LIVE MUMBAI PROJECT.
-- ==============================================================================

-- 1. SERVER-AUTHORITATIVE PAYMENT ORDER INITIALIZATION
-- Enforces caller identity or verified guest phone number matching the booking.
CREATE OR REPLACE FUNCTION public.initiate_payment_order(
    p_booking_code TEXT,
    p_guest_phone TEXT DEFAULT NULL,
    p_provider TEXT DEFAULT 'razorpay'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_booking RECORD;
    v_payment_id UUID;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_cleaned_guest_phone TEXT;
    v_cleaned_booking_phone TEXT;
    v_is_authorized BOOLEAN := false;
BEGIN
    -- 1. Row-level lock on booking
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE booking_code = p_booking_code
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'BOOKING_NOT_FOUND', 'message', 'Booking reference not found.');
    END IF;

    -- 2. Authorization Check (Authenticated Owner OR Staff/Admin OR Verified Guest Phone)
    IF v_caller_id IS NOT NULL AND v_booking.customer_id IS NOT NULL AND v_booking.customer_id = v_caller_id THEN
        v_is_authorized := true;
    END IF;

    IF NOT v_is_authorized AND v_caller_id IS NOT NULL THEN
        SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
        IF v_caller_role IN ('staff', 'manager', 'admin') THEN
            v_is_authorized := true;
        END IF;
    END IF;

    IF NOT v_is_authorized AND p_guest_phone IS NOT NULL AND v_booking.guest_phone IS NOT NULL THEN
        v_cleaned_guest_phone := right(regexp_replace(p_guest_phone, '\D', '', 'g'), 10);
        v_cleaned_booking_phone := right(regexp_replace(v_booking.guest_phone, '\D', '', 'g'), 10);
        IF length(v_cleaned_guest_phone) = 10 AND v_cleaned_guest_phone = v_cleaned_booking_phone THEN
            v_is_authorized := true;
        END IF;
    END IF;

    IF NOT v_is_authorized THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Unauthorized access to booking order. Verification required.'
        );
    END IF;

    -- 3. Verify booking state
    IF v_booking.status NOT IN ('pending', 'payment_pending') THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_BOOKING_STATUS', 'message', 'Booking cannot accept payments in state: ' || v_booking.status);
    END IF;

    -- 4. Verify hold expiration
    IF v_booking.hold_expires_at IS NOT NULL AND v_booking.hold_expires_at < v_now THEN
        UPDATE public.bookings SET status = 'expired', updated_at = v_now WHERE id = v_booking.id;
        RETURN jsonb_build_object('success', false, 'error_code', 'HOLD_EXPIRED', 'message', 'Reservation hold has expired.');
    END IF;

    -- 5. Update booking status to payment_pending
    UPDATE public.bookings
    SET status = 'payment_pending', updated_at = v_now
    WHERE id = v_booking.id;

    -- 6. Create or reuse pending payment row
    SELECT id INTO v_payment_id
    FROM public.payments
    WHERE booking_id = v_booking.id AND status = 'pending'
    LIMIT 1;

    IF v_payment_id IS NULL THEN
        INSERT INTO public.payments (
            booking_id,
            provider,
            amount,
            currency,
            status,
            created_at,
            updated_at
        )
        VALUES (
            v_booking.id,
            p_provider,
            v_booking.total_amount,
            'INR',
            'pending',
            v_now,
            v_now
        )
        RETURNING id INTO v_payment_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'booking_id', v_booking.id,
        'booking_code', v_booking.booking_code,
        'payment_id', v_payment_id,
        'authoritative_amount', v_booking.total_amount,
        'currency', 'INR',
        'hold_expires_at', v_booking.hold_expires_at
    );
END;
$$;

-- 2. ATOMIC SERVER PAYMENT VERIFICATION & TICKET ISSUANCE
-- RESTRICTED STRICTLY TO service_role — REJECTS ANON AND AUTHENTICATED CALLERS
CREATE OR REPLACE FUNCTION public.verify_payment_and_issue_ticket(
    p_booking_code TEXT,
    p_provider_order_id TEXT,
    p_provider_payment_id TEXT,
    p_provider_signature TEXT,
    p_token_hash TEXT,
    p_ticket_reference TEXT,
    p_idempotency_key TEXT,
    p_amount NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_booking RECORD;
    v_payment RECORD;
    v_existing_ticket RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_ticket_id UUID;
    v_xp_rate NUMERIC := 10;
    v_awarded_xp INT := 0;
    v_grace_minutes INT := 30;
    v_loyalty_account_id UUID;
BEGIN
    -- 0. DEFENSIVE SERVICE ROLE GUARD (Cannot be called directly by customers via RPC)
    IF current_user != 'service_role' AND COALESCE(auth.role(), '') != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Only service_role can execute authoritative payment verification.'
        );
    END IF;

    -- 1. Row-level lock on booking
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE booking_code = p_booking_code
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'BOOKING_NOT_FOUND', 'message', 'Booking reference not found.');
    END IF;

    -- 2. Idempotency Check: if booking is already confirmed and paid
    IF v_booking.status = 'confirmed' AND v_booking.payment_status = 'paid' THEN
        SELECT ticket_reference INTO v_existing_ticket
        FROM public.booking_tickets
        WHERE booking_id = v_booking.id
        ORDER BY created_at DESC
        LIMIT 1;

        RETURN jsonb_build_object(
            'success', true,
            'is_duplicate', true,
            'booking_code', v_booking.booking_code,
            'ticket_reference', v_existing_ticket.ticket_reference,
            'payment_status', 'paid',
            'status', 'confirmed',
            'message', 'Payment already processed and verified idempotently.'
        );
    END IF;

    -- 3. Verify booking status
    IF v_booking.status NOT IN ('pending', 'payment_pending') THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_STATUS', 'message', 'Booking in state ' || v_booking.status || ' cannot be confirmed.');
    END IF;

    -- 4. Amount Verification
    IF p_amount IS NOT NULL AND p_amount != v_booking.total_amount THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'AMOUNT_MISMATCH',
            'message', 'Verified amount does not match authoritative booking amount.'
        );
    END IF;

    -- 5. Atomic Payment Record Update
    SELECT * INTO v_payment
    FROM public.payments
    WHERE booking_id = v_booking.id
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
        UPDATE public.payments
        SET status = 'paid',
            provider_order_id = p_provider_order_id,
            provider_payment_id = p_provider_payment_id,
            provider_signature = p_provider_signature,
            idempotency_key = p_idempotency_key,
            updated_at = v_now
        WHERE id = v_payment.id;
    ELSE
        INSERT INTO public.payments (
            booking_id,
            provider,
            provider_order_id,
            provider_payment_id,
            provider_signature,
            idempotency_key,
            amount,
            currency,
            status,
            created_at,
            updated_at
        )
        VALUES (
            v_booking.id,
            'razorpay',
            p_provider_order_id,
            p_provider_payment_id,
            p_provider_signature,
            p_idempotency_key,
            v_booking.total_amount,
            'INR',
            'paid',
            v_now,
            v_now
        )
        RETURNING * INTO v_payment;
    END IF;

    -- 6. Atomic Booking Status Transition to Confirmed
    UPDATE public.bookings
    SET status = 'confirmed',
        payment_status = 'paid',
        updated_at = v_now
    WHERE id = v_booking.id;

    -- 7. Fetch configurable check-in grace window from authoritative checkin_rules
    SELECT COALESCE(
        (value->>'qr_expiration_grace_minutes')::int,
        30
    ) INTO v_grace_minutes
    FROM public.business_settings
    WHERE key = 'checkin_rules'
    LIMIT 1;

    IF v_grace_minutes IS NULL OR v_grace_minutes <= 0 THEN
        v_grace_minutes := 30;
    END IF;

    -- 8. Atomic Digital Ticket Issuance (Exactly One Ticket)
    INSERT INTO public.booking_tickets (
        booking_id,
        ticket_reference,
        token_hash,
        status,
        issued_at,
        expires_at,
        created_at,
        updated_at
    )
    VALUES (
        v_booking.id,
        p_ticket_reference,
        p_token_hash,
        'issued',
        v_now,
        v_booking.end_time + (v_grace_minutes || ' minutes')::interval,
        v_now,
        v_now
    )
    RETURNING id INTO v_ticket_id;

    -- 9. Record in Payment Event Ledger with Conflict Protection
    INSERT INTO public.payment_events (
        payment_id,
        provider,
        event_type,
        provider_event_id,
        payload,
        is_processed,
        created_at
    )
    VALUES (
        v_payment.id,
        'razorpay',
        'order.paid',
        p_idempotency_key,
        jsonb_build_object(
            'booking_code', v_booking.booking_code,
            'provider_order_id', p_provider_order_id,
            'provider_payment_id', p_provider_payment_id,
            'amount', v_booking.total_amount,
            'ticket_reference', p_ticket_reference
        ),
        true,
        v_now
    )
    ON CONFLICT (provider_event_id) DO NOTHING;

    -- 10. Award Loyalty XP (Only for authenticated customers, exactly once)
    IF v_booking.customer_id IS NOT NULL THEN
        -- Check configured rate in business settings
        SELECT (value->>'xp_rate_rupees_per_xp')::numeric INTO v_xp_rate
        FROM public.business_settings
        WHERE key = 'financial_defaults';

        IF v_xp_rate IS NULL OR v_xp_rate <= 0 THEN
            v_xp_rate := 10;
        END IF;

        v_awarded_xp := FLOOR(v_booking.total_amount / v_xp_rate);

        IF v_awarded_xp > 0 THEN
            -- Check if XP was already awarded for this booking to guarantee strict idempotency
            IF NOT EXISTS (
                SELECT 1 FROM public.loyalty_transactions lt
                JOIN public.loyalty_accounts la ON la.id = lt.account_id
                WHERE la.user_id = v_booking.customer_id
                  AND lt.reference_id = v_booking.id
                  AND lt.action_type = 'booking_spend'
            ) THEN
                -- Ensure loyalty account exists, increment current_xp and lifetime_xp, preserve tier
                INSERT INTO public.loyalty_accounts (
                    user_id,
                    current_xp,
                    lifetime_xp,
                    tier,
                    updated_at
                )
                VALUES (
                    v_booking.customer_id,
                    v_awarded_xp,
                    v_awarded_xp,
                    'bronze',
                    v_now
                )
                ON CONFLICT (user_id) DO UPDATE
                SET current_xp = public.loyalty_accounts.current_xp + v_awarded_xp,
                    lifetime_xp = public.loyalty_accounts.lifetime_xp + v_awarded_xp,
                    updated_at = v_now
                RETURNING id INTO v_loyalty_account_id;

                -- Record exactly one immutable ledger entry in loyalty_transactions
                INSERT INTO public.loyalty_transactions (
                    account_id,
                    xp_change,
                    action_type,
                    reference_id,
                    description,
                    created_at
                )
                VALUES (
                    v_loyalty_account_id,
                    v_awarded_xp,
                    'booking_spend',
                    v_booking.id,
                    'XP earned from booking ' || v_booking.booking_code,
                    v_now
                );
            END IF;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'booking_id', v_booking.id,
        'booking_code', v_booking.booking_code,
        'ticket_reference', p_ticket_reference,
        'payment_status', 'paid',
        'status', 'confirmed',
        'awarded_xp', v_awarded_xp
    );
END;
$$;

-- 3. PERMISSION LOCKDOWN: REVOKE PUBLIC ACCESS & GRANT ONLY TO service_role
REVOKE EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC) TO service_role;
