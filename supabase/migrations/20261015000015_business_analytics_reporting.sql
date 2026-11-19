-- ==============================================================================
-- ESPL DIGITAL PLATFORM — MIGRATION 20261015000015
-- ==============================================================================
-- File: supabase/migrations/20261015000015_business_analytics_reporting.sql
-- Description: Owner Dashboard Aggregation & Multi-Date Business Analytics
-- Target Engine: PostgreSQL 16 (Supabase)
-- Status: PREPARED LOCALLY (NOT YET APPLIED TO PRODUCTION)
--
-- Security & Operational Guarantees:
--   - Non-destructive schema evolution.
--   - SECURITY DEFINER functions use a fixed pg_catalog-only search_path.
--   - Authoritative IST (Asia/Kolkata) date boundary calculations for multi-day periods.
--   - Zero double-counting across combined bookings, add-ons, orders, and payments.
--   - Server-side aggregation avoids browser over-fetching of historical tables.
--   - Role validation restricts analytics access to manager, admin, and owner roles.
--   - Least-privilege grants: Revoked from PUBLIC and anon.
-- ==============================================================================

-- Migration 13 records counter payments using these provider values; the initial
-- payments constraint did not include them, which would reject counter UPI rows.
ALTER TABLE public.payments
    DROP CONSTRAINT IF EXISTS payments_provider_check,
    ADD CONSTRAINT payments_provider_check
    CHECK (provider IN ('razorpay', 'upi_qr', 'cash', 'card', 'counter_upi', 'counter')) NOT VALID;

ALTER TABLE public.payments
    VALIDATE CONSTRAINT payments_provider_check;

-- 1. STORED PROCEDURE: OWNER DASHBOARD REAL-TIME METRICS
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
    IF COALESCE(auth.role(), '') <> 'service_role' THEN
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

    -- 2. Today's Booking Counts & Breakdown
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

    -- 3. Station Inventory Occupancy & Health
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
        COUNT(*) FILTER (WHERE active_station_ids.station_id IS NOT NULL),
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
    ELSE
        v_occupancy_rate := 0.00;
    END IF;

    -- 4. Outstanding Unresolved Items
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

    -- 5. Daily Closing Record
    SELECT * INTO v_closing
    FROM public.daily_closings
    WHERE business_date = v_date;

    -- 6. Recent 5 Bookings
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
    ) INTO v_recent_bookings
    FROM (
        SELECT * FROM public.bookings
        WHERE created_at >= v_day_start
          AND created_at < v_day_end
        ORDER BY created_at DESC
        LIMIT 5
    ) b
    LEFT JOIN public.station_categories cat ON cat.id = b.category_id
    LEFT JOIN public.stations s ON s.id = b.station_id;

    -- 7. Recent 5 Orders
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
    ) INTO v_recent_orders
    FROM (
        SELECT * FROM public.orders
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

-- 2. STORED PROCEDURE: BUSINESS ANALYTICS & MULTI-DAY TRENDS REPORT
CREATE OR REPLACE FUNCTION public.get_business_analytics_report(
    p_start_date DATE,
    p_end_date DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_is_service_role BOOLEAN := COALESCE(auth.role(), '') = 'service_role';
    v_start TIMESTAMPTZ;
    v_end TIMESTAMPTZ;
    v_revenue_trends JSONB := '[]'::jsonb;
    v_popular_food JSONB := '[]'::jsonb;
    v_closings_history JSONB := '[]'::jsonb;
    v_total_revenue NUMERIC(10, 2) := 0;
    v_total_gaming NUMERIC(10, 2) := 0;
    v_total_food NUMERIC(10, 2) := 0;
    v_total_cash NUMERIC(10, 2) := 0;
    v_total_upi NUMERIC(10, 2) := 0;
    v_total_card NUMERIC(10, 2) := 0;
    v_total_online NUMERIC(10, 2) := 0;
    v_total_tx_count INT := 0;
    v_total_bookings INT := 0;
    v_completed_bookings INT := 0;
    v_cancelled_bookings INT := 0;
    v_cancellation_rate NUMERIC(5, 2) := 0.00;
    v_avg_duration NUMERIC(5, 1) := 60.0;
    v_unique_customers INT := 0;
    v_repeat_customers INT := 0;
    v_repeat_rate NUMERIC(5, 2) := 0.00;
BEGIN
    IF NOT v_is_service_role THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'Authentication required to view business analytics.'
                USING ERRCODE = '42501';
        END IF;

        SELECT role
        INTO v_caller_role
        FROM public.profiles
        WHERE id = v_caller_id;

        IF NOT FOUND OR v_caller_role IS NULL OR v_caller_role NOT IN ('manager', 'admin', 'owner') THEN
            RAISE EXCEPTION 'Only managers, administrators, and owners can view business analytics.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_start_date IS NULL OR p_end_date IS NULL OR p_start_date > p_end_date THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_DATE_RANGE', 'message', 'Both dates are required and the start date cannot be after the end date.');
    END IF;

    v_start := p_start_date::TIMESTAMP AT TIME ZONE 'Asia/Kolkata';
    v_end := (p_end_date + 1)::TIMESTAMP AT TIME ZONE 'Asia/Kolkata';

    WITH paid_payments AS (
        SELECT
            p.id,
            p.booking_id,
            p.order_id,
            p.provider,
            p.created_at,
            GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0) AS net_amount
        FROM public.payments p
        WHERE p.created_at >= v_start
          AND p.created_at < v_end
          AND p.status = 'paid'
    ),
    daily_payments AS (
        SELECT
            (pp.created_at AT TIME ZONE 'Asia/Kolkata')::DATE AS business_date,
            SUM(pp.net_amount) AS total_sales,
            SUM(pp.net_amount) FILTER (WHERE pp.provider = 'cash') AS cash_sales,
            SUM(pp.net_amount) FILTER (WHERE pp.provider IN ('counter_upi', 'upi_qr')) AS upi_sales,
            SUM(pp.net_amount) FILTER (WHERE pp.provider = 'card') AS card_sales,
            SUM(pp.net_amount) FILTER (WHERE pp.provider = 'razorpay') AS online_sales,
            COUNT(*) FILTER (WHERE pp.net_amount > 0) AS tx_count
        FROM paid_payments pp
        GROUP BY (pp.created_at AT TIME ZONE 'Asia/Kolkata')::DATE
    ),
    payment_components AS (
        SELECT
            pp.id,
            (pp.created_at AT TIME ZONE 'Asia/Kolkata')::DATE AS business_date,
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
    ),
    daily_categories AS (
        SELECT
            pc.business_date,
            SUM(pc.gaming_amount) AS gaming_sales,
            SUM(CASE WHEN pc.has_food THEN pc.net_amount - pc.gaming_amount ELSE 0 END) AS food_sales
        FROM payment_components pc
        GROUP BY pc.business_date
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'date', dp.business_date,
                'total_sales', dp.total_sales,
                'gaming_sales', COALESCE(dc.gaming_sales, 0),
                'food_sales', COALESCE(dc.food_sales, 0),
                'cash_sales', dp.cash_sales,
                'upi_sales', dp.upi_sales,
                'card_sales', dp.card_sales,
                'online_sales', dp.online_sales,
                'tx_count', dp.tx_count
            ) ORDER BY dp.business_date ASC
        ),
        '[]'::jsonb
    ) INTO v_revenue_trends
    FROM daily_payments dp
    LEFT JOIN daily_categories dc ON dc.business_date = dp.business_date;

    WITH paid_payments AS (
        SELECT
            p.id,
            p.booking_id,
            p.order_id,
            p.provider,
            GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0) AS net_amount
        FROM public.payments p
        WHERE p.created_at >= v_start
          AND p.created_at < v_end
          AND p.status = 'paid'
    ),
    payment_components AS (
        SELECT
            pp.id,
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
        COALESCE(SUM(pp.net_amount), 0),
        COALESCE(SUM(pp.net_amount) FILTER (WHERE pp.provider = 'cash'), 0),
        COALESCE(SUM(pp.net_amount) FILTER (WHERE pp.provider IN ('counter_upi', 'upi_qr')), 0),
        COALESCE(SUM(pp.net_amount) FILTER (WHERE pp.provider = 'card'), 0),
        COALESCE(SUM(pp.net_amount) FILTER (WHERE pp.provider = 'razorpay'), 0),
        COUNT(*) FILTER (WHERE pp.net_amount > 0),
        COALESCE(SUM(pc.gaming_amount), 0),
        COALESCE(SUM(CASE WHEN pc.has_food THEN pc.net_amount - pc.gaming_amount ELSE 0 END), 0)
    INTO
        v_total_revenue,
        v_total_cash,
        v_total_upi,
        v_total_card,
        v_total_online,
        v_total_tx_count,
        v_total_gaming,
        v_total_food
    FROM paid_payments pp
    JOIN payment_components pc ON pc.id = pp.id;

    -- 3. Booking Metrics & Cancellation Rate
    SELECT 
        COUNT(*),
        COUNT(*) FILTER (WHERE status = 'completed'),
        COUNT(*) FILTER (WHERE status = 'cancelled'),
        COALESCE(AVG(EXTRACT(EPOCH FROM (end_time - start_time)) / 60) FILTER (WHERE status != 'cancelled'), 60.0)
    INTO 
        v_total_bookings,
        v_completed_bookings,
        v_cancelled_bookings,
        v_avg_duration
    FROM public.bookings
    WHERE created_at >= v_start
      AND created_at < v_end;

    IF v_total_bookings > 0 THEN
        v_cancellation_rate := ROUND((v_cancelled_bookings::NUMERIC / v_total_bookings::NUMERIC) * 100, 2);
    ELSE
        v_cancellation_rate := 0.00;
    END IF;

    -- 4. Popular Food Items Ranking
    WITH paid_order_totals AS (
        SELECT
            p.order_id,
            SUM(GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0)) AS net_paid
        FROM public.payments p
        WHERE p.created_at >= v_start
          AND p.created_at < v_end
          AND p.status = 'paid'
          AND p.order_id IS NOT NULL
        GROUP BY p.order_id
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'name', oi.item_name_snapshot,
                'quantity_sold', oi.qty_sold,
                'total_revenue', oi.rev_sold
            ) ORDER BY oi.qty_sold DESC
        ),
        '[]'::jsonb
    ) INTO v_popular_food
    FROM (
        SELECT
            oi.item_name_snapshot,
            SUM(oi.quantity) AS qty_sold,
            SUM(
                oi.total_price *
                LEAST(pot.net_paid, o.total_amount) / NULLIF(o.total_amount, 0)
            ) AS rev_sold
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        JOIN paid_order_totals pot ON pot.order_id = o.id
        WHERE o.created_at >= v_start
          AND o.created_at < v_end
          AND o.status != 'cancelled'
          AND o.payment_status = 'paid'
          AND pot.net_paid > 0
        GROUP BY oi.item_name_snapshot
        ORDER BY qty_sold DESC
        LIMIT 10
    ) oi;

    -- 5. Customer Frequency & Retention
    WITH patron_counts AS (
        SELECT 
            COALESCE(customer_id::TEXT, guest_phone) AS patron_id,
            COUNT(*) AS booking_count
        FROM public.bookings
        WHERE created_at >= v_start
          AND created_at < v_end
          AND status NOT IN ('cancelled', 'no_show')
        GROUP BY COALESCE(customer_id::TEXT, guest_phone)
    )
    SELECT 
        COUNT(*),
        COUNT(*) FILTER (WHERE booking_count > 1)
    INTO 
        v_unique_customers,
        v_repeat_customers
    FROM patron_counts;

    IF v_unique_customers > 0 THEN
        v_repeat_rate := ROUND((v_repeat_customers::NUMERIC / v_unique_customers::NUMERIC) * 100, 2);
    ELSE
        v_repeat_rate := 0.00;
    END IF;

    -- 6. Historical Closings in Range
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'business_date', dc.business_date,
                'status', dc.status,
                'total_sales', dc.total_sales,
                'opening_float', dc.opening_float,
                'expected_cash', dc.expected_cash,
                'counted_cash', dc.counted_cash,
                'cash_variance', dc.cash_variance,
                'closed_at', dc.closed_at,
                'variance_notes', dc.variance_notes
            ) ORDER BY dc.business_date DESC
        ),
        '[]'::jsonb
    ) INTO v_closings_history
    FROM public.daily_closings dc
    WHERE dc.business_date >= p_start_date
      AND dc.business_date <= p_end_date;

    RETURN jsonb_build_object(
        'success', true,
        'start_date', p_start_date,
        'end_date', p_end_date,
        'summary', jsonb_build_object(
            'total_revenue', v_total_revenue,
            'gaming_revenue', v_total_gaming,
            'food_revenue', v_total_food,
            'cash_revenue', v_total_cash,
            'upi_revenue', v_total_upi,
            'card_revenue', v_total_card,
            'online_revenue', v_total_online,
            'transaction_count', v_total_tx_count
        ),
        'bookings', jsonb_build_object(
            'total', v_total_bookings,
            'completed', v_completed_bookings,
            'cancelled', v_cancelled_bookings,
            'cancellation_rate', v_cancellation_rate,
            'avg_duration_minutes', v_avg_duration
        ),
        'retention', jsonb_build_object(
            'unique_patrons', v_unique_customers,
            'repeat_patrons', v_repeat_customers,
            'repeat_rate', v_repeat_rate
        ),
        'revenue_trends', v_revenue_trends,
        'popular_food', v_popular_food,
        'closings_history', v_closings_history
    );
END;
$$;

-- 3. LEAST PRIVILEGE PERMISSION GRANTS
REVOKE ALL ON FUNCTION public.get_owner_dashboard_metrics(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_dashboard_metrics(DATE) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_business_analytics_report(DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_business_analytics_report(DATE, DATE) TO authenticated, service_role;
