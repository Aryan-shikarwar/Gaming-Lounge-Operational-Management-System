# DATABASE ARCHITECTURE & RELATIONAL SCHEMA
## ESPL — Esports | Pool Lounge | Snack Bar
**Document Version:** 1.0.0  
**Status:** Approved Database Architecture Specification  
**Engine:** PostgreSQL 16 (via Supabase) with Row Level Security (RLS)

---

## 1. Schema Design Principles & Migration Reference**Implemented Migrations in Workspace:**
* Primary DDL, Atomic Constraints & RLS: [`supabase/migrations/20261007000001_initial_schema.sql`](file:///Users/aryan/Desktop/webd/supabase/migrations/20261007000001_initial_schema.sql)
* Authoritative Seed Data: [`supabase/migrations/20261007000002_seed_data.sql`](file:///Users/aryan/Desktop/webd/supabase/migrations/20261007000002_seed_data.sql)
* Storage Buckets & Policies: [`supabase/migrations/20261007000003_storage_buckets.sql`](file:///Users/aryan/Desktop/webd/supabase/migrations/20261007000003_storage_buckets.sql)
* Digital Tickets, Check-ins & Payments (Phase 5 Architectural Migration): [`supabase/migrations/20261007000004_tickets_and_checkins.sql`](file:///Users/aryan/Desktop/webd/supabase/migrations/20261007000004_tickets_and_checkins.sql)
* Client Type Definitions: [`src/types/database.types.ts`](file:///Users/aryan/Desktop/webd/src/types/database.types.ts)
* Data Access Layer: [`src/services/`](file:///Users/aryan/Desktop/webd/src/services/) (`stationsService.ts`, `menuService.ts`, `bookingService.ts`, `businessService.ts`, `authService.ts`)
* Automated Verification Test Suites: [`tests/backend-foundation.test.js`](file:///Users/aryan/Desktop/webd/tests/backend-foundation.test.js), [`tests/phase5-tickets-checkins.test.js`](file:///Users/aryan/Desktop/webd/tests/phase5-tickets-checkins.test.js) (`npm test`)

1. **Database as Single Source of Truth:** Business rules, availability checks, and price integrity are enforced at the database layer via constraints, foreign keys, and atomic stored procedures. The frontend can never invent or spoof prices.
2. **Strict Double-Booking Prevention:** Time slot conflicts are guarded against by overlapping time range constraints and atomic lock procedures (`FOR UPDATE`).
3. **Auditability & Traceability:** All monetary transactions, booking status changes, and administrative overrides generate immutable records.
4. **Soft Deletes vs. Status Transitions:** Bookings, orders, and tournaments are never hard deleted; they follow explicit lifecycle state transitions (`cancelled`, `refunded`, `archived`).
5. **Zero Trust RLS:** Every single table in the public schema has RLS enabled with explicit `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies for `anon`, `authenticated` (customers), `staff`, and `admin`.
6. **Cryptographic One-Time Passes:** Digital passes store only high-entropy SHA-256 token hashes (`token_hash`). Plaintext QR tokens are never stored, preventing token harvesting even from cold database dumps.
7. **Atomic Concurrency Defense:** QR redemption executes as an atomic row update with exclusive write locking, preventing duplicate scans across concurrent staff devices.

---

## 2. Entity-Relationship Domain Map

```
                     +--------------------+
                     |    auth.users      |
                     +--------------------+
                               | 1:1
                               v
                     +--------------------+
                     |      profiles      | <-----------+
                     +--------------------+             |
                      | 1:1            | 1:N            | 1:N
                      v                v                v
            +----------------+  +--------------+  +-----------------+
            | loyalty_accounts|  |   bookings   |  |   event_inquiry |
            +----------------+  +--------------+  +-----------------+
                   | 1:N          | 1:N   | 1:N         | 1:N
                   v              v       v             v
            +----------------+  +------+ +---------------+ +---------+
            |  loyalty_txns  |  |addons| |booking_tickets| |payments |
            +----------------+  +------+ +---------------+ +---------+
                                                | 1:1           | 1:N
                                                v               v
                                         +---------------+ +---------------+
                                         |   check_ins   | |payment_events |
                                         +---------------+ +---------------+
                                                | N:1
                                                v
+--------------------+ 1:N       +---------------------+
| station_categories | --------> |      stations       |
+--------------------+           +---------------------+
       | 1:N                            | 1:N
       v                                v
+--------------------+           +---------------------+
|   pricing_tiers    |           |   station_addons    |
+--------------------+           +---------------------+

+--------------------+ 1:N       +---------------------+
|  menu_categories   | --------> |     menu_items      |
+--------------------+           +---------------------+
                                        | 1:N
                                        v
                                 +---------------------+
                                 |     order_items     |
                                 +---------------------+
                                        ^ N:1
                                 +---------------------+
                                 |       orders        |
                                 +---------------------+
`````

---

## 3. Relational Table Specifications

### 3.1 Identity & User Management

#### `profiles`
Extends Supabase `auth.users` with application-specific player details.
```sql
CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    gamer_tag TEXT UNIQUE,
    phone TEXT,
    avatar_url TEXT,
    role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'staff', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
CREATE INDEX idx_profiles_role ON public.profiles(role);
CREATE INDEX idx_profiles_gamer_tag ON public.profiles(gamer_tag);
```

---

### 3.2 Stations, Resources & Dynamic Pricing

#### `station_categories`
Categories of hardware/amenities offered at ESPL.
```sql
CREATE TABLE public.station_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT UNIQUE NOT NULL, -- 'ps5', 'ps4', 'pool'
    name TEXT NOT NULL,        -- 'PlayStation 5', 'PlayStation 4', 'Tournament Pool'
    description TEXT,
    display_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
```

#### `stations`
Individual physical gaming consoles and pool tables.
```sql
CREATE TABLE public.stations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES public.station_categories(id) ON DELETE RESTRICT,
    station_code TEXT UNIQUE NOT NULL, -- 'PS5-01', 'PS5-02', 'POOL-01'
    name TEXT NOT NULL,               -- 'PS5 Station 1 (4K OLED)'
    status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'reserved', 'maintenance', 'offline')),
    hardware_notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
CREATE INDEX idx_stations_category ON public.stations(category_id);
CREATE INDEX idx_stations_status ON public.stations(status);
```

#### `pricing_tiers`
Stores hourly and half-hour rates per station category.
```sql
CREATE TABLE public.pricing_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES public.station_categories(id) ON DELETE CASCADE,
    duration_minutes INT NOT NULL CHECK (duration_minutes > 0), -- 30, 60
    base_price NUMERIC(10, 2) NOT NULL CHECK (base_price >= 0),  -- e.g. 70.00, 120.00
    is_peak_rate BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_category_duration_peak UNIQUE (category_id, duration_minutes, is_peak_rate)
);
```

#### `station_addons`
Peripherals bookable with stations (extra controllers, steering wheels).
```sql
CREATE TABLE public.station_addons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,                -- 'Extra Controller', 'Steering Wheel Controller'
    description TEXT,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0), -- ₹30, ₹50
    applicable_category_id UUID REFERENCES public.station_categories(id) ON DELETE SET NULL,
    max_stock INT NOT NULL DEFAULT 4,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
```

---

### 3.3 Bookings, Digital Tickets & Check-in Architecture

#### `bookings`
Core reservation record with date/time range and status state machine. Supports category-level online reservations (PS5, PS4, Pool) where specific hardware station bays are allocated dynamically at physical lounge check-in or pre-assigned.
```sql
CREATE TABLE public.bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_code TEXT UNIQUE NOT NULL, -- e.g. 'ESPL-BKG-84729'
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    category_id UUID REFERENCES public.station_categories(id) ON DELETE RESTRICT,
    station_id UUID REFERENCES public.stations(id) ON DELETE RESTRICT, -- Dynamic check-in or pre-allocated
    guest_name TEXT NOT NULL,
    guest_phone TEXT NOT NULL,
    guest_email TEXT,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    duration_minutes INT NOT NULL CHECK (duration_minutes >= 30),
    base_station_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
    addons_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
    food_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
    status TEXT NOT NULL DEFAULT 'pending' 
        CHECK (status IN (
            'pending',
            'payment_pending',
            'confirmed',
            'checked_in',
            'in_progress',
            'completed',
            'cancelled',
            'no_show',
            'expired'
        )),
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
    ) WHERE (status NOT IN ('cancelled', 'no_show', 'expired'))
);
CREATE INDEX idx_bookings_station_times ON public.bookings(station_id, start_time, end_time);
CREATE INDEX idx_bookings_category ON public.bookings(category_id);
CREATE INDEX idx_bookings_customer ON public.bookings(customer_id);
CREATE INDEX idx_bookings_status ON public.bookings(status);
```

#### `booking_addons`
Junction table tracking peripherals attached to a booking.
```sql
CREATE TABLE public.booking_addons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
    addon_id UUID NOT NULL REFERENCES public.station_addons(id) ON DELETE RESTRICT,
    quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL,
    total_price NUMERIC(10, 2) NOT NULL
);
```

#### `booking_tickets` (Phase 5 Digital Pass Architecture)
Digital passes issued exclusively after server-side cryptographic payment verification. Stores SHA-256 hash of high-entropy random token (`token_hash`) for preimage resistance and zero leakage from database dumps.
```sql
CREATE TABLE public.booking_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
    ticket_reference TEXT UNIQUE NOT NULL, -- Human-readable: e.g. 'ESPL-TCK-7842-PS5'
    token_hash TEXT UNIQUE NOT NULL,       -- SHA-256 hash of CSPRNG secret (NEVER plaintext)
    status TEXT NOT NULL DEFAULT 'issued'
        CHECK (status IN ('issued', 'redeemed', 'expired', 'cancelled', 'revoked')),
    issued_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    expires_at TIMESTAMPTZ NOT NULL,
    redeemed_at TIMESTAMPTZ,
    redeemed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    assigned_resource_id UUID REFERENCES public.stations(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
CREATE INDEX idx_booking_tickets_booking ON public.booking_tickets(booking_id);
CREATE INDEX idx_booking_tickets_token_hash ON public.booking_tickets(token_hash);
CREATE INDEX idx_booking_tickets_status ON public.booking_tickets(status);
```

#### `check_ins` (Phase 5 Lounge Physical Check-in Record)
Audit trail of physical station allocation upon scanning QR code pass at ESPL front counter.
```sql
CREATE TABLE public.check_ins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
    ticket_id UUID NOT NULL REFERENCES public.booking_tickets(id) ON DELETE RESTRICT,
    station_id UUID NOT NULL REFERENCES public.stations(id) ON DELETE RESTRICT,
    checked_in_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    checked_in_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'completed', 'overtime', 'cancelled')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_checkin_ticket UNIQUE (ticket_id)
);
CREATE INDEX idx_check_ins_booking ON public.check_ins(booking_id);
CREATE INDEX idx_check_ins_station ON public.check_ins(station_id);
```

#### Atomic Concurrency & QR Redemption Stored Function (`redeem_digital_ticket`)
Guarantees that simultaneous staff scans across multiple devices resolve cleanly. Only one transaction obtains the row write lock and transitions the ticket from `issued` to `redeemed`; subsequent scans immediately return `'ALREADY_REDEEMED'` with the timestamp and staff ID of the original redemption.
```sql
CREATE OR REPLACE FUNCTION public.redeem_digital_ticket(
    p_token_hash TEXT,
    p_staff_id UUID,
    p_station_id UUID,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
-- Implementation details in supabase/migrations/20261007000004_tickets_and_checkins.sql
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

#### Atomic Booking Conflict Check Function
```sql
CREATE OR REPLACE FUNCTION check_booking_overlap(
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
      AND status NOT IN ('cancelled', 'no_show', 'expired')
      AND (id != p_exclude_booking_id OR p_exclude_booking_id IS NULL)
      AND (start_time, end_time) OVERLAPS (p_start_time, p_end_time);

    RETURN (v_conflict_count > 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

#### Phase 6 Booking Engine RPCs & Hold Schema

##### 1. `hold_expires_at` (10-Minute Hold Column)
Added to `public.bookings`:
```sql
ALTER TABLE public.bookings ADD COLUMN hold_expires_at TIMESTAMPTZ;
CREATE INDEX idx_bookings_hold ON public.bookings(hold_expires_at) WHERE (status = 'pending');
```

##### 2. `create_pending_booking` Stored Procedure
Atomically validates availability against station capacity with row-level category locking (`FOR UPDATE` on `station_categories`), looks up authoritative pricing from `pricing_tiers`, `station_addons` (with strict error if addon not configured), and `menu_items`, inserts booking with `status = 'pending'`, `payment_status = 'unpaid'`, and sets `hold_expires_at = timezone('utc'::text, now()) + interval '10 minutes'`.
```sql
CREATE OR REPLACE FUNCTION public.create_pending_booking(
    p_category_slug TEXT,
    p_duration_minutes INT,
    p_start_time TIMESTAMPTZ,
    p_guest_name TEXT,
    p_guest_phone TEXT,
    p_guest_email TEXT DEFAULT NULL,
    p_extra_controllers INT DEFAULT 0,
    p_has_steering_wheel BOOLEAN DEFAULT false,
    p_food_item_ids UUID[] DEFAULT ARRAY[]::UUID[]
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
```

##### 3. `get_category_slot_availability` Stored Procedure
Evaluates category-level capacity in real-time, accounting for active/confirmed sessions and non-expired pending holds.
```sql
CREATE OR REPLACE FUNCTION public.get_category_slot_availability(
    p_category_slug TEXT,
    p_start_time TIMESTAMPTZ,
    p_end_time TIMESTAMPTZ
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp STABLE;
```

##### 4. `cancel_pending_booking` Stored Procedure
Allows customer to release pending hold before expiration, immediately freeing the slot for other gamers. Requires authenticated owner, staff role, or verified guest phone number.
```sql
CREATE OR REPLACE FUNCTION public.cancel_pending_booking(
    p_booking_code TEXT,
    p_guest_phone TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
```

##### 5. `get_booking_by_code` Stored Procedure
Retrieves reservation pass information. Protected against public unauthorized scraping: requires staff role, authenticated booking owner, or verified matching guest phone number.
```sql
CREATE OR REPLACE FUNCTION public.get_booking_by_code(
    p_booking_code TEXT,
    p_guest_phone TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp STABLE;
```

---

### 3.4 Food & Snack Bar Menu

#### `menu_categories`
```sql
CREATE TABLE public.menu_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT UNIQUE NOT NULL, -- 'mains', 'sides', 'desserts', 'beverages'
    name TEXT NOT NULL,        -- 'Main Course', 'Sides', 'Dessert', 'Beverages'
    display_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true
);
```

#### `menu_items`
Stores the client-provided menu items with prices.
```sql
CREATE TABLE public.menu_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES public.menu_categories(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,         -- 'Respawn Burger & Fries', 'MVP Momo (Chicken)'
    description TEXT,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    variant_name TEXT,          -- e.g. 'Paneer' or 'Chicken' for Custom Loadout / Momos
    is_veg BOOLEAN NOT NULL DEFAULT true,
    is_spicy BOOLEAN NOT NULL DEFAULT false,
    image_url TEXT,
    is_available BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
CREATE INDEX idx_menu_category ON public.menu_items(category_id);
```

#### `orders` & `order_items`
Food orders linked to either a station booking or direct lounge table.
```sql
CREATE TABLE public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_code TEXT UNIQUE NOT NULL, -- 'ESPL-KDS-1049'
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
    quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL,
    total_price NUMERIC(10, 2) NOT NULL,
    item_notes TEXT
);
```

---

### 3.5 Payments, Gateway Webhooks & Refund Tracking

#### `payments` (Authoritative Server-Verified Records)
Authoritative transaction record. Bookings and orders are updated ONLY after the server cryptographically validates the payment gateway signature or processes an authorized POS transaction.
```sql
CREATE TABLE public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    provider TEXT NOT NULL DEFAULT 'counter' 
        CHECK (provider IN ('razorpay', 'upi_qr', 'cash', 'card')),
    provider_order_id TEXT,             -- e.g. 'order_O8Gf6W3z8r9t1'
    provider_payment_id TEXT,           -- e.g. 'pay_P9Gh7X4a9s0u2'
    provider_signature TEXT,            -- HMAC-SHA256 signature for verification audit
    idempotency_key TEXT UNIQUE,        -- Guarantees single execution across webhook retries
    amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'pending' 
        CHECK (status IN ('pending', 'paid', 'failed', 'refunded', 'cancelled')),
    refund_id TEXT,
    refund_amount NUMERIC(10, 2) DEFAULT 0 CHECK (refund_amount >= 0),
    refund_reason TEXT,
    refunded_at TIMESTAMPTZ,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
CREATE INDEX idx_payments_booking ON public.payments(booking_id);
CREATE INDEX idx_payments_order ON public.payments(order_id);
CREATE INDEX idx_payments_idempotency ON public.payments(idempotency_key);
```

#### `payment_events` (Webhook Audit & Idempotency Log)
Logs all raw inbound gateway webhook payloads. Ensures duplicate webhooks from Razorpay or network retries are safely recognized without double-crediting or duplicate ticket generation.
```sql
CREATE TABLE public.payment_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID REFERENCES public.payments(id) ON DELETE CASCADE,
    provider TEXT NOT NULL DEFAULT 'razorpay',
    event_type TEXT NOT NULL,
    provider_event_id TEXT UNIQUE,      -- Webhook delivery event ID
    payload JSONB NOT NULL,
    is_processed BOOLEAN NOT NULL DEFAULT false,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
CREATE INDEX idx_payment_events_payment ON public.payment_events(payment_id);
CREATE INDEX idx_payment_events_event_id ON public.payment_events(provider_event_id);
```

---

### 3.6 Loyalty, XP, Rewards & Referrals

#### `loyalty_accounts`
```sql
CREATE TABLE public.loyalty_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    current_xp INT NOT NULL DEFAULT 0 CHECK (current_xp >= 0),
    lifetime_xp INT NOT NULL DEFAULT 0 CHECK (lifetime_xp >= 0),
    tier TEXT NOT NULL DEFAULT 'bronze' CHECK (tier IN ('bronze', 'silver', 'gold', 'platinum')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
```

#### `loyalty_transactions`
Audit trail of every XP earned or spent.
```sql
CREATE TABLE public.loyalty_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE,
    xp_change INT NOT NULL, -- positive for earn, negative for burn
    action_type TEXT NOT NULL CHECK (action_type IN ('booking_spend', 'food_spend', 'tournament_entry', 'referral_bonus', 'reward_redemption', 'manual_adjustment')),
    reference_id UUID, -- booking_id, order_id, or tournament_id
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
CREATE INDEX idx_loyalty_txns_account ON public.loyalty_transactions(account_id);
```

#### `rewards` & `reward_redemptions`
```sql
CREATE TABLE public.rewards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,        -- 'Free Rage Quit Fries', '1 Hour Bonus Gaming'
    description TEXT NOT NULL,
    xp_cost INT NOT NULL CHECK (xp_cost > 0),
    reward_type TEXT NOT NULL CHECK (reward_type IN ('food_item', 'station_time', 'discount_voucher')),
    discount_value NUMERIC(10, 2) DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    stock_limit INT DEFAULT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.reward_redemptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reward_id UUID NOT NULL REFERENCES public.rewards(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    voucher_code TEXT UNIQUE NOT NULL, -- e.g. 'RWD-8392-XP'
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed', 'expired')),
    redeemed_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
```

#### `referrals`
```sql
CREATE TABLE public.referrals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referrer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    referee_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
    referral_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'qualified', 'rewarded')),
    qualifying_booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
    rewarded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
CREATE INDEX idx_referrals_referrer ON public.referrals(referrer_id);
CREATE INDEX idx_referrals_code ON public.referrals(referral_code);
```

---

### 3.7 Tournaments & Leaderboards

#### `tournaments` & `tournament_registrations`
```sql
CREATE TABLE public.tournaments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,           -- 'ESPL FIFA/FC24 Monsoon Clash'
    game_title TEXT NOT NULL,      -- 'EA Sports FC 24'
    description TEXT,
    rules TEXT,
    banner_url TEXT,
    entry_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
    prize_pool NUMERIC(10, 2) NOT NULL DEFAULT 0,
    max_participants INT NOT NULL DEFAULT 16,
    bracket_type TEXT NOT NULL DEFAULT 'single_elimination' CHECK (bracket_type IN ('single_elimination', 'double_elimination', 'round_robin')),
    status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'registrations_closed', 'in_progress', 'completed', 'cancelled')),
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ,
    bracket_data JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.tournament_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    seed_number INT,
    payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_tournament_user UNIQUE (tournament_id, user_id)
);
```

---

### 3.8 Business Settings & Audit Logs

#### `business_settings`
Configurable operational parameters so business rules are never hardcoded.
```sql
CREATE TABLE public.business_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    description TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
```

#### `audit_logs`
```sql
CREATE TABLE public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    details JSONB DEFAULT '{}'::jsonb,
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
```

---

## 4. Default Business Settings Seed Data

```json
[
  { "key": "lounge_name", "value": "ESPL — Esports | Pool Lounge | Snack Bar" },
  { "key": "address", "value": "2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya, Sadhudera, Birsanagar, Jamshedpur, Jharkhand 831004" },
  { "key": "operating_hours", "value": { "open": "11:00", "close": "23:00", "timezone": "Asia/Kolkata" } },
  { "key": "slot_buffer_minutes", "value": 5 },
  { "key": "hold_timeout_minutes", "value": 10 },
  { "key": "xp_earning_rate_rupees_per_xp", "value": 10 },
  { "key": "contact_phone", "value": "[PENDING CLIENT CONFIRMATION]" },
  { "key": "contact_email", "value": "[PENDING CLIENT CONFIRMATION]" }
]
```

---

## 5. Phase 8 Payment & Ticket Stored Procedures Architecture (Proposed Migration 05)

### 5.1 Architecture Overview
Migration 05 formalizes server-authoritative payment initiation, cryptographic signature verification, atomic state transitions, and digital ticket issuance. In accordance with Phase 8 safety directives, this migration is fully documented and version-controlled, but **NOT applied automatically** to the live Mumbai Supabase database.

### 5.2 Stored Procedure Specifications

#### 1. `initiate_payment_order(p_booking_code, p_provider)`
- **Security:** `SECURITY DEFINER`, `SET search_path = public, pg_temp`
- **Operation:** Locks booking row (`FOR UPDATE`), verifies that hold has not expired (`hold_expires_at > now()`), transitions booking status to `payment_pending`, creates/reuses pending row in `public.payments`, and returns authoritative amount directly from database.
- **Invariant:** Client cannot dictate the payment amount.

#### 2. `verify_payment_and_issue_ticket(...)`
- **Security:** `SECURITY DEFINER`, `SET search_path = public, pg_temp`
- **Arguments:** `p_booking_code`, `p_provider_order_id`, `p_provider_payment_id`, `p_provider_signature`, `p_token_hash`, `p_ticket_reference`, `p_idempotency_key`, `p_amount`
- **Atomic Operations:**
  1. Row lock on booking (`FOR UPDATE`).
  2. Idempotency check: if `status = 'confirmed'` and `payment_status = 'paid'`, returns `is_duplicate: true` with existing `ticket_reference`.
  3. Amount validation: verifies `p_amount == total_amount` (rejects mismatch with `AMOUNT_MISMATCH`).
  4. Payment row update: sets `status = 'paid'` and saves provider IDs and signatures.
  5. Booking row update: sets `status = 'confirmed'`, `payment_status = 'paid'`.
  6. Ticket creation: inserts exactly one active ticket into `booking_tickets` with SHA-256 `token_hash`.
  7. Payment event log: inserts `order.paid` record into `payment_events` ledger.
  8. Loyalty XP award: calculates `FLOOR(total_amount / xp_rate)`, atomically updates `public.loyalty_accounts` (`current_xp`, `lifetime_xp`, preserving `tier`), and writes an immutable ledger entry into `public.loyalty_transactions` (`action_type = 'booking_spend'`).
- **Idempotency Guarantee:** Repeated calls or duplicate webhooks return the existing ticket and never duplicate tickets, payments, or XP awards.

### 5.3 Phase 8.2 & 8.4 Security Remediations to Migration 05
1. **Defensive Service-Role Isolation:**
   ```sql
   REVOKE EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket FROM PUBLIC, anon, authenticated;
   GRANT EXECUTE ON FUNCTION public.verify_payment_and_issue_ticket TO service_role;
   ```
   Additionally guarded internally:
   ```sql
   IF current_user != 'service_role' AND COALESCE(auth.role(), '') != 'service_role' THEN
       RETURN jsonb_build_object('success', false, 'error_code', 'UNAUTHORIZED', 'message', 'Only service_role can execute authoritative payment verification.');
   END IF;
   ```
2. **Three-Branch Authorization for Payment Initiation:**
   `initiate_payment_order(p_booking_code, p_provider, p_guest_phone)` enforces:
   - Authenticated owner (`auth.uid() = customer_id`), OR
   - Authorized staff/admin (`profiles.role IN ('staff', 'manager', 'admin')`), OR
   - Verified normalized guest phone matching booking's normalized guest phone (10 digits).
3. **Payment Event Conflict Strategy:**
   ```sql
   INSERT INTO public.payment_events (...) VALUES (...)
   ON CONFLICT (provider_event_id) DO NOTHING;
   ```
4. **Dynamic Check-in Grace Window (Phase 8.4 Remediated):**
   Queries authoritative `checkin_rules` for `qr_expiration_grace_minutes`:
   ```sql
   SELECT COALESCE((value->>'qr_expiration_grace_minutes')::int, 30) INTO v_grace_minutes
   FROM public.business_settings WHERE key = 'checkin_rules';
   ```
5. **Atomic Loyalty Account & Ledger (Phase 8.4 Remediated):**
   Atomically upserts `public.loyalty_accounts` (`current_xp`, `lifetime_xp`) and writes to `public.loyalty_transactions` (`action_type = 'booking_spend'`), fully protected against duplicate awards via Step 2 idempotency return guard and ledger idempotency check.

---

## 6. Station Allocation Concurrency Fix (Proposed Migration 06)

### 6.1 Context & Architecture
Migration 04 is currently live on the Mumbai Supabase database. During the Phase 8.1 concurrency review, a potential race condition was identified during physical station assignment in `redeem_digital_ticket`. To preserve production database integrity, Migration 04 was **NOT** modified on the live database. Instead, Proposed Migration 06 (`supabase/migrations/20261007000006_station_allocation_concurrency.sql`) was created locally.

### 6.2 Concurrency Safeguards
1. **Exclusive Row Lock on Gaming Station:**
   ```sql
   SELECT * INTO v_station 
   FROM public.stations 
   WHERE id = p_station_id AND is_active = true
   FOR UPDATE;
   ```
2. **Active Check-in Occupation Guard:**
   ```sql
   IF EXISTS (
       SELECT 1 FROM public.check_ins
       WHERE station_id = p_station_id AND status = 'active'
   ) THEN
       RETURN jsonb_build_object(
           'success', false,
           'error_code', 'STATION_OCCUPIED',
           'message', 'Target gaming station is currently occupied by another active player session.'
       );
   END IF;
   ```
3. **GiST Exclusion Violation Handling:**
   Catches `exclusion_violation` on schedule overlap and returns `STATION_SLOT_CONFLICT`.
4. **Deployment Status:**
   **PROPOSED MIGRATION — UNAPPLIED TO LIVE DATABASE.**
   Report: *"Additional migration required for station allocation concurrency."*

---

## 7. Future Architecture: Refunds, ESPL Credit & Counter Payments

### 7.1 Refunds and ESPL Credit
- The data model and Edge Function boundaries are designed to support future full refunds, partial refunds, credit ledger allocations, and cancellation grace windows.
- In accordance with Phase 8.2 rules, no premature partial wallet tables or ad-hoc refund percentages have been created. This requires a dedicated business policy definition by ESPL management.

### 7.2 Counter Payments
- Floor walk-ins or customers choosing counter cash/UPI payments will use a dedicated staff-authenticated flow:
  1. Staff records payment proof in `payments` (`method = 'cash' | 'upi'`).
  2. Booking transitions from `pending` -> `confirmed`.
  3. Digital pass / paper receipt token issued.
  4. Station allocated via `redeem_digital_ticket`.
- Online unpaid bookings are never treated as paid without payment record.

---

## 8. Owner Dashboard Metrics and Station Inventory (Production Apply Pending)

Migration [`20261015000015_business_analytics_reporting.sql`](../supabase/migrations/20261015000015_business_analytics_reporting.sql) defines both reporting RPCs:

```sql
public.get_owner_dashboard_metrics(p_business_date DATE DEFAULT NULL) RETURNS JSONB
public.get_business_analytics_report(p_start_date DATE, p_end_date DATE) RETURNS JSONB
```

The functions use fixed `pg_catalog` search paths, reject anonymous callers, and enforce profile roles: owner dashboard metrics require `admin`/`owner`; analytics requires `manager`/`admin`/`owner`. The trusted backend `service_role` is separately granted execution. Revenue comes from successful paid `payments`, net of any `refund_amount`; cancelled, pending, failed, and fully refunded payment rows are not counted. Date windows use half-open `Asia/Kolkata` boundaries. Revenue categories are derived from linked payment, booking, and order records rather than gross booking/order totals, so unpaid and partially paid order/booking totals are not treated as settled revenue. Where a booking payment contains multiple revenue components, the paid amount is apportioned by the booking's stored gaming/food amounts; no exact refund-to-component data exists in the schema. Unlinked payments remain in total revenue but are not assigned an invented category. The migration also extends the payments provider constraint for the `counter_upi`/`counter` values used by Migration 13.

Migration [`20261020000020_owner_dashboard_station_metrics.sql`](../supabase/migrations/20261020000020_owner_dashboard_station_metrics.sql) replaces the dashboard RPC with the same PostgREST signature and response shape. It measures occupied stations from active check-ins joined to checked-in bookings, preserves station status distinctions, applies the same payment/refund accounting, and hardens `get_active_station_sessions()` so customers cannot read live session guest details. Its indexes are additive and non-destructive; standard `CREATE INDEX` may temporarily block writes while each new index is built. The existing orders-by-created-at index from Migration 10 is reused.

Migration 15's provider constraint update does not rewrite payment rows, but it takes a table lock and validates existing provider values. Review the live constraint and payment values first; the validation will stop the migration if rows use providers outside the approved list. Schedule both migrations for a low-traffic window because of the constraint validation and index builds.

The schema assumptions checked against Migrations 1–14 include `payments.refund_amount` (Migration 4), payment links and `payments.created_at` (Migration 1), `orders.payment_status` and `order_items.total_price` (Migration 1), `bookings.food_amount` and `bookings.category_id` (Migrations 1 and 4), and active `check_ins` fields/statuses (Migrations 4 and 12). Confirm the deployed schema and migration history before applying; local source cannot establish which migrations have actually run in production.

**Production status:** These migrations are local deliverables only and have not been applied or tested against production. For a database that has applied only through Migration 14, review and apply Migration 15, then Migration 20, in filename order using the project's approved migration process. Migration 15 is independently role-restricted; Migration 20 then replaces its dashboard implementation. Do not reset the database. If Migration 15 is already recorded as applied in the target project's migration history, do not edit or rerun that historical migration; prepare a new forward corrective migration containing the reviewed changes instead. After applying, test the RPCs as allowed and disallowed roles, verify Asia/Kolkata date boundaries and refund scenarios, and confirm inventory stays empty until ESPL registers real physical stations.

**Rollback considerations:** Prefer a forward corrective migration rather than dropping the RPCs or reverting to the older dashboard definition. Migration 15's provider constraint allows `counter_upi` and `counter`; reverting it to the initial constraint can reject valid payment rows and must not be done while those values exist. Review any index removal separately because index builds and drops affect table availability even though the migration does not rewrite business rows.
