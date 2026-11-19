-- READ-ONLY before/after reconciliation validation checks.
-- Do not run until read-only production catalog access has been explicitly
-- approved. Every statement is SELECT-only.

-- A. Confirm the application ledger and required/missing relations.
SELECT
    to_regnamespace('supabase_migrations') AS application_ledger_schema,
    to_regclass('supabase_migrations.schema_migrations') AS application_migration_ledger;

SELECT
    expected.relation_name,
    c.relkind AS relation_kind,
    pg_catalog.pg_get_userbyid(c.relowner) AS owner,
    c.relrowsecurity AS rls_enabled,
    c.relforcerowsecurity AS force_rls
FROM (VALUES
    ('register_shifts'),
    ('daily_closings'),
    ('loyalty_ledger'),
    ('membership_plans'),
    ('tournament_participants')
) expected(relation_name)
LEFT JOIN pg_catalog.pg_class c
  ON c.oid = to_regclass('public.' || expected.relation_name)
ORDER BY expected.relation_name;

-- B. Before: the listed columns should be absent according to the prior audit.
--    After: all should be present with expected types/nullability/defaults.
SELECT
    expected.table_name,
    expected.column_name,
    expected.expected_type,
    expected.expected_nullable,
    c.data_type AS actual_type,
    c.is_nullable AS actual_nullable,
    c.column_default AS actual_default,
    CASE
      WHEN c.column_name IS NULL THEN 'MISSING'
      WHEN c.data_type <> expected.expected_type THEN 'TYPE_MISMATCH'
      WHEN c.is_nullable <> expected.expected_nullable THEN 'NULLABILITY_MISMATCH'
      ELSE 'PRESENT'
    END AS state
FROM (VALUES
    ('bookings','created_by_staff_id','uuid','YES'),
    ('bookings','cancelled_by','uuid','YES'),
    ('bookings','cancelled_at','timestamp with time zone','YES'),
    ('check_ins','checked_out_at','timestamp with time zone','YES'),
    ('check_ins','checked_out_by','uuid','YES'),
    ('payments','recorded_by','uuid','YES'),
    ('payments','receipt_number','text','YES'),
    ('payments','payment_notes','text','YES'),
    ('orders','recorded_by','uuid','YES'),
    ('orders','payment_method','text','YES'),
    ('games','genre','text','YES'),
    ('games','tag','text','YES'),
    ('games','players','text','YES'),
    ('games','is_available','boolean','NO'),
    ('games','is_archived','boolean','NO'),
    ('games','storage_path','text','YES')
) expected(table_name, column_name, expected_type, expected_nullable)
LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public'
 AND c.table_name = expected.table_name
 AND c.column_name = expected.column_name
ORDER BY expected.table_name, expected.column_name;

-- C. Full definitions for target constraints and indexes.
SELECT
    c.relname AS table_name,
    con.conname AS constraint_name,
    con.contype,
    con.convalidated,
    pg_catalog.pg_get_constraintdef(con.oid, true) AS definition
FROM pg_catalog.pg_constraint con
JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
WHERE c.oid IN (
    to_regclass('public.payments'),
    to_regclass('public.register_shifts'),
    to_regclass('public.daily_closings'),
    to_regclass('public.loyalty_transactions')
)
ORDER BY c.relname, con.conname;

SELECT
    t.relname AS table_name,
    i.relname AS index_name,
    ix.indisvalid,
    ix.indisready,
    pg_catalog.pg_get_indexdef(i.oid) AS definition
FROM pg_catalog.pg_index ix
JOIN pg_catalog.pg_class i ON i.oid = ix.indexrelid
JOIN pg_catalog.pg_class t ON t.oid = ix.indrelid
WHERE i.relname IN (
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
    'idx_games_display_order',
    'idx_loyalty_txns_food_referral_unique'
)
ORDER BY t.relname, i.relname;

-- D. Full function bodies, signatures, input-argument names, configuration,
--    owner and ACL for the reconciled RPC set.
SELECT
    p.proname,
    pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
    p.proargnames AS argument_names,
    pg_catalog.pg_get_function_result(p.oid) AS result_type,
    p.prosecdef AS security_definer,
    p.proconfig AS function_configuration,
    pg_catalog.pg_get_userbyid(p.proowner) AS owner,
    p.proacl AS acl,
    pg_catalog.pg_get_functiondef(p.oid) AS definition
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
      'get_business_analytics_report',
      'get_owner_dashboard_metrics',
      'get_active_station_sessions',
      'checkout_station_session',
      'get_daily_sales_summary',
      'transition_order_status',
      'create_customer_order',
      'update_menu_item_availability',
      'update_menu_item_price',
      'award_food_order_xp',
      'award_referral_xp'
  )
ORDER BY p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid);

-- E. Full RLS policy expressions for affected relations.
SELECT
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd,
    qual,
    with_check
FROM pg_catalog.pg_policies
WHERE (schemaname = 'public'
       AND tablename IN ('games', 'register_shifts', 'daily_closings'))
   OR schemaname = 'storage'
ORDER BY schemaname, tablename, policyname;

-- F. View identity, SQL, owner, security-invoker option, and grants.
SELECT
    c.relname AS view_name,
    pg_catalog.pg_get_userbyid(c.relowner) AS owner,
    c.reloptions,
    pg_catalog.pg_get_viewdef(c.oid, true) AS definition,
    c.relacl AS acl
FROM pg_catalog.pg_class c
WHERE c.oid IN (
    to_regclass('public.loyalty_ledger'),
    to_regclass('public.membership_plans'),
    to_regclass('public.tournament_participants')
)
ORDER BY c.relname;

-- G. Provider values/default/check and duplicate XP keys.
SELECT provider, count(*) AS records
FROM public.payments
GROUP BY provider
ORDER BY provider;

SELECT
    column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'payments'
  AND column_name = 'provider';

SELECT
    conname,
    convalidated,
    pg_catalog.pg_get_constraintdef(oid, true) AS definition
FROM pg_catalog.pg_constraint
WHERE conrelid = to_regclass('public.payments')
  AND conname = 'payments_provider_check';

SELECT action_type, reference_id, count(*) AS rows
FROM public.loyalty_transactions
WHERE action_type IN ('food_spend', 'referral_bonus')
  AND reference_id IS NOT NULL
GROUP BY action_type, reference_id
HAVING count(*) > 1
ORDER BY action_type, reference_id;

-- H. Storage configuration metadata only; excludes object paths and file bodies.
SELECT id, name, public, file_size_limit, allowed_mime_types, created_at, updated_at
FROM storage.buckets
ORDER BY id;
