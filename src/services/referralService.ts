/**
 * Authoritative Referral Service
 * Unique Customer Referral Codes, Anti-Abuse Controls, and Conversion Tracking.
 *
 * CRITICAL SAFETY RULES:
 * 1. Zero fake referral rewards awarded automatically.
 * 2. Self-referrals strictly prohibited (referrer != referee).
 * 3. Machine-readable response REFERRAL_REWARD_NOT_CONFIGURED if rules unconfirmed by lounge management.
 * 4. Idempotent referral processing.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import type { Database } from '../types/database.types';

const db = supabase as any;

export type ReferralRow = Database['public']['Tables']['referrals']['Row'];

export interface CustomerReferralSummary {
  referralCode: string;
  referralLink: string;
  totalReferred: number;
  qualifiedCount: number;
  rewardedCount: number;
  isRewardConfigured: boolean;
  rewardDescription: string;
  referrals: {
    id: string;
    refereeTag: string;
    status: 'registered' | 'qualified' | 'rewarded';
    createdAt: string;
    rewardedAt: string | null;
  }[];
}

export interface ClaimReferralResult {
  success: boolean;
  errorCode?:
    | 'UNAUTHORIZED'
    | 'INVALID_REFERRAL_CODE'
    | 'SELF_REFERRAL_PROHIBITED'
    | 'ALREADY_REFERRED'
    | 'CLAIM_RPC_NOT_DEPLOYED'
    | 'UNKNOWN_ERROR';
  message: string;
}

/**
 * Generate a deterministic customer referral code based on user ID and gamer tag.
 */
export function generateCustomerReferralCode(userId: string, gamerTag?: string | null): string {
  if (!userId) return 'ARENAOS-PLAYER';
  const cleanId = userId.replace(/-/g, '').substring(0, 6).toUpperCase();
  if (gamerTag && gamerTag.trim().length >= 3) {
    const cleanTag = gamerTag.trim().replace(/[^a-zA-Z0-9]/g, '').substring(0, 10).toUpperCase();
    return `ARENAOS-${cleanTag}-${cleanId.substring(0, 3)}`;
  }
  return `ARENAOS-REF-${cleanId}`;
}

/**
 * Fetch customer referral summary, code, link, and conversion list.
 */
export async function getCustomerReferralSummary(
  userId: string,
  gamerTag?: string | null
): Promise<CustomerReferralSummary> {
  const code = generateCustomerReferralCode(userId, gamerTag);
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://arenaos-lounge.vercel.app';
  const link = `${baseUrl}/book?ref=${code}`;

  const defaultSummary: CustomerReferralSummary = {
    referralCode: code,
    referralLink: link,
    totalReferred: 0,
    qualifiedCount: 0,
    rewardedCount: 0,
    isRewardConfigured: false,
    rewardDescription: 'Referral reward rates to be announced by lounge management.',
    referrals: []
  };

  if (!isSupabaseConfigured() || !userId) {
    return defaultSummary;
  }

  try {
    // 1. Check referral program rules in business_settings
    const { data: settingsData } = await db
      .from('business_settings')
      .select('value')
      .eq('key', 'referral_program_rules')
      .maybeSingle();

    let isConfigured = false;
    let rewardDesc = 'Referral reward rates pending configuration by ARENAOS management.';
    const val = (settingsData as any)?.value;
    if (val && val.is_active && typeof val.referrer_reward_xp === 'number') {
      isConfigured = true;
      rewardDesc = `Earn ${val.referrer_reward_xp} XP for every referred friend who completes their first lounge booking!`;
    }

    // 2. Fetch referrals where user is referrer
    const { data: refData, error: refError } = await db
      .from('referrals')
      .select('*, referee:profiles!referrals_referee_id_fkey(gamer_tag, full_name)')
      .eq('referrer_id', userId)
      .order('created_at', { ascending: false });

    if (refError || !refData) {
      return {
        ...defaultSummary,
        isRewardConfigured: isConfigured,
        rewardDescription: rewardDesc
      };
    }

    const mapped = (refData as any[]).map((r) => ({
      id: r.id,
      refereeTag: r.referee?.gamer_tag || r.referee?.full_name?.split(' ')[0] || 'Friend',
      status: r.status as 'registered' | 'qualified' | 'rewarded',
      createdAt: r.created_at,
      rewardedAt: r.rewarded_at
    }));

    const qualifiedCount = mapped.filter((m) => m.status === 'qualified' || m.status === 'rewarded').length;
    const rewardedCount = mapped.filter((m) => m.status === 'rewarded').length;

    return {
      referralCode: code,
      referralLink: link,
      totalReferred: mapped.length,
      qualifiedCount,
      rewardedCount,
      isRewardConfigured: isConfigured,
      rewardDescription: rewardDesc,
      referrals: mapped
    };
  } catch (err) {
    console.error('Failed to query referrals:', err);
    return defaultSummary;
  }
}

/**
 * Claim/Apply a referral code by an incoming referee.
 */
export async function claimReferralCode(referralCode: string): Promise<ClaimReferralResult> {
  const sanitized = referralCode.trim().toUpperCase();
  if (!sanitized) {
    return {
      success: false,
      errorCode: 'INVALID_REFERRAL_CODE',
      message: 'Please provide a valid referral code.'
    };
  }

  if (!isSupabaseConfigured()) {
    return {
      success: false,
      errorCode: 'UNAUTHORIZED',
      message: 'Database connection not available.'
    };
  }

  try {
    const { data, error } = await db.rpc('claim_referral_code', {
      p_referral_code: sanitized
    });

    if (error) {
      if (error.code === 'PGRST202') {
        return {
          success: false,
          errorCode: 'CLAIM_RPC_NOT_DEPLOYED',
          message: 'Referral claim procedure is queued for migration activation.'
        };
      }
      return {
        success: false,
        errorCode: 'UNKNOWN_ERROR',
        message: error.message
      };
    }

    const payload = data as any;
    if (!payload.success) {
      return {
        success: false,
        errorCode: payload.error_code || 'UNKNOWN_ERROR',
        message: payload.message || 'Failed to claim referral code.'
      };
    }

    return {
      success: true,
      message: payload.message || 'Referral code linked successfully!'
    };
  } catch (err: any) {
    return {
      success: false,
      errorCode: 'UNKNOWN_ERROR',
      message: err.message || 'Error communicating with referral service.'
    };
  }
}

/**
 * Admin: Fetch all referrals.
 */
export async function getAllReferralsAdmin(): Promise<ReferralRow[]> {
  if (!isSupabaseConfigured()) return [];

  try {
    const { data, error } = await db
      .from('referrals')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data as ReferralRow[]) || [];
  } catch (err) {
    console.error('Error fetching admin referrals:', err);
    return [];
  }
}
