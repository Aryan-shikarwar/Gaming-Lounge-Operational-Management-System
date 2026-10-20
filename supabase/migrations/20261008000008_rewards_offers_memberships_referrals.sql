-- ==============================================================================
-- ESPL DIGITAL PLATFORM — CANDIDATE MIGRATION 08
-- Migration: 20261008000008_rewards_offers_memberships_referrals.sql
-- Description: Non-destructive enhancements for Rewards, Offers, Memberships,
--              Referrals, and Atomic Stored Procedures with Strict RLS.
-- Engine: PostgreSQL 16 (Supabase)
-- IMPORTANT: CANDIDATE ONLY. DO NOT APPLY AUTOMATICALLY TO PRODUCTION.
-- ==============================================================================

-- ==============================================================================
-- 1. REWARDS CATALOG & REDEMPTION SECURITY HARDENING
-- ==============================================================================

-- Add non-destructive metadata columns to public.rewards
ALTER TABLE public.rewards
    ADD COLUMN IF NOT EXISTS slug TEXT,
    ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS terms TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

CREATE INDEX IF NOT EXISTS idx_rewards_active_order ON public.rewards(is_active, display_order);
CREATE INDEX IF NOT EXISTS idx_rewards_slug ON public.rewards(slug);

-- Add non-destructive metadata columns to public.reward_redemptions
ALTER TABLE public.reward_redemptions
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    ADD COLUMN IF NOT EXISTS notes TEXT;

CREATE INDEX IF NOT EXISTS idx_reward_redemptions_user ON public.reward_redemptions(user_id);
CREATE INDEX IF NOT EXISTS idx_reward_redemptions_voucher ON public.reward_redemptions(voucher_code);

-- SECURITY REMEDIATION:
-- Drop unsafe direct client INSERT on reward_redemptions.
-- Redemption MUST execute exclusively through public.redeem_loyalty_reward or service_role.
DROP POLICY IF EXISTS "Users can create redemptions" ON public.reward_redemptions;
REVOKE INSERT ON public.reward_redemptions FROM public, authenticated;

-- Ensure read access remains intact
DROP POLICY IF EXISTS "Users view own redemptions, staff view all" ON public.reward_redemptions;
CREATE POLICY "Users view own redemptions, staff view all" 
ON public.reward_redemptions FOR SELECT
USING (auth.uid() = user_id OR public.is_staff_or_admin());

-- Staff update policy (for in-lounge redemption marking)
DROP POLICY IF EXISTS "Staff update redemptions (mark redeemed)" ON public.reward_redemptions;
CREATE POLICY "Staff update redemptions (mark redeemed)" 
ON public.reward_redemptions FOR UPDATE
USING (public.is_staff_or_admin());

-- ==============================================================================
-- 2. ATOMIC STORED PROCEDURE: public.redeem_loyalty_reward
-- ==============================================================================
-- Atomically validates caller identity, reward state, inventory, and XP balance.
-- Locks the customer loyalty account (FOR UPDATE) to prevent concurrency exploits,
-- deducts XP, appends an immutable transaction ledger entry, and creates a voucher.

CREATE OR REPLACE FUNCTION public.redeem_loyalty_reward(
    p_reward_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_reward RECORD;
    v_loyalty RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_voucher_code TEXT;
    v_redemption_id UUID;
    v_new_xp INT;
    v_expires_at TIMESTAMPTZ := timezone('utc'::text, now()) + INTERVAL '30 days';
BEGIN
    -- 1. Authentication Guard
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Authentication required to redeem loyalty rewards.'
        );
    END IF;

    -- 2. Verify Reward Existence & Active Status
    SELECT * INTO v_reward
    FROM public.rewards
    WHERE id = p_reward_id;

    IF v_reward.id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'REWARD_NOT_FOUND',
            'message', 'The requested reward does not exist.'
        );
    END IF;

    IF NOT v_reward.is_active THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'REWARD_INACTIVE',
            'message', 'This reward is currently unavailable for redemption.'
        );
    END IF;

    -- 3. Verify Inventory / Stock Limit if set
    IF v_reward.stock_limit IS NOT NULL AND v_reward.stock_limit <= 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'OUT_OF_STOCK',
            'message', 'This reward is temporarily out of stock.'
        );
    END IF;

    -- 4. Lock Loyalty Account (Row-level exclusive lock to prevent race conditions)
    SELECT * INTO v_loyalty
    FROM public.loyalty_accounts
    WHERE user_id = v_caller_id
    FOR UPDATE;

    IF v_loyalty.id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'LOYALTY_ACCOUNT_NOT_FOUND',
            'message', 'No active loyalty progression account found for this user.'
        );
    END IF;

    -- 5. Verify Sufficient XP Balance
    IF v_loyalty.current_xp < v_reward.xp_cost THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INSUFFICIENT_XP',
            'message', 'Insufficient XP balance for this redemption.',
            'current_xp', v_loyalty.current_xp,
            'required_xp', v_reward.xp_cost
        );
    END IF;

    -- 6. Generate High-Entropy Opaque Voucher Code
    v_voucher_code := 'ESPL-RWD-' || UPPER(SUBSTRING(MD5(gen_random_uuid()::text || clock_timestamp()::text), 1, 8));

    -- 7. Deduct XP Atomically
    v_new_xp := v_loyalty.current_xp - v_reward.xp_cost;
    UPDATE public.loyalty_accounts
    SET current_xp = v_new_xp,
        updated_at = v_now
    WHERE id = v_loyalty.id;

    -- 8. Record Immutable Loyalty Ledger Entry
    INSERT INTO public.loyalty_transactions (
        account_id,
        xp_change,
        action_type,
        reference_id,
        description,
        created_at
    )
    VALUES (
        v_loyalty.id,
        -v_reward.xp_cost,
        'reward_redemption',
        v_reward.id,
        'Redeemed reward: ' || v_reward.title || ' (Voucher: ' || v_voucher_code || ')',
        v_now
    );

    -- 9. Create Authoritative Reward Redemption Voucher
    INSERT INTO public.reward_redemptions (
        reward_id,
        user_id,
        voucher_code,
        status,
        expires_at,
        created_at,
        updated_at
    )
    VALUES (
        v_reward.id,
        v_caller_id,
        v_voucher_code,
        'active',
        v_expires_at,
        v_now,
        v_now
    )
    RETURNING id INTO v_redemption_id;

    -- 10. Decrement Stock Limit if tracked
    IF v_reward.stock_limit IS NOT NULL AND v_reward.stock_limit > 0 THEN
        UPDATE public.rewards
        SET stock_limit = stock_limit - 1
        WHERE id = v_reward.id;
    END IF;

    -- 11. Append Audit Log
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
        'reward_redemption',
        'reward_redemptions',
        v_redemption_id::text,
        jsonb_build_object(
            'reward_id', v_reward.id,
            'reward_title', v_reward.title,
            'xp_cost', v_reward.xp_cost,
            'voucher_code', v_voucher_code,
            'remaining_xp', v_new_xp
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'voucher_code', v_voucher_code,
        'redemption_id', v_redemption_id,
        'reward_title', v_reward.title,
        'reward_type', v_reward.reward_type,
        'xp_spent', v_reward.xp_cost,
        'remaining_xp', v_new_xp,
        'expires_at', v_expires_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_loyalty_reward(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_loyalty_reward(UUID) TO authenticated, service_role;

-- ==============================================================================
-- 3. OFFERS & PROMOTIONS ENHANCEMENTS
-- ==============================================================================

ALTER TABLE public.offers
    ADD COLUMN IF NOT EXISTS slug TEXT,
    ADD COLUMN IF NOT EXISTS image_url TEXT,
    ADD COLUMN IF NOT EXISTS terms TEXT,
    ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

CREATE INDEX IF NOT EXISTS idx_offers_active_dates ON public.offers(is_active, valid_from, valid_until);
CREATE INDEX IF NOT EXISTS idx_offers_code ON public.offers(code);

-- ==============================================================================
-- 4. MEMBERSHIP PLANS & CUSTOMER PASS ENHANCEMENTS
-- ==============================================================================

ALTER TABLE public.memberships
    ADD COLUMN IF NOT EXISTS slug TEXT,
    ADD COLUMN IF NOT EXISTS benefits_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

CREATE INDEX IF NOT EXISTS idx_memberships_active_order ON public.memberships(is_active, display_order);

ALTER TABLE public.user_memberships
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'cancelled')),
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'counter',
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

CREATE INDEX IF NOT EXISTS idx_user_memberships_user_status ON public.user_memberships(user_id, status);

-- ==============================================================================
-- 5. REFERRALS ARCHITECTURE & SECURE STORED PROCEDURES
-- ==============================================================================

-- Unique customer referral code lookup / generation
CREATE OR REPLACE FUNCTION public.get_or_create_customer_referral_code()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_profile RECORD;
    v_code TEXT;
BEGIN
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Authentication required to retrieve referral code.'
        );
    END IF;

    SELECT id, gamer_tag, full_name INTO v_profile
    FROM public.profiles
    WHERE id = v_caller_id;

    IF v_profile.id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'PROFILE_NOT_FOUND',
            'message', 'Customer profile not found.'
        );
    END IF;

    -- Generate a deterministic, clean, non-guessable code based on player ID or gamer tag
    IF v_profile.gamer_tag IS NOT NULL AND length(v_profile.gamer_tag) >= 3 THEN
        v_code := 'ESPL-' || UPPER(regexp_replace(v_profile.gamer_tag, '[^a-zA-Z0-9]', '', 'g')) || '-' || SUBSTRING(v_caller_id::text, 1, 4);
    ELSE
        v_code := 'ESPL-REF-' || UPPER(SUBSTRING(v_caller_id::text, 1, 8));
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'referral_code', v_code,
        'user_id', v_caller_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_customer_referral_code() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_customer_referral_code() TO authenticated, service_role;

-- Stored procedure to apply/claim a referral code upon signup or booking
CREATE OR REPLACE FUNCTION public.claim_referral_code(
    p_referral_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_referrer_id UUID;
    v_existing_ref RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_sanitized_code TEXT := UPPER(TRIM(p_referral_code));
BEGIN
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'UNAUTHORIZED',
            'message', 'Authentication required to apply referral code.'
        );
    END IF;

    -- Find referrer by comparing code pattern
    SELECT id INTO v_referrer_id
    FROM public.profiles
    WHERE ('ESPL-' || UPPER(regexp_replace(COALESCE(gamer_tag, ''), '[^a-zA-Z0-9]', '', 'g')) || '-' || SUBSTRING(id::text, 1, 4)) = v_sanitized_code
       OR ('ESPL-REF-' || UPPER(SUBSTRING(id::text, 1, 8))) = v_sanitized_code
    LIMIT 1;

    IF v_referrer_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'INVALID_REFERRAL_CODE',
            'message', 'Referral code not found or invalid.'
        );
    END IF;

    -- Anti-self-referral
    IF v_referrer_id = v_caller_id THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'SELF_REFERRAL_PROHIBITED',
            'message', 'You cannot refer yourself.'
        );
    END IF;

    -- Check if referee already has an assigned referrer
    SELECT id INTO v_existing_ref
    FROM public.referrals
    WHERE referee_id = v_caller_id;

    IF v_existing_ref.id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'ALREADY_REFERRED',
            'message', 'An existing referral has already been linked to this account.'
        );
    END IF;

    -- Record referral
    INSERT INTO public.referrals (
        referrer_id,
        referee_id,
        referral_code,
        status,
        created_at
    )
    VALUES (
        v_referrer_id,
        v_caller_id,
        v_sanitized_code,
        'registered',
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'message', 'Referral code linked successfully.',
        'referral_code', v_sanitized_code
    );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_referral_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_referral_code(TEXT) TO authenticated, service_role;

-- Server-authoritative referral reward evaluation procedure
CREATE OR REPLACE FUNCTION public.process_qualifying_referral(
    p_booking_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
    v_booking RECORD;
    v_referral RECORD;
    v_program_rules JSONB;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_reward_xp INT;
    v_referrer_loyalty RECORD;
BEGIN
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = p_booking_id;

    IF v_booking.id IS NULL OR v_booking.customer_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'BOOKING_NOT_FOUND');
    END IF;

    -- Find pending registered referral for this referee
    SELECT * INTO v_referral
    FROM public.referrals
    WHERE referee_id = v_booking.customer_id
      AND status = 'registered'
    LIMIT 1;

    IF v_referral.id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'NO_PENDING_REFERRAL');
    END IF;

    -- Check business settings for referral rules (ZERO ASSUMPTIONS)
    SELECT value INTO v_program_rules
    FROM public.business_settings
    WHERE key = 'referral_program_rules';

    IF v_program_rules IS NULL OR NOT (v_program_rules ? 'is_active') OR (v_program_rules->>'is_active')::boolean = false THEN
        -- Rules are not configured by lounge management; record qualified booking without fabricating rewards
        UPDATE public.referrals
        SET status = 'qualified',
            qualifying_booking_id = v_booking.id
        WHERE id = v_referral.id;

        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'REFERRAL_REWARD_NOT_CONFIGURED',
            'message', 'Referral program reward rates have not been configured by lounge management.',
            'referral_id', v_referral.id
        );
    END IF;

    v_reward_xp := (v_program_rules->>'referrer_reward_xp')::int;
    IF v_reward_xp IS NULL OR v_reward_xp <= 0 THEN
        UPDATE public.referrals
        SET status = 'qualified',
            qualifying_booking_id = v_booking.id
        WHERE id = v_referral.id;

        RETURN jsonb_build_object(
            'success', false,
            'error_code', 'REFERRAL_REWARD_NOT_CONFIGURED',
            'message', 'Specific referrer reward XP value is not configured.'
        );
    END IF;

    -- Award XP to referrer
    SELECT * INTO v_referrer_loyalty
    FROM public.loyalty_accounts
    WHERE user_id = v_referral.referrer_id
    FOR UPDATE;

    IF v_referrer_loyalty.id IS NOT NULL THEN
        UPDATE public.loyalty_accounts
        SET current_xp = current_xp + v_reward_xp,
            lifetime_xp = lifetime_xp + v_reward_xp,
            updated_at = v_now
        WHERE id = v_referrer_loyalty.id;

        INSERT INTO public.loyalty_transactions (
            account_id,
            xp_change,
            action_type,
            reference_id,
            description,
            created_at
        )
        VALUES (
            v_referrer_loyalty.id,
            v_reward_xp,
            'referral_bonus',
            v_referral.id,
            'Referral bonus for qualifying reservation ' || v_booking.booking_code,
            v_now
        );
    END IF;

    UPDATE public.referrals
    SET status = 'rewarded',
        qualifying_booking_id = v_booking.id,
        rewarded_at = v_now
    WHERE id = v_referral.id;

    RETURN jsonb_build_object(
        'success', true,
        'message', 'Referral successfully processed and rewarded.',
        'reward_xp', v_reward_xp
    );
END;
$$;

REVOKE ALL ON FUNCTION public.process_qualifying_referral(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_qualifying_referral(UUID) TO service_role;

-- ==============================================================================
-- 6. RLS REAFFIRMATION & PERMISSIONS HARDENING
-- ==============================================================================

-- Direct INSERT on referrals is revoked; client must use claim_referral_code RPC
DROP POLICY IF EXISTS "Users create referral entries" ON public.referrals;
REVOKE INSERT ON public.referrals FROM public, authenticated;

-- Reaffirm admin-only management policies on catalog tables
DROP POLICY IF EXISTS "Admins manage rewards" ON public.rewards;
CREATE POLICY "Admins manage rewards" ON public.rewards
FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS "Admins manage offers" ON public.offers;
CREATE POLICY "Admins manage offers" ON public.offers
FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS "Admins manage memberships" ON public.memberships;
CREATE POLICY "Admins manage memberships" ON public.memberships
FOR ALL USING (public.is_admin());

-- Reaffirm customer read-only on their own user_memberships
DROP POLICY IF EXISTS "Users view own user memberships, staff view all" ON public.user_memberships;
CREATE POLICY "Users view own user memberships, staff view all" ON public.user_memberships
FOR SELECT USING (auth.uid() = user_id OR public.is_staff_or_admin());

DROP POLICY IF EXISTS "Staff manage user memberships" ON public.user_memberships;
CREATE POLICY "Staff manage user memberships" ON public.user_memberships
FOR ALL USING (public.is_staff_or_admin());


