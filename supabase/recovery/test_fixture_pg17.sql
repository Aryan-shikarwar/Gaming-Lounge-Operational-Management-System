-- Disposable PostgreSQL 17.11 fixture for the recovery proposal only.
-- Contains synthetic local test data. Never run against Supabase or production.
DO $roles$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        CREATE ROLE service_role;
    END IF;
END
$roles$;
CREATE SCHEMA auth;
CREATE SCHEMA storage;

CREATE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

CREATE FUNCTION auth.role() RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT NULLIF(current_setting('request.jwt.claim.role', true), '') $$;
CREATE TABLE storage.buckets (
    id text PRIMARY KEY,
    name text NOT NULL,
    public boolean NOT NULL DEFAULT false,
    file_size_limit bigint,
    allowed_mime_types text[],
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
);
CREATE TABLE storage.objects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bucket_id text
);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.profiles (
    id uuid PRIMARY KEY,
    role text,
    full_name text
);
CREATE FUNCTION public.is_staff_or_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role IN ('staff', 'manager', 'admin', 'owner', 'kitchen')
    )
$$;
CREATE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role IN ('admin', 'owner')
    )
$$;
CREATE TABLE public.station_categories (
    id uuid PRIMARY KEY,
    name text,
    slug text
);
CREATE TABLE public.stations (
    id uuid PRIMARY KEY,
    category_id uuid REFERENCES public.station_categories(id),
    status text,
    is_active boolean NOT NULL DEFAULT true,
    station_code text,
    name text
);
CREATE TABLE public.bookings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_code text,
    category_id uuid REFERENCES public.station_categories(id),
    station_id uuid REFERENCES public.stations(id),
    guest_name text,
    guest_phone text,
    guest_email text,
    start_time timestamptz,
    end_time timestamptz,
    duration_minutes integer,
    total_amount numeric(10,2),
    food_amount numeric(10,2) DEFAULT 0,
    status text,
    payment_status text,
    payment_method text,
    check_in_time timestamptz,
    check_out_time timestamptz,
    notes text,
    customer_id uuid REFERENCES public.profiles(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_code text UNIQUE,
    booking_id uuid REFERENCES public.bookings(id),
    customer_id uuid REFERENCES public.profiles(id),
    station_id uuid REFERENCES public.stations(id),
    status text NOT NULL DEFAULT 'received',
    total_amount numeric(10,2) NOT NULL,
    payment_status text NOT NULL DEFAULT 'unpaid',
    delivery_location text,
    order_notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    fulfilled_at timestamptz,
    cancelled_at timestamptz,
    cancelled_reason text
);
CREATE TABLE public.check_ins (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id uuid REFERENCES public.bookings(id),
    station_id uuid REFERENCES public.stations(id),
    ticket_id uuid,
    status text,
    checked_in_at timestamptz,
    notes text,
    updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id uuid REFERENCES public.bookings(id),
    order_id uuid REFERENCES public.orders(id),
    provider text NOT NULL DEFAULT 'counter'
        CHECK (provider IN ('razorpay', 'upi_qr', 'cash', 'card')),
    amount numeric(10,2) NOT NULL,
    refund_amount numeric(10,2) DEFAULT 0,
    status text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.games (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text,
    active boolean NOT NULL DEFAULT true,
    featured boolean NOT NULL DEFAULT false,
    display_order integer NOT NULL DEFAULT 0
);
CREATE TABLE public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid,
    action text NOT NULL,
    resource_type text NOT NULL,
    resource_id text NOT NULL,
    details jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT now()
);
CREATE TABLE public.menu_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    price numeric(10,2) NOT NULL,
    is_available boolean NOT NULL DEFAULT true,
    updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.order_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES public.orders(id),
    menu_item_id uuid NOT NULL REFERENCES public.menu_items(id),
    item_name_snapshot text NOT NULL,
    unit_price numeric(10,2) NOT NULL,
    quantity integer NOT NULL,
    total_price numeric(10,2) NOT NULL,
    item_notes text
);
CREATE TABLE public.loyalty_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid UNIQUE NOT NULL REFERENCES public.profiles(id),
    current_xp integer NOT NULL DEFAULT 0,
    lifetime_xp integer NOT NULL DEFAULT 0,
    tier text NOT NULL DEFAULT 'bronze',
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.loyalty_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id uuid NOT NULL REFERENCES public.loyalty_accounts(id),
    xp_change integer NOT NULL,
    action_type text NOT NULL,
    reference_id uuid,
    description text NOT NULL,
    created_at timestamptz DEFAULT now()
);
CREATE TABLE public.referrals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    referrer_id uuid NOT NULL,
    referee_id uuid,
    status text NOT NULL
);
CREATE TABLE public.business_settings (
    key text PRIMARY KEY,
    value jsonb
);
CREATE TABLE public.booking_tickets (
    id uuid PRIMARY KEY,
    ticket_reference text
);
CREATE TABLE public.memberships (id uuid PRIMARY KEY, name text);
CREATE TABLE public.tournament_registrations (id uuid PRIMARY KEY, user_id uuid);

CREATE VIEW public.loyalty_ledger AS SELECT * FROM public.loyalty_transactions;
CREATE VIEW public.membership_plans AS SELECT * FROM public.memberships;
CREATE VIEW public.tournament_participants AS SELECT * FROM public.tournament_registrations;

INSERT INTO public.profiles (id, role, full_name) VALUES
    ('00000000-0000-0000-0000-000000000001', 'admin', 'Local Test Admin'),
    ('00000000-0000-0000-0000-000000000002', 'manager', 'Local Test Manager'),
    ('00000000-0000-0000-0000-000000000003', 'customer', 'Local Test Customer'),
    ('00000000-0000-0000-0000-000000000004', 'kitchen', 'Local Test Kitchen');
INSERT INTO public.station_categories (id, name, slug)
VALUES ('10000000-0000-0000-0000-000000000001', 'Test category', 'test');
INSERT INTO public.stations (id, category_id, status, station_code, name)
VALUES ('20000000-0000-0000-0000-000000000001',
        '10000000-0000-0000-0000-000000000001', 'occupied', 'T-1', 'Test station');
INSERT INTO public.bookings (
    id, booking_code, category_id, station_id, guest_name, guest_phone,
    start_time, end_time, duration_minutes, total_amount, food_amount,
    status, payment_status, customer_id, created_at
) VALUES (
    '30000000-0000-0000-0000-000000000001', 'TEST-BKG-1',
    '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    'Local Guest', '0000000000',
    '2026-11-19 10:00:00+05:30', '2026-11-19 11:00:00+05:30', 60,
    120, 0, 'checked_in', 'paid', '00000000-0000-0000-0000-000000000003',
    '2026-11-19 10:00:00+05:30'
);
INSERT INTO public.check_ins (
    booking_id, station_id, status, checked_in_at
) VALUES (
    '30000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    'active', '2026-11-19 10:00:00+05:30'
);
INSERT INTO public.orders (
    id, order_code, customer_id, status, total_amount, payment_status, created_at
) VALUES (
    '40000000-0000-0000-0000-000000000001', 'TEST-ORD-1',
    '00000000-0000-0000-0000-000000000003',
    'served', 100, 'paid', '2026-11-19 10:15:00+05:30'
);
INSERT INTO public.payments (
    booking_id, provider, amount, refund_amount, status, created_at
) VALUES (
    '30000000-0000-0000-0000-000000000001', 'cash', 120, 0, 'paid',
    '2026-11-19 10:05:00+05:30'
);
INSERT INTO public.payments (
    order_id, provider, amount, refund_amount, status, created_at
) VALUES (
    '40000000-0000-0000-0000-000000000001', 'upi_qr', 100, 0, 'paid',
    '2026-11-19 10:15:00+05:30'
);
INSERT INTO public.menu_items (id, name, price)
VALUES ('50000000-0000-0000-0000-000000000001', 'Local Test Menu Item', 25);
INSERT INTO public.order_items (
    order_id, menu_item_id, item_name_snapshot, unit_price, quantity, total_price
) VALUES (
    '40000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000001',
    'Local Test Menu Item', 25, 4, 100
);
INSERT INTO public.loyalty_accounts (user_id)
VALUES ('00000000-0000-0000-0000-000000000003');
