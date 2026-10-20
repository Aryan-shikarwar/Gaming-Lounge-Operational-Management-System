-- ==============================================================================
-- ESPL DIGITAL PLATFORM — PHASE 8.11 CANDIDATE MIGRATION
-- Migration: 20261007000007_customer_accounts_loyalty_extension.sql
-- Description: Role Model Expansion, Games Catalog Schema, Atomic Session Extension RPC,
--              and Loyalty Idempotency Protections.
-- Engine: PostgreSQL 16 (Supabase)
-- IMPORTANT: CANDIDATE ONLY. DO NOT APPLY AUTOMATICALLY TO PRODUCTION.
-- ==============================================================================

-- ==============================================================================
-- 1. ROLE MODEL EXPANSION (SAFE & NON-DESTRUCTIVE)
-- ==============================================================================
-- Expand the role constraint on public.profiles to incorporate 'owner' and 'kitchen'
-- while preserving existing 'customer', 'staff', 'manager', 'admin' roles.

DO $$
BEGIN
    ALTER TABLE public.profiles
        DROP CONSTRAINT IF EXISTS profiles_role_check;

    ALTER TABLE public.profiles
        ADD CONSTRAINT profiles_role_check
        CHECK (role IN ('customer', 'staff', 'manager', 'admin', 'owner', 'kitchen'));
END $$;

-- Update role-checking helper functions to recognize 'owner' with admin privileges
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role IN ('admin', 'owner')
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- Update staff helper to include operational roles (staff, manager, admin, owner, kitchen)
CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role IN ('staff', 'manager', 'admin', 'owner', 'kitchen')
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- ==============================================================================
-- 2. DATABASE-DRIVEN GAMES CATALOG TABLE
-- ==============================================================================
-- Stores verified game titles available across PlayStation 5 and PlayStation 4 bays.
-- Distinct from physical hardware stations. ZERO fake or placeholder games seeded.

CREATE TABLE IF NOT EXISTS public.games (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    description TEXT,
    cover_image_url TEXT,
    platform TEXT NOT NULL, -- e.g. 'PS5', 'PS4', 'PS5 / PS4'
    category_id UUID REFERENCES public.station_categories(id) ON DELETE SET NULL,
    active BOOLEAN NOT NULL DEFAULT true,
    featured BOOLEAN NOT NULL DEFAULT false,
    display_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_games_active ON public.games(active);
CREATE INDEX IF NOT EXISTS idx_games_platform ON public.games(platform);
CREATE INDEX IF NOT EXISTS idx_games_slug ON public.games(slug);

ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;

-- Everyone can read active games catalog; staff/admins can read all
DROP POLICY IF EXISTS "Active games viewable by everyone" ON public.games;
CREATE POLICY "Active games viewable by everyone" 
ON public.games FOR SELECT 
USING (active = true OR public.is_staff_or_admin());

-- Only admins and owners can modify games catalog
DROP POLICY IF EXISTS "Admins manage games" ON public.games;
CREATE POLICY "Admins manage games" 
ON public.games FOR ALL 
USING (public.is_admin());

-- ==============================================================================
-- 3. LOYALTY TRANSACTION IDEMPOTENCY PROTECTION
-- ==============================================================================
-- Prevent duplicate XP awards for the same booking spend via partial unique index.
CREATE UNIQUE INDEX IF NOT EXISTS idx_loyalty_txns_booking_unique
ON public.loyalty_transactions (account_id, reference_id, action_type)
WHERE (action_type = 'booking_spend' AND reference_id IS NOT NULL);

COMMENT ON TABLE public.loyalty_accounts IS 'Customer ESPL XP progression balances (non-cash status points).';
COMMENT ON TABLE public.loyalty_transactions IS 'Immutable audit ledger of earned and redeemed ESPL XP points.';

-- ==============================================================================
-- 4. ATOMIC SESSION EXTENSION STORED PROCEDURE
-- ==============================================================================
-- Stored procedure: public.extend_booking_session
-- Atomically validates authorization, session state, station availability,
-- and price calculation before allowing or executing session extensions.

CREATE OR REPLACE FUNCTION public.extend_booking_session(
    p_booking_id UUID,
    p_extension_minutes INT,
    p_is_staff_override BOOLEAN DEFAULT false,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_is_staff BOOLEAN;
    v_booking RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_proposed_end_time TIMESTAMPTZ;
    v_extension_rate NUMERIC(10, 2);
    v_extension_price NUMERIC(10, 2);
    v_conflict_count INT;
    v_extension_rules JSONB;
    v_ticket_id UUID;
    v_grace_minutes INT := 30;
BEGIN
    -- 1. Verify Caller Authentication
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Authentication required to request session extension.'
        );
    END IF;

    v_is_staff := public.is_staff_or_admin();

    -- 2. Locate and Lock the Target Booking (Row-level exclusive lock)
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = p_booking_id
    FOR UPDATE;

    IF v_booking.id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'BOOKING_NOT_FOUND',
            'message', 'Booking reference was not found in the system.'
        );
    END IF;

    -- 3. Verify Ownership: Must be the customer who booked OR authorized staff/admin
    IF v_booking.customer_id != v_caller_id AND NOT v_is_staff THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'You are not authorized to extend this reservation.'
        );
    END IF;

    -- 4. Verify Booking State (Must be confirmed or active in-progress)
    IF v_booking.status IN ('cancelled', 'no_show', 'completed', 'expired') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_BOOKING_STATE',
            'message', 'Cannot extend session in status: ' || v_booking.status
        );
    END IF;

    -- Session must not have ended in the past (allow 10 min operational grace for checked-in sessions)
    IF v_booking.end_time < (v_now - INTERVAL '10 minutes') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'SESSION_ALREADY_ENDED',
            'message', 'Scheduled session time has already concluded.'
        );
    END IF;

    -- 5. Validate Requested Duration
    IF p_extension_minutes NOT IN (30, 60) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_DURATION',
            'message', 'Extensions must be requested in 30 or 60 minute intervals.'
        );
    END IF;

    -- Calculate proposed new end time
    v_proposed_end_time := v_booking.end_time + (p_extension_minutes || ' minutes')::interval;

    -- 6. Verify Extension Pricing Configuration (ZERO FAKE PRICING)
    SELECT value INTO v_extension_rules
    FROM public.business_settings
    WHERE key = 'session_extension_rules';

    -- If no explicit extension rules are configured, check whether duration pricing is configured
    IF v_extension_rules IS NULL OR NOT (v_extension_rules ? 'is_active') OR (v_extension_rules->>'is_active')::boolean = false THEN
        -- Price is unconfirmed by business personnel; reject rather than fabricating
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'EXTENSION_NOT_CONFIGURED',
            'message', 'Session extension pricing is not currently configured by lounge management.',
            'booking_id', v_booking.id,
            'booking_code', v_booking.booking_code,
            'current_end_time', v_booking.end_time,
            'proposed_end_time', v_proposed_end_time
        );
    END IF;

    -- Extract configured extension price for duration
    IF p_extension_minutes = 30 THEN
        v_extension_price := (v_extension_rules->>'price_30_min')::numeric;
    ELSE
        v_extension_price := (v_extension_rules->>'price_60_min')::numeric;
    END IF;

    IF v_extension_price IS NULL OR v_extension_price < 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'EXTENSION_NOT_CONFIGURED',
            'message', 'Specific rate for ' || p_extension_minutes || ' minutes is not configured.'
        );
    END IF;

    -- 7. Resource Availability & GiST Overlap Check
    -- If physical station is assigned, ensure no subsequent booking overlaps
    IF v_booking.station_id IS NOT NULL THEN
        SELECT COUNT(*) INTO v_conflict_count
        FROM public.bookings
        WHERE station_id = v_booking.station_id
          AND id != v_booking.id
          AND status NOT IN ('cancelled', 'no_show', 'expired')
          AND (start_time, end_time) OVERLAPS (v_booking.end_time, v_proposed_end_time);

        IF v_conflict_count > 0 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'RESOURCE_CONFLICT',
                'message', 'Another reservation is scheduled immediately following this session.',
                'station_id', v_booking.station_id,
                'current_end_time', v_booking.end_time,
                'proposed_end_time', v_proposed_end_time
            );
        END IF;
    END IF;

    -- 8. Payment Boundary Check
    -- Because Razorpay is PARKED, customer extensions cannot be paid online yet.
    -- Staff override allows manual extension (e.g. counter paid or manager courtesy).
    IF NOT v_is_staff OR NOT p_is_staff_override THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'PAYMENT_REQUIRED',
            'message', 'Session extension is available and requires payment verification (Gateway Parked).',
            'booking_id', v_booking.id,
            'booking_code', v_booking.booking_code,
            'current_end_time', v_booking.end_time,
            'proposed_end_time', v_proposed_end_time,
            'extension_minutes', p_extension_minutes,
            'extension_price', v_extension_price
        );
    END IF;

    -- 9. Execute Extension (Authorized Staff Execution Only)
    UPDATE public.bookings
    SET end_time = v_proposed_end_time,
        duration_minutes = v_booking.duration_minutes + p_extension_minutes,
        notes = COALESCE(notes || ' | ', '') || '[EXTENDED: +' || p_extension_minutes || 'm by staff ' || v_caller_id || ' at ' || v_now || COALESCE(' Note: ' || p_notes, '') || ']',
        updated_at = v_now
    WHERE id = v_booking.id;

    -- Update active ticket expiration grace if ticket exists
    SELECT id INTO v_ticket_id
    FROM public.booking_tickets
    WHERE booking_id = v_booking.id
      AND status IN ('issued', 'redeemed')
    LIMIT 1;

    IF v_ticket_id IS NOT NULL THEN
        UPDATE public.booking_tickets
        SET expires_at = v_proposed_end_time + (v_grace_minutes || ' minutes')::interval,
            updated_at = v_now
        WHERE id = v_ticket_id;
    END IF;

    -- Record Audit Log
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        resource_type,
        resource_id,
        details,
        created_at
    )
    VALUES (
        v_caller_id,
        'extend_session',
        'bookings',
        v_booking.id::text,
        jsonb_build_object(
            'booking_code', v_booking.booking_code,
            'previous_end_time', v_booking.end_time,
            'new_end_time', v_proposed_end_time,
            'added_minutes', p_extension_minutes,
            'notes', p_notes
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'error_code', 'EXTENSION_ALLOWED',
        'message', 'Session successfully extended by ' || p_extension_minutes || ' minutes.',
        'booking_id', v_booking.id,
        'booking_code', v_booking.booking_code,
        'previous_end_time', v_booking.end_time,
        'new_end_time', v_proposed_end_time,
        'duration_minutes', v_booking.duration_minutes + p_extension_minutes
    );
END;
$$;

-- Revoke public execution; grant to authenticated users and service_role
REVOKE ALL ON FUNCTION public.extend_booking_session(UUID, INT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.extend_booking_session(UUID, INT, BOOLEAN, TEXT) TO authenticated, service_role;
