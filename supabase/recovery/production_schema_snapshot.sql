-- READ-ONLY Supabase/PostgreSQL catalog snapshot queries.
-- These statements only SELECT catalog/configuration data. They do not change
-- objects, settings, privileges, or business records.
-- Execute only after explicit approval to query the production project.

-- 0. Server identity, version, timezone, and relevant extension inventory.
SELECT
    current_database() AS database_name,
    current_user AS connected_role,
    version() AS server_version,
    current_setting('TimeZone') AS session_timezone,
    current_setting('server_version_num') AS server_version_num;

SELECT extname, extversion
FROM pg_catalog.pg_extension
ORDER BY extname;

SELECT
    n.nspname AS schema_name,
    pg_catalog.pg_get_userbyid(n.nspowner) AS owner,
    n.nspacl AS acl,
    obj_description(n.oid, 'pg_namespace') AS comment
FROM pg_catalog.pg_namespace n
WHERE n.nspname NOT LIKE 'pg_%'
  AND n.nspname <> 'information_schema'
ORDER BY n.nspname;

-- 1. Relations, relation kinds, ownership, RLS state, and view options.
SELECT
    n.nspname AS schema_name,
    c.relname AS relation_name,
    CASE c.relkind
        WHEN 'r' THEN 'table'
        WHEN 'p' THEN 'partitioned_table'
        WHEN 'v' THEN 'view'
        WHEN 'm' THEN 'materialized_view'
        WHEN 'f' THEN 'foreign_table'
        ELSE c.relkind::text
    END AS relation_kind,
    pg_catalog.pg_get_userbyid(c.relowner) AS owner,
    c.relrowsecurity AS row_level_security,
    c.relforcerowsecurity AS force_row_level_security,
    c.reloptions AS relation_options,
    obj_description(c.oid, 'pg_class') AS comment
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
ORDER BY n.nspname, c.relkind, c.relname;

-- Complete view definitions, owners, options, dependencies and raw ACLs.
SELECT
    n.nspname AS schema_name,
    c.relname AS view_name,
    pg_catalog.pg_get_userbyid(c.relowner) AS owner,
    c.reloptions AS view_options,
    pg_catalog.pg_get_viewdef(c.oid, true) AS definition,
    c.relacl AS acl,
    COALESCE(
        (
            SELECT jsonb_agg(jsonb_build_object(
                'schema', source_ns.nspname,
                'relation', source.relname,
                'kind', source.relkind
            ) ORDER BY source_ns.nspname, source.relname)
            FROM pg_catalog.pg_rewrite rw
            JOIN pg_catalog.pg_depend dep
              ON dep.classid = 'pg_rewrite'::regclass
             AND dep.objid = rw.oid
             AND dep.refclassid = 'pg_class'::regclass
            JOIN pg_catalog.pg_class source ON source.oid = dep.refobjid
            JOIN pg_catalog.pg_namespace source_ns ON source_ns.oid = source.relnamespace
            WHERE rw.ev_class = c.oid
              AND source.oid <> c.oid
              AND source_ns.nspname NOT IN ('pg_catalog', 'information_schema')
        ),
        '[]'::jsonb
    ) AS dependencies
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('v', 'm')
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY n.nspname, c.relname;

-- 2. Columns: order, type, nullability, default, identity/generated state.
SELECT
    n.nspname AS schema_name,
    c.relname AS relation_name,
    a.attnum AS ordinal_position,
    a.attname AS column_name,
    pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
    NOT a.attnotnull AS is_nullable,
    pg_catalog.pg_get_expr(d.adbin, d.adrelid) AS column_default,
    a.attidentity AS identity_kind,
    a.attgenerated AS generated_kind,
    col_description(c.oid, a.attnum) AS comment
FROM pg_catalog.pg_attribute a
JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_catalog.pg_attrdef d
       ON d.adrelid = a.attrelid AND d.adnum = a.attnum
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND a.attnum > 0
  AND NOT a.attisdropped
ORDER BY n.nspname, c.relname, a.attnum;

-- 3. Constraints, including checks, primary/unique keys, foreign keys, and
--    exclusion constraints, with their full PostgreSQL definitions.
SELECT
    n.nspname AS schema_name,
    c.relname AS relation_name,
    con.conname AS constraint_name,
    con.contype AS constraint_type,
    con.convalidated AS is_validated,
    con.condeferrable AS is_deferrable,
    con.condeferred AS initially_deferred,
    pg_catalog.pg_get_constraintdef(con.oid, true) AS definition
FROM pg_catalog.pg_constraint con
JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY n.nspname, c.relname, con.conname;

-- 4. Indexes with full definitions, predicates, validity, and readiness.
SELECT
    n.nspname AS schema_name,
    t.relname AS table_name,
    i.relname AS index_name,
    ix.indisprimary AS is_primary,
    ix.indisunique AS is_unique,
    ix.indisvalid AS is_valid,
    ix.indisready AS is_ready,
    pg_catalog.pg_get_indexdef(i.oid) AS definition
FROM pg_catalog.pg_index ix
JOIN pg_catalog.pg_class i ON i.oid = ix.indexrelid
JOIN pg_catalog.pg_class t ON t.oid = ix.indrelid
JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY n.nspname, t.relname, i.relname;

-- 5. Triggers, including enabled state and full trigger definition.
SELECT
    n.nspname AS schema_name,
    c.relname AS table_name,
    t.tgname AS trigger_name,
    t.tgenabled AS enabled_state,
    t.tgisinternal AS is_internal,
    pg_catalog.pg_get_triggerdef(t.oid, true) AS definition
FROM pg_catalog.pg_trigger t
JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
ORDER BY n.nspname, c.relname, t.tgname;

-- 6. RLS policies with complete roles, command, USING, and WITH CHECK values.
SELECT
    schemaname AS schema_name,
    tablename AS table_name,
    policyname AS policy_name,
    permissive,
    roles,
    cmd AS command,
    qual AS using_expression,
    with_check AS with_check_expression
FROM pg_catalog.pg_policies
ORDER BY schemaname, tablename, policyname;

-- 7. Functions/procedures with identity arguments, result type, security
--    properties, configuration, owner, ACL, and complete definition.
SELECT
    n.nspname AS schema_name,
    p.proname AS routine_name,
    CASE p.prokind WHEN 'p' THEN 'procedure' ELSE 'function' END AS routine_kind,
    pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
    pg_catalog.pg_get_function_result(p.oid) AS result_type,
    l.lanname AS language,
    p.prosecdef AS security_definer,
    p.provolatile AS volatility,
    p.proconfig AS routine_configuration,
    pg_catalog.pg_get_userbyid(p.proowner) AS owner,
    p.proacl AS acl,
    pg_catalog.pg_get_functiondef(p.oid) AS definition
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
JOIN pg_catalog.pg_language l ON l.oid = p.prolang
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY n.nspname, p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid);

-- Effective EXECUTE for Supabase API roles, including inherited privileges.
SELECT
    n.nspname AS schema_name,
    p.proname AS routine_name,
    pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
    api_role.role_name,
    CASE
      WHEN api_role.role_name = 'PUBLIC' THEN COALESCE((
          SELECT bool_or(x.privilege_type = 'EXECUTE')
          FROM pg_catalog.aclexplode(
              COALESCE(p.proacl, pg_catalog.acldefault('f'::"char", p.proowner))
          ) AS x
          WHERE x.grantee = 0
      ), false)
      ELSE pg_catalog.has_function_privilege(api_role.role_name, p.oid, 'EXECUTE')
    END AS has_execute
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN (VALUES
    ('PUBLIC'::text),
    ('anon'::text),
    ('authenticated'::text),
    ('service_role'::text)
) AS api_role(role_name)
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY n.nspname, p.proname, identity_arguments, api_role.role_name;

SELECT
    n.nspname AS schema_name,
    c.relname AS relation_name,
    api_role.role_name,
    pg_catalog.has_table_privilege(api_role.role_name, c.oid, 'SELECT') AS can_select,
    pg_catalog.has_table_privilege(api_role.role_name, c.oid, 'INSERT') AS can_insert,
    pg_catalog.has_table_privilege(api_role.role_name, c.oid, 'UPDATE') AS can_update,
    pg_catalog.has_table_privilege(api_role.role_name, c.oid, 'DELETE') AS can_delete,
    pg_catalog.has_table_privilege(api_role.role_name, c.oid, 'TRUNCATE') AS can_truncate,
    pg_catalog.has_table_privilege(api_role.role_name, c.oid, 'REFERENCES') AS can_reference,
    pg_catalog.has_table_privilege(api_role.role_name, c.oid, 'TRIGGER') AS can_trigger
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN (VALUES
    ('anon'::text),
    ('authenticated'::text),
    ('service_role'::text)
) AS api_role(role_name)
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
ORDER BY n.nspname, c.relname, api_role.role_name;

-- 8. Effective object ACL entries for relations, sequences, and routines.
--    This complements (does not replace) the routine ACL in section 7.
SELECT
    n.nspname AS schema_name,
    c.relname AS object_name,
    CASE c.relkind WHEN 'S' THEN 'sequence' WHEN 'v' THEN 'view' ELSE 'relation' END AS object_kind,
    CASE WHEN x.grantee = 0 THEN 'PUBLIC'
         ELSE pg_catalog.pg_get_userbyid(x.grantee) END AS grantee,
    CASE WHEN x.grantor = 0 THEN 'PUBLIC'
         ELSE pg_catalog.pg_get_userbyid(x.grantor) END AS grantor,
    x.privilege_type,
    x.is_grantable
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL pg_catalog.aclexplode(
    COALESCE(c.relacl, pg_catalog.acldefault(
        CASE WHEN c.relkind = 'S' THEN 'S'::"char" ELSE 'r'::"char" END,
        c.relowner
    ))
) AS x
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
ORDER BY n.nspname, c.relname, grantee, x.privilege_type;

SELECT
    n.nspname AS schema_name,
    p.proname AS routine_name,
    pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
    CASE WHEN x.grantee = 0 THEN 'PUBLIC'
         ELSE pg_catalog.pg_get_userbyid(x.grantee) END AS grantee,
    CASE WHEN x.grantor = 0 THEN 'PUBLIC'
         ELSE pg_catalog.pg_get_userbyid(x.grantor) END AS grantor,
    x.privilege_type,
    x.is_grantable
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL pg_catalog.aclexplode(
    COALESCE(p.proacl, pg_catalog.acldefault('f'::"char", p.proowner))
) AS x
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY n.nspname, p.proname, identity_arguments, grantee;

-- 9. Sequence ownership/dependencies, including serial/identity dependencies.
SELECT
    sn.nspname AS sequence_schema,
    s.relname AS sequence_name,
    pg_catalog.pg_get_userbyid(s.relowner) AS owner,
    tn.nspname AS owning_table_schema,
    t.relname AS owning_table,
    a.attname AS owning_column,
    d.deptype AS dependency_type,
    pg_catalog.pg_sequence_parameters(s.oid::regclass) AS sequence_parameters
FROM pg_catalog.pg_class s
JOIN pg_catalog.pg_namespace sn ON sn.oid = s.relnamespace
LEFT JOIN pg_catalog.pg_depend d
       ON d.classid = 'pg_class'::regclass
      AND d.objid = s.oid
      AND d.refclassid = 'pg_class'::regclass
      AND d.deptype IN ('a', 'i')
LEFT JOIN pg_catalog.pg_class t ON t.oid = d.refobjid
LEFT JOIN pg_catalog.pg_namespace tn ON tn.oid = t.relnamespace
LEFT JOIN pg_catalog.pg_attribute a
       ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
WHERE s.relkind = 'S'
ORDER BY sn.nspname, s.relname;

-- 10. Supabase Storage configuration (metadata only; no file bodies or paths).
SELECT
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types,
    created_at,
    updated_at
FROM storage.buckets
ORDER BY id;

SELECT
    schemaname AS schema_name,
    tablename AS table_name,
    policyname AS policy_name,
    permissive,
    roles,
    cmd AS command,
    qual AS using_expression,
    with_check AS with_check_expression
FROM pg_catalog.pg_policies
WHERE schemaname = 'storage'
ORDER BY tablename, policyname;

-- 11. Default privileges that affect newly created API-visible objects.
SELECT
    n.nspname AS schema_name,
    pg_catalog.pg_get_userbyid(d.defaclrole) AS creator_role,
    d.defaclobjtype AS object_type,
    d.defaclacl AS default_acl
FROM pg_catalog.pg_default_acl d
LEFT JOIN pg_catalog.pg_namespace n ON n.oid = d.defaclnamespace
ORDER BY n.nspname, creator_role, object_type;

-- Application migration-history evidence. The CLI's read-only migration-list
-- command is captured separately; this catalog query does not read business rows.
SELECT
    to_regnamespace('supabase_migrations') IS NOT NULL AS application_ledger_schema_exists,
    to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS application_ledger_exists;

-- 12. Schema grants and role membership relevant to inherited permissions.
SELECT
    n.nspname AS schema_name,
    pg_catalog.pg_get_userbyid(n.nspowner) AS owner,
    CASE WHEN x.grantee = 0 THEN 'PUBLIC'
         ELSE pg_catalog.pg_get_userbyid(x.grantee) END AS grantee,
    CASE WHEN x.grantor = 0 THEN 'PUBLIC'
         ELSE pg_catalog.pg_get_userbyid(x.grantor) END AS grantor,
    x.privilege_type,
    x.is_grantable
FROM pg_catalog.pg_namespace n
CROSS JOIN LATERAL pg_catalog.aclexplode(
    COALESCE(n.nspacl, pg_catalog.acldefault('n'::"char", n.nspowner))
) AS x
WHERE n.nspname NOT LIKE 'pg_%'
  AND n.nspname <> 'information_schema'
ORDER BY n.nspname, grantee, x.privilege_type;

SELECT
    granted.rolname AS granted_role,
    member.rolname AS member_role,
    grantor.rolname AS grantor_role,
    m.admin_option,
    m.inherit_option,
    m.set_option
FROM pg_catalog.pg_auth_members m
JOIN pg_catalog.pg_roles granted ON granted.oid = m.roleid
JOIN pg_catalog.pg_roles member ON member.oid = m.member
JOIN pg_catalog.pg_roles grantor ON grantor.oid = m.grantor
ORDER BY granted.rolname, member.rolname;
