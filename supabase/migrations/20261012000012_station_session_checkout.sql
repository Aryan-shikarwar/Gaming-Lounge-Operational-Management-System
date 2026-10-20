-- ==============================================================================
-- ESPL DIGITAL PLATFORM — MIGRATION 20261012000012
-- ==============================================================================
-- File: supabase/migrations/20261012000012_station_session_checkout.sql
-- Description: Authoritative Session Completion, Station Release & Checkout RPC
-- Target Engine: PostgreSQL 16 (Supabase)
-- Status: PREPARED LOCALLY (NOT YET APPLIED TO PRODUCTION)
--
-- Security Guarantees:
--   - Non-destructive evolution; preserves all existing booking and check-in invariants.
--   - Strict SECURITY DEFINER with fixed safe search_path = public, pg_temp.
--   - Server-side role enforcement (restricted to 'staff', 'manager', 'admin', 'owner', 'service_role').
--   - Exclusive row locks (FOR UPDATE) serialize concurrent checkout, extension, and reassignment.
--   - Atomic station release: frees station ONLY if currently occupied by target session.
--   - Idempotent: repeated checkout requests return success without re-releasing unrelated sessions.
--   - Preserves maintenance/offline station statuses if hardware was flagged during session.
--   - Appends detailed structured records to public.audit_logs.
-- ==============================================================================

-- 1. Optional audit columns on public.check_ins (Non-destructive)
ALTER TABLE public.check_ins ADD COLUMN IF NOT EXISTS checked_out_at TIMESTAMPTZ;
ALTER TABLE public.check_ins ADD COLUMN IF NOT EXISTS checked_out_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 2. ATOMIC STORED PROCEDURE: CHECKOUT & STATION RELEASE
CREATE OR REPLACE FUNCTION public.checkout_station_session(
    p_station_id UUID,
    p_booking_id UUID DEFAULT NULL,
    p_staff_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_station RECORD;
    v_checkin RECORD;
    v_booking RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_actual_minutes NUMERIC;
BEGIN
    -- Step 1: Authorization Gate (Enforce staff / admin / service_role authority)
    IF v_caller_id IS NOT NULL THEN
        SELECT role INTO v_caller_role
        FROM public.profiles
        WHERE id = v_caller_id;
    END IF;

    IF NOT (
        COALESCE(auth.role(), '') = 'service_role'
        OR COALESCE(auth.jwt()->>'role', '') = 'service_role'
        OR current_user = 'service_role'
        OR v_caller_role IN ('staff', 'manager', 'admin', 'owner')
    ) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Only authorized ESPL staff, managers, or administrators can check out sessions.'
        );
    END IF;

    -- Step 2: Validate & Lock Physical Station Row
    SELECT * INTO v_station
    FROM public.stations
    WHERE id = p_station_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_STATION',
            'message', 'Target gaming station does not exist.'
        );
    END IF;

    -- Step 3: Locate Active Check-in for this Station
    SELECT * INTO v_checkin
    FROM public.check_ins
    WHERE station_id = p_station_id
      AND status IN ('active', 'overtime')
    ORDER BY checked_in_at DESC
    LIMIT 1
    FOR UPDATE;

    -- If no active check-in found on the station, check if target booking is already completed (Idempotency)
    IF v_checkin.id IS NULL THEN
        IF p_booking_id IS NOT NULL THEN
            SELECT * INTO v_booking
            FROM public.bookings
            WHERE id = p_booking_id
            FOR UPDATE;

            IF FOUND AND v_booking.status = 'completed' THEN
                RETURN jsonb_build_object(
                    'success', true,
                    'idempotent_replay', true,
                    'error_code', 'ALREADY_COMPLETED',
                    'message', 'This session has already been completed and checked out.',
                    'booking_id', v_booking.id,
                    'booking_code', v_booking.booking_code,
                    'station_id', p_station_id,
                    'station_code', v_station.station_code,
                    'checked_out_at', v_booking.check_out_time
                );
            END IF;
        END IF;

        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'NO_ACTIVE_SESSION',
            'message', 'Station ' || v_station.station_code || ' does not have an active player session.'
        );
    END IF;

    -- Step 4: Validate and Lock Associated Booking
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = v_checkin.booking_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'BOOKING_NOT_FOUND',
            'message', 'Associated booking record not found.'
        );
    END IF;

    -- Verify booking ID matches if caller supplied a specific booking
    IF p_booking_id IS NOT NULL AND v_booking.id != p_booking_id THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'BOOKING_MISMATCH',
            'message', 'Specified booking ID does not match the active session on station ' || v_station.station_code || '.'
        );
    END IF;

    -- Reject if session was cancelled or not yet started
    IF v_booking.status = 'cancelled' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'BOOKING_CANCELLED',
            'message', 'Booking has been cancelled.'
        );
    END IF;

    -- If booking is already marked completed, ensure station is released idempotently
    IF v_booking.status = 'completed' THEN
        UPDATE public.stations
        SET status = 'available',
            updated_at = v_now
        WHERE id = p_station_id
          AND status = 'occupied';

        UPDATE public.check_ins
        SET status = 'completed',
            updated_at = v_now,
            checked_out_at = COALESCE(checked_out_at, v_now)
        WHERE id = v_checkin.id
          AND status != 'completed';

        RETURN jsonb_build_object(
            'success', true,
            'idempotent_replay', true,
            'error_code', 'ALREADY_COMPLETED',
            'message', 'Session was already completed. Station ' || v_station.station_code || ' released.',
            'booking_id', v_booking.id,
            'booking_code', v_booking.booking_code,
            'station_id', p_station_id,
            'station_code', v_station.station_code,
            'checked_out_at', v_booking.check_out_time
        );
    END IF;

    -- Step 5: Compute Actual Duration
    v_actual_minutes := ROUND(
        EXTRACT(EPOCH FROM (v_now - COALESCE(v_booking.check_in_time, v_checkin.checked_in_at))) / 60
    );

    -- Step 6: Atomic Mutation (Check-in, Booking, Station)
    -- 6a. Update Check-In Record
    UPDATE public.check_ins
    SET status = 'completed',
        checked_out_at = v_now,
        checked_out_by = v_caller_id,
        notes = CASE 
            WHEN p_staff_notes IS NOT NULL AND TRIM(p_staff_notes) != ''
            THEN COALESCE(notes || ' | [Checkout: ' || TRIM(p_staff_notes) || ']', TRIM(p_staff_notes))
            ELSE notes 
        END,
        updated_at = v_now
    WHERE id = v_checkin.id;

    -- 6b. Update Booking Record
    UPDATE public.bookings
    SET status = 'completed',
        check_out_time = v_now,
        notes = CASE
            WHEN p_staff_notes IS NOT NULL AND TRIM(p_staff_notes) != ''
            THEN COALESCE(notes || ' | [Checked out at ' || v_now || ': ' || TRIM(p_staff_notes) || ']', notes)
            ELSE notes
        END,
        updated_at = v_now
    WHERE id = v_booking.id;

    -- 6c. Release Physical Station (ONLY if currently occupied; preserve maintenance/offline status)
    UPDATE public.stations
    SET status = 'available',
        updated_at = v_now
    WHERE id = p_station_id
      AND status = 'occupied';

    -- Step 7: Record Audit Log Entry
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        resource_type,
        resource_id,
        details,
        created_at
    ) VALUES (
        v_caller_id,
        'session_checked_out',
        'bookings',
        v_booking.id::TEXT,
        jsonb_build_object(
            'booking_code', v_booking.booking_code,
            'station_id', p_station_id,
            'station_code', v_station.station_code,
            'station_name', v_station.name,
            'checkin_id', v_checkin.id,
            'checked_in_at', v_checkin.checked_in_at,
            'checked_out_at', v_now,
            'purchased_duration_minutes', v_booking.duration_minutes,
            'actual_duration_minutes', v_actual_minutes,
            'staff_notes', p_staff_notes
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'idempotent_replay', false,
        'booking_id', v_booking.id,
        'booking_code', v_booking.booking_code,
        'station_id', p_station_id,
        'station_code', v_station.station_code,
        'station_name', v_station.name,
        'checked_in_at', v_checkin.checked_in_at,
        'checked_out_at', v_now,
        'purchased_duration_minutes', v_booking.duration_minutes,
        'actual_duration_minutes', v_actual_minutes,
        'message', 'Session completed and station ' || v_station.station_code || ' released to available.'
    );
END;
$$;

-- 3. HELPER STORED PROCEDURE: ACTIVE SESSIONS LEDGER
CREATE OR REPLACE FUNCTION public.get_active_station_sessions()
RETURNS TABLE (
    checkin_id UUID,
    booking_id UUID,
    booking_code TEXT,
    ticket_reference TEXT,
    guest_name TEXT,
    guest_phone TEXT,
    station_id UUID,
    station_code TEXT,
    station_name TEXT,
    category_id UUID,
    category_name TEXT,
    category_slug TEXT,
    start_time TIMESTAMPTZ,
    end_time TIMESTAMPTZ,
    duration_minutes INT,
    check_in_time TIMESTAMPTZ,
    checked_in_at TIMESTAMPTZ,
    status TEXT,
    notes TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
STABLE AS $$
    SELECT 
        c.id AS checkin_id,
        b.id AS booking_id,
        b.booking_code,
        t.ticket_reference,
        b.guest_name,
        b.guest_phone,
        s.id AS station_id,
        s.station_code,
        s.name AS station_name,
        cat.id AS category_id,
        cat.name AS category_name,
        cat.slug AS category_slug,
        b.start_time,
        b.end_time,
        b.duration_minutes,
        b.check_in_time,
        c.checked_in_at,
        c.status,
        c.notes
    FROM public.check_ins c
    JOIN public.bookings b ON b.id = c.booking_id
    JOIN public.stations s ON s.id = c.station_id
    LEFT JOIN public.station_categories cat ON cat.id = s.category_id
    LEFT JOIN public.booking_tickets t ON t.id = c.ticket_id
    WHERE c.status IN ('active', 'overtime')
      AND b.status = 'checked_in'
    ORDER BY c.checked_in_at ASC;
$$;

-- 4. SECURITY & PERMISSION GRANTS
REVOKE ALL ON FUNCTION public.checkout_station_session(UUID, UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.checkout_station_session(UUID, UUID, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.checkout_station_session(UUID, UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_active_station_sessions() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_active_station_sessions() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_active_station_sessions() TO authenticated, service_role;
