-- ==============================================================================
-- ESPL Platform — Migration 18: Harmonize Audit Logs Schema & Food Ordering RPCs
-- ==============================================================================
--
-- CONTEXT:
-- In Migration 10 (20261010000010_food_ordering_kitchen.sql), audit logging queries
-- inserted into public.audit_logs using columns (entity_type, entity_id).
-- However, the canonical schema defined in Migration 01 (20261007000001_initial_schema.sql)
-- defines (resource_type, resource_id).
-- This caused runtime error 42703 (column "entity_type" of relation "audit_logs" does not exist)
-- during food order creation.
--
-- This migration updates the food ordering RPC functions to authoritatively use
-- (resource_type, resource_id) matching public.audit_logs canonical schema.
-- ==============================================================================

-- 1. Ensure canonical audit_logs columns exist (non-destructive safety guard)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'resource_type') THEN
            ALTER TABLE public.audit_logs ADD COLUMN resource_type TEXT DEFAULT 'system';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'resource_id') THEN
            ALTER TABLE public.audit_logs ADD COLUMN resource_id TEXT DEFAULT '';
        END IF;
    END IF;
END $$;

-- 2. Stored Procedure: create_customer_order (Harmonized with canonical audit_logs)
CREATE OR REPLACE FUNCTION public.create_customer_order(
    p_items JSONB,
    p_delivery_location TEXT DEFAULT 'Counter Pickup',
    p_order_notes TEXT DEFAULT NULL,
    p_booking_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_customer_id UUID;
    v_order_id UUID;
    v_order_code TEXT;
    v_total_amount NUMERIC := 0;
    v_item JSONB;
    v_menu_item RECORD;
    v_line_total NUMERIC;
    v_quantity INT;
    v_unit_price NUMERIC;
    v_notes TEXT;
    v_random_suffix TEXT;
    v_today_str TEXT;
    v_item_count INT := 0;
BEGIN
    -- 1. Authenticate caller
    v_customer_id := auth.uid();
    IF v_customer_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required to place food order.';
    END IF;

    -- 2. Validate input array
    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Order must contain at least one menu item.';
    END IF;

    -- 3. Calculate authoritative server-side price & verify availability
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_quantity := (v_item->>'quantity')::INT;
        IF v_quantity IS NULL OR v_quantity <= 0 THEN
            RAISE EXCEPTION 'Invalid item quantity: must be greater than zero.';
        END IF;

        SELECT id, name, price, is_available
        INTO v_menu_item
        FROM public.menu_items
        WHERE id = (v_item->>'menu_item_id')::UUID;

        IF v_menu_item.id IS NULL THEN
            RAISE EXCEPTION 'Item % not found in menu catalog.', (v_item->>'menu_item_id');
        END IF;

        IF NOT v_menu_item.is_available THEN
            RAISE EXCEPTION 'Item "%" is currently sold out.', v_menu_item.name;
        END IF;

        v_unit_price := v_menu_item.price;
        v_line_total := v_unit_price * v_quantity;
        v_total_amount := v_total_amount + v_line_total;
        v_item_count := v_item_count + v_quantity;
    END LOOP;

    -- 4. Generate unique readable order code (e.g. ORD-261010-8421)
    v_today_str := to_char(timezone('utc'::text, now()), 'YYMMDD');
    v_random_suffix := LPAD(FLOOR(random() * 9000 + 1000)::TEXT, 4, '0');
    v_order_code := 'ORD-' || v_today_str || '-' || v_random_suffix;

    -- 5. Insert order record
    INSERT INTO public.orders (
        order_code,
        customer_id,
        booking_id,
        status,
        total_amount,
        payment_status,
        payment_method,
        delivery_location,
        order_notes,
        created_at,
        updated_at
    ) VALUES (
        v_order_code,
        v_customer_id,
        p_booking_id,
        'received',
        v_total_amount,
        'unpaid',
        'counter',
        COALESCE(NULLIF(TRIM(p_delivery_location), ''), 'Counter Pickup'),
        NULLIF(TRIM(p_order_notes), ''),
        timezone('utc'::text, now()),
        timezone('utc'::text, now())
    )
    RETURNING id INTO v_order_id;

    -- 6. Insert order item snapshots
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_quantity := (v_item->>'quantity')::INT;
        
        SELECT id, name, price
        INTO v_menu_item
        FROM public.menu_items
        WHERE id = (v_item->>'menu_item_id')::UUID;

        v_unit_price := v_menu_item.price;
        v_line_total := v_unit_price * v_quantity;
        v_notes := NULLIF(TRIM(v_item->>'notes'), '');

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
            v_unit_price,
            v_quantity,
            v_line_total,
            v_notes
        );
    END LOOP;

    -- 7. Audit log using canonical resource_type and resource_id columns
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
        INSERT INTO public.audit_logs (
            actor_id,
            action,
            resource_type,
            resource_id,
            details,
            created_at
        ) VALUES (
            v_customer_id,
            'customer_create_order',
            'orders',
            v_order_id::TEXT,
            jsonb_build_object(
                'order_code', v_order_code,
                'total_amount', v_total_amount,
                'item_count', v_item_count,
                'delivery_location', p_delivery_location
            ),
            timezone('utc'::text, now())
        );
    END IF;

    -- 8. Return response
    RETURN jsonb_build_object(
        'success', true,
        'order_id', v_order_id,
        'order_code', v_order_code,
        'total_amount', v_total_amount,
        'item_count', v_item_count,
        'status', 'received',
        'message', 'Order placed successfully. Waiting for kitchen preparation.'
    );
END;
$$;

-- 3. Stored Procedure: transition_order_status (Harmonized with canonical audit_logs)
CREATE OR REPLACE FUNCTION public.transition_order_status(
    p_order_id UUID,
    p_new_status TEXT,
    p_cancellation_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_current_status TEXT;
    v_order_code TEXT;
    v_valid_transition BOOLEAN := false;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
    IF v_caller_role NOT IN ('staff', 'manager', 'admin', 'owner', 'kitchen') THEN
        RAISE EXCEPTION 'Unauthorized: only lounge operations team can update kitchen status.';
    END IF;

    SELECT status, order_code INTO v_current_status, v_order_code
    FROM public.orders
    WHERE id = p_order_id;

    IF v_current_status IS NULL THEN
        RAISE EXCEPTION 'Order not found.';
    END IF;

    IF (v_current_status = 'received' AND p_new_status IN ('preparing', 'cancelled')) OR
       (v_current_status = 'preparing' AND p_new_status IN ('ready', 'cancelled')) OR
       (v_current_status = 'ready' AND p_new_status IN ('served', 'cancelled')) OR
       (v_current_status = 'served' AND p_new_status = 'served') THEN
        v_valid_transition := true;
    END IF;

    IF NOT v_valid_transition THEN
        RAISE EXCEPTION 'Invalid status transition from "%" to "%".', v_current_status, p_new_status;
    END IF;

    UPDATE public.orders
    SET
        status = p_new_status,
        cancellation_reason = CASE WHEN p_new_status = 'cancelled' THEN p_cancellation_reason ELSE cancellation_reason END,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_order_id;

    -- Audit log using canonical resource_type and resource_id
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
        INSERT INTO public.audit_logs (
            actor_id,
            action,
            resource_type,
            resource_id,
            details,
            created_at
        ) VALUES (
            v_caller_id,
            'transition_order_status',
            'orders',
            p_order_id::TEXT,
            jsonb_build_object(
                'order_code', v_order_code,
                'previous_status', v_current_status,
                'new_status', p_new_status,
                'cancellation_reason', p_cancellation_reason
            ),
            timezone('utc'::text, now())
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'order_id', p_order_id,
        'order_code', v_order_code,
        'previous_status', v_current_status,
        'new_status', p_new_status
    );
END;
$$;

-- 4. Stored Procedure: update_menu_item_availability (Harmonized with canonical audit_logs)
CREATE OR REPLACE FUNCTION public.update_menu_item_availability(
    p_menu_item_id UUID,
    p_is_available BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_item_name TEXT;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
    IF v_caller_role NOT IN ('staff', 'manager', 'admin', 'owner', 'kitchen') THEN
        RAISE EXCEPTION 'Unauthorized: only lounge staff, kitchen, or manager can toggle item availability.';
    END IF;

    SELECT name INTO v_item_name
    FROM public.menu_items
    WHERE id = p_menu_item_id;

    IF v_item_name IS NULL THEN
        RAISE EXCEPTION 'Menu item not found.';
    END IF;

    UPDATE public.menu_items
    SET
        is_available = p_is_available,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_menu_item_id;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
        INSERT INTO public.audit_logs (
            actor_id,
            action,
            resource_type,
            resource_id,
            details,
            created_at
        ) VALUES (
            v_caller_id,
            'update_menu_item_availability',
            'menu_items',
            p_menu_item_id::TEXT,
            jsonb_build_object(
                'item_name', v_item_name,
                'is_available', p_is_available
            ),
            timezone('utc'::text, now())
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'menu_item_id', p_menu_item_id,
        'item_name', v_item_name,
        'is_available', p_is_available
    );
END;
$$;

-- 5. Stored Procedure: update_menu_item_price (Harmonized with canonical audit_logs)
CREATE OR REPLACE FUNCTION public.update_menu_item_price(
    p_menu_item_id UUID,
    p_new_price NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_item_name TEXT;
    v_old_price NUMERIC;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
    IF v_caller_role NOT IN ('manager', 'admin', 'owner') THEN
        RAISE EXCEPTION 'Unauthorized: only manager, admin, or owner can alter catalog pricing.';
    END IF;

    IF p_new_price IS NULL OR p_new_price < 0 THEN
        RAISE EXCEPTION 'Invalid price: must be non-negative.';
    END IF;

    SELECT name, price INTO v_item_name, v_old_price
    FROM public.menu_items
    WHERE id = p_menu_item_id;

    IF v_item_name IS NULL THEN
        RAISE EXCEPTION 'Menu item not found.';
    END IF;

    UPDATE public.menu_items
    SET
        price = p_new_price,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_menu_item_id;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
        INSERT INTO public.audit_logs (
            actor_id,
            action,
            resource_type,
            resource_id,
            details,
            created_at
        ) VALUES (
            v_caller_id,
            'update_menu_item_price',
            'menu_items',
            p_menu_item_id::TEXT,
            jsonb_build_object(
                'item_name', v_item_name,
                'old_price', v_old_price,
                'new_price', p_new_price
            ),
            timezone('utc'::text, now())
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'menu_item_id', p_menu_item_id,
        'item_name', v_item_name,
        'old_price', v_old_price,
        'new_price', p_new_price
    );
END;
$$;

-- Permissions
REVOKE EXECUTE ON FUNCTION public.create_customer_order FROM anon;
GRANT EXECUTE ON FUNCTION public.create_customer_order TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_order_status TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_menu_item_availability TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_menu_item_price TO authenticated;
