-- ==============================================================================
-- ESPL DIGITAL PLATFORM — PRODUCTION SEED DATA MIGRATION
-- Migration: 20261007000002_seed_data.sql
-- Description: Authoritative Client-Verified Business Data & Menu Seed
-- Engine: PostgreSQL 16 (Supabase)
-- ==============================================================================

-- 1. SEED BUSINESS SETTINGS
INSERT INTO public.business_settings (key, value, description)
VALUES 
(
    'venue_identity',
    jsonb_build_object(
        'name', 'ESPL — Esports | Pool Lounge | Snack Bar',
        'tagline', 'Esports • Pool Lounge • Snack Bar',
        'address_line_1', '2nd Floor, Shivam Complex, Dhobi Mor',
        'address_line_2', 'B.Ed. Road, near Vidya Bharati Chinmaya Vidyalaya',
        'area', 'Sadhudera, Birsanagar',
        'city', 'Jamshedpur',
        'state', 'Jharkhand',
        'pincode', '831004',
        'google_maps_query', 'Shivam Complex, Dhobi Mor, Birsanagar, Jamshedpur, Jharkhand 831004',
        'instagram', '@esplounge.jsr'
    ),
    'Physical lounge address and identity'
),
(
    'operating_schedule',
    jsonb_build_object(
        'status', '[TO BE CONFIRMED BY CLIENT]',
        'timezone', 'Asia/Kolkata',
        'is_confirmed', false,
        'note', 'Official opening and closing schedule to be confirmed with ESPL lounge management'
    ),
    'Operational hours and schedule'
),
(
    'financial_defaults',
    jsonb_build_object(
        'currency_code', 'INR',
        'currency_symbol', '₹',
        'tax_rate_percent', 0,
        'xp_rate_rupees_per_xp', 10
    ),
    'Financial defaults and XP generation rates'
)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- 2. SEED STATION CATEGORIES
INSERT INTO public.station_categories (id, slug, name, description, display_order)
VALUES 
    ('11111111-1111-1111-1111-111111111111', 'ps5', 'PlayStation 5', 'Next-Gen Ultra 4K HDR Gaming Stations', 1),
    ('22222222-2222-2222-2222-222222222222', 'ps4', 'PlayStation 4', 'Classic Competitive Multiplayer & Couch Co-op', 2),
    ('33333333-3333-3333-3333-333333333333', 'pool', 'Tournament Pool', 'Precision Regulation Slate 8-Ball & 9-Ball Tables', 3)
ON CONFLICT (slug) DO UPDATE 
SET name = EXCLUDED.name, description = EXCLUDED.description;

-- 3. SEED PRICING TIERS (CLIENT-PROVIDED SPECIFICATION)
INSERT INTO public.pricing_tiers (category_id, duration_minutes, base_price, is_peak_rate)
VALUES 
    -- PS5: 30 min = ₹70 | 1 hr = ₹120
    ('11111111-1111-1111-1111-111111111111', 30, 70.00, false),
    ('11111111-1111-1111-1111-111111111111', 60, 120.00, false),

    -- PS4: 30 min = ₹60 | 1 hr = ₹100
    ('22222222-2222-2222-2222-222222222222', 30, 60.00, false),
    ('22222222-2222-2222-2222-222222222222', 60, 100.00, false),

    -- Pool: 30 min = ₹100 | 1 hr = ₹180
    ('33333333-3333-3333-3333-333333333333', 30, 100.00, false),
    ('33333333-3333-3333-3333-333333333333', 60, 180.00, false)
ON CONFLICT ON CONSTRAINT uq_category_duration_peak DO UPDATE 
SET base_price = EXCLUDED.base_price;

-- 4. SEED STATION ADD-ONS (CLIENT-PROVIDED PERIPHERALS)
INSERT INTO public.station_addons (name, description, price, max_stock)
VALUES 
    ('Extra Controller', 'Additional DualSense or DualShock 4 wireless controller for multiplayer', 30.00, 8),
    ('Steering Wheel Rig', 'Force-feedback racing wheel and pedal cockpit for Gran Turismo & sim racing', 50.00, 2)
ON CONFLICT DO NOTHING;

-- 5. STATION FLEET INVENTORY NOTE
-- Note: Individual station records (number of PS5s, PS4s, Pool tables) are to be
-- registered through lounge management admin portal once hardware inventory is confirmed.

-- 6. SEED MENU CATEGORIES
INSERT INTO public.menu_categories (id, slug, name, display_order)
VALUES 
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'mains', 'Main Course', 1),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'sides', 'Sides', 2),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'desserts', 'Dessert', 3)
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name;

-- 7. SEED FOOD & SNACK ITEMS (12 CLIENT-PROVIDED MENU ITEMS)
INSERT INTO public.menu_items (category_id, name, description, price, is_veg, is_spicy, badge, serving_note)
VALUES 
    -- MAINS
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Respawn Burger & Fries', 'Crispy seasoned patty in toasted sesame bun with melted cheese, house sauce, and golden fries', 140.00, true, false, 'FAN FAVORITE', 'Burger + Fries Combo'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'OP Burger & Fries', 'Loaded supreme burger with caramelized onions, extra cheddar, and salted crinkle fries', 160.00, false, false, 'CHEF SPECIAL', 'Burger + Fries Combo'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Level-Up Momo (Paneer)', 'Steamed artisanal cottage cheese dumplings served with fiery roasted red chili garlic dip', 85.00, true, true, NULL, '6 pcs steamed'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'MVP Momo (Chicken)', 'Juicy minced chicken dumplings seasoned with Himalayan aromatics and spicy dipping chutney', 99.00, false, true, 'HOT SELLER', '6 pcs steamed'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'XP Roll (Veg)', 'Handmade paratha wrap stuffed with spiced paneer, peppers, mint mayo, and tangy herbs', 100.00, true, false, NULL, '1 jumbo wrap'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Power-Up Roll (Chicken)', 'Smoked chicken tikka morsels wrapped in butter-griddled paratha with pickled onions', 120.00, false, false, NULL, '1 jumbo wrap'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Skewer Strike (Chicken)', 'Flame-seared marinated chicken breast skewers with house barbecue glaze and herb dip', 130.00, false, false, 'HIGH PROTEIN', '4 skewers'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Custom Loadout (Paneer)', 'Custom snack plate with spiced grilled paneer chunks, specialty dips, and crunchy toppings', 80.00, true, false, NULL, 'Custom base'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Custom Loadout (Chicken)', 'Custom snack plate with seasoned chicken bites, savory garlic glaze, and crispy accompaniments', 100.00, false, false, NULL, 'Custom base'),

    -- SIDES
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Noob Fries', 'Classic skin-on golden potato fries tossed in sea salt, served piping hot with emulsion dip', 50.00, true, false, NULL, 'Regular basket'),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Rage Quit Fries', 'Crispy fries coated in spicy peri-peri dust and served with smoky chipotle dip', 60.00, true, true, 'SPICY HIT', 'Loaded basket'),

    -- DESSERTS
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Game Over Brownie', 'Dense Belgian chocolate fudge brownie served warm with molten chocolate swirl', 70.00, true, false, 'SWEET FINISH', '1 warm slice'),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Final Boss', 'Warm brownie chunk crumble, chocolate ganache, crunchy choco-chips, and velvet sauce', 85.00, true, false, 'SIGNATURE DESSERT', 'Sundae bowl')
ON CONFLICT DO NOTHING;
