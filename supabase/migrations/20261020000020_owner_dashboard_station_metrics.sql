-- ==============================================================================
-- ESPL DIGITAL PLATFORM — MIGRATION 20261020000020
-- Description: Restore the owner dashboard RPC contract and secure live sessions
-- Target Engine: PostgreSQL 16 (Supabase)
-- Non-destructive: replaces existing functions; does not alter business records.
-- Apply after migrations 1–15; Migration 15 defines the analytics RPC.
-- ==============================================================================

CREATE INDEX IF NOT EXISTS idx_payments_paid_created_at
    ON public.payments (created_at)
    WHERE status = 'paid';

CREATE INDEX IF NOT EXISTS idx_bookings_created_at
    ON public.bookings (created_at);

CREATE INDEX IF NOT EXISTS idx_check_ins_active_station_booking
    ON public.check_ins (station_id, booking_id)
    WHERE status IN ('active', 'overtime');

CREATE OR REPLACE FUNCTION public.get_owner_dashboard_metrics(
    p_business_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_is_service_role BOOLEAN := COALESCE(auth.role(), '') = 'service_role';
    v_now TIMESTAMPTZ := now();
    v_date DATE;
    v_day_start TIMESTAMPTZ;
    v_day_end TIMESTAMPTZ;
    v_total_sales NUMERIC(10, 2) := 0;
    v_gaming_sales NUMERIC(10, 2) := 0;
    v_food_sales NUMERIC(10, 2) := 0;
    v_tx_count INT := 0;
    v_total_bookings INT := 0;
    v_confirmed_bookings INT := 0;
    v_checked_in_bookings INT := 0;
    v_completed_bookings INT := 0;
    v_cancelled_bookings INT := 0;
    v_total_bays INT := 0;
    v_available_bays INT := 0;
    v_occupied_bays INT := 0;
    v_maintenance_bays INT := 0;
    v_occupancy_rate NUMERIC(5, 2) := 0.00;
    v_unpaid_amount NUMERIC(10, 2) := 0;
    v_unpaid_orders_count INT := 0;
    v_closing RECORD;
    v_recent_bookings JSONB := '[]'::jsonb;
    v_recent_orders JSONB := '[]'::jsonb;
BEGIN
    IF NOT v_is_service_role THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'Authentication required to view owner dashboard metrics.'
                USING ERRCODE = '42501';
        END IF;

        SELECT role
        INTO v_caller_role
        FROM public.profiles
        WHERE id = v_caller_id;

        IF NOT FOUND OR v_caller_role IS NULL OR v_caller_role NOT IN ('admin', 'owner') THEN
            RAISE EXCEPTION 'Only administrators and owners can view owner dashboard metrics.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_date := COALESCE(p_business_date, (v_now AT TIME ZONE 'Asia/Kolkata')::DATE);
    v_day_start := v_date::TIMESTAMP AT TIME ZONE 'Asia/Kolkata';
    v_day_end := (v_date + 1)::TIMESTAMP AT TIME ZONE 'Asia/Kolkata';

    SELECT
        COALESCE(SUM(GREATEST(amount - LEAST(COALESCE(refund_amount, 0), amount), 0)), 0),
        COUNT(*) FILTER (
            WHERE GREATEST(amount - LEAST(COALESCE(refund_amount, 0), amount), 0) > 0
        )
    INTO v_total_sales, v_tx_count
    FROM public.payments
    WHERE created_at >= v_day_start
      AND created_at < v_day_end
      AND status = 'paid';

    WITH paid_payments AS (
        SELECT
            p.booking_id,
            p.order_id,
            GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0) AS net_amount
        FROM public.payments p
        WHERE p.created_at >= v_day_start
          AND p.created_at < v_day_end
          AND p.status = 'paid'
    ),
    payment_components AS (
        SELECT
            pp.net_amount,
            (o.id IS NOT NULL OR COALESCE(b.food_amount, 0) > 0) AS has_food,
            CASE
                WHEN b.id IS NOT NULL AND COALESCE(b.food_amount, 0) > 0 THEN
                    CASE
                        WHEN b.total_amount > 0 THEN
                            ROUND(pp.net_amount * GREATEST(b.total_amount - b.food_amount, 0) / b.total_amount, 2)
                        ELSE 0
                    END
                WHEN b.id IS NOT NULL AND o.id IS NOT NULL
                     AND b.total_amount + o.total_amount > 0 THEN
                    ROUND(pp.net_amount * b.total_amount / (b.total_amount + o.total_amount), 2)
                WHEN b.id IS NOT NULL THEN pp.net_amount
                ELSE 0
            END AS gaming_amount
        FROM paid_payments pp
        LEFT JOIN public.bookings b ON b.id = pp.booking_id
        LEFT JOIN public.orders o ON o.id = pp.order_id
    )
    SELECT
        COALESCE(SUM(gaming_amount), 0),
        COALESCE(SUM(CASE WHEN has_food THEN net_amount - gaming_amount ELSE 0 END), 0)
    INTO v_gaming_sales, v_food_sales
    FROM payment_components;

    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE status = 'confirmed'),
        COUNT(*) FILTER (WHERE status IN ('checked_in', 'in_progress')),
        COUNT(*) FILTER (WHERE status = 'completed'),
        COUNT(*) FILTER (WHERE status = 'cancelled')
    INTO
        v_total_bookings,
        v_confirmed_bookings,
        v_checked_in_bookings,
        v_completed_bookings,
        v_cancelled_bookings
    FROM public.bookings
    WHERE created_at >= v_day_start
      AND created_at < v_day_end;

    WITH active_station_ids AS (
        SELECT DISTINCT ci.station_id
        FROM public.check_ins ci
        JOIN public.bookings b ON b.id = ci.booking_id
        WHERE ci.status IN ('active', 'overtime')
          AND b.status = 'checked_in'
    )
    SELECT
        COUNT(*),
        COUNT(*) FILTER (
            WHERE s.status = 'available'
              AND s.is_active = true
              AND active_station_ids.station_id IS NULL
        ),
        COUNT(*) FILTER (
            WHERE active_station_ids.station_id IS NOT NULL
        ),
        COUNT(*) FILTER (
            WHERE active_station_ids.station_id IS NULL
              AND (s.status IN ('maintenance', 'offline') OR s.is_active = false)
        )
    INTO
        v_total_bays,
        v_available_bays,
        v_occupied_bays,
        v_maintenance_bays
    FROM public.stations s
    LEFT JOIN active_station_ids ON active_station_ids.station_id = s.id;

    IF v_total_bays > 0 THEN
        v_occupancy_rate := ROUND((v_occupied_bays::NUMERIC / v_total_bays::NUMERIC) * 100, 2);
    END IF;

    SELECT COALESCE(SUM(GREATEST(b.total_amount - COALESCE(paid.net_paid, 0), 0)), 0)
    INTO v_unpaid_amount
    FROM public.bookings b
    LEFT JOIN (
        SELECT
            p.booking_id,
            SUM(GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0)) AS net_paid
        FROM public.payments p
        WHERE p.status = 'paid'
          AND p.booking_id IS NOT NULL
        GROUP BY p.booking_id
    ) paid ON paid.booking_id = b.id
    WHERE b.created_at >= v_day_start
      AND b.created_at < v_day_end
      AND b.payment_status = 'unpaid'
      AND b.status NOT IN ('cancelled', 'no_show');

    SELECT COUNT(*)
    INTO v_unpaid_orders_count
    FROM public.orders
    WHERE payment_status = 'unpaid'
      AND status != 'cancelled';

    SELECT *
    INTO v_closing
    FROM public.daily_closings
    WHERE business_date = v_date;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', b.id,
                'booking_code', b.booking_code,
                'guest_name', b.guest_name,
                'category_name', cat.name,
                'station_code', COALESCE(s.station_code, 'Unassigned'),
                'status', b.status,
                'payment_status', b.payment_status,
                'total_amount', b.total_amount,
                'start_time', b.start_time,
                'created_at', b.created_at
            ) ORDER BY b.created_at DESC
        ),
        '[]'::jsonb
    )
    INTO v_recent_bookings
    FROM (
        SELECT *
        FROM public.bookings
        WHERE created_at >= v_day_start
          AND created_at < v_day_end
        ORDER BY created_at DESC
        LIMIT 5
    ) b
    LEFT JOIN public.station_categories cat ON cat.id = b.category_id
    LEFT JOIN public.stations s ON s.id = b.station_id;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', o.id,
                'order_code', o.order_code,
                'status', o.status,
                'payment_status', o.payment_status,
                'total_amount', o.total_amount,
                'created_at', o.created_at
            ) ORDER BY o.created_at DESC
        ),
        '[]'::jsonb
    )
    INTO v_recent_orders
    FROM (
        SELECT *
        FROM public.orders
        WHERE created_at >= v_day_start
          AND created_at < v_day_end
        ORDER BY created_at DESC
        LIMIT 5
    ) o;

    RETURN jsonb_build_object(
        'success', true,
        'business_date', v_date,
        'timezone', 'Asia/Kolkata',
        'server_timestamp', v_now,
        'revenue', jsonb_build_object(
            'total_sales', v_total_sales,
            'gaming_sales', v_gaming_sales,
            'food_sales', v_food_sales,
            'transaction_count', v_tx_count
        ),
        'bookings', jsonb_build_object(
            'total', v_total_bookings,
            'confirmed', v_confirmed_bookings,
            'checked_in', v_checked_in_bookings,
            'completed', v_completed_bookings,
            'cancelled', v_cancelled_bookings
        ),
        'stations', jsonb_build_object(
            'total', v_total_bays,
            'available', v_available_bays,
            'occupied', v_occupied_bays,
            'maintenance', v_maintenance_bays,
            'occupancy_rate', v_occupancy_rate
        ),
        'unresolved', jsonb_build_object(
            'active_sessions_count', v_occupied_bays,
            'unpaid_orders_count', v_unpaid_orders_count,
            'unpaid_amount', v_unpaid_amount
        ),
        'closing', CASE
            WHEN v_closing.id IS NOT NULL THEN jsonb_build_object(
                'id', v_closing.id,
                'status', v_closing.status,
                'closed_by', v_closing.closed_by,
                'closed_at', v_closing.closed_at,
                'cash_variance', v_closing.cash_variance,
                'variance_notes', v_closing.variance_notes
            )
            ELSE jsonb_build_object('status', 'in_progress')
        END,
        'recent_bookings', v_recent_bookings,
        'recent_orders', v_recent_orders
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_owner_dashboard_metrics(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_dashboard_metrics(DATE) TO authenticated, service_role;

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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
STABLE AS $$
BEGIN
    IF COALESCE(auth.role(), '') <> 'service_role' THEN
        IF auth.uid() IS NULL OR NOT EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.role IN ('staff', 'manager', 'admin', 'owner')
        ) THEN
            RAISE EXCEPTION 'Only authorized ESPL staff can view active station sessions.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN QUERY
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
END;
$$;

REVOKE ALL ON FUNCTION public.get_active_station_sessions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_station_sessions() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
