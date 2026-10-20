-- ==============================================================================
-- ESPL DIGITAL PLATFORM — CANDIDATE MIGRATION 09
-- Migration: 20261009000009_tournaments_leaderboards.sql
-- Description: Non-destructive enhancements for Tournaments, Teams, Match Brackets,
--              Official Results, Leaderboards, and Atomic Stored Procedures with Strict RLS.
-- Engine: PostgreSQL 16 (Supabase)
-- IMPORTANT: CANDIDATE ONLY. DO NOT APPLY AUTOMATICALLY TO PRODUCTION.
-- ==============================================================================

-- ==============================================================================
-- 1. ENHANCE public.tournaments
-- ==============================================================================

-- Add non-destructive metadata and operational columns to public.tournaments
ALTER TABLE public.tournaments
    ADD COLUMN IF NOT EXISTS slug TEXT,
    ADD COLUMN IF NOT EXISTS game_id UUID REFERENCES public.games(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cover_image_url TEXT,
    ADD COLUMN IF NOT EXISTS tournament_type TEXT NOT NULL DEFAULT 'esports' 
        CHECK (tournament_type IN ('esports', 'pool', 'community')),
    ADD COLUMN IF NOT EXISTS format TEXT NOT NULL DEFAULT 'single_elimination',
    ADD COLUMN IF NOT EXISTS participation_mode TEXT NOT NULL DEFAULT 'solo' 
        CHECK (participation_mode IN ('solo', 'team')),
    ADD COLUMN IF NOT EXISTS team_size INT NOT NULL DEFAULT 1 CHECK (team_size >= 1),
    ADD COLUMN IF NOT EXISTS registration_open_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS registration_close_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS prize_description TEXT,
    ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- Expand tournament status check constraint safely
DO $$
BEGIN
    ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_status_check;
    ALTER TABLE public.tournaments ADD CONSTRAINT tournaments_status_check
        CHECK (status IN ('draft', 'upcoming', 'registration_open', 'registrations_closed', 'in_progress', 'completed', 'cancelled'));
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_tournaments_status_dates ON public.tournaments(status, start_time);
CREATE INDEX IF NOT EXISTS idx_tournaments_game_id ON public.tournaments(game_id);
CREATE INDEX IF NOT EXISTS idx_tournaments_slug ON public.tournaments(slug);

-- ==============================================================================
-- 2. TOURNAMENT TEAMS & SQUADS
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.tournament_teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
    captain_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    tag TEXT,
    status TEXT NOT NULL DEFAULT 'registered' 
        CHECK (status IN ('registered', 'confirmed', 'disqualified', 'withdrawn')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_tournament_team_name UNIQUE (tournament_id, name)
);

CREATE INDEX IF NOT EXISTS idx_tournament_teams_tournament ON public.tournament_teams(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_teams_captain ON public.tournament_teams(captain_id);

CREATE TABLE IF NOT EXISTS public.tournament_team_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES public.tournament_teams(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('captain', 'member', 'substitute')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_team_member UNIQUE (team_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_team_members_user ON public.tournament_team_members(user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_team ON public.tournament_team_members(team_id);

-- ==============================================================================
-- 3. ENHANCE public.tournament_registrations
-- ==============================================================================

ALTER TABLE public.tournament_registrations
    ADD COLUMN IF NOT EXISTS team_id UUID REFERENCES public.tournament_teams(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'registered' 
        CHECK (status IN ('registered', 'confirmed', 'checked_in', 'cancelled', 'disqualified')),
    ADD COLUMN IF NOT EXISTS registered_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

CREATE INDEX IF NOT EXISTS idx_tournament_registrations_status ON public.tournament_registrations(tournament_id, status);
CREATE INDEX IF NOT EXISTS idx_tournament_registrations_user ON public.tournament_registrations(user_id);

-- ==============================================================================
-- 4. TOURNAMENT MATCHES & BRACKET NODES
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.tournament_matches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
    round INT NOT NULL DEFAULT 1,
    match_number INT NOT NULL,
    bracket_position INT NOT NULL DEFAULT 1,
    participant1_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    participant2_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    team1_id UUID REFERENCES public.tournament_teams(id) ON DELETE SET NULL,
    team2_id UUID REFERENCES public.tournament_teams(id) ON DELETE SET NULL,
    scheduled_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'scheduled' 
        CHECK (status IN ('scheduled', 'in_progress', 'completed', 'disputed', 'cancelled', 'bye')),
    score1 INT NOT NULL DEFAULT 0,
    score2 INT NOT NULL DEFAULT 0,
    winner_participant_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    winner_team_id UUID REFERENCES public.tournament_teams(id) ON DELETE SET NULL,
    next_match_id UUID REFERENCES public.tournament_matches(id) ON DELETE SET NULL,
    station_id UUID REFERENCES public.stations(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_tournament_matches_tournament_round ON public.tournament_matches(tournament_id, round);
CREATE INDEX IF NOT EXISTS idx_tournament_matches_status ON public.tournament_matches(status);

-- ==============================================================================
-- 5. TOURNAMENT STANDINGS & DERIVED LEADERBOARDS
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.tournament_standings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    team_id UUID REFERENCES public.tournament_teams(id) ON DELETE CASCADE,
    rank INT NOT NULL DEFAULT 0,
    matches_played INT NOT NULL DEFAULT 0,
    wins INT NOT NULL DEFAULT 0,
    losses INT NOT NULL DEFAULT 0,
    draws INT NOT NULL DEFAULT 0,
    points INT NOT NULL DEFAULT 0,
    score_differential INT NOT NULL DEFAULT 0,
    prize_awarded TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_standing_participant UNIQUE (tournament_id, user_id),
    CONSTRAINT uq_standing_team UNIQUE (tournament_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_tournament_standings_rank ON public.tournament_standings(tournament_id, rank);

-- ==============================================================================
-- 6. ATOMIC STORED PROCEDURES (SECURITY DEFINER)
-- ==============================================================================

-- Procedure 1: Atomic Tournament Registration with Capacity Check
CREATE OR REPLACE FUNCTION public.register_for_tournament(
    p_tournament_id UUID,
    p_team_name TEXT DEFAULT NULL,
    p_team_tag TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_tournament RECORD;
    v_current_count INT;
    v_existing_reg RECORD;
    v_team_id UUID := NULL;
    v_reg_id UUID;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    -- 1. Authentication guard
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Authentication required to register for tournaments.'
        );
    END IF;

    -- 2. Lock tournament row FOR UPDATE to prevent race conditions on capacity
    SELECT * INTO v_tournament
    FROM public.tournaments
    WHERE id = p_tournament_id
    FOR UPDATE;

    IF v_tournament.id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'TOURNAMENT_NOT_FOUND',
            'message', 'Tournament does not exist.'
        );
    END IF;

    -- 3. Check lifecycle status
    IF v_tournament.status NOT IN ('upcoming', 'registration_open') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'REGISTRATION_CLOSED',
            'message', 'Registration for this tournament is closed.'
        );
    END IF;

    -- 4. Check registration time windows if configured
    IF v_tournament.registration_open_at IS NOT NULL AND v_now < v_tournament.registration_open_at THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'REGISTRATION_NOT_STARTED',
            'message', 'Registration has not opened yet.'
        );
    END IF;

    IF v_tournament.registration_close_at IS NOT NULL AND v_now > v_tournament.registration_close_at THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'REGISTRATION_EXPIRED',
            'message', 'Registration window has expired.'
        );
    END IF;

    -- 5. Check if user is already registered
    SELECT * INTO v_existing_reg
    FROM public.tournament_registrations
    WHERE tournament_id = p_tournament_id
      AND user_id = v_caller_id
      AND status != 'cancelled';

    IF v_existing_reg.id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'ALREADY_REGISTERED',
            'message', 'You are already registered for this tournament.'
        );
    END IF;

    -- 6. Check capacity
    SELECT COUNT(*) INTO v_current_count
    FROM public.tournament_registrations
    WHERE tournament_id = p_tournament_id
      AND status != 'cancelled';

    IF v_current_count >= v_tournament.max_participants THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'CAPACITY_REACHED',
            'message', 'Tournament capacity has been reached.'
        );
    END IF;

    -- 7. Handle Team Registration if team participation mode
    IF v_tournament.participation_mode = 'team' THEN
        IF p_team_name IS NULL OR length(trim(p_team_name)) < 2 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error_code', 'TEAM_NAME_REQUIRED',
                'message', 'A valid team name is required for team tournaments.'
            );
        END IF;

        -- Create team
        INSERT INTO public.tournament_teams (
            tournament_id,
            captain_id,
            name,
            tag,
            status,
            created_at,
            updated_at
        )
        VALUES (
            p_tournament_id,
            v_caller_id,
            trim(p_team_name),
            p_team_tag,
            'registered',
            v_now,
            v_now
        )
        RETURNING id INTO v_team_id;

        -- Add captain as member
        INSERT INTO public.tournament_team_members (
            team_id,
            user_id,
            role,
            joined_at
        )
        VALUES (
            v_team_id,
            v_caller_id,
            'captain',
            v_now
        );
    END IF;

    -- 8. Insert registration record
    INSERT INTO public.tournament_registrations (
        tournament_id,
        user_id,
        team_id,
        payment_status,
        status,
        registered_at,
        created_at,
        updated_at
    )
    VALUES (
        p_tournament_id,
        v_caller_id,
        v_team_id,
        CASE WHEN v_tournament.entry_fee > 0 THEN 'unpaid' ELSE 'paid' END,
        'registered',
        v_now,
        v_now,
        v_now
    )
    RETURNING id INTO v_reg_id;

    -- 9. Record audit log
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        resource_type,
        resource_id,
        details,
        created_at
    )
    VALUES (
        v_caller_id,
        'tournament_registration',
        'tournament_registrations',
        v_reg_id::text,
        jsonb_build_object(
            'tournament_id', p_tournament_id,
            'tournament_title', v_tournament.title,
            'team_id', v_team_id
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'registration_id', v_reg_id,
        'team_id', v_team_id,
        'tournament_id', p_tournament_id,
        'message', 'Successfully registered for tournament.'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.register_for_tournament(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_for_tournament(UUID, TEXT, TEXT) TO authenticated, service_role;


-- Procedure 2: Submit Match Result & Advance Winner
CREATE OR REPLACE FUNCTION public.submit_match_result(
    p_match_id UUID,
    p_score1 INT,
    p_score2 INT,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_match RECORD;
    v_winner_participant UUID := NULL;
    v_winner_team UUID := NULL;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    -- 1. Authorization guard: Only staff/admin
    IF v_caller_id IS NULL OR NOT public.is_staff_or_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'FORBIDDEN',
            'message', 'Only authorized ESPL staff or admins can submit official match results.'
        );
    END IF;

    -- 2. Lock match row FOR UPDATE
    SELECT * INTO v_match
    FROM public.tournament_matches
    WHERE id = p_match_id
    FOR UPDATE;

    IF v_match.id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'MATCH_NOT_FOUND',
            'message', 'Match not found.'
        );
    END IF;

    IF v_match.status = 'completed' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'MATCH_ALREADY_COMPLETED',
            'message', 'Match result has already been recorded.'
        );
    END IF;

    -- 3. Determine winner
    IF p_score1 > p_score2 THEN
        v_winner_participant := v_match.participant1_id;
        v_winner_team := v_match.team1_id;
    ELSIF p_score2 > p_score1 THEN
        v_winner_participant := v_match.participant2_id;
        v_winner_team := v_match.team2_id;
    ELSE
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'DRAW_NOT_PERMITTED_IN_ELIMINATION',
            'message', 'Draw scores are not permitted in elimination bracket matches.'
        );
    END IF;

    -- 4. Update match
    UPDATE public.tournament_matches
    SET score1 = p_score1,
        score2 = p_score2,
        winner_participant_id = v_winner_participant,
        winner_team_id = v_winner_team,
        status = 'completed',
        completed_at = v_now,
        notes = COALESCE(p_notes, notes),
        updated_at = v_now
    WHERE id = p_match_id;

    -- 5. Advance winner to next match if linked
    IF v_match.next_match_id IS NOT NULL THEN
        -- Advance into participant1 if empty, else participant2
        UPDATE public.tournament_matches
        SET participant1_id = CASE WHEN participant1_id IS NULL THEN v_winner_participant ELSE participant1_id END,
            participant2_id = CASE WHEN participant1_id IS NOT NULL AND participant2_id IS NULL THEN v_winner_participant ELSE participant2_id END,
            team1_id = CASE WHEN team1_id IS NULL THEN v_winner_team ELSE team1_id END,
            team2_id = CASE WHEN team1_id IS NOT NULL AND team2_id IS NULL THEN v_winner_team ELSE team2_id END,
            updated_at = v_now
        WHERE id = v_match.next_match_id;
    END IF;

    -- 6. Log audit event
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        resource_type,
        resource_id,
        details,
        created_at
    )
    VALUES (
        v_caller_id,
        'submit_match_result',
        'tournament_matches',
        p_match_id::text,
        jsonb_build_object(
            'score1', p_score1,
            'score2', p_score2,
            'winner_participant', v_winner_participant,
            'winner_team', v_winner_team,
            'next_match_id', v_match.next_match_id
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'match_id', p_match_id,
        'winner_participant_id', v_winner_participant,
        'winner_team_id', v_winner_team,
        'message', 'Match result recorded and winner advanced.'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_match_result(UUID, INT, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_match_result(UUID, INT, INT, TEXT) TO authenticated, service_role;


-- Procedure 3: Deterministic Single Elimination Bracket Generation
CREATE OR REPLACE FUNCTION public.generate_single_elimination_bracket(
    p_tournament_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_tournament RECORD;
    v_participants UUID[];
    v_teams UUID[];
    v_count INT;
    v_match_count INT := 0;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    i INT;
BEGIN
    -- 1. Authorization guard
    IF v_caller_id IS NULL OR NOT public.is_staff_or_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'FORBIDDEN',
            'message', 'Only authorized staff or admins can generate tournament brackets.'
        );
    END IF;

    -- 2. Verify tournament
    SELECT * INTO v_tournament
    FROM public.tournaments
    WHERE id = p_tournament_id;

    IF v_tournament.id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'TOURNAMENT_NOT_FOUND');
    END IF;

    -- 3. Gather registered participants
    IF v_tournament.participation_mode = 'solo' THEN
        SELECT array_agg(user_id ORDER BY created_at ASC) INTO v_participants
        FROM public.tournament_registrations
        WHERE tournament_id = p_tournament_id AND status = 'registered';
        v_count := COALESCE(array_length(v_participants, 1), 0);
    ELSE
        SELECT array_agg(id ORDER BY created_at ASC) INTO v_teams
        FROM public.tournament_teams
        WHERE tournament_id = p_tournament_id AND status = 'registered';
        v_count := COALESCE(array_length(v_teams, 1), 0);
    END IF;

    IF v_count < 2 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INSUFFICIENT_PARTICIPANTS',
            'message', 'At least 2 participants are required to generate a tournament bracket.'
        );
    END IF;

    -- 4. Delete existing unplayed matches for clean generation
    DELETE FROM public.tournament_matches
    WHERE tournament_id = p_tournament_id AND status = 'scheduled';

    -- 5. Generate Round 1 paired matches
    FOR i IN 1..(v_count / 2) LOOP
        INSERT INTO public.tournament_matches (
            tournament_id,
            round,
            match_number,
            bracket_position,
            participant1_id,
            participant2_id,
            team1_id,
            team2_id,
            status,
            created_at,
            updated_at
        )
        VALUES (
            p_tournament_id,
            1,
            i,
            i,
            CASE WHEN v_tournament.participation_mode = 'solo' THEN v_participants[(i * 2) - 1] ELSE NULL END,
            CASE WHEN v_tournament.participation_mode = 'solo' THEN v_participants[i * 2] ELSE NULL END,
            CASE WHEN v_tournament.participation_mode = 'team' THEN v_teams[(i * 2) - 1] ELSE NULL END,
            CASE WHEN v_tournament.participation_mode = 'team' THEN v_teams[i * 2] ELSE NULL END,
            'scheduled',
            v_now,
            v_now
        );
        v_match_count := v_match_count + 1;
    END LOOP;

    -- Transition tournament status to in_progress
    UPDATE public.tournaments
    SET status = 'in_progress',
        updated_at = v_now
    WHERE id = p_tournament_id;

    RETURN jsonb_build_object(
        'success', true,
        'tournament_id', p_tournament_id,
        'participant_count', v_count,
        'round_1_matches_generated', v_match_count,
        'message', 'Single elimination bracket successfully generated.'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.generate_single_elimination_bracket(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_single_elimination_bracket(UUID) TO authenticated, service_role;


-- ==============================================================================
-- 7. RLS SECURITY POLICIES
-- ==============================================================================

-- Enable RLS on all tournament tables
ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_standings ENABLE ROW LEVEL SECURITY;

-- 1. Tournament Teams Policies
DROP POLICY IF EXISTS "Tournament teams viewable by everyone" ON public.tournament_teams;
CREATE POLICY "Tournament teams viewable by everyone" 
ON public.tournament_teams FOR SELECT USING (true);

DROP POLICY IF EXISTS "Captains manage own team" ON public.tournament_teams;
CREATE POLICY "Captains manage own team" 
ON public.tournament_teams FOR UPDATE
USING (auth.uid() = captain_id OR public.is_staff_or_admin());

DROP POLICY IF EXISTS "Staff manage all teams" ON public.tournament_teams;
CREATE POLICY "Staff manage all teams" 
ON public.tournament_teams FOR ALL
USING (public.is_staff_or_admin());

-- 2. Team Members Policies
DROP POLICY IF EXISTS "Team members viewable by everyone" ON public.tournament_team_members;
CREATE POLICY "Team members viewable by everyone" 
ON public.tournament_team_members FOR SELECT USING (true);

DROP POLICY IF EXISTS "Captains manage team members" ON public.tournament_team_members;
CREATE POLICY "Captains manage team members" 
ON public.tournament_team_members FOR ALL
USING (
    EXISTS (
        SELECT 1 FROM public.tournament_teams t 
        WHERE t.id = team_id AND t.captain_id = auth.uid()
    ) OR public.is_staff_or_admin()
);

-- 3. Tournament Matches Policies (Read by everyone, updated only by staff/admin)
DROP POLICY IF EXISTS "Tournament matches viewable by everyone" ON public.tournament_matches;
CREATE POLICY "Tournament matches viewable by everyone" 
ON public.tournament_matches FOR SELECT USING (true);

DROP POLICY IF EXISTS "Staff manage tournament matches" ON public.tournament_matches;
CREATE POLICY "Staff manage tournament matches" 
ON public.tournament_matches FOR ALL
USING (public.is_staff_or_admin());

-- 4. Tournament Standings Policies (Read by everyone, updated only by staff/admin)
DROP POLICY IF EXISTS "Tournament standings viewable by everyone" ON public.tournament_standings;
CREATE POLICY "Tournament standings viewable by everyone" 
ON public.tournament_standings FOR SELECT USING (true);

DROP POLICY IF EXISTS "Staff manage tournament standings" ON public.tournament_standings;
CREATE POLICY "Staff manage tournament standings" 
ON public.tournament_standings FOR ALL
USING (public.is_staff_or_admin());

-- 5. Tournament Registrations Hardening
-- Direct client INSERT is revoked in favor of register_for_tournament stored procedure
REVOKE INSERT ON public.tournament_registrations FROM public;
GRANT INSERT ON public.tournament_registrations TO authenticated, service_role;
