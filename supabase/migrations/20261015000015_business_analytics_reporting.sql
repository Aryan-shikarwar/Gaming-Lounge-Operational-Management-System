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
--   - Strict SECURITY DEFINER with fixed search_path = public, pg_temp.
--   - Authoritative IST (Asia/Kolkata) date boundary calculations for multi-day periods.
--   - Zero double-counting across combined bookings, add-ons, orders, and payments.
--   - Server-side aggregation avoids browser over-fetching of historical tables.
--   - Role validation restricts analytics access to manager, admin, and owner roles.
--   - Least-privilege grants: Revoked from PUBLIC and anon.
-- ==============================================================================

-- 1. STORED PROCEDURE: OWNER DASHBOARD REAL-TIME METRICS
CREATE OR REPLACE FUNCTION public.get_owner_dashboard_metrics(
    p_business_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_ist_now TIMESTAMP := timezone('Asia/Kolkata', v_now);
    v_date DATE;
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
    -- Verify staff permissions
    IF v_caller_id IS NOT NULL THEN
        SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
        IF v_caller_role NOT IN ('staff', 'manager', 'admin', 'owner') THEN
            RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHORIZED', 'message', 'Unauthorized access.');
        END IF;
    END IF;

    v_date := COALESCE(p_business_date, v_ist_now::DATE);

    -- 1. Today's Settled Revenue & Transaction Count
    SELECT 
        COALESCE(SUM(amount), 0),
        COUNT(*)
    INTO v_total_sales, v_tx_count
    FROM public.payments
    WHERE timezone('Asia/Kolkata', created_at)::DATE = v_date
      AND status = 'paid';

    -- Gaming vs Food Categorical Breakdown
    SELECT COALESCE(SUM(b.total_amount - COALESCE(b.food_amount, 0)), 0)
    INTO v_gaming_sales
    FROM public.bookings b
    WHERE timezone('Asia/Kolkata', b.created_at)::DATE = v_date
      AND b.status NOT IN ('cancelled', 'no_show');

    SELECT COALESCE(SUM(o.total_amount), 0)
    INTO v_food_sales
    FROM public.orders o
    WHERE timezone('Asia/Kolkata', o.created_at)::DATE = v_date
      AND o.status != 'cancelled';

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
    WHERE timezone('Asia/Kolkata', created_at)::DATE = v_date;

    -- 3. Station Inventory Occupancy & Health
    SELECT 
        COUNT(*),
        COUNT(*) FILTER (WHERE status = 'available' AND is_active = true),
        COUNT(*) FILTER (WHERE status = 'occupied' AND is_active = true),
        COUNT(*) FILTER (WHERE status = 'maintenance' OR is_active = false)
    INTO 
        v_total_bays,
        v_available_bays,
        v_occupied_bays,
        v_maintenance_bays
    FROM public.stations;

    IF v_total_bays > 0 THEN
        v_occupancy_rate := ROUND((v_occupied_bays::NUMERIC / v_total_bays::NUMERIC) * 100, 2);
    ELSE
        v_occupancy_rate := 0.00;
    END IF;

    -- 4. Outstanding Unresolved Items
    SELECT COALESCE(SUM(total_amount), 0)
    INTO v_unpaid_amount
    FROM public.bookings
    WHERE timezone('Asia/Kolkata', created_at)::DATE = v_date
      AND payment_status = 'unpaid'
      AND status NOT IN ('cancelled', 'no_show');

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
        WHERE timezone('Asia/Kolkata', created_at)::DATE = v_date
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
        WHERE timezone('Asia/Kolkata', created_at)::DATE = v_date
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
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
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
    -- Verify authorized roles
    IF v_caller_id IS NOT NULL THEN
        SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
        IF v_caller_role NOT IN ('manager', 'admin', 'owner') THEN
            RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHORIZED', 'message', 'Only managers, administrators, or owners can view business analytics.');
        END IF;
    END IF;

    IF p_start_date > p_end_date THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_DATE_RANGE', 'message', 'Start date cannot be after end date.');
    END IF;

    -- 1. Daily Revenue Trends
    WITH daily_payments AS (
        SELECT 
            timezone('Asia/Kolkata', created_at)::DATE AS b_date,
            COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0) AS total_sales,
            COALESCE(SUM(amount) FILTER (WHERE status = 'paid' AND provider = 'cash'), 0) AS cash_sales,
            COALESCE(SUM(amount) FILTER (WHERE status = 'paid' AND provider IN ('counter_upi', 'upi_qr')), 0) AS upi_sales,
            COALESCE(SUM(amount) FILTER (WHERE status = 'paid' AND provider = 'card'), 0) AS card_sales,
            COALESCE(SUM(amount) FILTER (WHERE status = 'paid' AND provider = 'razorpay'), 0) AS online_sales,
            COUNT(*) FILTER (WHERE status = 'paid') AS tx_count
        FROM public.payments
        WHERE timezone('Asia/Kolkata', created_at)::DATE >= p_start_date
          AND timezone('Asia/Kolkata', created_at)::DATE <= p_end_date
        GROUP BY timezone('Asia/Kolkata', created_at)::DATE
    ),
    daily_gaming AS (
        SELECT 
            timezone('Asia/Kolkata', created_at)::DATE AS b_date,
            COALESCE(SUM(total_amount - COALESCE(food_amount, 0)), 0) AS gaming_sales
        FROM public.bookings
        WHERE timezone('Asia/Kolkata', created_at)::DATE >= p_start_date
          AND timezone('Asia/Kolkata', created_at)::DATE <= p_end_date
          AND status NOT IN ('cancelled', 'no_show')
        GROUP BY timezone('Asia/Kolkata', created_at)::DATE
    ),
    daily_food AS (
        SELECT 
            timezone('Asia/Kolkata', created_at)::DATE AS b_date,
            COALESCE(SUM(total_amount), 0) AS food_sales
        FROM public.orders
        WHERE timezone('Asia/Kolkata', created_at)::DATE >= p_start_date
          AND timezone('Asia/Kolkata', created_at)::DATE <= p_end_date
          AND status != 'cancelled'
        GROUP BY timezone('Asia/Kolkata', created_at)::DATE
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'date', dp.b_date,
                'total_sales', dp.total_sales,
                'gaming_sales', COALESCE(dg.gaming_sales, 0),
                'food_sales', COALESCE(df.food_sales, 0),
                'cash_sales', dp.cash_sales,
                'upi_sales', dp.upi_sales,
                'card_sales', dp.card_sales,
                'online_sales', dp.online_sales,
                'tx_count', dp.tx_count
            ) ORDER BY dp.b_date ASC
        ),
        '[]'::jsonb
    ) INTO v_revenue_trends
    FROM daily_payments dp
    LEFT JOIN daily_gaming dg ON dg.b_date = dp.b_date
    LEFT JOIN daily_food df ON df.b_date = dp.b_date;

    -- 2. Aggregated Summary Totals
    SELECT 
        COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0),
        COALESCE(SUM(amount) FILTER (WHERE status = 'paid' AND provider = 'cash'), 0),
        COALESCE(SUM(amount) FILTER (WHERE status = 'paid' AND provider IN ('counter_upi', 'upi_qr')), 0),
        COALESCE(SUM(amount) FILTER (WHERE status = 'paid' AND provider = 'card'), 0),
        COALESCE(SUM(amount) FILTER (WHERE status = 'paid' AND provider = 'razorpay'), 0),
        COUNT(*) FILTER (WHERE status = 'paid')
    INTO 
        v_total_revenue,
        v_total_cash,
        v_total_upi,
        v_total_card,
        v_total_online,
        v_total_tx_count
    FROM public.payments
    WHERE timezone('Asia/Kolkata', created_at)::DATE >= p_start_date
      AND timezone('Asia/Kolkata', created_at)::DATE <= p_end_date;

    SELECT COALESCE(SUM(total_amount - COALESCE(food_amount, 0)), 0)
    INTO v_total_gaming
    FROM public.bookings
    WHERE timezone('Asia/Kolkata', created_at)::DATE >= p_start_date
      AND timezone('Asia/Kolkata', created_at)::DATE <= p_end_date
      AND status NOT IN ('cancelled', 'no_show');

    SELECT COALESCE(SUM(total_amount), 0)
    INTO v_total_food
    FROM public.orders
    WHERE timezone('Asia/Kolkata', created_at)::DATE >= p_start_date
      AND timezone('Asia/Kolkata', created_at)::DATE <= p_end_date
      AND status != 'cancelled';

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
    WHERE timezone('Asia/Kolkata', created_at)::DATE >= p_start_date
      AND timezone('Asia/Kolkata', created_at)::DATE <= p_end_date;

    IF v_total_bookings > 0 THEN
        v_cancellation_rate := ROUND((v_cancelled_bookings::NUMERIC / v_total_bookings::NUMERIC) * 100, 2);
    ELSE
        v_cancellation_rate := 0.00;
    END IF;

    -- 4. Popular Food Items Ranking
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
            item_name_snapshot,
            SUM(quantity) AS qty_sold,
            SUM(total_price) AS rev_sold
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE timezone('Asia/Kolkata', o.created_at)::DATE >= p_start_date
          AND timezone('Asia/Kolkata', o.created_at)::DATE <= p_end_date
          AND o.status != 'cancelled'
        GROUP BY item_name_snapshot
        ORDER BY qty_sold DESC
        LIMIT 10
    ) oi;

    -- 5. Customer Frequency & Retention
    WITH patron_counts AS (
        SELECT 
            COALESCE(customer_id::TEXT, guest_phone) AS patron_id,
            COUNT(*) AS booking_count
        FROM public.bookings
        WHERE timezone('Asia/Kolkata', created_at)::DATE >= p_start_date
          AND timezone('Asia/Kolkata', created_at)::DATE <= p_end_date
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
REVOKE ALL ON FUNCTION public.get_owner_dashboard_metrics FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_owner_dashboard_metrics FROM anon;
GRANT EXECUTE ON FUNCTION public.get_owner_dashboard_metrics TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_business_analytics_report FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_business_analytics_report FROM anon;
GRANT EXECUTE ON FUNCTION public.get_business_analytics_report TO authenticated, service_role;
