-- ==============================================================================
-- MIGRATION 20261007000006: STATION ALLOCATION CONCURRENCY FIX (PROPOSED)
-- 
-- STATUS: PROPOSED MIGRATION — NOT APPLIED TO LIVE DATABASE
-- IN ACCORDANCE WITH PHASE 8.2 SAFETY RULES, THIS MIGRATION IS PREPARED FOR REVIEW.
-- IT MUST NOT BE APPLIED AUTOMATICALLY TO THE LIVE MUMBAI PROJECT.
-- ==============================================================================

-- RE-DEF FUNCTION: redeem_digital_ticket WITH EXCLUSIVE STATION LOCKING
CREATE OR REPLACE FUNCTION public.redeem_digital_ticket(
    p_token_hash TEXT,
    p_station_id UUID,
    p_staff_id UUID DEFAULT NULL,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_staff_id UUID;
    v_ticket RECORD;
    v_booking RECORD;
    v_station RECORD;
    v_existing RECORD;
    v_checkin_id UUID;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    -- 1. Derive & Validate Actor Identity (Zero Privilege Escalation)
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHENTICATED',
            'message', 'Authentication required to redeem digital tickets.'
        );
    END IF;

    -- If caller supplied p_staff_id, it MUST match auth.uid() to prevent caller spoofing
    IF p_staff_id IS NOT NULL AND p_staff_id != v_caller_id THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'PRIVILEGE_ESCALATION_ATTEMPT',
            'message', 'Caller identity cannot be spoofed. p_staff_id must match authenticated user.'
        );
    END IF;

    v_staff_id := v_caller_id;

    -- Verify that authenticated caller has staff/manager/admin role
    IF NOT EXISTS (
        SELECT 1 FROM public.profiles 
        WHERE id = v_staff_id AND role IN ('staff', 'manager', 'admin')
    ) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Only authorized ESPL staff or administrators can redeem tickets.'
        );
    END IF;

    -- 2. Physical Station Check with EXCLUSIVE ROW LOCK (Prevents Concurrent Double-Assignment)
    SELECT * INTO v_station 
    FROM public.stations 
    WHERE id = p_station_id AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_STATION',
            'message', 'Target gaming station does not exist or is inactive.'
        );
    END IF;

    -- Verify station is not currently occupied by an active player check-in
    IF EXISTS (
        SELECT 1 FROM public.check_ins
        WHERE station_id = p_station_id
          AND status = 'active'
    ) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'STATION_OCCUPIED',
            'message', 'Target gaming station is currently occupied by another active player session.'
        );
    END IF;

    -- 3. Atomic Conditional Ticket Status Update (Guarantees Exactly One Winner)
    UPDATE public.booking_tickets
    SET status = 'redeemed',
        redeemed_at = v_now,
        redeemed_by = v_staff_id,
        assigned_resource_id = p_station_id,
        updated_at = v_now
    WHERE token_hash = p_token_hash
      AND status = 'issued'
    RETURNING * INTO v_ticket;

    IF NOT FOUND THEN
        SELECT status, redeemed_at, redeemed_by, expires_at, ticket_reference
        INTO v_existing
        FROM public.booking_tickets
        WHERE token_hash = p_token_hash;

        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'TICKET_NOT_FOUND',
                'message', 'Scanned QR token is invalid or unrecognized.'
            );
        ELSIF v_existing.status = 'redeemed' THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'ALREADY_REDEEMED',
                'message', 'This ticket has already been redeemed.',
                'ticket_reference', v_existing.ticket_reference,
                'redeemed_at', v_existing.redeemed_at
            );
        ELSIF v_existing.status = 'expired' OR v_existing.expires_at < v_now THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'TICKET_EXPIRED',
                'message', 'This ticket has expired.',
                'ticket_reference', v_existing.ticket_reference,
                'expires_at', v_existing.expires_at
            );
        ELSIF v_existing.status = 'cancelled' THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'TICKET_CANCELLED',
                'message', 'This ticket belongs to a cancelled booking.',
                'ticket_reference', v_existing.ticket_reference
            );
        ELSE
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'TICKET_INVALID_STATE',
                'message', 'Ticket cannot be redeemed from state: ' || v_existing.status,
                'ticket_reference', v_existing.ticket_reference
            );
        END IF;
    END IF;

    -- 4. Verify Associated Booking
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = v_ticket.booking_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Associated booking % not found for valid ticket', v_ticket.booking_id;
    END IF;

    IF v_booking.payment_status != 'paid' THEN
        RAISE EXCEPTION 'Cannot redeem ticket: Booking % payment status is %', v_booking.booking_code, v_booking.payment_status;
    END IF;

    IF v_booking.status = 'cancelled' THEN
        RAISE EXCEPTION 'Cannot redeem ticket: Booking % is cancelled', v_booking.booking_code;
    END IF;

    -- 5. Record Check-in Entry
    INSERT INTO public.check_ins (
        booking_id,
        ticket_id,
        station_id,
        checked_in_by,
        checked_in_at,
        status,
        notes
    ) VALUES (
        v_booking.id,
        v_ticket.id,
        p_station_id,
        v_staff_id,
        v_now,
        'active',
        p_notes
    ) RETURNING id INTO v_checkin_id;

    -- 6. Update Booking with GiST Overlap Protection Exception Handling
    BEGIN
        UPDATE public.bookings
        SET status = 'checked_in',
            station_id = p_station_id,
            check_in_time = v_now,
            updated_at = v_now
        WHERE id = v_booking.id;
    EXCEPTION WHEN exclusion_violation THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'STATION_SLOT_CONFLICT',
            'message', 'Station schedule overlaps with an existing reservation.'
        );
    END;

    -- 7. Update Station Status
    UPDATE public.stations
    SET status = 'occupied',
        updated_at = v_now
    WHERE id = p_station_id;

    -- 8. Audit Log
    INSERT INTO public.audit_logs (actor_id, action, resource_type, resource_id, details)
    VALUES (
        v_staff_id,
        'ticket_redeemed_and_checked_in',
        'booking_tickets',
        v_ticket.id::text,
        jsonb_build_object(
            'booking_code', v_booking.booking_code,
            'station_id', p_station_id,
            'checkin_id', v_checkin_id,
            'ticket_reference', v_ticket.ticket_reference
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'checkin_id', v_checkin_id,
        'booking_code', v_booking.booking_code,
        'ticket_reference', v_ticket.ticket_reference,
        'station_id', p_station_id,
        'checked_in_at', v_now
    );
END;
$$;
