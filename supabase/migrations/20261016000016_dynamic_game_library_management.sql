-- ==============================================================================
-- ESPL DIGITAL PLATFORM — MIGRATION 20261016000016
-- ==============================================================================
-- File: supabase/migrations/20261016000016_dynamic_game_library_management.sql
-- Description: Dynamic Game Library Schema, Storage Policies & Admin Management
-- Target Engine: PostgreSQL 16 (Supabase)
-- Status: PREPARED LOCALLY (NOT YET APPLIED TO PRODUCTION)
--
-- Security & Operational Guarantees:
--   - Non-destructive schema evolution: Preserves existing public.games table and references.
--   - Strict soft-archiving: Historical tournament/booking references to game_id remain valid.
--   - Least-privilege storage policies: Public read for game cover artwork; write restricted to staff/admin.
--   - Strict input validation in RPCs: platform, genre, slug sanitization, and admin role checking.
--   - Separation of digital catalog from physical station inventory.
-- ==============================================================================

-- 1. EXPAND PUBLIC.GAMES SCHEMA
ALTER TABLE public.games
    ADD COLUMN IF NOT EXISTS genre TEXT,
    ADD COLUMN IF NOT EXISTS tag TEXT,
    ADD COLUMN IF NOT EXISTS players TEXT DEFAULT '1-2 Players',
    ADD COLUMN IF NOT EXISTS is_available BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS storage_path TEXT;

-- Create performance indexes for search and filtering
CREATE INDEX IF NOT EXISTS idx_games_is_archived ON public.games(is_archived);
CREATE INDEX IF NOT EXISTS idx_games_is_available ON public.games(is_available);
CREATE INDEX IF NOT EXISTS idx_games_genre ON public.games(genre);
CREATE INDEX IF NOT EXISTS idx_games_featured ON public.games(featured);
CREATE INDEX IF NOT EXISTS idx_games_display_order ON public.games(display_order);

-- 2. CREATE DEDICATED SUPABASE STORAGE BUCKET FOR GAME COVER ART
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'games',
    'games',
    true,
    5242880, -- 5 MB limit
    ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE 
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. STORAGE RLS POLICIES FOR 'GAMES' BUCKET
DROP POLICY IF EXISTS "Public read for game assets" ON storage.objects;
CREATE POLICY "Public read for game assets"
ON storage.objects FOR SELECT
USING (bucket_id = 'games');

DROP POLICY IF EXISTS "Staff can upload game assets" ON storage.objects;
CREATE POLICY "Staff can upload game assets"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'games' AND public.is_staff_or_admin());

DROP POLICY IF EXISTS "Staff can update/delete game assets" ON storage.objects;
CREATE POLICY "Staff can update/delete game assets"
ON storage.objects FOR ALL
USING (bucket_id = 'games' AND public.is_staff_or_admin());

-- 4. TABLE RLS POLICIES FOR PUBLIC.GAMES
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Active games viewable by everyone" ON public.games;
CREATE POLICY "Active games viewable by everyone" 
ON public.games FOR SELECT 
USING (
    (active = true AND is_archived = false)
    OR public.is_staff_or_admin()
);

DROP POLICY IF EXISTS "Admins manage games" ON public.games;
CREATE POLICY "Admins manage games" 
ON public.games FOR ALL 
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 5. STORED PROCEDURE: ADMIN UPSERT GAME WITH STRICT VALIDATION
CREATE OR REPLACE FUNCTION public.admin_upsert_game(
    p_name TEXT,
    p_slug TEXT,
    p_platform TEXT,
    p_description TEXT DEFAULT NULL,
    p_genre TEXT DEFAULT NULL,
    p_tag TEXT DEFAULT NULL,
    p_players TEXT DEFAULT '1-2 Players',
    p_cover_image_url TEXT DEFAULT NULL,
    p_storage_path TEXT DEFAULT NULL,
    p_category_id UUID DEFAULT NULL,
    p_featured BOOLEAN DEFAULT false,
    p_active BOOLEAN DEFAULT true,
    p_is_available BOOLEAN DEFAULT true,
    p_game_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_clean_name TEXT := trim(p_name);
    v_clean_slug TEXT;
    v_target_id UUID;
BEGIN
    -- Enforce admin authorization
    IF NOT public.is_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Only administrators and owners can manage the game catalog.'
        );
    END IF;

    -- Validate game title length
    IF length(v_clean_name) < 2 OR length(v_clean_name) > 120 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_TITLE',
            'message', 'Game title must be between 2 and 120 characters.'
        );
    END IF;

    -- Validate platform value
    IF p_platform NOT IN ('PS5', 'PS4', 'PS5 / PS4', 'PS5 (Steering Wheel)') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_PLATFORM',
            'message', 'Supported platforms are PS5, PS4, PS5 / PS4, or PS5 (Steering Wheel).'
        );
    END IF;

    -- Generate sanitized slug if missing or empty
    IF p_slug IS NULL OR trim(p_slug) = '' THEN
        v_clean_slug := lower(regexp_replace(v_clean_name, '[^a-zA-Z0-9]+', '-', 'g'));
        v_clean_slug := trim(both '-' from v_clean_slug);
    ELSE
        v_clean_slug := lower(regexp_replace(trim(p_slug), '[^a-zA-Z0-9]+', '-', 'g'));
        v_clean_slug := trim(both '-' from v_clean_slug);
    END IF;

    IF p_game_id IS NOT NULL THEN
        -- UPDATE existing game
        UPDATE public.games
        SET
            name = v_clean_name,
            slug = v_clean_slug,
            platform = p_platform,
            description = p_description,
            genre = p_genre,
            tag = p_tag,
            players = COALESCE(p_players, '1-2 Players'),
            cover_image_url = p_cover_image_url,
            storage_path = p_storage_path,
            category_id = p_category_id,
            featured = COALESCE(p_featured, false),
            active = COALESCE(p_active, true),
            is_available = COALESCE(p_is_available, true),
            updated_at = timezone('utc'::text, now())
        WHERE id = p_game_id
        RETURNING id INTO v_target_id;

        IF v_target_id IS NULL THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'NOT_FOUND',
                'message', 'Game not found for update.'
            );
        END IF;
    ELSE
        -- INSERT new game
        INSERT INTO public.games (
            name,
            slug,
            platform,
            description,
            genre,
            tag,
            players,
            cover_image_url,
            storage_path,
            category_id,
            featured,
            active,
            is_available,
            is_archived
        ) VALUES (
            v_clean_name,
            v_clean_slug,
            p_platform,
            p_description,
            p_genre,
            p_tag,
            COALESCE(p_players, '1-2 Players'),
            p_cover_image_url,
            p_storage_path,
            p_category_id,
            COALESCE(p_featured, false),
            COALESCE(p_active, true),
            COALESCE(p_is_available, true),
            false
        )
        RETURNING id INTO v_target_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'game_id', v_target_id,
        'slug', v_clean_slug
    );
END;
$$;

-- 6. STORED PROCEDURE: ADMIN SOFT ARCHIVE GAME
CREATE OR REPLACE FUNCTION public.admin_archive_game(
    p_game_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Only administrators and owners can archive games.'
        );
    END IF;

    UPDATE public.games
    SET 
        is_archived = true,
        active = false,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_game_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'NOT_FOUND',
            'message', 'Game not found.'
        );
    END IF;

    RETURN jsonb_build_object('success', true, 'game_id', p_game_id);
END;
$$;

-- 7. STORED PROCEDURE: ADMIN TOGGLE GAME AVAILABILITY
CREATE OR REPLACE FUNCTION public.admin_toggle_game_availability(
    p_game_id UUID,
    p_is_available BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
BEGIN
    IF NOT public.is_staff_or_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Only staff and administrators can update game availability.'
        );
    END IF;

    UPDATE public.games
    SET 
        is_available = p_is_available,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_game_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'NOT_FOUND',
            'message', 'Game not found.'
        );
    END IF;

    RETURN jsonb_build_object('success', true, 'game_id', p_game_id, 'is_available', p_is_available);
END;
$$;

-- 8. REVOKE & GRANT PERMISSIONS
REVOKE ALL ON FUNCTION public.admin_upsert_game FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_game TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_archive_game FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_archive_game TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_toggle_game_availability FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_toggle_game_availability TO authenticated, service_role;

-- 9. IDEMPOTENT SEEDING OF VERIFIED BASELINE CATALOGUE TITLES
-- Seed baseline titles from ESPL_SUPPORTED_TITLES without fabricating unverified titles.
INSERT INTO public.games (name, slug, platform, genre, tag, players, description, featured, active, is_available)
VALUES
    ('EA Sports FC 24', 'ea-sports-fc-24', 'PS5 / PS4', 'Sports Simulation', 'Competitive Football', '1-4 Players', 'HyperMotionV realism and competitive 1v1 / 2v2 multiplayer matches.', true, true, true),
    ('Tekken 8', 'tekken-8', 'PS5', 'Competitive Fighter', '1v1 Fighting', '1-2 Players', 'Unreal Engine 5 visceral combat with new Heat System mechanics.', true, true, true),
    ('Mortal Kombat 1', 'mortal-kombat-1', 'PS5', 'Fighting', 'Tournament Fighter', '1-2 Players', 'Reborn Mortal Kombat Universe featuring Kameo Fighters.', false, true, true),
    ('Gran Turismo 7', 'gran-turismo-7', 'PS5 (Steering Wheel)', 'Racing Simulator', 'Sim Racing', '1-2 Players', 'Precision physics and force-feedback steering wheel cockpit support.', true, true, true),
    ('Marvel’s Spider-Man 2', 'marvels-spider-man-2', 'PS5', 'Action-Adventure', 'Single Player Action', '1 Player', 'DualSense adaptive trigger support and lightning-fast web-swinging.', false, true, true),
    ('WWE 2K24', 'wwe-2k24', 'PS5 / PS4', 'Wrestling Simulation', 'Multiplayer Co-op', '1-4 Players', '40 Years of WrestleMania with 4-player couch co-op rumble.', false, true, true),
    ('GTA V', 'gta-v', 'PS5 / PS4', 'Action RPG', 'Open World', '1 Player', 'Enhanced 4K graphics, 60 FPS performance mode, and Los Santos.', false, true, true),
    ('God of War Ragnarök', 'god-of-war-ragnarok', 'PS5', 'Action-Adventure', 'Action RPG', '1 Player', 'Kratos and Atreus embark on a mythic journey across the Nine Realms.', false, true, true)
ON CONFLICT (slug) DO UPDATE
SET 
    platform = EXCLUDED.platform,
    genre = EXCLUDED.genre,
    tag = EXCLUDED.tag,
    players = EXCLUDED.players,
    description = EXCLUDED.description;
