-- ==============================================================================
-- ESPL DIGITAL PLATFORM — PRODUCTION POSTGRESQL SCHEMA MIGRATION
-- Migration: 20261007000001_initial_schema.sql
-- Description: Complete Relational Schema, Atomic Constraints, Triggers & RLS
-- Engine: PostgreSQL 16 (Supabase)
-- ==============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ==============================================================================
-- 1. PROFILES & ROLES (Extends auth.users)
-- ==============================================================================
CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    gamer_tag TEXT UNIQUE,
    phone TEXT,
    avatar_url TEXT,
    role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'staff', 'manager', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX idx_profiles_role ON public.profiles(role);
CREATE INDEX idx_profiles_gamer_tag ON public.profiles(gamer_tag);

-- ==============================================================================
-- 2. BUSINESS SETTINGS
-- ==============================================================================
CREATE TABLE public.business_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    description TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 3. STATION CATEGORIES & STATIONS (RESOURCES)
-- ==============================================================================
CREATE TABLE public.station_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT UNIQUE NOT NULL, -- 'ps5', 'ps4', 'pool', 'racing'
    name TEXT NOT NULL,        -- 'PlayStation 5', 'PlayStation 4', 'Tournament Pool'
    description TEXT,
    display_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.stations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES public.station_categories(id) ON DELETE RESTRICT,
    station_code TEXT UNIQUE NOT NULL, -- e.g. 'PS5-01', 'PS5-02', 'POOL-01'
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'reserved', 'maintenance', 'offline')),
    hardware_notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    display_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX idx_stations_category ON public.stations(category_id);
CREATE INDEX idx_stations_status ON public.stations(status);

-- ==============================================================================
-- 4. PRICING TIERS & PERIPHERALS (ADD-ONS)
-- ==============================================================================
CREATE TABLE public.pricing_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES public.station_categories(id) ON DELETE CASCADE,
    duration_minutes INT NOT NULL CHECK (duration_minutes > 0), -- 30, 60
    base_price NUMERIC(10, 2) NOT NULL CHECK (base_price >= 0),
    is_peak_rate BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_category_duration_peak UNIQUE (category_id, duration_minutes, is_peak_rate)
);

CREATE TABLE public.station_addons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,                -- 'Extra Controller', 'Steering Wheel Rig'
    description TEXT,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    applicable_category_id UUID REFERENCES public.station_categories(id) ON DELETE SET NULL,
    max_stock INT NOT NULL DEFAULT 4,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 5. BOOKINGS & CONFLICT PREVENTION
-- ==============================================================================
CREATE TABLE public.bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_code TEXT UNIQUE NOT NULL, -- e.g. 'ESPL-BKG-84729'
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    station_id UUID NOT NULL REFERENCES public.stations(id) ON DELETE RESTRICT,
    guest_name TEXT NOT NULL,
    guest_phone TEXT NOT NULL,
    guest_email TEXT,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    duration_minutes INT NOT NULL CHECK (duration_minutes >= 30),
    base_station_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (base_station_amount >= 0),
    addons_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (addons_amount >= 0),
    food_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (food_amount >= 0),
    discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
    status TEXT NOT NULL DEFAULT 'pending' 
        CHECK (status IN ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show')),
    payment_status TEXT NOT NULL DEFAULT 'unpaid' 
        CHECK (payment_status IN ('unpaid', 'paid', 'refunded')),
    payment_method TEXT CHECK (payment_method IN ('online_upi', 'counter_upi', 'cash', 'card', 'xp_points')),
    check_in_time TIMESTAMPTZ,
    check_out_time TIMESTAMPTZ,
    cancellation_reason TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_booking_time_validity CHECK (end_time > start_time),
    CONSTRAINT no_overlapping_active_bookings EXCLUDE USING gist (
        station_id WITH =,
        tstzrange(start_time, end_time) WITH &&
    ) WHERE (status NOT IN ('cancelled', 'no_show'))
);

CREATE INDEX idx_bookings_station_times ON public.bookings(station_id, start_time, end_time);
CREATE INDEX idx_bookings_customer ON public.bookings(customer_id);
CREATE INDEX idx_bookings_status ON public.bookings(status);

CREATE TABLE public.booking_addons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
    addon_id UUID NOT NULL REFERENCES public.station_addons(id) ON DELETE RESTRICT,
    quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    total_price NUMERIC(10, 2) NOT NULL CHECK (total_price >= 0)
);

CREATE TABLE public.booking_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
    previous_status TEXT,
    new_status TEXT NOT NULL,
    changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX idx_booking_status_history_booking ON public.booking_status_history(booking_id);

-- Stored function to atomically verify and prevent overlapping bookings
CREATE OR REPLACE FUNCTION public.check_booking_overlap(
    p_station_id UUID,
    p_start_time TIMESTAMPTZ,
    p_end_time TIMESTAMPTZ,
    p_exclude_booking_id UUID DEFAULT NULL
)
RETURNS BOOLEAN AS $$
DECLARE
    v_conflict_count INT;
BEGIN
    SELECT count(*)
    INTO v_conflict_count
    FROM public.bookings
    WHERE station_id = p_station_id
      AND status NOT IN ('cancelled', 'no_show')
      AND (id != p_exclude_booking_id OR p_exclude_booking_id IS NULL)
      AND (start_time, end_time) OVERLAPS (p_start_time, p_end_time);

    RETURN (v_conflict_count > 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- ==============================================================================
-- 6. FOOD & SNACK BAR (GAMER CHOW)
-- ==============================================================================
CREATE TABLE public.menu_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT UNIQUE NOT NULL, -- 'mains', 'sides', 'desserts'
    name TEXT NOT NULL,
    display_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE public.menu_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES public.menu_categories(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    description TEXT,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    is_veg BOOLEAN NOT NULL DEFAULT true,
    is_spicy BOOLEAN NOT NULL DEFAULT false,
    badge TEXT,
    serving_note TEXT,
    image_url TEXT,
    is_available BOOLEAN NOT NULL DEFAULT true,
    display_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX idx_menu_category ON public.menu_items(category_id);

CREATE TABLE public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_code TEXT UNIQUE NOT NULL,
    booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    station_id UUID REFERENCES public.stations(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'received' 
        CHECK (status IN ('received', 'preparing', 'ready', 'served', 'cancelled')),
    total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
    payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE RESTRICT,
    item_name_snapshot TEXT NOT NULL, -- Preserves historical order item name
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0), -- Immutable price snapshot!
    quantity INT NOT NULL CHECK (quantity > 0),
    total_price NUMERIC(10, 2) NOT NULL CHECK (total_price >= 0),
    item_notes TEXT
);

-- ==============================================================================
-- 7. LOYALTY (ESPL XP LEDGER) & REWARDS
-- ==============================================================================
CREATE TABLE public.loyalty_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    current_xp INT NOT NULL DEFAULT 0 CHECK (current_xp >= 0),
    lifetime_xp INT NOT NULL DEFAULT 0 CHECK (lifetime_xp >= 0),
    tier TEXT NOT NULL DEFAULT 'bronze' CHECK (tier IN ('bronze', 'silver', 'gold', 'platinum')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.loyalty_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE,
    xp_change INT NOT NULL, -- Positive for earn, negative for burn
    action_type TEXT NOT NULL 
        CHECK (action_type IN ('booking_spend', 'food_spend', 'tournament_entry', 'referral_bonus', 'reward_redemption', 'manual_adjustment')),
    reference_id UUID,
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX idx_loyalty_txns_account ON public.loyalty_transactions(account_id);

CREATE TABLE public.rewards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    xp_cost INT NOT NULL CHECK (xp_cost > 0),
    reward_type TEXT NOT NULL CHECK (reward_type IN ('food_item', 'station_time', 'discount_voucher')),
    discount_value NUMERIC(10, 2) DEFAULT 0,
    stock_limit INT DEFAULT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.reward_redemptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reward_id UUID NOT NULL REFERENCES public.rewards(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    voucher_code TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed', 'expired')),
    expires_at TIMESTAMPTZ NOT NULL,
    redeemed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 8. REFERRALS (WITH ANTI-ABUSE CONSTRAINTS)
-- ==============================================================================
CREATE TABLE public.referrals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referrer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    referee_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
    referral_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'qualified', 'rewarded')),
    qualifying_booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
    rewarded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_no_self_referral CHECK (referrer_id != referee_id)
);

CREATE INDEX idx_referrals_referrer ON public.referrals(referrer_id);
CREATE INDEX idx_referrals_code ON public.referrals(referral_code);

-- ==============================================================================
-- 9. TOURNAMENTS
-- ==============================================================================
CREATE TABLE public.tournaments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    game_title TEXT NOT NULL,
    description TEXT,
    rules TEXT,
    entry_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
    prize_pool NUMERIC(10, 2) NOT NULL DEFAULT 0,
    max_participants INT NOT NULL DEFAULT 16,
    bracket_type TEXT NOT NULL DEFAULT 'single_elimination' 
        CHECK (bracket_type IN ('single_elimination', 'double_elimination', 'round_robin')),
    status TEXT NOT NULL DEFAULT 'upcoming' 
        CHECK (status IN ('upcoming', 'registrations_closed', 'in_progress', 'completed', 'cancelled')),
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ,
    bracket_data JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.tournament_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_tournament_user UNIQUE (tournament_id, user_id)
);

CREATE TABLE public.leaderboards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    game_title TEXT NOT NULL,
    season_name TEXT NOT NULL DEFAULT 'Season 1',
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    rank INT NOT NULL DEFAULT 0,
    score INT NOT NULL DEFAULT 0,
    wins INT NOT NULL DEFAULT 0,
    losses INT NOT NULL DEFAULT 0,
    period_start TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    period_end TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_leaderboard_entry UNIQUE (game_title, season_name, user_id)
);

CREATE INDEX idx_leaderboards_game_rank ON public.leaderboards(game_title, rank);

-- ==============================================================================
-- 10. MEMBERSHIPS & PASSES
-- ==============================================================================
CREATE TABLE public.memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    duration_days INT NOT NULL CHECK (duration_days > 0),
    included_hours INT DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.user_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    membership_id UUID NOT NULL REFERENCES public.memberships(id) ON DELETE RESTRICT,
    hours_remaining INT DEFAULT 0 CHECK (hours_remaining >= 0),
    start_date TIMESTAMPTZ NOT NULL,
    end_date TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_membership_dates CHECK (end_date > start_date)
);

-- ==============================================================================
-- 11. OFFERS & PROMOTIONS
-- ==============================================================================
CREATE TABLE public.offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('flat', 'percentage')),
    discount_value NUMERIC(10, 2) NOT NULL CHECK (discount_value > 0),
    min_spend NUMERIC(10, 2) DEFAULT 0,
    valid_from TIMESTAMPTZ NOT NULL,
    valid_until TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_offer_validity CHECK (valid_until > valid_from)
);

-- ==============================================================================
-- 12. PAYMENTS (AUTHORITATIVE RECORD TRACKING)
-- ==============================================================================
CREATE TABLE public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    provider TEXT NOT NULL DEFAULT 'counter' CHECK (provider IN ('razorpay', 'upi_qr', 'cash', 'card')),
    provider_order_id TEXT,
    provider_payment_id TEXT,
    amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 13. NOTIFICATIONS
-- ==============================================================================
CREATE TABLE public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('booking', 'tournament', 'reward', 'system')),
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 14. REVIEWS (ADMIN MODERATED)
-- ==============================================================================
CREATE TABLE public.reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    author_name TEXT NOT NULL,
    rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment TEXT,
    is_verified_visit BOOLEAN NOT NULL DEFAULT false,
    is_approved BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 15. AUDIT LOGS (IMMUTABLE ADMINISTRATIVE RECORD)
-- ==============================================================================
CREATE TABLE public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Convenience Views matching architectural specifications
CREATE OR REPLACE VIEW public.loyalty_ledger AS 
    SELECT * FROM public.loyalty_transactions;

CREATE OR REPLACE VIEW public.tournament_participants AS 
    SELECT * FROM public.tournament_registrations;

CREATE OR REPLACE VIEW public.membership_plans AS 
    SELECT * FROM public.memberships;

-- ==============================================================================
-- 16. AUTOMATIC AUTH TRIGGER (NEW USER -> PROFILE + LOYALTY ACCOUNT)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    -- 1. Create Profile
    INSERT INTO public.profiles (id, email, full_name, gamer_tag, phone, role)
    VALUES (
        new.id,
        new.email,
        COALESCE(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
        COALESCE(new.raw_user_meta_data->>'gamer_tag', 'PLAYER_' || substr(new.id::text, 1, 6)),
        new.raw_user_meta_data->>'phone',
        'customer'
    );

    -- 2. Create Initial Loyalty Account
    INSERT INTO public.loyalty_accounts (user_id, current_xp, lifetime_xp, tier)
    VALUES (new.id, 0, 0, 'bronze');

    RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger attached to auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==============================================================================
-- 17. ROW LEVEL SECURITY (RLS) HELPER FUNCTIONS
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role IN ('staff', 'manager', 'admin')
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- ==============================================================================
-- 18. ROW LEVEL SECURITY POLICIES (100% TABLES PROTECTED)
-- ==============================================================================

-- PROFILES
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public profiles are viewable by anyone" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users can update own profile except role" ON public.profiles FOR UPDATE
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()));
CREATE POLICY "Admins can update all profiles" ON public.profiles FOR UPDATE USING (public.is_admin());

-- BUSINESS SETTINGS
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Business settings readable by everyone" ON public.business_settings FOR SELECT USING (true);
CREATE POLICY "Admins manage business settings" ON public.business_settings FOR ALL USING (public.is_admin());

-- STATIONS & CATEGORIES
ALTER TABLE public.station_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Station categories viewable by everyone" ON public.station_categories FOR SELECT USING (true);
CREATE POLICY "Admins manage station categories" ON public.station_categories FOR ALL USING (public.is_admin());
CREATE POLICY "Stations viewable by everyone" ON public.stations FOR SELECT USING (true);
CREATE POLICY "Staff manage stations" ON public.stations FOR ALL USING (public.is_staff_or_admin());

-- PRICING TIERS & ADDONS
ALTER TABLE public.pricing_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.station_addons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Pricing tiers viewable by everyone" ON public.pricing_tiers FOR SELECT USING (true);
CREATE POLICY "Admins manage pricing tiers" ON public.pricing_tiers FOR ALL USING (public.is_admin());
CREATE POLICY "Station addons viewable by everyone" ON public.station_addons FOR SELECT USING (true);
CREATE POLICY "Admins manage station addons" ON public.station_addons FOR ALL USING (public.is_admin());

-- BOOKINGS, BOOKING ADDONS & STATUS HISTORY
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_addons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_status_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Customers view own bookings, staff view all" ON public.bookings FOR SELECT
    USING (auth.uid() = customer_id OR public.is_staff_or_admin());
CREATE POLICY "Customers can create pending unpaid bookings" ON public.bookings FOR INSERT
    WITH CHECK ((auth.uid() = customer_id OR customer_id IS NULL) AND status = 'pending' AND payment_status = 'unpaid');
CREATE POLICY "Staff update all bookings" ON public.bookings FOR UPDATE
    USING (public.is_staff_or_admin());
CREATE POLICY "Customers can cancel own pending bookings" ON public.bookings FOR UPDATE
    USING (auth.uid() = customer_id AND status = 'pending')
    WITH CHECK (auth.uid() = customer_id AND status = 'cancelled' AND payment_status = 'unpaid');

CREATE POLICY "Booking addons viewable by owner or staff" ON public.booking_addons FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND (b.customer_id = auth.uid() OR public.is_staff_or_admin())));
CREATE POLICY "Booking addons insertable during booking creation" ON public.booking_addons FOR INSERT
    WITH CHECK (EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND (b.customer_id = auth.uid() OR b.customer_id IS NULL)));

CREATE POLICY "Booking status history viewable by staff or booking owner" ON public.booking_status_history FOR SELECT
    USING (public.is_staff_or_admin() OR EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND b.customer_id = auth.uid()));
CREATE POLICY "Staff insert booking status history" ON public.booking_status_history FOR INSERT
    WITH CHECK (public.is_staff_or_admin());

-- MENU & ORDERS
ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Menu categories viewable by everyone" ON public.menu_categories FOR SELECT USING (true);
CREATE POLICY "Staff manage menu categories" ON public.menu_categories FOR ALL USING (public.is_staff_or_admin());
CREATE POLICY "Menu items viewable by everyone" ON public.menu_items FOR SELECT USING (true);
CREATE POLICY "Staff manage menu items" ON public.menu_items FOR ALL USING (public.is_staff_or_admin());
CREATE POLICY "Orders viewable by customer or staff" ON public.orders FOR SELECT
    USING (auth.uid() = customer_id OR public.is_staff_or_admin());
CREATE POLICY "Customers create unpaid orders, staff create any" ON public.orders FOR INSERT
    WITH CHECK (public.is_staff_or_admin() OR ((auth.uid() = customer_id OR customer_id IS NULL) AND status = 'received' AND payment_status = 'unpaid'));
CREATE POLICY "Staff update orders" ON public.orders FOR UPDATE USING (public.is_staff_or_admin());
CREATE POLICY "Order items viewable by order owner or staff" ON public.order_items FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.customer_id = auth.uid() OR public.is_staff_or_admin())));
CREATE POLICY "Order items insertable with order" ON public.order_items FOR INSERT
    WITH CHECK (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.customer_id = auth.uid() OR o.customer_id IS NULL OR public.is_staff_or_admin())));

-- LOYALTY ACCOUNTS & TRANSACTIONS
ALTER TABLE public.loyalty_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own loyalty account, staff view all" ON public.loyalty_accounts FOR SELECT
    USING (auth.uid() = user_id OR public.is_staff_or_admin());
-- Critical: Customers cannot modify their own XP directly. Only server/service-role/staff can update.
CREATE POLICY "Staff manage loyalty accounts" ON public.loyalty_accounts FOR UPDATE USING (public.is_staff_or_admin());
CREATE POLICY "Users view own loyalty transactions, staff view all" ON public.loyalty_transactions FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.loyalty_accounts a WHERE a.id = account_id AND (a.user_id = auth.uid() OR public.is_staff_or_admin())));
CREATE POLICY "Staff insert loyalty transactions" ON public.loyalty_transactions FOR INSERT
    WITH CHECK (public.is_staff_or_admin());

-- REWARDS & REDEMPTIONS
ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_redemptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active rewards viewable by everyone" ON public.rewards FOR SELECT USING (is_active = true OR public.is_staff_or_admin());
CREATE POLICY "Admins manage rewards" ON public.rewards FOR ALL USING (public.is_admin());
CREATE POLICY "Users view own redemptions, staff view all" ON public.reward_redemptions FOR SELECT
    USING (auth.uid() = user_id OR public.is_staff_or_admin());
CREATE POLICY "Users can create redemptions" ON public.reward_redemptions FOR INSERT
    WITH CHECK (auth.uid() = user_id AND status = 'active');
CREATE POLICY "Staff update redemptions (mark redeemed)" ON public.reward_redemptions FOR UPDATE
    USING (public.is_staff_or_admin());

-- REFERRALS
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own referrals, staff view all" ON public.referrals FOR SELECT
    USING (auth.uid() = referrer_id OR auth.uid() = referee_id OR public.is_staff_or_admin());
CREATE POLICY "Users create referral entries" ON public.referrals FOR INSERT
    WITH CHECK (auth.uid() = referrer_id AND referrer_id != referee_id);
CREATE POLICY "Staff manage referrals" ON public.referrals FOR UPDATE USING (public.is_staff_or_admin());

-- TOURNAMENTS & LEADERBOARDS
ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leaderboards ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tournaments viewable by everyone" ON public.tournaments FOR SELECT USING (true);
CREATE POLICY "Staff manage tournaments" ON public.tournaments FOR ALL USING (public.is_staff_or_admin());
CREATE POLICY "Tournament registrations viewable by participant or staff" ON public.tournament_registrations FOR SELECT
    USING (auth.uid() = user_id OR public.is_staff_or_admin());
CREATE POLICY "Users can register themselves for tournaments" ON public.tournament_registrations FOR INSERT
    WITH CHECK (auth.uid() = user_id AND payment_status = 'unpaid');

CREATE POLICY "Leaderboards viewable by everyone" ON public.leaderboards FOR SELECT USING (true);
CREATE POLICY "Staff manage leaderboards" ON public.leaderboards FOR ALL USING (public.is_staff_or_admin());

-- MEMBERSHIPS
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_memberships ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Memberships viewable by everyone" ON public.memberships FOR SELECT USING (true);
CREATE POLICY "Admins manage memberships" ON public.memberships FOR ALL USING (public.is_admin());
CREATE POLICY "Users view own user memberships, staff view all" ON public.user_memberships FOR SELECT
    USING (auth.uid() = user_id OR public.is_staff_or_admin());
CREATE POLICY "Staff manage user memberships" ON public.user_memberships FOR ALL USING (public.is_staff_or_admin());

-- OFFERS
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active offers viewable by everyone" ON public.offers FOR SELECT USING (is_active = true OR public.is_staff_or_admin());
CREATE POLICY "Admins manage offers" ON public.offers FOR ALL USING (public.is_admin());

-- PAYMENTS
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Payments viewable by customer or staff" ON public.payments FOR SELECT
    USING (
        public.is_staff_or_admin()
        OR EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND b.customer_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid())
    );
CREATE POLICY "Staff manage payments" ON public.payments FOR ALL USING (public.is_staff_or_admin());

-- NOTIFICATIONS
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own notifications" ON public.notifications FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can mark own notifications read" ON public.notifications FOR UPDATE
    USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- REVIEWS
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Approved reviews viewable by everyone, all by staff" ON public.reviews FOR SELECT
    USING (is_approved = true OR public.is_staff_or_admin());
CREATE POLICY "Authenticated users submit reviews" ON public.reviews FOR INSERT
    WITH CHECK (auth.uid() = user_id AND is_approved = false);
CREATE POLICY "Admins moderate reviews" ON public.reviews FOR UPDATE USING (public.is_admin());

-- AUDIT LOGS
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins view audit logs" ON public.audit_logs FOR SELECT USING (public.is_admin());
CREATE POLICY "Staff insert audit logs" ON public.audit_logs FOR INSERT WITH CHECK (public.is_staff_or_admin());
