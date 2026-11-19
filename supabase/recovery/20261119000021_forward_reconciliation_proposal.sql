-- ESPL production reconciliation proposal.
-- NOT an active migration: intentionally stored outside supabase/migrations/.
-- Never run against production without an approved backup, a populated schema
-- snapshot, staging rehearsal, and explicit deployment approval.
--
-- PostgreSQL target: 17.11. This transaction contains additive schema work,
-- security corrections, and the dashboard/reporting RPCs. It does not insert
-- station, booking, payment, order, closing, or loyalty records.
--
-- Preconditions are deliberately fail-closed. IF NOT EXISTS alone is not
-- accepted as proof that an existing object has a compatible definition.

BEGIN;

DO $preflight$
DECLARE
    v_constraint text;
    v_name text;
BEGIN
    IF current_setting('server_version_num')::integer < 170000 THEN
        RAISE EXCEPTION 'Preflight failed: proposal requires the approved PostgreSQL 17 target.';
    END IF;

    IF to_regclass('public.profiles') IS NULL
       OR to_regclass('public.bookings') IS NULL
       OR to_regclass('public.check_ins') IS NULL
       OR to_regclass('public.payments') IS NULL
       OR to_regclass('public.orders') IS NULL
       OR to_regclass('public.stations') IS NULL
       OR to_regclass('public.games') IS NULL
       OR to_regclass('public.audit_logs') IS NULL
       OR to_regclass('public.loyalty_accounts') IS NULL
       OR to_regclass('public.loyalty_transactions') IS NULL
       OR to_regclass('public.referrals') IS NULL
       OR to_regclass('public.order_items') IS NULL
       OR to_regclass('public.station_categories') IS NULL
       OR to_regclass('public.booking_tickets') IS NULL THEN
        RAISE EXCEPTION 'Preflight failed: one or more required baseline relations are absent.';
    END IF;

    IF to_regclass('public.loyalty_ledger') IS NULL
       OR to_regclass('public.membership_plans') IS NULL
       OR to_regclass('public.tournament_participants') IS NULL THEN
        RAISE EXCEPTION 'Preflight failed: a Migration 1 compatibility view is absent; preserve and reconcile it separately.';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM (VALUES
            ('loyalty_ledger'::text),
            ('membership_plans'::text),
            ('tournament_participants'::text)
        ) expected(view_name)
        JOIN pg_class c ON c.oid = to_regclass('public.' || expected.view_name)
        WHERE c.relkind <> 'v'
    ) THEN
        RAISE EXCEPTION 'Preflight failed: an expected compatibility view name is not a view.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'payments'
          AND column_name = 'provider' AND data_type = 'text' AND is_nullable = 'NO'
    ) OR NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'payments'
          AND column_name = 'status' AND data_type = 'text' AND is_nullable = 'NO'
    ) OR NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'payments'
          AND column_name = 'amount' AND data_type = 'numeric'
    ) OR NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'payments'
          AND column_name = 'refund_amount' AND data_type = 'numeric'
    ) THEN
        RAISE EXCEPTION 'Preflight failed: payments columns do not match the audited definitions.';
    END IF;

    IF to_regclass('public.register_shifts') IS NOT NULL
       OR to_regclass('public.daily_closings') IS NOT NULL THEN
        RAISE EXCEPTION 'Preflight failed: a closing table already exists; compare its complete definition before reconciliation.';
    END IF;

    FOREACH v_name IN ARRAY ARRAY[
        'bookings.created_by_staff_id',
        'bookings.cancelled_by',
        'bookings.cancelled_at',
        'check_ins.checked_out_at',
        'check_ins.checked_out_by',
        'payments.recorded_by',
        'payments.receipt_number',
        'payments.payment_notes',
        'orders.recorded_by',
        'orders.payment_method',
        'games.genre',
        'games.tag',
        'games.players',
        'games.is_available',
        'games.is_archived',
        'games.storage_path'
    ]
    LOOP
        IF EXISTS (
            SELECT 1
            FROM information_schema.columns c
            WHERE c.table_schema = 'public'
              AND c.table_name = split_part(v_name, '.', 1)
              AND c.column_name = split_part(v_name, '.', 2)
        ) THEN
            RAISE EXCEPTION 'Preflight failed: %.% exists; verify its complete type/default/nullability/FK before proceeding.',
                split_part(v_name, '.', 1), split_part(v_name, '.', 2);
        END IF;
    END LOOP;

    SELECT pg_get_constraintdef(c.oid, true)
      INTO v_constraint
      FROM pg_constraint c
     WHERE c.conrelid = 'public.payments'::regclass
       AND c.conname = 'payments_provider_check';
    IF v_constraint IS NULL
       OR v_constraint NOT ILIKE '%razorpay%'
       OR v_constraint NOT ILIKE '%upi_qr%'
       OR v_constraint NOT ILIKE '%cash%'
       OR v_constraint NOT ILIKE '%card%'
       OR v_constraint ILIKE '%counter_upi%'
       OR v_constraint ILIKE '%counter%' THEN
        RAISE EXCEPTION 'Preflight failed: payments_provider_check is not the audited legacy constraint.';
    END IF;
    IF (
        SELECT c.column_default
        FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.table_name = 'payments'
          AND c.column_name = 'provider'
    ) IS DISTINCT FROM '''counter''::text' THEN
        RAISE EXCEPTION 'Preflight failed: payments.provider default differs from the audited counter default.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.payments
        WHERE provider NOT IN ('razorpay', 'upi_qr', 'cash', 'card', 'counter_upi', 'counter')
    ) THEN
        RAISE EXCEPTION 'Preflight failed: payments contains a provider outside the approved value set.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.loyalty_transactions
        WHERE action_type IN ('food_spend', 'referral_bonus')
          AND reference_id IS NOT NULL
        GROUP BY action_type, reference_id
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'Preflight failed: duplicate food/referral XP references prevent safe idempotency enforcement.';
    END IF;

    IF to_regclass('public.idx_loyalty_txns_food_referral_unique') IS NOT NULL THEN
        RAISE EXCEPTION 'Preflight failed: the proposed XP index name already exists; compare its complete definition.';
    END IF;
    FOREACH v_name IN ARRAY ARRAY[
        'idx_register_shifts_date',
        'idx_register_shifts_staff',
        'idx_unique_open_staff_shift',
        'idx_daily_closings_date',
        'idx_payments_paid_created_at',
        'idx_bookings_created_at',
        'idx_check_ins_active_station_booking',
        'idx_games_is_archived',
        'idx_games_is_available',
        'idx_games_genre',
        'idx_games_featured',
        'idx_games_display_order'
    ]
    LOOP
        IF to_regclass('public.' || v_name) IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight failed: index % already exists; compare its complete definition first.', v_name;
        END IF;
    END LOOP;

    IF to_regprocedure('public.transition_order_status(uuid,text,text)') IS NOT NULL
       AND (
           SELECT p.proargnames[3]
           FROM pg_proc p
           WHERE p.oid = to_regprocedure('public.transition_order_status(uuid,text,text)')
       ) IS DISTINCT FROM 'p_reason' THEN
        RAISE EXCEPTION 'Preflight failed: transition_order_status argument name is not the audited p_reason.';
    END IF;
END
$preflight$;

-- A. Missing additive columns. Foreign keys are explicit and non-destructive.
ALTER TABLE public.check_ins
    ADD COLUMN checked_out_at timestamptz,
    ADD COLUMN checked_out_by uuid
        REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.bookings
    ADD COLUMN created_by_staff_id uuid
        REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN cancelled_by uuid
        REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN cancelled_at timestamptz;

ALTER TABLE public.payments
    ADD COLUMN recorded_by uuid
        REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN receipt_number text,
    ADD COLUMN payment_notes text;

ALTER TABLE public.orders
    ADD COLUMN recorded_by uuid
        REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN payment_method text;

ALTER TABLE public.games
    ADD COLUMN genre text,
    ADD COLUMN tag text,
    ADD COLUMN players text DEFAULT '1-2 Players',
    ADD COLUMN is_available boolean NOT NULL DEFAULT true,
    ADD COLUMN is_archived boolean NOT NULL DEFAULT false,
    ADD COLUMN storage_path text;

-- B. Closing tables follow Migration 14's definitions. They start empty.
CREATE TABLE public.register_shifts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_date date NOT NULL,
    shift_label text NOT NULL DEFAULT 'General'
        CHECK (shift_label IN ('Morning', 'Evening', 'General', 'Full Day')),
    staff_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    opened_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
    closed_at timestamptz,
    status text NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'closed', 'reopened')),
    opening_float numeric(10, 2) NOT NULL DEFAULT 0 CHECK (opening_float >= 0),
    expected_cash numeric(10, 2) DEFAULT 0,
    counted_cash numeric(10, 2),
    cash_variance numeric(10, 2),
    variance_notes text,
    handover_to_staff_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    closing_notes text,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.daily_closings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_date date NOT NULL UNIQUE,
    status text NOT NULL DEFAULT 'in_progress'
        CHECK (status IN ('in_progress', 'closed', 'audited')),
    closed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    closed_at timestamptz,
    opening_float numeric(10, 2) NOT NULL DEFAULT 0 CHECK (opening_float >= 0),
    total_sales numeric(10, 2) NOT NULL DEFAULT 0,
    gaming_sales numeric(10, 2) NOT NULL DEFAULT 0,
    food_sales numeric(10, 2) NOT NULL DEFAULT 0,
    cash_sales numeric(10, 2) NOT NULL DEFAULT 0,
    upi_counter_sales numeric(10, 2) NOT NULL DEFAULT 0,
    card_counter_sales numeric(10, 2) NOT NULL DEFAULT 0,
    online_sales numeric(10, 2) NOT NULL DEFAULT 0,
    unpaid_amount numeric(10, 2) NOT NULL DEFAULT 0,
    cancelled_amount numeric(10, 2) NOT NULL DEFAULT 0,
    refunded_amount numeric(10, 2) NOT NULL DEFAULT 0,
    expected_cash numeric(10, 2) NOT NULL DEFAULT 0,
    counted_cash numeric(10, 2),
    cash_variance numeric(10, 2),
    variance_notes text,
    closing_notes text,
    unresolved_active_sessions integer NOT NULL DEFAULT 0,
    unresolved_unpaid_orders integer NOT NULL DEFAULT 0,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX idx_register_shifts_date ON public.register_shifts (business_date);
CREATE INDEX idx_register_shifts_staff ON public.register_shifts (staff_id);
CREATE UNIQUE INDEX idx_unique_open_staff_shift
    ON public.register_shifts (staff_id, business_date) WHERE status = 'open';
CREATE INDEX idx_daily_closings_date ON public.daily_closings (business_date);
CREATE INDEX idx_payments_paid_created_at
    ON public.payments (created_at) WHERE status = 'paid';
CREATE INDEX idx_bookings_created_at ON public.bookings (created_at);
CREATE INDEX idx_check_ins_active_station_booking
    ON public.check_ins (station_id, booking_id)
    WHERE status IN ('active', 'overtime');
CREATE INDEX idx_games_is_archived ON public.games (is_archived);
CREATE INDEX idx_games_is_available ON public.games (is_available);
CREATE INDEX idx_games_genre ON public.games (genre);
CREATE INDEX idx_games_featured ON public.games (featured);
CREATE INDEX idx_games_display_order ON public.games (display_order);

ALTER TABLE public.register_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_closings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can read register shifts"
ON public.register_shifts FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role IN ('staff', 'manager', 'admin', 'owner')
    )
);

CREATE POLICY "Staff can read daily closings"
ON public.daily_closings FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role IN ('staff', 'manager', 'admin', 'owner')
    )
);

REVOKE ALL ON TABLE public.register_shifts, public.daily_closings
    FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.register_shifts, public.daily_closings TO authenticated;
GRANT ALL ON TABLE public.register_shifts, public.daily_closings TO service_role;

-- C. Fix provider check/default. Remove the ambiguous default rather than
--    inventing a tender type; all known application payment writers pass one.
--    The preflight rejects any existing unknown provider before replacement.
ALTER TABLE public.payments ALTER COLUMN provider DROP DEFAULT;
ALTER TABLE public.payments DROP CONSTRAINT payments_provider_check;
ALTER TABLE public.payments
    ADD CONSTRAINT payments_provider_check
    CHECK (provider IN ('razorpay', 'upi_qr', 'cash', 'card', 'counter_upi', 'counter'))
    NOT VALID;
ALTER TABLE public.payments VALIDATE CONSTRAINT payments_provider_check;

-- D. Preserve the three Migration 1 views while making base-table RLS apply
--    as the API caller. Remove broad anonymous and write access.
ALTER VIEW public.loyalty_ledger SET (security_invoker = true);
ALTER VIEW public.membership_plans SET (security_invoker = true);
ALTER VIEW public.tournament_participants SET (security_invoker = true);
REVOKE ALL ON public.loyalty_ledger, public.membership_plans,
              public.tournament_participants FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.loyalty_ledger, public.membership_plans,
                public.tournament_participants TO authenticated;

-- E. Repair games visibility and admin write checks without changing records.
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Active games viewable by everyone" ON public.games;
CREATE POLICY "Active games viewable by everyone"
ON public.games FOR SELECT
USING ((active = true AND is_archived = false) OR public.is_staff_or_admin());

DROP POLICY IF EXISTS "Admins manage games" ON public.games;
CREATE POLICY "Admins manage games"
ON public.games FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- F. Replace the kitchen transition RPC with deployed argument name p_reason
--    and canonical orders.cancelled_reason/audit_logs resource columns.
CREATE OR REPLACE FUNCTION public.transition_order_status(
    p_order_id uuid,
    p_new_status text,
    p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    v_caller_id uuid := auth.uid();
    v_caller_role text;
    v_current_status text;
    v_order_code text;
BEGIN
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
    END IF;

    SELECT p.role INTO v_caller_role
    FROM public.profiles p
    WHERE p.id = v_caller_id;

    IF v_caller_role IS NULL
       OR v_caller_role NOT IN ('kitchen', 'staff', 'manager', 'admin', 'owner') THEN
        RAISE EXCEPTION 'Unauthorized order status transition.' USING ERRCODE = '42501';
    END IF;

    IF p_new_status NOT IN ('received', 'preparing', 'ready', 'served', 'cancelled') THEN
        RAISE EXCEPTION 'Invalid order status: %', p_new_status;
    END IF;

    SELECT o.status, o.order_code
      INTO v_current_status, v_order_code
      FROM public.orders o
     WHERE o.id = p_order_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found.';
    END IF;
    IF v_current_status IN ('served', 'cancelled') THEN
        RAISE EXCEPTION 'Terminal order status cannot be changed.';
    END IF;
    IF NOT (
        (v_current_status = 'received' AND p_new_status IN ('preparing', 'cancelled'))
        OR (v_current_status = 'preparing' AND p_new_status IN ('ready', 'cancelled'))
        OR (v_current_status = 'ready' AND p_new_status IN ('served', 'cancelled'))
        OR (v_current_status = 'served' AND p_new_status = 'served')
    ) THEN
        RAISE EXCEPTION 'Invalid transition from % to %.', v_current_status, p_new_status;
    END IF;

    UPDATE public.orders
       SET status = p_new_status,
           updated_at = now(),
           fulfilled_at = CASE WHEN p_new_status = 'served' THEN now() ELSE fulfilled_at END,
           cancelled_at = CASE WHEN p_new_status = 'cancelled' THEN now() ELSE cancelled_at END,
           cancelled_reason = CASE
               WHEN p_new_status = 'cancelled' THEN NULLIF(btrim(p_reason), '')
               ELSE cancelled_reason
           END
     WHERE id = p_order_id;

    INSERT INTO public.audit_logs (
        actor_id, action, resource_type, resource_id, details, created_at
    ) VALUES (
        v_caller_id,
        'transition_order_status',
        'orders',
        p_order_id::text,
        jsonb_build_object(
            'order_code', v_order_code,
            'previous_status', v_current_status,
            'new_status', p_new_status,
            'reason', p_reason
        ),
        now()
    );

    RETURN jsonb_build_object(
        'success', true,
        'order_id', p_order_id,
        'order_code', v_order_code,
        'previous_status', v_current_status,
        'new_status', p_new_status
    );
END
$function$;
REVOKE ALL ON FUNCTION public.transition_order_status(uuid, text, text)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_order_status(uuid, text, text)
    TO authenticated, service_role;

-- Replace the remaining food RPCs as well: all audit writes use the canonical
-- resource_type/resource_id columns, never the legacy entity_* names.
CREATE OR REPLACE FUNCTION public.create_customer_order(
    p_items jsonb,
    p_delivery_location text DEFAULT 'Counter Pickup',
    p_order_notes text DEFAULT NULL,
    p_booking_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    v_customer_id uuid := auth.uid();
    v_order_id uuid;
    v_order_code text;
    v_total numeric(10, 2) := 0;
    v_item_count integer := 0;
    v_item jsonb;
    v_menu_item record;
    v_quantity integer;
    v_unit_price numeric(10, 2);
BEGIN
    IF v_customer_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
    END IF;
    IF p_items IS NULL OR jsonb_typeof(p_items) IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Order must contain at least one menu item.';
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
    LOOP
        v_quantity := (v_item->>'quantity')::integer;
        IF v_quantity IS NULL OR v_quantity <= 0 THEN
            RAISE EXCEPTION 'Item quantity must be positive.';
        END IF;
        SELECT mi.id, mi.name, mi.price, mi.is_available
          INTO v_menu_item
          FROM public.menu_items mi
         WHERE mi.id = (v_item->>'menu_item_id')::uuid
         FOR SHARE;
        IF NOT FOUND OR NOT v_menu_item.is_available THEN
            RAISE EXCEPTION 'Menu item is missing or unavailable.';
        END IF;
        v_total := v_total + v_menu_item.price * v_quantity;
        v_item_count := v_item_count + v_quantity;
    END LOOP;

    v_order_code := 'ORD-' || to_char(now() AT TIME ZONE 'UTC', 'YYMMDD')
        || '-' || lpad(floor(random() * 9000 + 1000)::text, 4, '0');
    INSERT INTO public.orders (
        order_code, customer_id, booking_id, status, total_amount,
        payment_status, payment_method, delivery_location, order_notes,
        created_at, updated_at
    ) VALUES (
        v_order_code, v_customer_id, p_booking_id, 'received', v_total,
        'unpaid', 'counter',
        COALESCE(NULLIF(btrim(p_delivery_location), ''), 'Counter Pickup'),
        NULLIF(btrim(p_order_notes), ''), now(), now()
    ) RETURNING id INTO v_order_id;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
    LOOP
        v_quantity := (v_item->>'quantity')::integer;
        SELECT mi.id, mi.name, mi.price
          INTO v_menu_item
          FROM public.menu_items mi
         WHERE mi.id = (v_item->>'menu_item_id')::uuid;
        v_unit_price := v_menu_item.price;
        INSERT INTO public.order_items (
            order_id, menu_item_id, item_name_snapshot, unit_price,
            quantity, total_price, item_notes
        ) VALUES (
            v_order_id, v_menu_item.id, v_menu_item.name, v_unit_price,
            v_quantity, v_unit_price * v_quantity,
            NULLIF(btrim(v_item->>'notes'), '')
        );
    END LOOP;

    INSERT INTO public.audit_logs (
        actor_id, action, resource_type, resource_id, details, created_at
    ) VALUES (
        v_customer_id, 'customer_create_order', 'orders', v_order_id::text,
        jsonb_build_object(
            'order_code', v_order_code, 'total_amount', v_total,
            'item_count', v_item_count, 'delivery_location', p_delivery_location
        ), now()
    );

    RETURN jsonb_build_object(
        'success', true, 'order_id', v_order_id, 'order_code', v_order_code,
        'total_amount', v_total, 'item_count', v_item_count,
        'status', 'received',
        'message', 'Order placed successfully. Waiting for kitchen preparation.'
    );
END
$function$;

CREATE OR REPLACE FUNCTION public.update_menu_item_availability(
    p_menu_item_id uuid,
    p_is_available boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_role text;
    v_name text;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
    END IF;
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_uid;
    IF v_role IS NULL OR v_role NOT IN ('kitchen', 'staff', 'manager', 'admin', 'owner') THEN
        RAISE EXCEPTION 'Unauthorized.' USING ERRCODE = '42501';
    END IF;
    UPDATE public.menu_items
       SET is_available = p_is_available, updated_at = now()
     WHERE id = p_menu_item_id
     RETURNING name INTO v_name;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Menu item not found.';
    END IF;
    INSERT INTO public.audit_logs (
        actor_id, action, resource_type, resource_id, details, created_at
    ) VALUES (
        v_uid, 'update_menu_item_availability', 'menu_items', p_menu_item_id::text,
        jsonb_build_object('item_name', v_name, 'is_available', p_is_available), now()
    );
    RETURN jsonb_build_object(
        'success', true, 'menu_item_id', p_menu_item_id,
        'item_name', v_name, 'is_available', p_is_available
    );
END
$function$;

CREATE OR REPLACE FUNCTION public.update_menu_item_price(
    p_menu_item_id uuid,
    p_new_price numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_role text;
    v_name text;
    v_old_price numeric;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
    END IF;
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_uid;
    IF v_role IS NULL OR v_role NOT IN ('manager', 'admin', 'owner') THEN
        RAISE EXCEPTION 'Unauthorized.' USING ERRCODE = '42501';
    END IF;
    IF p_new_price IS NULL OR p_new_price < 0 THEN
        RAISE EXCEPTION 'Price must be a non-negative value.';
    END IF;
    SELECT mi.name, mi.price
      INTO v_name, v_old_price
      FROM public.menu_items mi
     WHERE mi.id = p_menu_item_id
     FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Menu item not found.';
    END IF;
    UPDATE public.menu_items
       SET price = p_new_price, updated_at = now()
     WHERE id = p_menu_item_id;
    INSERT INTO public.audit_logs (
        actor_id, action, resource_type, resource_id, details, created_at
    ) VALUES (
        v_uid, 'update_menu_item_price', 'menu_items', p_menu_item_id::text,
        jsonb_build_object('item_name', v_name, 'new_price', p_new_price), now()
    );
    RETURN jsonb_build_object(
        'success', true, 'menu_item_id', p_menu_item_id,
        'item_name', v_name, 'old_price', v_old_price, 'new_price', p_new_price
    );
END
$function$;

REVOKE ALL ON FUNCTION public.create_customer_order(jsonb, text, text, uuid)
    FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_customer_order(jsonb, text, text, uuid)
    TO authenticated;
REVOKE ALL ON FUNCTION public.update_menu_item_availability(uuid, boolean)
    FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.update_menu_item_availability(uuid, boolean)
    TO authenticated;
REVOKE ALL ON FUNCTION public.update_menu_item_price(uuid, numeric)
    FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.update_menu_item_price(uuid, numeric)
    TO authenticated;

-- G. Idempotent food XP: only a served, fully paid order with recorded net
--    payment qualifies. Referral qualification remains owned by Migration 8's
--    process_qualifying_referral; no duplicate referral-award RPC is created.
CREATE UNIQUE INDEX idx_loyalty_txns_food_referral_unique
    ON public.loyalty_transactions (action_type, reference_id)
    WHERE action_type IN ('food_spend', 'referral_bonus') AND reference_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.award_food_order_xp(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    v_customer_id uuid;
    v_total numeric(10, 2);
    v_status text;
    v_payment_status text;
    v_paid numeric(10, 2);
    v_rate integer;
    v_xp integer;
    v_account_id uuid;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role'
       AND NOT public.is_staff_or_admin() THEN
        RAISE EXCEPTION 'Unauthorized XP award.' USING ERRCODE = '42501';
    END IF;

    SELECT o.customer_id, o.total_amount, o.status, o.payment_status
      INTO v_customer_id, v_total, v_status, v_payment_status
      FROM public.orders o
     WHERE o.id = p_order_id
     FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'ORDER_NOT_FOUND');
    END IF;
    IF v_customer_id IS NULL THEN
        RETURN jsonb_build_object('success', true, 'message', 'Guest order: XP skipped.');
    END IF;
    IF v_status <> 'served' OR v_payment_status <> 'paid' THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'INELIGIBLE_ORDER_STATUS');
    END IF;

    PERFORM p.id
      FROM public.payments p
     WHERE p.order_id = p_order_id
     FOR UPDATE;
    SELECT COALESCE(SUM(GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0)), 0)
      INTO v_paid
      FROM public.payments p
     WHERE p.order_id = p_order_id
       AND p.status = 'paid';
    IF v_paid < v_total THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'ORDER_NOT_FULLY_PAID');
    END IF;

    INSERT INTO public.loyalty_accounts (user_id)
    VALUES (v_customer_id)
    ON CONFLICT (user_id) DO NOTHING;
    SELECT la.id INTO v_account_id
      FROM public.loyalty_accounts la
     WHERE la.user_id = v_customer_id
     FOR UPDATE;

    SELECT COALESCE((bs.value->>'xp_rate_rupees_per_xp')::integer, 10)
      INTO v_rate
      FROM public.business_settings bs
     WHERE bs.key = 'financial_defaults';
    v_rate := COALESCE(v_rate, 10);
    IF v_rate <= 0 THEN
        RAISE EXCEPTION 'Configured XP rate must be positive.';
    END IF;
    v_xp := floor(v_total / v_rate)::integer;
    IF v_xp <= 0 THEN
        RETURN jsonb_build_object('success', true, 'awardedXp', 0);
    END IF;

    INSERT INTO public.loyalty_transactions (
        account_id, xp_change, action_type, reference_id, description
    ) VALUES (
        v_account_id, v_xp, 'food_spend', p_order_id,
        'Food order XP for order ' || p_order_id::text
    )
    ON CONFLICT (action_type, reference_id)
        WHERE action_type IN ('food_spend', 'referral_bonus') AND reference_id IS NOT NULL
    DO NOTHING;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', true, 'message', 'XP already awarded.');
    END IF;

    UPDATE public.loyalty_accounts
       SET current_xp = current_xp + v_xp,
           lifetime_xp = lifetime_xp + v_xp,
           updated_at = now()
     WHERE id = v_account_id;

    RETURN jsonb_build_object('success', true, 'awardedXp', v_xp);
END
$function$;
REVOKE ALL ON FUNCTION public.award_food_order_xp(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.award_food_order_xp(uuid) TO authenticated, service_role;

-- H. Business analytics RPC. Values derive only from paid payments after
--    refunds; all date bounds use Asia/Kolkata, independently of server TZ.
CREATE OR REPLACE FUNCTION public.get_business_analytics_report(
    p_start_date date,
    p_end_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_role text;
    v_start timestamptz;
    v_end timestamptz;
    v_result jsonb;
BEGIN
    IF COALESCE(auth.role(), '') <> 'service_role' THEN
        IF v_uid IS NULL THEN
            RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
        END IF;
        SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_uid;
        IF v_role IS NULL OR v_role NOT IN ('manager', 'admin', 'owner') THEN
            RAISE EXCEPTION 'Only managers, administrators, and owners may view analytics.'
                USING ERRCODE = '42501';
        END IF;
    END IF;
    IF p_start_date IS NULL OR p_end_date IS NULL OR p_start_date > p_end_date THEN
        RETURN jsonb_build_object(
            'success', false, 'error_code', 'INVALID_DATE_RANGE',
            'message', 'Both dates are required and start date must not follow end date.'
        );
    END IF;

    v_start := p_start_date::timestamp AT TIME ZONE 'Asia/Kolkata';
    v_end := (p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata';

    WITH paid AS (
        SELECT p.id, p.booking_id, p.order_id, p.provider, p.created_at,
               GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0) AS net
          FROM public.payments p
         WHERE p.created_at >= v_start AND p.created_at < v_end
           AND p.status = 'paid'
    ),
    components AS (
        SELECT x.*,
               (o.id IS NOT NULL OR COALESCE(b.food_amount, 0) > 0) AS has_food,
               CASE
                 WHEN b.id IS NOT NULL AND COALESCE(b.food_amount, 0) > 0
                   THEN CASE WHEN b.total_amount > 0
                     THEN round(x.net * greatest(b.total_amount - b.food_amount, 0) / b.total_amount, 2)
                     ELSE 0 END
                 WHEN b.id IS NOT NULL AND o.id IS NOT NULL
                      AND b.total_amount + o.total_amount > 0
                   THEN round(x.net * b.total_amount / (b.total_amount + o.total_amount), 2)
                 WHEN b.id IS NOT NULL THEN x.net
                 ELSE 0
               END AS gaming
          FROM paid x
          LEFT JOIN public.bookings b ON b.id = x.booking_id
          LEFT JOIN public.orders o ON o.id = x.order_id
    ),
    daily AS (
        SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date AS d,
               sum(net) AS total_sales,
               sum(gaming) AS gaming_sales,
               sum(CASE WHEN has_food THEN net - gaming ELSE 0 END) AS food_sales,
               sum(net) FILTER (WHERE provider = 'cash') AS cash_sales,
               sum(net) FILTER (WHERE provider IN ('counter_upi', 'upi_qr')) AS upi_sales,
               sum(net) FILTER (WHERE provider = 'card') AS card_sales,
               sum(net) FILTER (WHERE provider = 'razorpay') AS online_sales,
               count(*) FILTER (WHERE net > 0) AS tx_count
          FROM components
         GROUP BY 1
    ),
    booking_stats AS (
        SELECT count(*) AS total,
               count(*) FILTER (WHERE status = 'completed') AS completed,
               count(*) FILTER (WHERE status = 'cancelled') AS cancelled,
               COALESCE(avg(extract(epoch FROM (end_time - start_time)) / 60)
                   FILTER (WHERE status <> 'cancelled'), 60) AS duration
          FROM public.bookings
         WHERE created_at >= v_start AND created_at < v_end
    ),
    patrons AS (
        SELECT COALESCE(customer_id::text, guest_phone) AS patron,
               count(*) AS bookings
          FROM public.bookings
         WHERE created_at >= v_start AND created_at < v_end
           AND status NOT IN ('cancelled', 'no_show')
         GROUP BY 1
    ),
    order_paid AS (
        SELECT order_id, sum(net) AS net
          FROM components
         WHERE order_id IS NOT NULL
         GROUP BY order_id
    ),
    food AS (
        SELECT oi.item_name_snapshot AS name,
               sum(oi.quantity) AS quantity_sold,
               sum(oi.total_price * least(op.net, o.total_amount)
                   / NULLIF(o.total_amount, 0)) AS total_revenue
          FROM order_paid op
          JOIN public.orders o ON o.id = op.order_id
          JOIN public.order_items oi ON oi.order_id = o.id
         WHERE o.created_at >= v_start AND o.created_at < v_end
           AND o.status <> 'cancelled'
           AND o.payment_status = 'paid'
           AND op.net > 0
         GROUP BY oi.item_name_snapshot
         ORDER BY sum(oi.quantity) DESC
         LIMIT 10
    ),
    day_series AS (
        SELECT p_start_date + gs.day_offset AS d
          FROM generate_series(0, p_end_date - p_start_date) AS gs(day_offset)
    )
    SELECT jsonb_build_object(
        'success', true,
        'start_date', p_start_date,
        'end_date', p_end_date,
        'summary', jsonb_build_object(
            'total_revenue', COALESCE((SELECT sum(total_sales) FROM daily), 0),
            'gaming_revenue', COALESCE((SELECT sum(gaming_sales) FROM daily), 0),
            'food_revenue', COALESCE((SELECT sum(food_sales) FROM daily), 0),
            'cash_revenue', COALESCE((SELECT sum(cash_sales) FROM daily), 0),
            'upi_revenue', COALESCE((SELECT sum(upi_sales) FROM daily), 0),
            'card_revenue', COALESCE((SELECT sum(card_sales) FROM daily), 0),
            'online_revenue', COALESCE((SELECT sum(online_sales) FROM daily), 0),
            'transaction_count', COALESCE((SELECT sum(tx_count) FROM daily), 0)
        ),
        'bookings', jsonb_build_object(
            'total', bs.total, 'completed', bs.completed, 'cancelled', bs.cancelled,
            'cancellation_rate', CASE WHEN bs.total = 0 THEN 0
                ELSE round(bs.cancelled::numeric * 100 / bs.total, 2) END,
            'avg_duration_minutes', round(bs.duration::numeric, 1)
        ),
        'retention', jsonb_build_object(
            'unique_patrons', (SELECT count(*) FROM patrons),
            'repeat_patrons', (SELECT count(*) FROM patrons WHERE bookings > 1),
            'repeat_rate', CASE WHEN (SELECT count(*) FROM patrons) = 0 THEN 0
                ELSE round((SELECT count(*) FILTER (WHERE bookings > 1) FROM patrons)::numeric
                     * 100 / (SELECT count(*) FROM patrons), 2) END
        ),
        'revenue_trends', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'date', ds.d,
                'total_sales', COALESCE(d.total_sales, 0),
                'gaming_sales', COALESCE(d.gaming_sales, 0),
                'food_sales', COALESCE(d.food_sales, 0),
                'cash_sales', COALESCE(d.cash_sales, 0),
                'upi_sales', COALESCE(d.upi_sales, 0),
                'card_sales', COALESCE(d.card_sales, 0),
                'online_sales', COALESCE(d.online_sales, 0),
                'tx_count', COALESCE(d.tx_count, 0)
            ) ORDER BY ds.d)
            FROM day_series ds LEFT JOIN daily d ON d.d = ds.d
        ), '[]'::jsonb),
        'popular_food', COALESCE((SELECT jsonb_agg(to_jsonb(f)) FROM food f), '[]'::jsonb),
        'closings_history', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'business_date', dc.business_date, 'status', dc.status,
                'total_sales', dc.total_sales, 'opening_float', dc.opening_float,
                'expected_cash', dc.expected_cash, 'counted_cash', dc.counted_cash,
                'cash_variance', dc.cash_variance, 'closed_at', dc.closed_at,
                'variance_notes', dc.variance_notes
            ) ORDER BY dc.business_date DESC)
            FROM public.daily_closings dc
            WHERE dc.business_date BETWEEN p_start_date AND p_end_date
        ), '[]'::jsonb)
    )
    INTO v_result
    FROM booking_stats bs;

    RETURN v_result;
END
$function$;
REVOKE ALL ON FUNCTION public.get_business_analytics_report(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_business_analytics_report(date, date)
    TO authenticated, service_role;

-- I. Owner dashboard RPC and active-session listing. Role checks reject absent
--    auth.uid(), missing profiles, and NULL roles. service_role is trusted only
--    through the verified JWT role claim.
CREATE OR REPLACE FUNCTION public.get_owner_dashboard_metrics(p_business_date date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_role text;
    v_now timestamptz := now();
    v_date date := COALESCE(p_business_date, (now() AT TIME ZONE 'Asia/Kolkata')::date);
    v_start timestamptz;
    v_end timestamptz;
    v_revenue numeric := 0;
    v_gaming numeric := 0;
    v_food numeric := 0;
    v_transactions integer := 0;
    v_bookings jsonb;
    v_stations jsonb;
    v_closing jsonb;
    v_recent_bookings jsonb;
    v_recent_orders jsonb;
    v_unpaid numeric := 0;
    v_unpaid_orders integer := 0;
BEGIN
    IF COALESCE(auth.role(), '') <> 'service_role' THEN
        IF v_uid IS NULL THEN
            RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
        END IF;
        SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_uid;
        IF v_role IS NULL OR v_role NOT IN ('admin', 'owner') THEN
            RAISE EXCEPTION 'Only administrators and owners may view dashboard metrics.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_start := v_date::timestamp AT TIME ZONE 'Asia/Kolkata';
    v_end := (v_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata';

    SELECT COALESCE(sum(GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0)), 0),
           count(*) FILTER (WHERE GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0) > 0)
      INTO v_revenue, v_transactions
      FROM public.payments p
     WHERE p.created_at >= v_start AND p.created_at < v_end
       AND p.status = 'paid';

    WITH paid AS (
        SELECT p.booking_id, p.order_id,
               GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0) AS net
          FROM public.payments p
         WHERE p.created_at >= v_start AND p.created_at < v_end AND p.status = 'paid'
    ),
    split AS (
        SELECT x.net,
               (o.id IS NOT NULL OR COALESCE(b.food_amount, 0) > 0) AS has_food,
               CASE
                 WHEN b.id IS NOT NULL AND COALESCE(b.food_amount, 0) > 0
                   THEN CASE WHEN b.total_amount > 0
                     THEN round(x.net * greatest(b.total_amount - b.food_amount, 0) / b.total_amount, 2)
                     ELSE 0 END
                 WHEN b.id IS NOT NULL AND o.id IS NOT NULL
                      AND b.total_amount + o.total_amount > 0
                   THEN round(x.net * b.total_amount / (b.total_amount + o.total_amount), 2)
                 WHEN b.id IS NOT NULL THEN x.net
                 ELSE 0
               END AS game_part
          FROM paid x
          LEFT JOIN public.bookings b ON b.id = x.booking_id
          LEFT JOIN public.orders o ON o.id = x.order_id
    )
    SELECT COALESCE(sum(game_part), 0),
           COALESCE(sum(CASE WHEN has_food THEN net - game_part ELSE 0 END), 0)
      INTO v_gaming, v_food
      FROM split;

    SELECT jsonb_build_object(
        'total', count(*),
        'confirmed', count(*) FILTER (WHERE b.status = 'confirmed'),
        'checked_in', count(*) FILTER (WHERE b.status IN ('checked_in', 'in_progress')),
        'completed', count(*) FILTER (WHERE b.status = 'completed'),
        'cancelled', count(*) FILTER (WHERE b.status = 'cancelled')
    ) INTO v_bookings
      FROM public.bookings b
     WHERE b.created_at >= v_start AND b.created_at < v_end;

    SELECT jsonb_build_object(
        'total', count(*),
        'available', count(*) FILTER (
            WHERE s.status = 'available' AND s.is_active
              AND NOT EXISTS (
                  SELECT 1 FROM public.check_ins ci
                  WHERE ci.station_id = s.id AND ci.status IN ('active', 'overtime')
              )
        ),
        'occupied', count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM public.check_ins ci
            JOIN public.bookings b ON b.id = ci.booking_id
            WHERE ci.station_id = s.id
              AND ci.status IN ('active', 'overtime')
              AND b.status = 'checked_in'
        )),
        'maintenance', count(*) FILTER (
            WHERE (s.status IN ('maintenance', 'offline') OR NOT s.is_active)
              AND NOT EXISTS (
                  SELECT 1 FROM public.check_ins ci
                  JOIN public.bookings b ON b.id = ci.booking_id
                  WHERE ci.station_id = s.id
                    AND ci.status IN ('active', 'overtime')
                    AND b.status = 'checked_in'
              )
        ),
        'occupancy_rate', CASE WHEN count(*) = 0 THEN 0
            ELSE round(
                count(*) FILTER (WHERE EXISTS (
                    SELECT 1 FROM public.check_ins ci
                    JOIN public.bookings b ON b.id = ci.booking_id
                    WHERE ci.station_id = s.id
                      AND ci.status IN ('active', 'overtime')
                      AND b.status = 'checked_in'
                ))::numeric * 100 / count(*), 2
            ) END
    ) INTO v_stations
      FROM public.stations s;

    SELECT COALESCE(sum(GREATEST(b.total_amount - COALESCE(p.net_paid, 0), 0)), 0)
      INTO v_unpaid
      FROM public.bookings b
      LEFT JOIN (
          SELECT p.booking_id,
                 sum(GREATEST(p.amount - LEAST(COALESCE(p.refund_amount, 0), p.amount), 0)) AS net_paid
            FROM public.payments p
           WHERE p.status = 'paid' AND p.booking_id IS NOT NULL
           GROUP BY p.booking_id
      ) p ON p.booking_id = b.id
     WHERE b.created_at >= v_start AND b.created_at < v_end
       AND b.payment_status = 'unpaid'
       AND b.status NOT IN ('cancelled', 'no_show');

    SELECT count(*) INTO v_unpaid_orders
      FROM public.orders o
     WHERE o.payment_status = 'unpaid' AND o.status <> 'cancelled';

    SELECT CASE WHEN dc.id IS NULL THEN jsonb_build_object('status', 'in_progress')
         ELSE jsonb_build_object(
            'id', dc.id, 'status', dc.status, 'closed_by', dc.closed_by,
            'closed_at', dc.closed_at, 'cash_variance', dc.cash_variance,
            'variance_notes', dc.variance_notes
         ) END
      INTO v_closing
      FROM (SELECT 1) anchor
      LEFT JOIN public.daily_closings dc ON dc.business_date = v_date;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', x.id, 'booking_code', x.booking_code, 'guest_name', x.guest_name,
        'category_name', c.name, 'station_code', COALESCE(s.station_code, 'Unassigned'),
        'status', x.status, 'payment_status', x.payment_status,
        'total_amount', x.total_amount, 'start_time', x.start_time,
        'created_at', x.created_at
    ) ORDER BY x.created_at DESC), '[]'::jsonb)
      INTO v_recent_bookings
      FROM (
          SELECT b.* FROM public.bookings b
          WHERE b.created_at >= v_start AND b.created_at < v_end
          ORDER BY b.created_at DESC LIMIT 5
      ) x
      LEFT JOIN public.station_categories c ON c.id = x.category_id
      LEFT JOIN public.stations s ON s.id = x.station_id;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', x.id, 'order_code', x.order_code, 'status', x.status,
        'payment_status', x.payment_status, 'total_amount', x.total_amount,
        'created_at', x.created_at
    ) ORDER BY x.created_at DESC), '[]'::jsonb)
      INTO v_recent_orders
      FROM (
          SELECT o.* FROM public.orders o
          WHERE o.created_at >= v_start AND o.created_at < v_end
          ORDER BY o.created_at DESC LIMIT 5
      ) x;

    RETURN jsonb_build_object(
        'success', true,
        'business_date', v_date,
        'timezone', 'Asia/Kolkata',
        'server_timestamp', v_now,
        'revenue', jsonb_build_object(
            'total_sales', v_revenue, 'gaming_sales', v_gaming,
            'food_sales', v_food, 'transaction_count', v_transactions
        ),
        'bookings', v_bookings,
        'stations', v_stations,
        'unresolved', jsonb_build_object(
            'active_sessions_count', COALESCE((v_stations->>'occupied')::integer, 0),
            'unpaid_orders_count', v_unpaid_orders, 'unpaid_amount', v_unpaid
        ),
        'closing', v_closing,
        'recent_bookings', v_recent_bookings,
        'recent_orders', v_recent_orders
    );
END
$function$;

CREATE OR REPLACE FUNCTION public.get_active_station_sessions()
RETURNS TABLE (
    checkin_id uuid, booking_id uuid, booking_code text, ticket_reference text,
    guest_name text, guest_phone text, station_id uuid, station_code text,
    station_name text, category_id uuid, category_name text, category_slug text,
    start_time timestamptz, end_time timestamptz, duration_minutes integer,
    check_in_time timestamptz, checked_in_at timestamptz, status text, notes text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
STABLE
AS $function$
BEGIN
    IF COALESCE(auth.role(), '') <> 'service_role'
       AND (
           auth.uid() IS NULL
           OR NOT EXISTS (
               SELECT 1 FROM public.profiles p
               WHERE p.id = auth.uid()
                 AND p.role IN ('staff', 'manager', 'admin', 'owner')
           )
       ) THEN
        RAISE EXCEPTION 'Only authorized staff can view active sessions.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT c.id, b.id, b.booking_code, t.ticket_reference, b.guest_name,
           b.guest_phone, s.id, s.station_code, s.name, cat.id, cat.name,
           cat.slug, b.start_time, b.end_time, b.duration_minutes,
           b.check_in_time, c.checked_in_at, c.status, c.notes
      FROM public.check_ins c
      JOIN public.bookings b ON b.id = c.booking_id
      JOIN public.stations s ON s.id = c.station_id
      LEFT JOIN public.station_categories cat ON cat.id = s.category_id
      LEFT JOIN public.booking_tickets t ON t.id = c.ticket_id
     WHERE c.status IN ('active', 'overtime') AND b.status = 'checked_in'
     ORDER BY c.checked_in_at;
END
$function$;

REVOKE ALL ON FUNCTION public.get_owner_dashboard_metrics(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_dashboard_metrics(date)
    TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_active_station_sessions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_station_sessions()
    TO authenticated, service_role;

-- Final invariant checks. Any failure aborts and rolls back the transaction.
DO $postflight$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payments'::regclass
          AND conname = 'payments_provider_check'
          AND convalidated
    ) THEN
        RAISE EXCEPTION 'Postflight failed: provider check is absent or not validated.';
    END IF;
    IF (
        SELECT c.column_default
        FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.table_name = 'payments'
          AND c.column_name = 'provider'
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Postflight failed: payments.provider still has an ambiguous default.';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM (VALUES
            ('loyalty_ledger'::text),
            ('membership_plans'::text),
            ('tournament_participants'::text)
        ) expected(view_name)
        JOIN pg_class c ON c.oid = to_regclass('public.' || expected.view_name)
        WHERE NOT (c.reloptions @> ARRAY['security_invoker=true'])
    ) THEN
        RAISE EXCEPTION 'Postflight failed: one or more compatibility views are not security_invoker.';
    END IF;
    IF to_regprocedure('public.get_owner_dashboard_metrics(date)') IS NULL
       OR to_regprocedure('public.get_business_analytics_report(date,date)') IS NULL
       OR to_regprocedure('public.get_active_station_sessions()') IS NULL THEN
        RAISE EXCEPTION 'Postflight failed: required reporting RPC is absent.';
    END IF;
    IF has_function_privilege('anon', 'public.get_owner_dashboard_metrics(date)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.get_business_analytics_report(date,date)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.get_active_station_sessions()', 'EXECUTE')
       OR has_table_privilege('anon', 'public.loyalty_ledger', 'SELECT')
       OR has_table_privilege('anon', 'public.membership_plans', 'INSERT')
       OR NOT has_function_privilege('authenticated', 'public.get_owner_dashboard_metrics(date)', 'EXECUTE')
       OR NOT has_function_privilege('authenticated', 'public.get_business_analytics_report(date,date)', 'EXECUTE') THEN
        RAISE EXCEPTION 'Postflight failed: reporting/view grants are not least-privilege.';
    END IF;
END
$postflight$;

NOTIFY pgrst, 'reload schema';
COMMIT;
