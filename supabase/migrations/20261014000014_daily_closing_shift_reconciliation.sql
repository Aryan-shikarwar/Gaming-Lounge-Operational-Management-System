-- ==============================================================================
-- ESPL DIGITAL PLATFORM — MIGRATION 20261014000014
-- ==============================================================================
-- File: supabase/migrations/20261014000014_daily_closing_shift_reconciliation.sql
-- Description: Daily Sales Summary, Shift Handover & Financial Cash Reconciliation
-- Target Engine: PostgreSQL 16 (Supabase)
-- Status: PREPARED LOCALLY (NOT YET APPLIED TO PRODUCTION)
--
-- Security & Operational Guarantees:
--   - Non-destructive schema evolution.
--   - Strict SECURITY DEFINER with fixed search_path = public, pg_temp.
--   - Authoritative IST (Asia/Kolkata) business date boundary calculations.
--   - Prevents double-counting between combined bookings, add-ons, food orders, and payments.
--   - Strict separation of Cash, Counter UPI, Card terminal, and Online gateway payments.
--   - Cash drawer reconciliation: Opening Float + Cash Collected = Expected Cash; Variance tracked with mandatory notes.
--   - Accidental duplicate closing prevention via UNIQUE(business_date) constraint.
--   - Safe shift handover with staff authorization boundaries.
--   - Active sessions and unpaid orders explicitly flagged without automatic termination.
--   - Immutable audit logging for shifts, daily closings, and administrative reopens.
-- ==============================================================================

-- 1. SCHEMA DEFINITION: STAFF SHIFTS & DAILY CLOSING TABLES

CREATE TABLE IF NOT EXISTS public.register_shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_date DATE NOT NULL,
    shift_label TEXT NOT NULL DEFAULT 'General' CHECK (shift_label IN ('Morning', 'Evening', 'General', 'Full Day')),
    staff_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    closed_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'reopened')),
    opening_float NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (opening_float >= 0),
    expected_cash NUMERIC(10, 2) DEFAULT 0,
    counted_cash NUMERIC(10, 2),
    cash_variance NUMERIC(10, 2),
    variance_notes TEXT,
    handover_to_staff_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    closing_notes TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_register_shifts_date ON public.register_shifts(business_date);
CREATE INDEX IF NOT EXISTS idx_register_shifts_staff ON public.register_shifts(staff_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_open_staff_shift ON public.register_shifts (staff_id, business_date) WHERE (status = 'open');

CREATE TABLE IF NOT EXISTS public.daily_closings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_date DATE UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'closed', 'audited')),
    closed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    closed_at TIMESTAMPTZ,
    opening_float NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (opening_float >= 0),
    total_sales NUMERIC(10, 2) NOT NULL DEFAULT 0,
    gaming_sales NUMERIC(10, 2) NOT NULL DEFAULT 0,
    food_sales NUMERIC(10, 2) NOT NULL DEFAULT 0,
    cash_sales NUMERIC(10, 2) NOT NULL DEFAULT 0,
    upi_counter_sales NUMERIC(10, 2) NOT NULL DEFAULT 0,
    card_counter_sales NUMERIC(10, 2) NOT NULL DEFAULT 0,
    online_sales NUMERIC(10, 2) NOT NULL DEFAULT 0,
    unpaid_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
    cancelled_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
    refunded_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
    expected_cash NUMERIC(10, 2) NOT NULL DEFAULT 0,
    counted_cash NUMERIC(10, 2),
    cash_variance NUMERIC(10, 2),
    variance_notes TEXT,
    closing_notes TEXT,
    unresolved_active_sessions INT NOT NULL DEFAULT 0,
    unresolved_unpaid_orders INT NOT NULL DEFAULT 0,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_daily_closings_date ON public.daily_closings(business_date);

-- Enable RLS on newly defined tables
ALTER TABLE public.register_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_closings ENABLE ROW LEVEL SECURITY;

-- 2. RLS POLICIES FOR SHIFTS AND DAILY CLOSINGS
DO $$
BEGIN
    DROP POLICY IF EXISTS "Staff can read register shifts" ON public.register_shifts;
    DROP POLICY IF EXISTS "Staff can read daily closings" ON public.daily_closings;
END $$;

CREATE POLICY "Staff can read register shifts"
ON public.register_shifts FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role IN ('staff', 'manager', 'admin', 'owner')
    )
);

CREATE POLICY "Staff can read daily closings"
ON public.daily_closings FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role IN ('staff', 'manager', 'admin', 'owner')
    )
);

-- 3. STORED PROCEDURE: GET AUTHORITATIVE DAILY SALES SUMMARY
CREATE OR REPLACE FUNCTION public.get_daily_sales_summary(
    p_business_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_date DATE;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_ist_now TIMESTAMP;
    v_total_collected NUMERIC(10, 2) := 0;
    v_gaming_sales NUMERIC(10, 2) := 0;
    v_food_sales NUMERIC(10, 2) := 0;
    v_cash_sales NUMERIC(10, 2) := 0;
    v_upi_sales NUMERIC(10, 2) := 0;
    v_card_sales NUMERIC(10, 2) := 0;
    v_online_sales NUMERIC(10, 2) := 0;
    v_cash_count INT := 0;
    v_upi_count INT := 0;
    v_card_count INT := 0;
    v_online_count INT := 0;
    v_unpaid_amount NUMERIC(10, 2) := 0;
    v_unpaid_count INT := 0;
    v_cancelled_amount NUMERIC(10, 2) := 0;
    v_cancelled_count INT := 0;
    v_refunded_amount NUMERIC(10, 2) := 0;
    v_refunded_count INT := 0;
    v_active_sessions_count INT := 0;
    v_unpaid_orders_count INT := 0;
    v_total_tx_count INT := 0;
    v_closing RECORD;
    v_transactions JSONB := '[]'::jsonb;
    v_shifts JSONB := '[]'::jsonb;
BEGIN
    -- Determine target business date in lounge timezone (Asia/Kolkata)
    v_ist_now := timezone('Asia/Kolkata', v_now);
    v_date := COALESCE(p_business_date, v_ist_now::DATE);

    -- Step 1: Aggregate Collected Revenue from Payments (Strictly status = 'paid')
    -- Partitioned by provider to guarantee zero double counting
    SELECT 
        COALESCE(SUM(amount), 0),
        COUNT(*)
    INTO v_cash_sales, v_cash_count
    FROM public.payments
    WHERE timezone('Asia/Kolkata', created_at)::DATE = v_date
      AND status = 'paid'
      AND provider = 'cash';

    SELECT 
        COALESCE(SUM(amount), 0),
        COUNT(*)
    INTO v_upi_sales, v_upi_count
    FROM public.payments
    WHERE timezone('Asia/Kolkata', created_at)::DATE = v_date
      AND status = 'paid'
      AND provider IN ('counter_upi', 'upi_qr');

    SELECT 
        COALESCE(SUM(amount), 0),
        COUNT(*)
    INTO v_card_sales, v_card_count
    FROM public.payments
    WHERE timezone('Asia/Kolkata', created_at)::DATE = v_date
      AND status = 'paid'
      AND provider = 'card';

    SELECT 
        COALESCE(SUM(amount), 0),
        COUNT(*)
    INTO v_online_sales, v_online_count
    FROM public.payments
    WHERE timezone('Asia/Kolkata', created_at)::DATE = v_date
      AND status = 'paid'
      AND provider = 'razorpay';

    v_total_collected := v_cash_sales + v_upi_sales + v_card_sales + v_online_sales;
    v_total_tx_count := v_cash_count + v_upi_count + v_card_count + v_online_count;

    -- Step 2: Categorical Breakdown (Gaming vs Food)
    -- Gaming: Total amount of non-cancelled bookings MINUS any embedded food_amount
    SELECT COALESCE(SUM(b.total_amount - COALESCE(b.food_amount, 0)), 0)
    INTO v_gaming_sales
    FROM public.bookings b
    WHERE timezone('Asia/Kolkata', b.created_at)::DATE = v_date
      AND b.status NOT IN ('cancelled', 'no_show');

    -- Food: Total amount of non-cancelled orders
    SELECT COALESCE(SUM(o.total_amount), 0)
    INTO v_food_sales
    FROM public.orders o
    WHERE timezone('Asia/Kolkata', o.created_at)::DATE = v_date
      AND o.status != 'cancelled';

    -- Step 3: Unpaid Reservations & Orders
    SELECT 
        COALESCE(SUM(b.total_amount), 0),
        COUNT(*)
    INTO v_unpaid_amount, v_unpaid_count
    FROM public.bookings b
    WHERE timezone('Asia/Kolkata', b.created_at)::DATE = v_date
      AND b.payment_status = 'unpaid'
      AND b.status NOT IN ('cancelled', 'no_show');

    -- Step 4: Cancellations and Refunds
    SELECT 
        COALESCE(SUM(b.total_amount), 0),
        COUNT(*)
    INTO v_cancelled_amount, v_cancelled_count
    FROM public.bookings b
    WHERE timezone('Asia/Kolkata', b.created_at)::DATE = v_date
      AND b.status = 'cancelled';

    SELECT 
        COALESCE(SUM(p.amount), 0),
        COUNT(*)
    INTO v_refunded_amount, v_refunded_count
    FROM public.payments p
    WHERE timezone('Asia/Kolkata', p.created_at)::DATE = v_date
      AND p.status = 'refunded';

    -- Step 5: Unresolved Active Items Warning
    SELECT COUNT(*) INTO v_active_sessions_count
    FROM public.bookings
    WHERE status IN ('checked_in', 'in_progress');

    SELECT COUNT(*) INTO v_unpaid_orders_count
    FROM public.orders
    WHERE payment_status = 'unpaid' AND status != 'cancelled';

    -- Step 6: Load Existing Daily Closing Row (if any)
    SELECT * INTO v_closing
    FROM public.daily_closings
    WHERE business_date = v_date;

    -- Step 7: Build Itemized Transactions Array
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', p.id,
                'receipt_number', COALESCE(p.receipt_number, 'N/A'),
                'provider', p.provider,
                'amount', p.amount,
                'currency', p.currency,
                'status', p.status,
                'booking_code', b.booking_code,
                'guest_name', COALESCE(b.guest_name, 'Direct Guest'),
                'guest_phone', COALESCE(b.guest_phone, 'N/A'),
                'order_code', o.order_code,
                'recorded_by_name', pr.full_name,
                'payment_notes', p.payment_notes,
                'created_at', p.created_at
            ) ORDER BY p.created_at DESC
        ),
        '[]'::jsonb
    ) INTO v_transactions
    FROM public.payments p
    LEFT JOIN public.bookings b ON b.id = p.booking_id
    LEFT JOIN public.orders o ON o.id = p.order_id
    LEFT JOIN public.profiles pr ON pr.id = p.recorded_by
    WHERE timezone('Asia/Kolkata', p.created_at)::DATE = v_date;

    -- Step 8: Load Shifts for this Business Date
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', s.id,
                'shift_label', s.shift_label,
                'status', s.status,
                'staff_id', s.staff_id,
                'staff_name', pr.full_name,
                'opened_at', s.opened_at,
                'closed_at', s.closed_at,
                'opening_float', s.opening_float,
                'expected_cash', s.expected_cash,
                'counted_cash', s.counted_cash,
                'cash_variance', s.cash_variance,
                'variance_notes', s.variance_notes,
                'handover_to_staff_id', s.handover_to_staff_id,
                'closing_notes', s.closing_notes
            ) ORDER BY s.opened_at ASC
        ),
        '[]'::jsonb
    ) INTO v_shifts
    FROM public.register_shifts s
    LEFT JOIN public.profiles pr ON pr.id = s.staff_id
    WHERE s.business_date = v_date;

    RETURN jsonb_build_object(
        'success', true,
        'business_date', v_date,
        'timezone', 'Asia/Kolkata',
        'server_timestamp', v_now,
        'total_sales', v_total_collected,
        'gaming_sales', v_gaming_sales,
        'food_sales', v_food_sales,
        'payment_methods', jsonb_build_object(
            'cash', jsonb_build_object('total', v_cash_sales, 'count', v_cash_count),
            'counter_upi', jsonb_build_object('total', v_upi_sales, 'count', v_upi_count),
            'card', jsonb_build_object('total', v_card_sales, 'count', v_card_count),
            'online', jsonb_build_object('total', v_online_sales, 'count', v_online_count)
        ),
        'unpaid', jsonb_build_object('total', v_unpaid_amount, 'count', v_unpaid_count),
        'cancelled', jsonb_build_object('total', v_cancelled_amount, 'count', v_cancelled_count),
        'refunded', jsonb_build_object('total', v_refunded_amount, 'count', v_refunded_count),
        'unresolved', jsonb_build_object(
            'active_sessions_count', v_active_sessions_count,
            'unpaid_orders_count', v_unpaid_orders_count
        ),
        'transaction_count', v_total_tx_count,
        'closing_status', CASE 
            WHEN v_closing.id IS NOT NULL THEN v_closing.status 
            ELSE 'in_progress' 
        END,
        'closing_record', CASE 
            WHEN v_closing.id IS NOT NULL THEN jsonb_build_object(
                'id', v_closing.id,
                'status', v_closing.status,
                'closed_by', v_closing.closed_by,
                'closed_at', v_closing.closed_at,
                'opening_float', v_closing.opening_float,
                'expected_cash', v_closing.expected_cash,
                'counted_cash', v_closing.counted_cash,
                'cash_variance', v_closing.cash_variance,
                'variance_notes', v_closing.variance_notes,
                'closing_notes', v_closing.closing_notes
            )
            ELSE NULL 
        END,
        'shifts', v_shifts,
        'transactions', v_transactions
    );
END;
$$;

-- 4. STORED PROCEDURE: OPEN REGISTER SHIFT
CREATE OR REPLACE FUNCTION public.open_register_shift(
    p_business_date DATE,
    p_shift_label TEXT DEFAULT 'General',
    p_opening_float NUMERIC DEFAULT 0,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_existing_shift_id UUID;
    v_shift_id UUID;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHENTICATED', 'message', 'Authentication required.');
    END IF;

    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
    IF v_caller_role NOT IN ('staff', 'manager', 'admin', 'owner') THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHORIZED', 'message', 'Only authorized staff can open a shift.');
    END IF;

    IF p_opening_float < 0 THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_FLOAT', 'message', 'Opening float cannot be negative.');
    END IF;

    -- Check if this staff already has an open shift for this date
    SELECT id INTO v_existing_shift_id
    FROM public.register_shifts
    WHERE staff_id = v_caller_id
      AND business_date = p_business_date
      AND status = 'open';

    IF v_existing_shift_id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'ACTIVE_SHIFT_EXISTS',
            'message', 'An active open shift is already in progress for your account on this business date.'
        );
    END IF;

    INSERT INTO public.register_shifts (
        business_date,
        shift_label,
        staff_id,
        opened_at,
        status,
        opening_float,
        closing_notes,
        created_at,
        updated_at
    ) VALUES (
        p_business_date,
        COALESCE(p_shift_label, 'General'),
        v_caller_id,
        v_now,
        'open',
        COALESCE(p_opening_float, 0),
        p_notes,
        v_now,
        v_now
    ) RETURNING id INTO v_shift_id;

    -- Audit Log
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        resource_type,
        resource_id,
        details,
        created_at
    ) VALUES (
        v_caller_id,
        'open_register_shift',
        'register_shifts',
        v_shift_id::TEXT,
        jsonb_build_object(
            'business_date', p_business_date,
            'shift_label', p_shift_label,
            'opening_float', p_opening_float
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'shift_id', v_shift_id,
        'message', 'Shift opened successfully with initial float.'
    );
END;
$$;

-- 5. STORED PROCEDURE: CLOSE REGISTER SHIFT & HANDOVER
CREATE OR REPLACE FUNCTION public.close_register_shift(
    p_shift_id UUID,
    p_counted_cash NUMERIC,
    p_closing_notes TEXT DEFAULT NULL,
    p_handover_to_staff_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_shift RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_cash_collected NUMERIC(10, 2) := 0;
    v_expected_cash NUMERIC(10, 2) := 0;
    v_variance NUMERIC(10, 2) := 0;
BEGIN
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHENTICATED', 'message', 'Authentication required.');
    END IF;

    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;

    -- Lock shift row FOR UPDATE to avoid race conditions
    SELECT * INTO v_shift
    FROM public.register_shifts
    WHERE id = p_shift_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'SHIFT_NOT_FOUND', 'message', 'Shift not found.');
    END IF;

    IF v_shift.status = 'closed' THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'SHIFT_ALREADY_CLOSED', 'message', 'Shift is already closed.');
    END IF;

    -- Staff authorization: An attendant can only close their own shift unless they are a manager/admin/owner
    IF v_shift.staff_id != v_caller_id AND v_caller_role NOT IN ('manager', 'admin', 'owner') THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHORIZED', 'message', 'You cannot close another staff member''s shift without manager privileges.');
    END IF;

    IF p_counted_cash IS NULL OR p_counted_cash < 0 THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_COUNTED_CASH', 'message', 'Counted cash cannot be negative or empty.');
    END IF;

    -- Calculate cash collected during this shift period
    SELECT COALESCE(SUM(amount), 0)
    INTO v_cash_collected
    FROM public.payments
    WHERE provider = 'cash'
      AND status = 'paid'
      AND created_at >= v_shift.opened_at
      AND created_at <= v_now
      AND (recorded_by = v_shift.staff_id OR recorded_by = v_caller_id);

    v_expected_cash := v_shift.opening_float + v_cash_collected;
    v_variance := p_counted_cash - v_expected_cash;

    -- If variance exists, notes should be documented
    IF v_variance != 0 AND (p_closing_notes IS NULL OR TRIM(p_closing_notes) = '') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'VARIANCE_NOTES_REQUIRED',
            'message', 'A cash discrepancy exists (' || v_variance || '). Please provide an explanatory note before closing.'
        );
    END IF;

    UPDATE public.register_shifts
    SET status = 'closed',
        closed_at = v_now,
        expected_cash = v_expected_cash,
        counted_cash = p_counted_cash,
        cash_variance = v_variance,
        variance_notes = p_closing_notes,
        handover_to_staff_id = p_handover_to_staff_id,
        closing_notes = p_closing_notes,
        updated_at = v_now
    WHERE id = p_shift_id;

    -- Audit Log
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        resource_type,
        resource_id,
        details,
        created_at
    ) VALUES (
        v_caller_id,
        'close_register_shift',
        'register_shifts',
        p_shift_id::TEXT,
        jsonb_build_object(
            'expected_cash', v_expected_cash,
            'counted_cash', p_counted_cash,
            'cash_variance', v_variance,
            'handover_to', p_handover_to_staff_id
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'expected_cash', v_expected_cash,
        'counted_cash', p_counted_cash,
        'cash_variance', v_variance,
        'message', 'Shift closed and reconciled.'
    );
END;
$$;

-- 6. STORED PROCEDURE: FINALIZE DAILY CLOSING
CREATE OR REPLACE FUNCTION public.finalize_daily_closing(
    p_business_date DATE,
    p_opening_float NUMERIC,
    p_counted_cash NUMERIC,
    p_variance_notes TEXT DEFAULT NULL,
    p_closing_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_summary JSONB;
    v_total_sales NUMERIC(10, 2);
    v_gaming_sales NUMERIC(10, 2);
    v_food_sales NUMERIC(10, 2);
    v_cash_sales NUMERIC(10, 2);
    v_upi_sales NUMERIC(10, 2);
    v_card_sales NUMERIC(10, 2);
    v_online_sales NUMERIC(10, 2);
    v_unpaid_amount NUMERIC(10, 2);
    v_cancelled_amount NUMERIC(10, 2);
    v_refunded_amount NUMERIC(10, 2);
    v_active_sessions_count INT;
    v_unpaid_orders_count INT;
    v_expected_cash NUMERIC(10, 2);
    v_variance NUMERIC(10, 2);
    v_closing_id UUID;
    v_existing RECORD;
BEGIN
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHENTICATED', 'message', 'Authentication required.');
    END IF;

    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
    IF v_caller_role NOT IN ('manager', 'admin', 'owner') THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHORIZED', 'message', 'Only managers, administrators, or lounge owners can finalize daily closing.');
    END IF;

    IF p_opening_float < 0 OR p_counted_cash < 0 THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INVALID_AMOUNTS', 'message', 'Cash amounts cannot be negative.');
    END IF;

    -- Fetch authoritative summary figures for the date
    v_summary := public.get_daily_sales_summary(p_business_date);

    v_total_sales := (v_summary->>'total_sales')::NUMERIC;
    v_gaming_sales := (v_summary->>'gaming_sales')::NUMERIC;
    v_food_sales := (v_summary->>'food_sales')::NUMERIC;
    v_cash_sales := (v_summary->'payment_methods'->'cash'->>'total')::NUMERIC;
    v_upi_sales := (v_summary->'payment_methods'->'counter_upi'->>'total')::NUMERIC;
    v_card_sales := (v_summary->'payment_methods'->'card'->>'total')::NUMERIC;
    v_online_sales := (v_summary->'payment_methods'->'online'->>'total')::NUMERIC;
    v_unpaid_amount := (v_summary->'unpaid'->>'total')::NUMERIC;
    v_cancelled_amount := (v_summary->'cancelled'->>'total')::NUMERIC;
    v_refunded_amount := (v_summary->'refunded'->>'total')::NUMERIC;
    v_active_sessions_count := (v_summary->'unresolved'->>'active_sessions_count')::INT;
    v_unpaid_orders_count := (v_summary->'unresolved'->>'unpaid_orders_count')::INT;

    -- Calculate expected cash: opening_float + cash_collected - cash_refunds
    v_expected_cash := p_opening_float + v_cash_sales - v_refunded_amount;
    v_variance := p_counted_cash - v_expected_cash;

    -- Check for existing daily closing record
    SELECT * INTO v_existing
    FROM public.daily_closings
    WHERE business_date = p_business_date
    FOR UPDATE;

    IF FOUND AND v_existing.status = 'closed' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'ALREADY_CLOSED',
            'message', 'Daily closing for ' || p_business_date || ' has already been finalized and locked.'
        );
    END IF;

    -- Upsert daily closing row
    INSERT INTO public.daily_closings (
        business_date,
        status,
        closed_by,
        closed_at,
        opening_float,
        total_sales,
        gaming_sales,
        food_sales,
        cash_sales,
        upi_counter_sales,
        card_counter_sales,
        online_sales,
        unpaid_amount,
        cancelled_amount,
        refunded_amount,
        expected_cash,
        counted_cash,
        cash_variance,
        variance_notes,
        closing_notes,
        unresolved_active_sessions,
        unresolved_unpaid_orders,
        metadata,
        created_at,
        updated_at
    ) VALUES (
        p_business_date,
        'closed',
        v_caller_id,
        v_now,
        p_opening_float,
        v_total_sales,
        v_gaming_sales,
        v_food_sales,
        v_cash_sales,
        v_upi_sales,
        v_card_sales,
        v_online_sales,
        v_unpaid_amount,
        v_cancelled_amount,
        v_refunded_amount,
        v_expected_cash,
        p_counted_cash,
        v_variance,
        p_variance_notes,
        p_closing_notes,
        v_active_sessions_count,
        v_unpaid_orders_count,
        jsonb_build_object(
            'closed_by_role', v_caller_role,
            'snapshot_timestamp', v_now
        ),
        v_now,
        v_now
    )
    ON CONFLICT (business_date) DO UPDATE SET
        status = 'closed',
        closed_by = v_caller_id,
        closed_at = v_now,
        opening_float = p_opening_float,
        total_sales = v_total_sales,
        gaming_sales = v_gaming_sales,
        food_sales = v_food_sales,
        cash_sales = v_cash_sales,
        upi_counter_sales = v_upi_sales,
        card_counter_sales = v_card_sales,
        online_sales = v_online_sales,
        unpaid_amount = v_unpaid_amount,
        cancelled_amount = v_cancelled_amount,
        refunded_amount = v_refunded_amount,
        expected_cash = v_expected_cash,
        counted_cash = p_counted_cash,
        cash_variance = v_variance,
        variance_notes = p_variance_notes,
        closing_notes = p_closing_notes,
        unresolved_active_sessions = v_active_sessions_count,
        unresolved_unpaid_orders = v_unpaid_orders_count,
        updated_at = v_now
    RETURNING id INTO v_closing_id;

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
        'finalize_daily_closing',
        'daily_closings',
        v_closing_id::TEXT,
        jsonb_build_object(
            'business_date', p_business_date,
            'total_sales', v_total_sales,
            'expected_cash', v_expected_cash,
            'counted_cash', p_counted_cash,
            'cash_variance', v_variance,
            'unresolved_active_sessions', v_active_sessions_count,
            'unresolved_unpaid_orders', v_unpaid_orders_count
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'closing_id', v_closing_id,
        'business_date', p_business_date,
        'status', 'closed',
        'expected_cash', v_expected_cash,
        'counted_cash', p_counted_cash,
        'cash_variance', v_variance,
        'message', 'Daily closing for ' || p_business_date || ' finalized and reconciled successfully.'
    );
END;
$$;

-- 7. STORED PROCEDURE: REOPEN DAILY CLOSING (SAFE CORRECTION AUDIT TRAIL)
CREATE OR REPLACE FUNCTION public.reopen_daily_closing(
    p_business_date DATE,
    p_reopen_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller_role TEXT;
    v_closing RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_audit_history JSONB;
BEGIN
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHENTICATED', 'message', 'Authentication required.');
    END IF;

    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
    IF v_caller_role NOT IN ('admin', 'owner') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Only administrative staff or lounge owners have authorization to reopen a closed financial day.'
        );
    END IF;

    IF p_reopen_reason IS NULL OR TRIM(p_reopen_reason) = '' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'REASON_REQUIRED',
            'message', 'An explicit administrative reason is required to reopen a closed day.'
        );
    END IF;

    SELECT * INTO v_closing
    FROM public.daily_closings
    WHERE business_date = p_business_date
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'NOT_FOUND', 'message', 'No daily closing record found for ' || p_business_date);
    END IF;

    IF v_closing.status != 'closed' THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'NOT_CLOSED', 'message', 'This day is not in closed status.');
    END IF;

    -- Preserve durable audit snapshot in metadata->'reopen_history' array
    v_audit_history := COALESCE(v_closing.metadata->'reopen_history', '[]'::jsonb) || jsonb_build_object(
        'reopened_by', v_caller_id,
        'reopened_at', v_now,
        'reopen_reason', p_reopen_reason,
        'prior_counted_cash', v_closing.counted_cash,
        'prior_expected_cash', v_closing.expected_cash,
        'prior_variance', v_closing.cash_variance,
        'prior_closed_by', v_closing.closed_by,
        'prior_closed_at', v_closing.closed_at
    );

    UPDATE public.daily_closings
    SET status = 'in_progress',
        metadata = jsonb_set(COALESCE(metadata, '{}'::jsonb), '{reopen_history}', v_audit_history),
        updated_at = v_now
    WHERE id = v_closing.id;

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
        'reopen_daily_closing',
        'daily_closings',
        v_closing.id::TEXT,
        jsonb_build_object(
            'business_date', p_business_date,
            'reason', p_reopen_reason
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'message', 'Daily closing reopened for adjustments. Prior closing figures preserved in immutable audit log.'
    );
END;
$$;

-- 8. LEAST PRIVILEGE PERMISSION GRANTS
REVOKE ALL ON FUNCTION public.get_daily_sales_summary FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_daily_sales_summary FROM anon;
GRANT EXECUTE ON FUNCTION public.get_daily_sales_summary TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.open_register_shift FROM PUBLIC;
REVOKE ALL ON FUNCTION public.open_register_shift FROM anon;
GRANT EXECUTE ON FUNCTION public.open_register_shift TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.close_register_shift FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_register_shift FROM anon;
GRANT EXECUTE ON FUNCTION public.close_register_shift TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.finalize_daily_closing FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finalize_daily_closing FROM anon;
GRANT EXECUTE ON FUNCTION public.finalize_daily_closing TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.reopen_daily_closing FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reopen_daily_closing FROM anon;
GRANT EXECUTE ON FUNCTION public.reopen_daily_closing TO authenticated, service_role;
