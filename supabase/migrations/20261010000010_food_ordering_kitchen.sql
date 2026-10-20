-- ==============================================================================
-- ESPL DIGITAL PLATFORM — MIGRATION 10 (CANDIDATE / NOT YET APPLIED)
-- ==============================================================================
-- File: supabase/migrations/20261010000010_food_ordering_kitchen.sql
-- Purpose:
--   1. Non-destructive schema extensions for customer food ordering & delivery context.
--   2. Server-authoritative order creation RPC (create_customer_order):
--      - Zero trust in client pricing or totals.
--      - Snapshot creation of unit prices and item names in order_items.
--      - Verification of menu item availability and positive quantities.
--   3. Server-authoritative order status transition RPC (transition_order_status):
--      - Strict linear workflow: received -> preparing -> ready -> served (or cancelled).
--      - Prevents invalid or backwards transitions.
--      - Full audit trail logging.
--   4. Menu management RPCs:
--      - update_menu_item_availability (staff / admin / manager / owner)
--      - update_menu_item_price (manager / admin / owner only, preserves past orders)
--   5. Kitchen role separation and RLS policies.
--
-- Safety Guarantees:
--   - Non-destructive (ALTER TABLE ... ADD COLUMN IF NOT EXISTS).
--   - Preserves all 13 verified ESPL menu items and 3 categories intact.
--   - Preserves all existing tables, bookings, tickets, and tournaments.
--   - Backward-compatible with client fallback logic.
-- ==============================================================================

-- 1. EXTEND ORDERS TABLE WITH DELIVERY & LIFECYCLE METADATA
ALTER TABLE public.orders 
    ADD COLUMN IF NOT EXISTS delivery_location TEXT,
    ADD COLUMN IF NOT EXISTS order_notes TEXT,
    ADD COLUMN IF NOT EXISTS fulfilled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cancelled_reason TEXT;

-- Indexing for high-throughput KDS queue and customer order lookups
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON public.orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_booking_id ON public.orders(booking_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_menu_item_id ON public.order_items(menu_item_id);

-- 2. ROLE HELPER FUNCTIONS FOR KITCHEN AND STAFF
CREATE OR REPLACE FUNCTION public.is_kitchen()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'kitchen'
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_kitchen_or_staff()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role IN ('kitchen', 'staff', 'manager', 'admin', 'owner')
    );
END;
$$;

-- 3. SERVER-AUTHORITATIVE ORDER CREATION RPC
-- Client price is COMPLETELY UNTRUSTED. Prices and names are fetched directly from menu_items.
CREATE OR REPLACE FUNCTION public.create_customer_order(
    p_items JSONB,
    p_delivery_location TEXT DEFAULT NULL,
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
    v_total_amount NUMERIC(10, 2) := 0.00;
    v_item JSONB;
    v_item_id UUID;
    v_quantity INT;
    v_notes TEXT;
    v_item_name TEXT;
    v_unit_price NUMERIC(10, 2);
    v_is_available BOOLEAN;
    v_line_total NUMERIC(10, 2);
    v_item_count INT;
    v_retry_count INT := 0;
    v_code_exists BOOLEAN;
BEGIN
    -- Enforce customer authentication: anonymous order placement is strictly blocked
    v_customer_id := auth.uid();
    IF v_customer_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required to place food orders.';
    END IF;

    -- Validate items array
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'Order items must be a valid non-empty JSON array.';
    END IF;

    v_item_count := jsonb_array_length(p_items);
    IF v_item_count = 0 THEN
        RAISE EXCEPTION 'Cannot create an empty order. At least one item is required.';
    END IF;

    IF v_item_count > 50 THEN
        RAISE EXCEPTION 'Exceeded maximum order item limit (50 items per order).';
    END IF;

    -- Validate optional booking link: must belong to the authenticated caller or caller must be staff
    IF p_booking_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.bookings 
            WHERE id = p_booking_id 
              AND (customer_id = v_customer_id OR public.is_kitchen_or_staff())
        ) THEN
            RAISE EXCEPTION 'Specified booking reference not found or does not belong to your account.';
        END IF;
    END IF;

    -- Generate collision-free order code (e.g. ORD-9A2F4C)
    LOOP
        v_order_code := 'ORD-' || upper(substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 6));
        SELECT EXISTS (SELECT 1 FROM public.orders WHERE order_code = v_order_code) INTO v_code_exists;
        EXIT WHEN NOT v_code_exists;
        v_retry_count := v_retry_count + 1;
        IF v_retry_count > 10 THEN
            RAISE EXCEPTION 'Failed to generate unique order code after multiple attempts.';
        END IF;
    END LOOP;

    -- Pass 1: Validate items, verify availability, and compute authoritative total
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_item_id := (v_item->>'menu_item_id')::UUID;
        v_quantity := (v_item->>'quantity')::INT;

        IF v_item_id IS NULL THEN
            RAISE EXCEPTION 'Invalid order item: menu_item_id is required.';
        END IF;

        IF v_quantity IS NULL OR v_quantity <= 0 THEN
            RAISE EXCEPTION 'Invalid order item: quantity must be greater than zero.';
        END IF;

        IF v_quantity > 50 THEN
            RAISE EXCEPTION 'Invalid order item: quantity exceeds maximum allowed per item (50).';
        END IF;

        -- Fetch authoritative item record directly from catalog
        SELECT name, price, is_available
        INTO v_item_name, v_unit_price, v_is_available
        FROM public.menu_items
        WHERE id = v_item_id;

        IF v_item_name IS NULL THEN
            RAISE EXCEPTION 'Menu item % not found in active catalog.', v_item_id;
        END IF;

        IF NOT v_is_available THEN
            RAISE EXCEPTION 'Menu item "%" is currently sold out / unavailable.', v_item_name;
        END IF;

        IF v_unit_price < 0 THEN
            RAISE EXCEPTION 'Corrupted menu item price for "%".', v_item_name;
        END IF;

        v_line_total := round(v_unit_price * v_quantity, 2);
        v_total_amount := v_total_amount + v_line_total;
    END LOOP;

    -- Insert authoritative order header
    INSERT INTO public.orders (
        order_code,
        booking_id,
        customer_id,
        status,
        total_amount,
        payment_status,
        delivery_location,
        order_notes,
        created_at,
        updated_at
    ) VALUES (
        v_order_code,
        p_booking_id,
        v_customer_id,
        'received',
        v_total_amount,
        'unpaid',
        trim(p_delivery_location),
        trim(p_order_notes),
        timezone('utc'::text, now()),
        timezone('utc'::text, now())
    )
    RETURNING id INTO v_order_id;

    -- Pass 2: Insert immutable historical snapshots into order_items
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_item_id := (v_item->>'menu_item_id')::UUID;
        v_quantity := (v_item->>'quantity')::INT;
        v_notes := trim(v_item->>'notes');

        SELECT name, price
        INTO v_item_name, v_unit_price
        FROM public.menu_items
        WHERE id = v_item_id;

        v_line_total := round(v_unit_price * v_quantity, 2);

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
            v_item_id,
            v_item_name,
            v_unit_price,
            v_quantity,
            v_line_total,
            v_notes
        );
    END LOOP;

    -- Audit log if table exists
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
            v_order_id,
            jsonb_build_object(
                'order_code', v_order_code,
                'total_amount', v_total_amount,
                'item_count', v_item_count,
                'delivery_location', p_delivery_location
            ),
            timezone('utc'::text, now())
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'order_id', v_order_id,
        'order_code', v_order_code,
        'total_amount', v_total_amount,
        'status', 'received',
        'payment_status', 'unpaid',
        'item_count', v_item_count
    );
END;
$$;

-- 4. SERVER-AUTHORITATIVE KITCHEN STATUS TRANSITION RPC
CREATE OR REPLACE FUNCTION public.transition_order_status(
    p_order_id UUID,
    p_new_status TEXT,
    p_reason TEXT DEFAULT NULL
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
    v_is_authorized BOOLEAN := FALSE;
    v_order_code TEXT;
BEGIN
    v_caller_id := auth.uid();

    -- Validate authentication & role
    IF v_caller_id IS NOT NULL THEN
        SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
        IF v_caller_role IN ('kitchen', 'staff', 'manager', 'admin', 'owner') THEN
            v_is_authorized := TRUE;
        END IF;
    END IF;

    IF NOT v_is_authorized THEN
        RAISE EXCEPTION 'Unauthorized: only kitchen, staff, or admin operators can transition order status.';
    END IF;

    -- Validate target status
    IF p_new_status NOT IN ('received', 'preparing', 'ready', 'served', 'cancelled') THEN
        RAISE EXCEPTION 'Invalid order status: %', p_new_status;
    END IF;

    -- Concurrency lock on order row
    SELECT status, order_code INTO v_current_status, v_order_code
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF v_current_status IS NULL THEN
        RAISE EXCEPTION 'Order with ID % not found.', p_order_id;
    END IF;

    -- Terminal states cannot be transitioned further
    IF v_current_status = 'served' THEN
        RAISE EXCEPTION 'Order % is already SERVED and completed. Status cannot be modified.', v_order_code;
    END IF;

    IF v_current_status = 'cancelled' THEN
        RAISE EXCEPTION 'Order % is CANCELLED. Status cannot be modified.', v_order_code;
    END IF;

    -- Enforce strict forward pipeline rules
    IF v_current_status = 'received' AND p_new_status NOT IN ('preparing', 'cancelled') THEN
        RAISE EXCEPTION 'Invalid transition from RECEIVED to %. Allowed: PREPARING or CANCELLED.', p_new_status;
    END IF;

    IF v_current_status = 'preparing' AND p_new_status NOT IN ('ready', 'cancelled') THEN
        RAISE EXCEPTION 'Invalid transition from PREPARING to %. Allowed: READY or CANCELLED.', p_new_status;
    END IF;

    IF v_current_status = 'ready' AND p_new_status NOT IN ('served', 'cancelled') THEN
        RAISE EXCEPTION 'Invalid transition from READY to %. Allowed: SERVED or CANCELLED.', p_new_status;
    END IF;

    -- Execute status transition
    UPDATE public.orders
    SET
        status = p_new_status,
        updated_at = timezone('utc'::text, now()),
        fulfilled_at = CASE WHEN p_new_status = 'served' THEN timezone('utc'::text, now()) ELSE fulfilled_at END,
        cancelled_at = CASE WHEN p_new_status = 'cancelled' THEN timezone('utc'::text, now()) ELSE cancelled_at END,
        cancelled_reason = CASE WHEN p_new_status = 'cancelled' THEN trim(p_reason) ELSE cancelled_reason END
    WHERE id = p_order_id;

    -- Audit log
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
            p_order_id,
            jsonb_build_object(
                'order_code', v_order_code,
                'previous_status', v_current_status,
                'new_status', p_new_status,
                'reason', p_reason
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

-- 5. MENU MANAGEMENT RPCS (AVAILABILITY & PRICE)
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
    IF v_caller_role NOT IN ('staff', 'manager', 'admin', 'owner') THEN
        RAISE EXCEPTION 'Unauthorized: only staff, manager, or admin can toggle menu availability.';
    END IF;

    SELECT name INTO v_item_name FROM public.menu_items WHERE id = p_menu_item_id;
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
            p_menu_item_id,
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
            p_menu_item_id,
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

-- 6. PERMISSIONS & GRANTS
GRANT EXECUTE ON FUNCTION public.is_kitchen TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_kitchen_or_staff TO anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_customer_order FROM anon;
GRANT EXECUTE ON FUNCTION public.create_customer_order TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_order_status TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_menu_item_availability TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_menu_item_price TO authenticated;

-- 7. REINFORCE RLS POLICIES FOR OPERATIONAL ISOLATION
-- Allow kitchen role to read operational orders and line items
DROP POLICY IF EXISTS "Orders viewable by customer or staff" ON public.orders;
CREATE POLICY "Orders viewable by customer or staff" ON public.orders FOR SELECT
    USING (auth.uid() = customer_id OR public.is_kitchen_or_staff());

DROP POLICY IF EXISTS "Order items viewable by order owner or staff" ON public.order_items;
CREATE POLICY "Order items viewable by order owner or staff" ON public.order_items FOR SELECT
    USING (EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.id = order_id
          AND (o.customer_id = auth.uid() OR public.is_kitchen_or_staff())
    ));
