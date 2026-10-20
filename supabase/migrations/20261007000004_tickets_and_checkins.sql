-- ==============================================================================
-- ESPL DIGITAL PLATFORM — PHASE 5 & 6 DATABASE MIGRATION
-- Migration: 20261007000004_tickets_and_checkins.sql
-- Description: Digital Tickets, Check-ins, Payment Audits, Availability Engine & 10-Minute Hold
-- Engine: PostgreSQL 16 (Supabase)
-- ==============================================================================

-- 1. ENHANCE BOOKINGS LIFECYCLE & CATEGORY-LEVEL RESERVATIONS
-- Customers reserve by station category (PS5, PS4, Pool); physical hardware
-- station bay is assigned dynamically at check-in or pre-allocated.

DO $$ 
BEGIN
    -- Add category_id if not present
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'category_id'
    ) THEN
        ALTER TABLE public.bookings 
        ADD COLUMN category_id UUID REFERENCES public.station_categories(id) ON DELETE RESTRICT;
    END IF;

    -- Add hold_expires_at for 10-minute slot reservation holds
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'hold_expires_at'
    ) THEN
        ALTER TABLE public.bookings 
        ADD COLUMN hold_expires_at TIMESTAMPTZ;
    END IF;

    -- Make station_id nullable so category reservations can be fulfilled at check-in
    ALTER TABLE public.bookings ALTER COLUMN station_id DROP NOT NULL;

    -- Update booking status check constraint to support the 9-state machine
    ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
    ALTER TABLE public.bookings ADD CONSTRAINT bookings_status_check
        CHECK (status IN (
            'pending',
            'payment_pending',
            'confirmed',
            'checked_in',
            'in_progress',
            'completed',
            'cancelled',
            'no_show',
            'expired'
        ));

    -- Update GiST exclusion constraint to exclude expired bookings
    ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS no_overlapping_active_bookings;
    ALTER TABLE public.bookings ADD CONSTRAINT no_overlapping_active_bookings
        EXCLUDE USING gist (
            station_id WITH =,
            tstzrange(start_time, end_time) WITH &&
        ) WHERE (status NOT IN ('cancelled', 'no_show', 'expired'));
END $$;

CREATE INDEX IF NOT EXISTS idx_bookings_category ON public.bookings(category_id);
CREATE INDEX IF NOT EXISTS idx_bookings_hold ON public.bookings(hold_expires_at) WHERE (status = 'pending');

-- ==============================================================================
-- 2. DIGITAL TICKETS (CRYPTOGRAPHIC HASHED QR TOKEN ARCHITECTURE)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.booking_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
    ticket_reference TEXT UNIQUE NOT NULL, -- Human-readable: e.g. 'ESPL-TCK-7842-PS5'
    token_hash TEXT UNIQUE NOT NULL,       -- SHA-256 hash of high-entropy CSPRNG token (NEVER plaintext)
    status TEXT NOT NULL DEFAULT 'issued'
        CHECK (status IN ('issued', 'redeemed', 'expired', 'cancelled', 'revoked')),
    issued_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    expires_at TIMESTAMPTZ NOT NULL,       -- Slot end_time + configurable grace window
    redeemed_at TIMESTAMPTZ,
    redeemed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    assigned_resource_id UUID REFERENCES public.stations(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_booking_tickets_booking ON public.booking_tickets(booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_tickets_token_hash ON public.booking_tickets(token_hash);
CREATE INDEX IF NOT EXISTS idx_booking_tickets_status ON public.booking_tickets(status);
CREATE INDEX IF NOT EXISTS idx_booking_tickets_ref ON public.booking_tickets(ticket_reference);

-- ==============================================================================
-- 3. CHECK-INS (PHYSICAL LOUNGE STATION ASSIGNMENT AUDIT)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.check_ins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
    ticket_id UUID NOT NULL REFERENCES public.booking_tickets(id) ON DELETE RESTRICT,
    station_id UUID NOT NULL REFERENCES public.stations(id) ON DELETE RESTRICT,
    checked_in_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    checked_in_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'completed', 'overtime', 'cancelled')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_checkin_ticket UNIQUE (ticket_id) -- A ticket can be checked in only once
);

CREATE INDEX IF NOT EXISTS idx_check_ins_booking ON public.check_ins(booking_id);
CREATE INDEX IF NOT EXISTS idx_check_ins_station ON public.check_ins(station_id);
CREATE INDEX IF NOT EXISTS idx_check_ins_staff ON public.check_ins(checked_in_by);

-- ==============================================================================
-- 4. PAYMENT AUDIT ENHANCEMENTS & WEBHOOK IDEMPOTENCY
-- ==============================================================================
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'provider_signature'
    ) THEN
        ALTER TABLE public.payments ADD COLUMN provider_signature TEXT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'idempotency_key'
    ) THEN
        ALTER TABLE public.payments ADD COLUMN idempotency_key TEXT UNIQUE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'refund_id'
    ) THEN
        ALTER TABLE public.payments ADD COLUMN refund_id TEXT;
        ALTER TABLE public.payments ADD COLUMN refund_amount NUMERIC(10, 2) DEFAULT 0 CHECK (refund_amount >= 0);
        ALTER TABLE public.payments ADD COLUMN refund_reason TEXT;
        ALTER TABLE public.payments ADD COLUMN refunded_at TIMESTAMPTZ;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'metadata'
    ) THEN
        ALTER TABLE public.payments ADD COLUMN metadata JSONB DEFAULT '{}'::jsonb;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.payment_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID REFERENCES public.payments(id) ON DELETE CASCADE,
    provider TEXT NOT NULL DEFAULT 'razorpay',
    event_type TEXT NOT NULL,
    provider_event_id TEXT UNIQUE,
    payload JSONB NOT NULL,
    is_processed BOOLEAN NOT NULL DEFAULT false,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_payment_events_payment ON public.payment_events(payment_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_event_id ON public.payment_events(provider_event_id);

-- ==============================================================================
-- 5. AVAILABILITY ENGINE: CATEGORY-LEVEL CAPACITY VERIFICATION
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.get_category_slot_availability(
    p_category_slug TEXT,
    p_start_time TIMESTAMPTZ,
    p_end_time TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
STABLE AS $$
DECLARE
    v_category_id UUID;
    v_total_stations INT;
    v_active_bookings INT;
    v_available_slots INT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    SELECT id INTO v_category_id
    FROM public.station_categories
    WHERE slug = p_category_slug AND is_active = true;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'category_slug', p_category_slug,
            'is_configured', false,
            'total_stations', 0,
            'available_slots', 0,
            'is_available', false,
            'message', 'Station category not found or inactive.'
        );
    END IF;

    -- Count active physical stations registered for this category
    SELECT COUNT(*) INTO v_total_stations
    FROM public.stations
    WHERE category_id = v_category_id AND is_active = true;

    IF v_total_stations = 0 THEN
        RETURN jsonb_build_object(
            'category_slug', p_category_slug,
            'is_configured', false,
            'total_stations', 0,
            'available_slots', 0,
            'is_available', false,
            'message', 'Physical station inventory is being configured by lounge management.'
        );
    END IF;

    -- Count active overlapping bookings
    -- Active includes: confirmed, checked_in, in_progress, AND pending with unexpired 10-minute hold
    SELECT COUNT(*) INTO v_active_bookings
    FROM public.bookings
    WHERE category_id = v_category_id
      AND (
          status IN ('confirmed', 'checked_in', 'in_progress')
          OR (status IN ('pending', 'payment_pending') AND (hold_expires_at IS NULL OR hold_expires_at > v_now))
      )
      AND (start_time, end_time) OVERLAPS (p_start_time, p_end_time);

    v_available_slots := GREATEST(0, v_total_stations - v_active_bookings);

    RETURN jsonb_build_object(
        'category_slug', p_category_slug,
        'is_configured', true,
        'total_stations', v_total_stations,
        'active_bookings', v_active_bookings,
        'available_slots', v_available_slots,
        'is_available', (v_available_slots > 0)
    );
END;
$$;

-- ==============================================================================
-- 6. ATOMIC PENDING BOOKING CREATION WITH AUTHORITATIVE PRICING & 10-MIN HOLD
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.create_pending_booking(
    p_category_slug TEXT,
    p_duration_minutes INT,
    p_start_time TIMESTAMPTZ,
    p_guest_name TEXT,
    p_guest_phone TEXT,
    p_guest_email TEXT DEFAULT NULL,
    p_extra_controllers INT DEFAULT 0,
    p_has_steering_wheel BOOLEAN DEFAULT false,
    p_food_item_ids UUID[] DEFAULT ARRAY[]::UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_category RECORD;
    v_end_time TIMESTAMPTZ;
    v_base_price NUMERIC(10, 2);
    v_ctrl_price NUMERIC(10, 2);
    v_wheel_price NUMERIC(10, 2);
    v_addons_amount NUMERIC(10, 2) := 0;
    v_food_amount NUMERIC(10, 2) := 0;
    v_total_amount NUMERIC(10, 2) := 0;
    v_total_stations INT;
    v_active_bookings INT;
    v_booking_id UUID;
    v_booking_code TEXT;
    v_hold_expires_at TIMESTAMPTZ;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_ctrl_addon_id UUID;
    v_wheel_addon_id UUID;
BEGIN
    -- 1. Input Validation
    IF p_guest_name IS NULL OR TRIM(p_guest_name) = '' THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_NAME', 'message', 'Player name is required.');
    END IF;

    IF p_guest_phone IS NULL OR TRIM(p_guest_phone) = '' THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_PHONE', 'message', 'Phone number is required.');
    END IF;

    IF p_duration_minutes NOT IN (30, 60) THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_DURATION', 'message', 'Duration must be 30 or 60 minutes.');
    END IF;

    -- 2. Verify & Lock Station Category Row to Serialize Concurrent Capacity Allocation
    -- Using FOR UPDATE serializes concurrent booking transactions on the same category,
    -- eliminating race conditions where concurrent calls bypass the capacity check.
    SELECT id, slug, name INTO v_category
    FROM public.station_categories
    WHERE slug = p_category_slug AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_CATEGORY', 'message', 'Selected experience is invalid.');
    END IF;

    v_end_time := p_start_time + (p_duration_minutes || ' minutes')::INTERVAL;
    IF v_end_time <= p_start_time THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_TIME', 'message', 'End time must be after start time.');
    END IF;

    -- 3. Verify Steering Wheel Compatibility
    IF p_has_steering_wheel AND p_category_slug != 'ps5' THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INCOMPATIBLE_ADDON', 'message', 'Steering Wheel Rig is available exclusively on PlayStation 5.');
    END IF;

    -- 4. Authoritative Base Pricing from Database
    SELECT base_price INTO v_base_price
    FROM public.pricing_tiers
    WHERE category_id = v_category.id AND duration_minutes = p_duration_minutes AND is_active = true
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'PRICING_NOT_FOUND', 'message', 'Pricing tier not configured in database.');
    END IF;

    -- 5. Authoritative Addon Pricing from Database (No Hardcoded Fallbacks)
    IF p_extra_controllers > 0 THEN
        SELECT id, price INTO v_ctrl_addon_id, v_ctrl_price
        FROM public.station_addons
        WHERE name ILIKE '%Controller%' AND is_active = true
        LIMIT 1;

        IF v_ctrl_addon_id IS NULL THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'ADDON_NOT_CONFIGURED',
                'message', 'Extra controller addon is not configured in station_addons table.'
            );
        END IF;
    END IF;

    IF p_has_steering_wheel THEN
        SELECT id, price INTO v_wheel_addon_id, v_wheel_price
        FROM public.station_addons
        WHERE name ILIKE '%Steering Wheel%' AND is_active = true
        LIMIT 1;

        IF v_wheel_addon_id IS NULL THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'ADDON_NOT_CONFIGURED',
                'message', 'Steering wheel addon is not configured in station_addons table.'
            );
        END IF;
    END IF;

    v_addons_amount := (GREATEST(0, p_extra_controllers) * COALESCE(v_ctrl_price, 0.00)) + 
                       (CASE WHEN p_has_steering_wheel THEN COALESCE(v_wheel_price, 0.00) ELSE 0.00 END);

    -- 6. Authoritative Food Pricing from Database
    IF array_length(p_food_item_ids, 1) > 0 THEN
        IF (SELECT COUNT(*) FROM public.menu_items WHERE id = ANY(p_food_item_ids) AND is_available = true) != array_length(p_food_item_ids, 1) THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'FOOD_NOT_AVAILABLE',
                'message', 'One or more selected food items are unavailable or not found.'
            );
        END IF;

        SELECT COALESCE(SUM(price), 0.00) INTO v_food_amount
        FROM public.menu_items
        WHERE id = ANY(p_food_item_ids) AND is_available = true;
    END IF;

    v_total_amount := v_base_price + v_addons_amount + v_food_amount;

    -- 7. ATOMIC CAPACITY & AVAILABILITY CHECK (Serialized by Category Row Lock)
    SELECT COUNT(*) INTO v_total_stations
    FROM public.stations
    WHERE category_id = v_category.id AND is_active = true;

    IF v_total_stations = 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'NO_STATIONS_CONFIGURED',
            'message', 'Physical station inventory is being configured by lounge management. Online reservations will open once stations are registered.'
        );
    END IF;

    -- Count active overlapping bookings (includes active sessions and non-expired holds)
    SELECT COUNT(*) INTO v_active_bookings
    FROM public.bookings
    WHERE category_id = v_category.id
      AND (
          status IN ('confirmed', 'checked_in', 'in_progress')
          OR (status IN ('pending', 'payment_pending') AND (hold_expires_at IS NULL OR hold_expires_at > v_now))
      )
      AND (start_time, end_time) OVERLAPS (p_start_time, v_end_time);

    IF v_active_bookings >= v_total_stations THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'SLOT_UNAVAILABLE',
            'message', 'The selected time slot is fully booked for ' || v_category.name || '. Please select another slot.'
        );
    END IF;

    -- 8. Generate Unique Booking Code & 10-Minute Hold
    v_booking_code := 'ESPL-BKG-' || TO_CHAR(v_now, 'YYMMDD') || '-' || LPAD(FLOOR(RANDOM() * 9000 + 1000)::TEXT, 4, '0');
    v_hold_expires_at := v_now + INTERVAL '10 minutes';

    -- 9. Insert Booking Record
    INSERT INTO public.bookings (
        booking_code,
        customer_id,
        category_id,
        station_id,
        guest_name,
        guest_phone,
        guest_email,
        start_time,
        end_time,
        duration_minutes,
        base_station_amount,
        addons_amount,
        food_amount,
        discount_amount,
        total_amount,
        status,
        payment_status,
        hold_expires_at,
        created_at,
        updated_at
    ) VALUES (
        v_booking_code,
        auth.uid(),
        v_category.id,
        NULL, -- Dynamically assigned at check-in
        TRIM(p_guest_name),
        TRIM(p_guest_phone),
        TRIM(p_guest_email),
        p_start_time,
        v_end_time,
        p_duration_minutes,
        v_base_price,
        v_addons_amount,
        v_food_amount,
        0.00,
        v_total_amount,
        'pending',
        'unpaid',
        v_hold_expires_at,
        v_now,
        v_now
    ) RETURNING id INTO v_booking_id;

    -- 10. Record Addons if selected
    IF p_extra_controllers > 0 AND v_ctrl_addon_id IS NOT NULL THEN
        INSERT INTO public.booking_addons (booking_id, addon_id, quantity, unit_price, total_price)
        VALUES (v_booking_id, v_ctrl_addon_id, p_extra_controllers, v_ctrl_price, (p_extra_controllers * v_ctrl_price));
    END IF;

    IF p_has_steering_wheel AND v_wheel_addon_id IS NOT NULL THEN
        INSERT INTO public.booking_addons (booking_id, addon_id, quantity, unit_price, total_price)
        VALUES (v_booking_id, v_wheel_addon_id, 1, v_wheel_price, v_wheel_price);
    END IF;

    -- 11. Append Audit Log
    INSERT INTO public.audit_logs (actor_id, action, resource_type, resource_id, details)
    VALUES (
        auth.uid(),
        'booking_created_pending_hold',
        'bookings',
        v_booking_id::TEXT,
        jsonb_build_object(
            'booking_code', v_booking_code,
            'category_slug', p_category_slug,
            'total_amount', v_total_amount,
            'hold_expires_at', v_hold_expires_at
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'booking_id', v_booking_id,
        'booking_code', v_booking_code,
        'total_amount', v_total_amount,
        'base_station_amount', v_base_price,
        'addons_amount', v_addons_amount,
        'food_amount', v_food_amount,
        'category_name', v_category.name,
        'category_slug', v_category.slug,
        'duration_minutes', p_duration_minutes,
        'start_time', p_start_time,
        'end_time', v_end_time,
        'hold_expires_at', v_hold_expires_at,
        'guest_name', p_guest_name,
        'guest_phone', p_guest_phone
    );
END;
$$;

-- ==============================================================================
-- 7. BOOKING DETAILS QUERY & STATUS VERIFICATION (GUEST & AUTH SAFE)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.get_booking_by_code(
    p_booking_code TEXT,
    p_guest_phone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
STABLE AS $$
DECLARE
    v_booking RECORD;
    v_category_name TEXT;
    v_category_slug TEXT;
    v_is_expired BOOLEAN;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    SELECT b.*, c.name as category_name, c.slug as category_slug
    INTO v_booking
    FROM public.bookings b
    LEFT JOIN public.station_categories c ON c.id = b.category_id
    WHERE b.booking_code = p_booking_code;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'NOT_FOUND', 'message', 'Booking reference not found.');
    END IF;

    -- Strict Ownership & Authorization Verification:
    -- Allowed ONLY IF:
    -- 1. Staff or admin (auth.uid() has staff/manager/admin profile)
    -- 2. Authenticated booking owner (v_booking.customer_id = auth.uid())
    -- 3. Valid guest booking code + verified guest phone (normalized last 10 digits match)
    IF public.is_staff_or_admin() THEN
        -- Staff/admin inspection allowed
        NULL;
    ELSIF auth.uid() IS NOT NULL AND v_booking.customer_id IS NOT NULL AND v_booking.customer_id = auth.uid() THEN
        -- Authenticated owner allowed
        NULL;
    ELSIF p_guest_phone IS NOT NULL AND TRIM(p_guest_phone) != '' 
          AND v_booking.guest_phone IS NOT NULL
          AND RIGHT(REGEXP_REPLACE(v_booking.guest_phone, '\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE(p_guest_phone, '\D', '', 'g'), 10) THEN
        -- Guest with verified phone number allowed
        NULL;
    ELSE
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Unauthorized access to booking record. Please provide your verified phone number or log in to your account.'
        );
    END IF;

    v_is_expired := (v_booking.status = 'pending' AND v_booking.hold_expires_at IS NOT NULL AND v_booking.hold_expires_at < v_now);

    RETURN jsonb_build_object(
        'success', true,
        'booking_id', v_booking.id,
        'booking_code', v_booking.booking_code,
        'status', CASE WHEN v_is_expired THEN 'expired' ELSE v_booking.status END,
        'payment_status', v_booking.payment_status,
        'category_name', v_booking.category_name,
        'category_slug', v_booking.category_slug,
        'start_time', v_booking.start_time,
        'end_time', v_booking.end_time,
        'duration_minutes', v_booking.duration_minutes,
        'base_station_amount', v_booking.base_station_amount,
        'addons_amount', v_booking.addons_amount,
        'food_amount', v_booking.food_amount,
        'total_amount', v_booking.total_amount,
        'guest_name', v_booking.guest_name,
        'guest_phone', v_booking.guest_phone,
        'hold_expires_at', v_booking.hold_expires_at,
        'is_hold_expired', v_is_expired,
        'created_at', v_booking.created_at
    );
END;
$$;

-- ==============================================================================
-- 8. CANCEL PENDING BOOKING (AUTHORIZATION & GUEST VERIFIED)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.cancel_pending_booking(
    p_booking_code TEXT,
    p_guest_phone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_booking RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE booking_code = p_booking_code;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'NOT_FOUND', 'message', 'Booking not found.');
    END IF;

    -- Strict Ownership & Authorization Verification:
    -- Allowed ONLY IF:
    -- 1. Staff or admin
    -- 2. Authenticated booking owner
    -- 3. Valid guest booking code + verified guest phone
    IF public.is_staff_or_admin() THEN
        NULL;
    ELSIF auth.uid() IS NOT NULL AND v_booking.customer_id IS NOT NULL AND v_booking.customer_id = auth.uid() THEN
        NULL;
    ELSIF p_guest_phone IS NOT NULL AND TRIM(p_guest_phone) != '' 
          AND v_booking.guest_phone IS NOT NULL
          AND RIGHT(REGEXP_REPLACE(v_booking.guest_phone, '\D', '', 'g'), 10) = RIGHT(REGEXP_REPLACE(p_guest_phone, '\D', '', 'g'), 10) THEN
        NULL;
    ELSE
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Unauthorized cancellation request. You must be the booking owner, staff, or provide the verified phone number.'
        );
    END IF;

    IF v_booking.status != 'pending' OR v_booking.payment_status != 'unpaid' THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'NOT_CANCELLABLE', 'message', 'Only unpaid pending bookings can be cancelled.');
    END IF;

    UPDATE public.bookings
    SET status = 'cancelled',
        updated_at = v_now
    WHERE id = v_booking.id;

    INSERT INTO public.audit_logs (actor_id, action, resource_type, resource_id, details)
    VALUES (
        auth.uid(),
        'booking_cancelled_by_customer',
        'bookings',
        v_booking.id::TEXT,
        jsonb_build_object('booking_code', p_booking_code)
    );

    RETURN jsonb_build_object('success', true, 'message', 'Booking has been successfully cancelled.');
END;
$$;

-- ==============================================================================
-- 9. ATOMIC STORED PROCEDURE: ONE-TIME QR REDEMPTION & CONCURRENT SCAN DEFENSE
-- ==============================================================================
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

    -- 2. Station Check
    SELECT * INTO v_station 
    FROM public.stations 
    WHERE id = p_station_id AND is_active = true;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_STATION',
            'message', 'Target gaming station does not exist or is inactive.'
        );
    END IF;

    -- 3. Atomic Conditional Update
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

    -- 5. Record Check-in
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

    -- 6. Update Booking & Station
    UPDATE public.bookings
    SET status = 'checked_in',
        station_id = p_station_id,
        check_in_time = v_now,
        updated_at = v_now
    WHERE id = v_booking.id;

    UPDATE public.stations
    SET status = 'occupied',
        updated_at = v_now
    WHERE id = p_station_id;

    -- 7. Audit Log
    INSERT INTO public.audit_logs (actor_id, action, resource_type, resource_id, details)
    VALUES (
        v_staff_id,
        'ticket_redeemed_and_checked_in',
        'booking_tickets',
        v_ticket.id::TEXT,
        jsonb_build_object(
            'booking_id', v_booking.id,
            'booking_code', v_booking.booking_code,
            'ticket_reference', v_ticket.ticket_reference,
            'station_id', p_station_id,
            'station_code', v_station.station_code,
            'check_in_id', v_checkin_id,
            'redeemed_at', v_now
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'message', 'Ticket verified and customer checked in successfully.',
        'ticket_reference', v_ticket.ticket_reference,
        'booking_code', v_booking.booking_code,
        'guest_name', v_booking.guest_name,
        'station_code', v_station.station_code,
        'station_name', v_station.name,
        'check_in_id', v_checkin_id,
        'start_time', v_booking.start_time,
        'end_time', v_booking.end_time,
        'duration_minutes', v_booking.duration_minutes
    );
END;
$$;

-- ==============================================================================
-- 10. ROW LEVEL SECURITY POLICIES FOR NEW TABLES
-- ==============================================================================
ALTER TABLE public.booking_tickets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Customers view tickets for own bookings, staff view all" 
ON public.booking_tickets FOR SELECT
USING (
    public.is_staff_or_admin()
    OR EXISTS (
        SELECT 1 FROM public.bookings b 
        WHERE b.id = booking_id AND b.customer_id = auth.uid()
    )
);

CREATE POLICY "Only staff or service role can update tickets" 
ON public.booking_tickets FOR UPDATE
USING (public.is_staff_or_admin());

ALTER TABLE public.check_ins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Customers view own check-ins, staff view all" 
ON public.check_ins FOR SELECT
USING (
    public.is_staff_or_admin()
    OR EXISTS (
        SELECT 1 FROM public.bookings b 
        WHERE b.id = booking_id AND b.customer_id = auth.uid()
    )
);

CREATE POLICY "Staff can create check-ins" 
ON public.check_ins FOR INSERT
WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "Staff can update check-ins" 
ON public.check_ins FOR UPDATE
USING (public.is_staff_or_admin());

ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Only staff and admins can view payment events" 
ON public.payment_events FOR SELECT
USING (public.is_staff_or_admin());

-- 11. CONFIGURE CHECK-IN BUSINESS RULES IN SETTINGS (PENDING CLIENT CONFIRMATION)
INSERT INTO public.business_settings (key, value, description)
VALUES (
    'checkin_rules',
    jsonb_build_object(
        'status', '[TO BE CONFIRMED BY CLIENT]',
        'early_checkin_window_minutes', 15,
        'early_checkin_note', 'Configurable preview default (15 min); pending ESPL client confirmation',
        'late_checkin_grace_minutes', 20,
        'late_checkin_note', 'Configurable preview default (20 min); pending ESPL client confirmation',
        'buffer_turnover_minutes', 10,
        'buffer_turnover_note', 'Configurable turnover buffer for station sanitization (10 min); pending ESPL client confirmation',
        'qr_expiration_grace_minutes', 30,
        'qr_expiration_note', 'Configurable grace period past session end for digital QR pass validity (30 min); pending ESPL client confirmation',
        'allow_station_swap_at_checkin', true
    ),
    'Configurable check-in operational parameters [TO BE CONFIRMED BY CLIENT]'
)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
