-- Assertion-based functional checks for the disposable PostgreSQL 17.11
-- recovery fixture. Synthetic data only; never run against Supabase.
DO $tests$
DECLARE
    v jsonb;
    v_xp integer;
    v_count integer;
    v_order_id uuid;
BEGIN
    PERFORM set_config('request.jwt.claim.role', 'service_role', true);
    PERFORM set_config('request.jwt.claim.sub', '', true);

    v := public.get_business_analytics_report('2026-11-19', '2026-11-19');
    IF v->>'success' <> 'true'
       OR (v->'summary'->>'total_revenue')::numeric <> 220
       OR (v->'summary'->>'gaming_revenue')::numeric <> 120
       OR (v->'summary'->>'food_revenue')::numeric <> 100
       OR (v->'summary'->>'transaction_count')::integer <> 2
       OR jsonb_array_length(v->'revenue_trends') <> 1
       OR jsonb_array_length(v->'popular_food') <> 1
       OR jsonb_array_length(v->'closings_history') <> 0 THEN
        RAISE EXCEPTION 'Analytics response/IST/payment totals failed: %', v;
    END IF;

    v := public.get_owner_dashboard_metrics('2026-11-19');
    IF v->>'success' <> 'true'
       OR (v->'revenue'->>'total_sales')::numeric <> 220
       OR (v->'revenue'->>'gaming_sales')::numeric <> 120
       OR (v->'revenue'->>'food_sales')::numeric <> 100
       OR (v->'stations'->>'total')::integer <> 1
       OR (v->'stations'->>'occupied')::integer <> 1
       OR (v->'stations'->>'occupancy_rate')::numeric <> 100
       OR v->>'timezone' <> 'Asia/Kolkata' THEN
        RAISE EXCEPTION 'Owner dashboard metrics/occupancy failed: %', v;
    END IF;

    SELECT count(*) INTO v_count FROM public.get_active_station_sessions();
    IF v_count <> 1 THEN
        RAISE EXCEPTION 'Active session query expected one row, received %.', v_count;
    END IF;

    v := public.award_food_order_xp('40000000-0000-0000-0000-000000000001');
    IF v->>'success' <> 'true' OR (v->>'awardedXp')::integer <> 10 THEN
        RAISE EXCEPTION 'First idempotent food XP award failed: %', v;
    END IF;
    PERFORM public.award_food_order_xp('40000000-0000-0000-0000-000000000001');
    SELECT current_xp INTO v_xp FROM public.loyalty_accounts
     WHERE user_id = '00000000-0000-0000-0000-000000000003';
    SELECT count(*) INTO v_count FROM public.loyalty_transactions
     WHERE action_type = 'food_spend'
       AND reference_id = '40000000-0000-0000-0000-000000000001';
    IF v_xp <> 10 OR v_count <> 1 THEN
        RAISE EXCEPTION 'XP replay was not idempotent: balance %, rows %.', v_xp, v_count;
    END IF;

    INSERT INTO public.orders (order_code, total_amount, payment_status)
    VALUES ('TEST-TRANSITION', 25, 'unpaid')
    RETURNING id INTO v_order_id;
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    PERFORM set_config('request.jwt.claim.sub',
        '00000000-0000-0000-0000-000000000004', true);
    v := public.transition_order_status(v_order_id, 'preparing', NULL);
    IF v->>'success' <> 'true'
       OR NOT EXISTS (
           SELECT 1 FROM public.audit_logs
           WHERE action = 'transition_order_status'
             AND resource_type = 'orders'
             AND resource_id = v_order_id::text
       ) THEN
        RAISE EXCEPTION 'Kitchen transition/canonical audit logging failed: %', v;
    END IF;

    PERFORM set_config('request.jwt.claim.sub',
        '00000000-0000-0000-0000-000000000003', true);
    BEGIN
        PERFORM public.get_owner_dashboard_metrics('2026-11-19');
        RAISE EXCEPTION 'Customer unexpectedly received owner dashboard metrics.';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;
    BEGIN
        PERFORM public.get_business_analytics_report('2026-11-19', '2026-11-19');
        RAISE EXCEPTION 'Customer unexpectedly received business analytics.';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub',
        '00000000-0000-0000-0000-000000000002', true);
    v := public.get_business_analytics_report('2026-11-19', '2026-11-19');
    IF v->>'success' <> 'true' THEN
        RAISE EXCEPTION 'Manager analytics permission failed: %', v;
    END IF;
    BEGIN
        PERFORM public.get_owner_dashboard_metrics('2026-11-19');
        RAISE EXCEPTION 'Manager unexpectedly received owner-only dashboard metrics.';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub',
        '00000000-0000-0000-0000-000000000003', true);
    v := public.create_customer_order(
        '[{"menu_item_id":"50000000-0000-0000-0000-000000000001","quantity":2}]'::jsonb
    );
    IF v->>'success' <> 'true' OR (v->>'total_amount')::numeric <> 50 THEN
        RAISE EXCEPTION 'Customer order price snapshot failed: %', v;
    END IF;

    PERFORM set_config('request.jwt.claim.sub',
        '00000000-0000-0000-0000-000000000004', true);
    PERFORM public.update_menu_item_availability(
        '50000000-0000-0000-0000-000000000001', false
    );
    PERFORM set_config('request.jwt.claim.sub',
        '00000000-0000-0000-0000-000000000002', true);
    v := public.update_menu_item_price(
        '50000000-0000-0000-0000-000000000001', 30
    );
    IF (v->>'old_price')::numeric <> 25 OR (v->>'new_price')::numeric <> 30 THEN
        RAISE EXCEPTION 'Menu price update response incorrect: %', v;
    END IF;

    IF has_function_privilege('anon', 'public.get_owner_dashboard_metrics(date)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.get_business_analytics_report(date,date)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.get_active_station_sessions()', 'EXECUTE')
       OR has_table_privilege('anon', 'public.loyalty_ledger', 'SELECT')
       OR has_table_privilege('anon', 'public.membership_plans', 'INSERT') THEN
        RAISE EXCEPTION 'Anonymous role has an unexpected reporting/view privilege.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_class
        WHERE oid = 'public.loyalty_ledger'::regclass
          AND reloptions @> ARRAY['security_invoker=true']
    ) THEN
        RAISE EXCEPTION 'Compatibility view did not retain security_invoker setting.';
    END IF;

    BEGIN
        INSERT INTO public.payments (amount, status) VALUES (1, 'pending');
        RAISE EXCEPTION 'Missing payment provider unexpectedly used a silent default.';
    EXCEPTION WHEN not_null_violation THEN
        NULL;
    END;
    INSERT INTO public.payments (provider, amount, status)
    VALUES ('counter', 1, 'pending');
    IF (
        SELECT column_default FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'payments'
          AND column_name = 'provider'
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Ambiguous provider default remains configured.';
    END IF;
END
$tests$;

SELECT 'PASS: PostgreSQL 17.11 isolated recovery proposal assertions' AS result;
