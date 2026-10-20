-- ==============================================================================
-- ESPL DIGITAL PLATFORM — MIGRATION 20261013000013
-- ==============================================================================
-- File: supabase/migrations/20261013000013_counter_pos_manual_booking.sql
-- Description: Walk-in POS, Authoritative Manual Booking, Counter Payments & Booking Cancellation
-- Target Engine: PostgreSQL 16 (Supabase)
-- Status: PREPARED LOCALLY (NOT YET APPLIED TO PRODUCTION)
--
-- Security & Operational Guarantees:
--   - Non-destructive schema evolution.
--   - Strict SECURITY DEFINER with fixed search_path = public, pg_temp.
--   - Enforces server-authoritative pricing (PS5: 30m ₹70, 1h ₹120; PS4: 30m ₹60, 1h ₹100; Pool: 30m ₹100, 1h ₹180; Addons: Controller ₹30, Wheel ₹50).
--   - Atomic concurrency row locks (FOR UPDATE) serialize reservation slot conflicts.
--   - Distinguishes physical counter payment recording (cash, counter_upi, card) from gateway webhooks.
--   - Cancellation invariants: Prohibits cancelling active checked-in or completed sessions; requires explicit cancellation reason.
--   - Immutable audit logging for all manual bookings, counter payments, and cancellations.
-- ==============================================================================

-- 1. SCHEMA ENHANCEMENTS (NON-DESTRUCTIVE)
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS created_by_staff_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS receipt_number TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS payment_notes TEXT;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_method TEXT;

-- 2. STORED PROCEDURE: AUTHORITATIVE MANUAL BOOKING & WALK-IN REGISTRATION
CREATE OR REPLACE FUNCTION public.create_manual_booking(
    p_category_id UUID,
    p_station_id UUID DEFAULT NULL,
    p_start_time TIMESTAMPTZ DEFAULT NULL,
    p_duration_minutes INT DEFAULT 60,
    p_guest_name TEXT DEFAULT 'Walk-in Guest',
    p_guest_phone TEXT DEFAULT 'COUNTER-WALKIN',
    p_guest_email TEXT DEFAULT NULL,
    p_extra_controllers INT DEFAULT 0,
    p_has_steering_wheel BOOLEAN DEFAULT FALSE,
    p_payment_method TEXT DEFAULT 'cash',
    p_payment_status TEXT DEFAULT 'unpaid',
    p_staff_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_category RECORD;
    v_station RECORD;
    v_start_time TIMESTAMPTZ;
    v_end_time TIMESTAMPTZ;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_base_rate NUMERIC(10, 2) := 0;
    v_addons_amount NUMERIC(10, 2) := 0;
    v_total_amount NUMERIC(10, 2) := 0;
    v_booking_id UUID;
    v_booking_code TEXT;
    v_random_code TEXT;
    v_receipt_number TEXT;
    v_payment_id UUID;
    v_conflict_count INT;
    v_controller_addon_id UUID;
    v_wheel_addon_id UUID;
BEGIN
    -- Step 1: Authorization Gate (Enforce staff / manager / admin / owner / service_role authority)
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
            'message', 'Only authorized ESPL staff, managers, or administrators can register manual bookings.'
        );
    END IF;

    -- Step 2: Validate Parameters
    IF p_duration_minutes NOT IN (30, 60) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_DURATION',
            'message', 'Duration must be either 30 or 60 minutes.'
        );
    END IF;

    IF p_extra_controllers < 0 OR p_extra_controllers > 4 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_ADDON_QUANTITY',
            'message', 'Extra controllers must be between 0 and 4.'
        );
    END IF;

    IF p_guest_name IS NULL OR TRIM(p_guest_name) = '' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'MISSING_GUEST_NAME',
            'message', 'Customer or guest name is required.'
        );
    END IF;

    v_start_time := COALESCE(p_start_time, v_now);
    v_end_time := v_start_time + (p_duration_minutes || ' minutes')::INTERVAL;

    -- Step 3: Validate Category
    SELECT * INTO v_category
    FROM public.station_categories
    WHERE id = p_category_id AND is_active = true;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_CATEGORY',
            'message', 'Selected station experience category is not active or does not exist.'
        );
    END IF;

    -- Steering wheel check: Only valid for PS5
    IF p_has_steering_wheel AND v_category.slug != 'ps5' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INCOMPATIBLE_ADDON',
            'message', 'Steering Wheel cockpit add-on is only compatible with PlayStation 5 stations.'
        );
    END IF;

    -- Step 4: Validate Specific Station (if requested)
    IF p_station_id IS NOT NULL THEN
        SELECT * INTO v_station
        FROM public.stations
        WHERE id = p_station_id AND is_active = true
        FOR UPDATE;

        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'INVALID_STATION',
                'message', 'Target physical station does not exist or is inactive.'
            );
        END IF;

        IF v_station.category_id != p_category_id THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'CATEGORY_MISMATCH',
                'message', 'Target station does not belong to the selected category.'
            );
        END IF;

        IF v_station.status IN ('maintenance', 'offline') THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'STATION_UNAVAILABLE',
                'message', 'Target station is currently in ' || v_station.status || ' status.'
            );
        END IF;

        -- Concurrency Check: Check for overlapping bookings on this bay
        SELECT COUNT(*) INTO v_conflict_count
        FROM public.bookings
        WHERE station_id = p_station_id
          AND status NOT IN ('cancelled', 'no_show', 'expired')
          AND (start_time, end_time) OVERLAPS (v_start_time, v_end_time);

        IF v_conflict_count > 0 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'SLOT_CONFLICT',
                'message', 'Station ' || v_station.station_code || ' has an existing reservation overlapping this window.'
            );
        END IF;
    END IF;

    -- Step 5: Server-Authoritative Price Calculation (Enforce Rule 5 from AGENTS.md)
    -- Look up pricing_tiers from DB, with verified fallback
    SELECT base_price INTO v_base_rate
    FROM public.pricing_tiers
    WHERE category_id = p_category_id
      AND duration_minutes = p_duration_minutes
    LIMIT 1;

    IF v_base_rate IS NULL OR v_base_rate <= 0 THEN
        IF v_category.slug = 'ps5' THEN
            v_base_rate := CASE WHEN p_duration_minutes = 30 THEN 70 ELSE 120 END;
        ELSIF v_category.slug = 'ps4' THEN
            v_base_rate := CASE WHEN p_duration_minutes = 30 THEN 60 ELSE 100 END;
        ELSIF v_category.slug = 'pool' THEN
            v_base_rate := CASE WHEN p_duration_minutes = 30 THEN 100 ELSE 180 END;
        ELSE
            v_base_rate := 120;
        END IF;
    END IF;

    -- Add-ons rates: Extra Controller = ₹30 each, Steering Wheel = ₹50
    IF p_extra_controllers > 0 THEN
        v_addons_amount := v_addons_amount + (p_extra_controllers * 30.00);
    END IF;
    IF p_has_steering_wheel THEN
        v_addons_amount := v_addons_amount + 50.00;
    END IF;

    v_total_amount := v_base_rate + v_addons_amount;

    -- Step 6: Generate Unique Booking Code
    v_random_code := UPPER(SUBSTRING(MD5(RANDOM()::TEXT || CLOCK_TIMESTAMP()::TEXT) FROM 1 FOR 5));
    v_booking_code := 'ESPL-POS-' || TO_CHAR(v_start_time, 'YYYYMMDD') || '-' || v_random_code;

    -- Step 7: Insert Booking Record
    INSERT INTO public.bookings (
        booking_code,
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
        payment_method,
        created_by_staff_id,
        notes,
        created_at,
        updated_at
    ) VALUES (
        v_booking_code,
        p_category_id,
        p_station_id,
        TRIM(p_guest_name),
        TRIM(p_guest_phone),
        CASE WHEN p_guest_email IS NOT NULL AND TRIM(p_guest_email) != '' THEN TRIM(p_guest_email) ELSE NULL END,
        v_start_time,
        v_end_time,
        p_duration_minutes,
        v_base_rate,
        v_addons_amount,
        0.00,
        0.00,
        v_total_amount,
        'confirmed',
        CASE WHEN p_payment_status = 'paid' THEN 'paid' ELSE 'unpaid' END,
        CASE WHEN p_payment_status = 'paid' THEN p_payment_method ELSE NULL END,
        v_caller_id,
        CASE 
            WHEN p_staff_notes IS NOT NULL AND TRIM(p_staff_notes) != ''
            THEN '[COUNTER MANUAL BOOKING] ' || TRIM(p_staff_notes)
            ELSE '[COUNTER MANUAL BOOKING]'
        END,
        v_now,
        v_now
    ) RETURNING id INTO v_booking_id;

    -- Step 8: Insert Addons into public.booking_addons (if any)
    IF p_extra_controllers > 0 THEN
        SELECT id INTO v_controller_addon_id FROM public.station_addons WHERE name ILIKE '%controller%' LIMIT 1;
        IF v_controller_addon_id IS NOT NULL THEN
            INSERT INTO public.booking_addons (booking_id, addon_id, quantity, unit_price, total_price)
            VALUES (v_booking_id, v_controller_addon_id, p_extra_controllers, 30.00, p_extra_controllers * 30.00);
        END IF;
    END IF;

    IF p_has_steering_wheel THEN
        SELECT id INTO v_wheel_addon_id FROM public.station_addons WHERE name ILIKE '%steering%' LIMIT 1;
        IF v_wheel_addon_id IS NOT NULL THEN
            INSERT INTO public.booking_addons (booking_id, addon_id, quantity, unit_price, total_price)
            VALUES (v_booking_id, v_wheel_addon_id, 1, 50.00, 50.00);
        END IF;
    END IF;

    -- Step 9: Payment Recording (If marked paid at counter)
    IF p_payment_status = 'paid' THEN
        v_receipt_number := 'RCP-' || TO_CHAR(v_now, 'YYMMDD') || '-' || UPPER(SUBSTRING(MD5(v_booking_id::TEXT || CLOCK_TIMESTAMP()::TEXT) FROM 1 FOR 4));

        INSERT INTO public.payments (
            booking_id,
            provider,
            amount,
            currency,
            status,
            recorded_by,
            receipt_number,
            payment_notes,
            created_at,
            updated_at
        ) VALUES (
            v_booking_id,
            CASE 
                WHEN p_payment_method IN ('cash', 'counter_upi', 'card') THEN p_payment_method 
                ELSE 'counter' 
            END,
            v_total_amount,
            'INR',
            'paid',
            v_caller_id,
            v_receipt_number,
            'Settled at counter via ' || UPPER(p_payment_method),
            v_now,
            v_now
        ) RETURNING id INTO v_payment_id;
    END IF;

    -- Step 10: Audit Log
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        resource_type,
        resource_id,
        details,
        created_at
    ) VALUES (
        v_caller_id,
        'create_manual_booking',
        'bookings',
        v_booking_id::TEXT,
        jsonb_build_object(
            'booking_code', v_booking_code,
            'category_slug', v_category.slug,
            'station_code', CASE WHEN v_station.id IS NOT NULL THEN v_station.station_code ELSE 'AUTO' END,
            'start_time', v_start_time,
            'duration_minutes', p_duration_minutes,
            'total_amount', v_total_amount,
            'payment_status', p_payment_status,
            'payment_method', p_payment_method,
            'receipt_number', v_receipt_number,
            'guest_name', p_guest_name
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'booking_id', v_booking_id,
        'booking_code', v_booking_code,
        'category_name', v_category.name,
        'category_slug', v_category.slug,
        'station_code', CASE WHEN v_station.id IS NOT NULL THEN v_station.station_code ELSE 'Unallocated' END,
        'station_name', CASE WHEN v_station.id IS NOT NULL THEN v_station.name ELSE NULL END,
        'start_time', v_start_time,
        'end_time', v_end_time,
        'duration_minutes', p_duration_minutes,
        'base_station_amount', v_base_rate,
        'addons_amount', v_addons_amount,
        'total_amount', v_total_amount,
        'payment_status', p_payment_status,
        'payment_method', p_payment_method,
        'receipt_number', v_receipt_number,
        'message', 'Manual booking ' || v_booking_code || ' registered successfully.'
    );
END;
$$;

-- 3. STORED PROCEDURE: AUTHORITATIVE COUNTER POS COMBO (GAMING + FOOD)
CREATE OR REPLACE FUNCTION public.record_counter_pos_transaction(
    p_guest_name TEXT,
    p_guest_phone TEXT,
    p_category_id UUID DEFAULT NULL,
    p_station_id UUID DEFAULT NULL,
    p_duration_minutes INT DEFAULT NULL,
    p_extra_controllers INT DEFAULT 0,
    p_has_steering_wheel BOOLEAN DEFAULT FALSE,
    p_food_items JSONB DEFAULT '[]'::jsonb,
    p_payment_method TEXT DEFAULT 'cash',
    p_payment_status TEXT DEFAULT 'paid',
    p_staff_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_booking_res JSONB;
    v_booking_id UUID := NULL;
    v_booking_code TEXT := NULL;
    v_station_amount NUMERIC(10, 2) := 0;
    v_addons_amount NUMERIC(10, 2) := 0;
    v_food_amount NUMERIC(10, 2) := 0;
    v_total_amount NUMERIC(10, 2) := 0;
    v_order_id UUID := NULL;
    v_order_code TEXT := NULL;
    v_receipt_number TEXT;
    v_payment_id UUID;
    v_food_item RECORD;
    v_menu_item RECORD;
    v_item_subtotal NUMERIC(10, 2);
    v_item_qty INT;
    v_food_array_len INT;
BEGIN
    -- Verify authority
    IF v_caller_id IS NOT NULL THEN
        SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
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
            'message', 'Staff authority required for POS billing.'
        );
    END IF;

    -- Validate payment method
    IF p_payment_method NOT IN ('cash', 'counter_upi', 'card', 'unpaid') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_PAYMENT_METHOD',
            'message', 'Payment method must be cash, counter_upi, or card.'
        );
    END IF;

    -- Step 1: Create Gaming Booking if category provided
    IF p_category_id IS NOT NULL THEN
        v_booking_res := public.create_manual_booking(
            p_category_id := p_category_id,
            p_station_id := p_station_id,
            p_start_time := v_now,
            p_duration_minutes := COALESCE(p_duration_minutes, 60),
            p_guest_name := p_guest_name,
            p_guest_phone := p_guest_phone,
            p_guest_email := NULL,
            p_extra_controllers := p_extra_controllers,
            p_has_steering_wheel := p_has_steering_wheel,
            p_payment_method := p_payment_method,
            p_payment_status := p_payment_status,
            p_staff_notes := p_staff_notes
        );

        IF NOT (v_booking_res->>'success')::BOOLEAN THEN
            RETURN v_booking_res; -- Return early with booking failure reason
        END IF;

        v_booking_id := (v_booking_res->>'booking_id')::UUID;
        v_booking_code := v_booking_res->>'booking_code';
        v_station_amount := (v_booking_res->>'base_station_amount')::NUMERIC;
        v_addons_amount := (v_booking_res->>'addons_amount')::NUMERIC;
    END IF;

    -- Step 2: Create Food Order if food_items provided
    v_food_array_len := jsonb_array_length(p_food_items);
    IF v_food_array_len > 0 THEN
        v_order_code := 'ORD-' || TO_CHAR(v_now, 'YYMMDD') || '-' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 4));

        -- Calculate food total with immutable database price snapshot
        FOR v_food_item IN SELECT * FROM jsonb_to_recordset(p_food_items) AS x(menu_item_id UUID, quantity INT, notes TEXT)
        LOOP
            v_item_qty := COALESCE(v_food_item.quantity, 1);
            IF v_item_qty <= 0 THEN
                RETURN jsonb_build_object(
                    'success', false,
                    'error_code', 'INVALID_QUANTITY',
                    'message', 'Food quantity must be greater than zero.'
                );
            END IF;

            SELECT * INTO v_menu_item
            FROM public.menu_items
            WHERE id = v_food_item.menu_item_id;

            IF NOT FOUND THEN
                RETURN jsonb_build_object(
                    'success', false,
                    'error_code', 'INVALID_MENU_ITEM',
                    'message', 'Menu item not found in catalog.'
                );
            END IF;

            v_item_subtotal := v_menu_item.price * v_item_qty;
            v_food_amount := v_food_amount + v_item_subtotal;
        END LOOP;

        -- Create parent order
        INSERT INTO public.orders (
            order_code,
            booking_id,
            station_id,
            status,
            total_amount,
            payment_status,
            payment_method,
            recorded_by,
            created_at,
            updated_at
        ) VALUES (
            v_order_code,
            v_booking_id,
            p_station_id,
            'received',
            v_food_amount,
            CASE WHEN p_payment_status = 'paid' THEN 'paid' ELSE 'unpaid' END,
            p_payment_method,
            v_caller_id,
            v_now,
            v_now
        ) RETURNING id INTO v_order_id;

        -- Create order items snapshots
        FOR v_food_item IN SELECT * FROM jsonb_to_recordset(p_food_items) AS x(menu_item_id UUID, quantity INT, notes TEXT)
        LOOP
            v_item_qty := COALESCE(v_food_item.quantity, 1);
            SELECT * INTO v_menu_item FROM public.menu_items WHERE id = v_food_item.menu_item_id;
            v_item_subtotal := v_menu_item.price * v_item_qty;

            INSERT INTO public.order_items (
                order_id,
                menu_item_id,
                item_name_snapshot,
                unit_price,
                quantity,
                total_price,
                item_notes
            ) VALUES (
                v_order_id,
                v_menu_item.id,
                v_menu_item.name,
                v_menu_item.price,
                v_item_qty,
                v_item_subtotal,
                v_food_item.notes
            );
        END LOOP;

        -- Update booking food_amount if associated
        IF v_booking_id IS NOT NULL THEN
            UPDATE public.bookings
            SET food_amount = v_food_amount,
                total_amount = total_amount + v_food_amount,
                updated_at = v_now
            WHERE id = v_booking_id;
        END IF;
    END IF;

    -- Grand Total Calculation
    v_total_amount := v_station_amount + v_addons_amount + v_food_amount;

    -- Step 3: Record Consolidated Counter Payment (if marked paid)
    v_receipt_number := 'POS-' || TO_CHAR(v_now, 'YYYYMMDD') || '-' || UPPER(SUBSTRING(MD5(COALESCE(v_booking_id::TEXT, v_order_id::TEXT) || v_now::TEXT) FROM 1 FOR 5));

    IF p_payment_status = 'paid' AND v_total_amount > 0 THEN
        INSERT INTO public.payments (
            booking_id,
            order_id,
            provider,
            amount,
            currency,
            status,
            recorded_by,
            receipt_number,
            payment_notes,
            created_at,
            updated_at
        ) VALUES (
            v_booking_id,
            v_order_id,
            p_payment_method,
            v_total_amount,
            'INR',
            'paid',
            v_caller_id,
            v_receipt_number,
            'Counter POS settlement (' || UPPER(p_payment_method) || ')',
            v_now,
            v_now
        ) RETURNING id INTO v_payment_id;
    END IF;

    -- Audit Log Entry
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        resource_type,
        resource_id,
        details,
        created_at
    ) VALUES (
        v_caller_id,
        'counter_pos_transaction',
        'pos',
        COALESCE(v_booking_id::TEXT, v_order_id::TEXT),
        jsonb_build_object(
            'receipt_number', v_receipt_number,
            'booking_code', v_booking_code,
            'order_code', v_order_code,
            'station_amount', v_station_amount,
            'addons_amount', v_addons_amount,
            'food_amount', v_food_amount,
            'total_amount', v_total_amount,
            'payment_method', p_payment_method,
            'payment_status', p_payment_status,
            'guest_name', p_guest_name
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'receipt_number', v_receipt_number,
        'booking_id', v_booking_id,
        'booking_code', v_booking_code,
        'order_id', v_order_id,
        'order_code', v_order_code,
        'station_amount', v_station_amount,
        'addons_amount', v_addons_amount,
        'food_amount', v_food_amount,
        'total_amount', v_total_amount,
        'payment_method', p_payment_method,
        'payment_status', p_payment_status,
        'guest_name', p_guest_name,
        'created_at', v_now
    );
END;
$$;

-- 4. STORED PROCEDURE: AUTHORITATIVE BOOKING CANCELLATION
CREATE OR REPLACE FUNCTION public.cancel_booking(
    p_booking_id UUID,
    p_cancellation_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_booking RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    -- Verify authority
    IF v_caller_id IS NOT NULL THEN
        SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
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
            'message', 'Only authorized staff or administrators can cancel bookings.'
        );
    END IF;

    -- Validate cancellation reason
    IF p_cancellation_reason IS NULL OR TRIM(p_cancellation_reason) = '' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'REASON_REQUIRED',
            'message', 'An explicit cancellation reason is required for administrative audit.'
        );
    END IF;

    -- Lock Booking Row for Update
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = p_booking_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'BOOKING_NOT_FOUND',
            'message', 'Target reservation does not exist.'
        );
    END IF;

    -- Invariant 1: Idempotent replay if already cancelled
    IF v_booking.status = 'cancelled' THEN
        RETURN jsonb_build_object(
            'success', true,
            'idempotent_replay', true,
            'booking_id', v_booking.id,
            'booking_code', v_booking.booking_code,
            'message', 'Booking ' || v_booking.booking_code || ' was already cancelled.'
        );
    END IF;

    -- Invariant 2: Cannot cancel completed bookings
    IF v_booking.status = 'completed' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'CANNOT_CANCEL_COMPLETED',
            'message', 'Cannot cancel booking ' || v_booking.booking_code || ' because it is already marked COMPLETED.'
        );
    END IF;

    -- Invariant 3: Cannot cancel active checked-in or in-progress sessions
    -- Active sessions MUST go through checkout_station_session to inspect hardware and free bay!
    IF v_booking.status IN ('checked_in', 'in_progress') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'ACTIVE_SESSION_OCCUPIED',
            'message', 'Cannot cancel an active checked-in session occupying a bay. Use Check-Out to release hardware.'
        );
    END IF;

    -- Step 3: Perform Cancellation Mutation
    UPDATE public.bookings
    SET status = 'cancelled',
        cancellation_reason = TRIM(p_cancellation_reason),
        cancelled_by = v_caller_id,
        cancelled_at = v_now,
        updated_at = v_now
    WHERE id = p_booking_id;

    -- Append to booking_status_history
    INSERT INTO public.booking_status_history (
        booking_id,
        previous_status,
        new_status,
        changed_by,
        notes,
        created_at
    ) VALUES (
        p_booking_id,
        v_booking.status,
        'cancelled',
        v_caller_id,
        TRIM(p_cancellation_reason),
        v_now
    );

    -- Record Audit Log
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        resource_type,
        resource_id,
        details,
        created_at
    ) VALUES (
        v_caller_id,
        'cancel_booking',
        'bookings',
        p_booking_id::TEXT,
        jsonb_build_object(
            'booking_code', v_booking.booking_code,
            'previous_status', v_booking.status,
            'cancellation_reason', TRIM(p_cancellation_reason),
            'station_id', v_booking.station_id,
            'total_amount', v_booking.total_amount
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'booking_id', v_booking.id,
        'booking_code', v_booking.booking_code,
        'cancellation_reason', TRIM(p_cancellation_reason),
        'message', 'Booking ' || v_booking.booking_code || ' has been cancelled successfully.'
    );
END;
$$;

-- 5. STORED PROCEDURE: ADMIN BOOKINGS LEDGER
CREATE OR REPLACE FUNCTION public.get_admin_bookings(
    p_status TEXT DEFAULT NULL,
    p_limit INT DEFAULT 50
)
RETURNS TABLE (
    id UUID,
    booking_code TEXT,
    guest_name TEXT,
    guest_phone TEXT,
    guest_email TEXT,
    category_id UUID,
    category_name TEXT,
    category_slug TEXT,
    station_id UUID,
    station_code TEXT,
    station_name TEXT,
    start_time TIMESTAMPTZ,
    end_time TIMESTAMPTZ,
    duration_minutes INT,
    base_station_amount NUMERIC(10, 2),
    addons_amount NUMERIC(10, 2),
    food_amount NUMERIC(10, 2),
    discount_amount NUMERIC(10, 2),
    total_amount NUMERIC(10, 2),
    status TEXT,
    payment_status TEXT,
    payment_method TEXT,
    check_in_time TIMESTAMPTZ,
    check_out_time TIMESTAMPTZ,
    cancellation_reason TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
STABLE AS $$
    SELECT 
        b.id,
        b.booking_code,
        b.guest_name,
        b.guest_phone,
        b.guest_email,
        b.category_id,
        cat.name AS category_name,
        cat.slug AS category_slug,
        b.station_id,
        s.station_code,
        s.name AS station_name,
        b.start_time,
        b.end_time,
        b.duration_minutes,
        b.base_station_amount,
        b.addons_amount,
        b.food_amount,
        b.discount_amount,
        b.total_amount,
        b.status,
        b.payment_status,
        b.payment_method,
        b.check_in_time,
        b.check_out_time,
        b.cancellation_reason,
        b.notes,
        b.created_at
    FROM public.bookings b
    LEFT JOIN public.station_categories cat ON cat.id = b.category_id
    LEFT JOIN public.stations s ON s.id = b.station_id
    WHERE (p_status IS NULL OR p_status = 'all' OR b.status = p_status)
    ORDER BY b.created_at DESC
    LIMIT p_limit;
$$;

-- 6. LEAST PRIVILEGE PERMISSION GRANTS
REVOKE ALL ON FUNCTION public.create_manual_booking FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_manual_booking FROM anon;
GRANT EXECUTE ON FUNCTION public.create_manual_booking TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_counter_pos_transaction FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_counter_pos_transaction FROM anon;
GRANT EXECUTE ON FUNCTION public.record_counter_pos_transaction TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cancel_booking FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_booking FROM anon;
GRANT EXECUTE ON FUNCTION public.cancel_booking TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_admin_bookings FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_admin_bookings FROM anon;
GRANT EXECUTE ON FUNCTION public.get_admin_bookings TO authenticated, service_role;
