-- ==============================================================================
-- MIGRATION 19 (LOCAL CANDIDATE): SERVER-AUTHORITATIVE FOOD & REFERRAL XP LEDGER
-- Phase 8.30: Idempotent Server-Side XP Awards for Food Fulfillment & Qualified Referrals
--
-- IMPORTANT SAFETY NOTICE:
-- This migration is prepared for local architectural review.
-- In accordance with strict Phase 8.30 boundaries, this migration MUST NOT be
-- applied directly to the hosted Supabase database during local test execution.
-- ==============================================================================

-- 1. Server-authoritative RPC for food order XP awards
CREATE OR REPLACE FUNCTION public.award_food_order_xp(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_order RECORD;
    v_xp_rate INT := 10;
    v_awarded_xp INT := 0;
    v_loyalty_account_id UUID;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    -- Authorization: only staff, admin, or service_role can trigger fulfillment XP award
    IF NOT (public.is_staff_or_admin() OR auth.role() = 'service_role') THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Unauthorized: Only staff or service role can award food order XP.');
    END IF;

    -- Fetch order
    SELECT * INTO v_order
    FROM public.food_orders
    WHERE id = p_order_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'ORDER_NOT_FOUND', 'message', 'Order not found.');
    END IF;

    -- Verify customer presence (Guest orders without account skip XP)
    IF v_order.customer_id IS NULL THEN
        RETURN jsonb_build_object('success', true, 'message', 'Guest order: XP award skipped.');
    END IF;

    -- Verify payment and delivery conditions
    IF v_order.payment_status != 'paid' OR v_order.order_status NOT IN ('delivered', 'completed') THEN
        RETURN jsonb_build_object('success', false, 'error', 'INELIGIBLE_ORDER_STATUS', 'message', 'Order must be paid and delivered before XP can be awarded.');
    END IF;

    -- Check idempotency: ensure XP has not already been awarded for this order
    IF EXISTS (
        SELECT 1
        FROM public.loyalty_transactions lt
        JOIN public.loyalty_accounts la ON la.id = lt.account_id
        WHERE la.user_id = v_order.customer_id
          AND lt.reference_id = p_order_id
          AND lt.action_type = 'food_spend'
    ) THEN
        RETURN jsonb_build_object('success', true, 'message', 'XP already awarded for this order (idempotent).');
    END IF;

    -- Fetch rate from business settings
    SELECT COALESCE((value->>'xp_rate_rupees_per_xp')::INT, 10) INTO v_xp_rate
    FROM public.business_settings
    WHERE key = 'financial_defaults';

    IF v_xp_rate IS NULL OR v_xp_rate <= 0 THEN
        v_xp_rate := 10;
    END IF;

    v_awarded_xp := FLOOR(v_order.total_amount / v_xp_rate);

    IF v_awarded_xp <= 0 THEN
        RETURN jsonb_build_object('success', true, 'message', 'Order total yields 0 XP.');
    END IF;

    -- Ensure loyalty account exists, update current_xp and lifetime_xp
    INSERT INTO public.loyalty_accounts (user_id, current_xp, lifetime_xp, tier, updated_at)
    VALUES (v_order.customer_id, v_awarded_xp, v_awarded_xp, 'bronze', v_now)
    ON CONFLICT (user_id) DO UPDATE
    SET current_xp = public.loyalty_accounts.current_xp + v_awarded_xp,
        lifetime_xp = public.loyalty_accounts.lifetime_xp + v_awarded_xp,
        updated_at = v_now
    RETURNING id INTO v_loyalty_account_id;

    -- Insert immutable ledger transaction
    INSERT INTO public.loyalty_transactions (account_id, xp_change, action_type, reference_id, description, created_at)
    VALUES (
        v_loyalty_account_id,
        v_awarded_xp,
        'food_spend',
        p_order_id,
        'Snack Bar Order Fulfillment (#' || SUBSTRING(p_order_id::text, 1, 8) || ')',
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'awardedXp', v_awarded_xp,
        'message', 'Food order XP awarded successfully.'
    );
END;
$$;

-- 2. Server-authoritative RPC for referral bonus XP awards
CREATE OR REPLACE FUNCTION public.award_referral_xp(p_referral_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_ref RECORD;
    v_reward_xp INT := 0;
    v_loyalty_account_id UUID;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    -- Authorization: only staff, admin, or service_role can trigger referral XP award
    IF NOT (public.is_staff_or_admin() OR auth.role() = 'service_role') THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Unauthorized: Only staff or service role can award referral XP.');
    END IF;

    -- Fetch referral
    SELECT * INTO v_ref
    FROM public.referrals
    WHERE id = p_referral_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'REFERRAL_NOT_FOUND', 'message', 'Referral record not found.');
    END IF;

    -- Prevent self-referral
    IF v_ref.referrer_id = v_ref.referee_id THEN
        RETURN jsonb_build_object('success', false, 'error', 'SELF_REFERRAL_PROHIBITED', 'message', 'Self-referrals are strictly prohibited.');
    END IF;

    -- Status check: referee must have completed a qualifying visit
    IF v_ref.status != 'qualified' THEN
        RETURN jsonb_build_object('success', false, 'error', 'NOT_QUALIFIED', 'message', 'Referee has not completed a qualifying lounge visit.');
    END IF;

    -- Idempotency check on ledger
    IF EXISTS (
        SELECT 1
        FROM public.loyalty_transactions lt
        JOIN public.loyalty_accounts la ON la.id = lt.account_id
        WHERE la.user_id = v_ref.referrer_id
          AND lt.reference_id = p_referral_id
          AND lt.action_type = 'referral_bonus'
    ) THEN
        RETURN jsonb_build_object('success', true, 'message', 'Referral XP already awarded (idempotent).');
    END IF;

    -- Fetch configured referral bonus from business_settings
    SELECT COALESCE((value->>'referrer_reward_xp')::INT, 0) INTO v_reward_xp
    FROM public.business_settings
    WHERE key = 'referral_program_rules' AND (value->>'is_active')::BOOLEAN IS TRUE;

    IF v_reward_xp IS NULL OR v_reward_xp <= 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'REWARD_NOT_CONFIGURED', 'message', 'Referral reward rate is not active or configured by management.');
    END IF;

    -- Ensure loyalty account exists, update current_xp and lifetime_xp
    INSERT INTO public.loyalty_accounts (user_id, current_xp, lifetime_xp, tier, updated_at)
    VALUES (v_ref.referrer_id, v_reward_xp, v_reward_xp, 'bronze', v_now)
    ON CONFLICT (user_id) DO UPDATE
    SET current_xp = public.loyalty_accounts.current_xp + v_reward_xp,
        lifetime_xp = public.loyalty_accounts.lifetime_xp + v_reward_xp,
        updated_at = v_now
    RETURNING id INTO v_loyalty_account_id;

    -- Insert immutable ledger transaction
    INSERT INTO public.loyalty_transactions (account_id, xp_change, action_type, reference_id, description, created_at)
    VALUES (
        v_loyalty_account_id,
        v_reward_xp,
        'referral_bonus',
        p_referral_id,
        'Player Referral Reward for friend verification',
        v_now
    );

    -- Update referral status to 'rewarded'
    UPDATE public.referrals
    SET status = 'rewarded',
        rewarded_at = v_now
    WHERE id = p_referral_id;

    RETURN jsonb_build_object(
        'success', true,
        'awardedXp', v_reward_xp,
        'message', 'Referral XP bonus awarded successfully.'
    );
END;
$$;

-- 3. Grants and execution permissions
REVOKE EXECUTE ON FUNCTION public.award_food_order_xp(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.award_referral_xp(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.award_food_order_xp(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.award_food_order_xp(UUID) TO service_role;

GRANT EXECUTE ON FUNCTION public.award_referral_xp(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.award_referral_xp(UUID) TO service_role;
