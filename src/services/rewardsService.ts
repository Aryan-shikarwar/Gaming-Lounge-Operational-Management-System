/**
 * Authoritative Rewards Service
 * Phase 8.12: Rewards Catalog, Eligibility Checking, and Atomic Redemption Boundary.
 *
 * CRITICAL SAFETY RULES:
 * 1. Zero fake rewards seeded. If none exist in the database, returns an honest empty list.
 * 2. XP is progression/status, never cash.
 * 3. XP deduction is executed exclusively on the server (RPC public.redeem_loyalty_reward).
 * 4. Never invent vouchers or deduct points on client.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import type { Database } from '../types/database.types';

const db = supabase as any;

export type RewardRow = Database['public']['Tables']['rewards']['Row'];
export type RewardRedemptionRow = Database['public']['Tables']['reward_redemptions']['Row'];

export interface CustomerRewardItem {
  id: string;
  title: string;
  description: string;
  xpCost: number;
  rewardType: string;
  discountValue: number;
  stockLimit: number | null;
  isActive: boolean;
  createdAt: string;
  // Computed eligibility
  canRedeem: boolean;
  missingXp: number;
}

export interface RedemptionRecord {
  id: string;
  rewardId: string;
  rewardTitle: string;
  rewardType: string;
  voucherCode: string;
  status: 'active' | 'redeemed' | 'expired';
  expiresAt: string;
  redeemedAt: string | null;
  createdAt: string;
}

export interface RedemptionResult {
  success: boolean;
  errorCode?:
    | 'UNAUTHORIZED'
    | 'REWARD_NOT_FOUND'
    | 'REWARD_INACTIVE'
    | 'OUT_OF_STOCK'
    | 'INSUFFICIENT_XP'
    | 'LOYALTY_ACCOUNT_NOT_FOUND'
    | 'REDEMPTION_RPC_NOT_DEPLOYED'
    | 'UNKNOWN_ERROR';
  message: string;
  voucherCode?: string;
  redemptionId?: string;
  rewardTitle?: string;
  xpSpent?: number;
  remainingXp?: number;
  expiresAt?: string;
}

/**
 * Fetch all active rewards for customer catalog display.
 * Honest empty array if no rewards are configured in the database.
 */
export async function getActiveRewards(customerCurrentXp: number = 0): Promise<CustomerRewardItem[]> {
  if (!isSupabaseConfigured()) {
    return [];
  }

  try {
    const { data, error } = await db
      .from('rewards')
      .select('*')
      .eq('is_active', true)
      .order('xp_cost', { ascending: true });

    if (error) {
      console.warn('Error fetching rewards catalog:', error.message);
      return [];
    }

    if (!data || data.length === 0) {
      return [];
    }

    return (data as RewardRow[]).map((r) => {
      const canRedeem = customerCurrentXp >= r.xp_cost && (r.stock_limit === null || r.stock_limit > 0);
      const missingXp = Math.max(0, r.xp_cost - customerCurrentXp);

      return {
        id: r.id,
        title: r.title,
        description: r.description,
        xpCost: r.xp_cost,
        rewardType: r.reward_type,
        discountValue: r.discount_value,
        stockLimit: r.stock_limit,
        isActive: r.is_active,
        createdAt: r.created_at,
        canRedeem,
        missingXp
      };
    });
  } catch (err) {
    console.error('Failed to query rewards:', err);
    return [];
  }
}

/**
 * Admin view: Fetch all rewards regardless of active status.
 */
export async function getAllRewardsAdmin(): Promise<RewardRow[]> {
  if (!isSupabaseConfigured()) return [];

  try {
    const { data, error } = await db
      .from('rewards')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data as RewardRow[]) || [];
  } catch (err) {
    console.error('Error fetching admin rewards:', err);
    return [];
  }
}

/**
 * Fetch customer's personal redemption history.
 */
export async function getCustomerRedemptions(userId: string): Promise<RedemptionRecord[]> {
  if (!isSupabaseConfigured() || !userId) return [];

  try {
    const { data, error } = await db
      .from('reward_redemptions')
      .select('*, reward:rewards(title, reward_type)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Error fetching customer redemptions:', error.message);
      return [];
    }

    if (!data) return [];

    return (data as any[]).map((item) => ({
      id: item.id,
      rewardId: item.reward_id,
      rewardTitle: item.reward?.title || 'Reward Voucher',
      rewardType: item.reward?.reward_type || 'voucher',
      voucherCode: item.voucher_code,
      status: item.status as 'active' | 'redeemed' | 'expired',
      expiresAt: item.expires_at,
      redeemedAt: item.redeemed_at,
      createdAt: item.created_at
    }));
  } catch (err) {
    console.error('Failed to load redemptions:', err);
    return [];
  }
}

/**
 * Server-authoritative reward redemption call.
 * Invokes public.redeem_loyalty_reward stored procedure.
 */
export async function redeemReward(rewardId: string): Promise<RedemptionResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      errorCode: 'UNAUTHORIZED',
      message: 'Supabase client is not configured.'
    };
  }

  try {
    const { data, error } = await db.rpc('redeem_loyalty_reward', {
      p_reward_id: rewardId
    });

    if (error) {
      if (error.code === 'PGRST202') {
        // Function not yet live
        return {
          success: false,
          errorCode: 'REDEMPTION_RPC_NOT_DEPLOYED',
          message: 'Loyalty reward redemption procedure is pending database migration activation.'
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
        message: payload.message || 'Redemption rejected by server.'
      };
    }

    return {
      success: true,
      voucherCode: payload.voucher_code,
      redemptionId: payload.redemption_id,
      rewardTitle: payload.reward_title,
      xpSpent: payload.xp_spent,
      remainingXp: payload.remaining_xp,
      expiresAt: payload.expires_at,
      message: 'Reward successfully redeemed!'
    };
  } catch (err: any) {
    return {
      success: false,
      errorCode: 'UNKNOWN_ERROR',
      message: err?.message || 'Failed to communicate with redemption service.'
    };
  }
}

/**
 * Admin: Create a new reward in the catalog.
 */
export async function createRewardAdmin(
  reward: Omit<RewardRow, 'id' | 'created_at'>
): Promise<{ success: boolean; data?: RewardRow; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Database not connected' };
  }

  try {
    const { data, error } = await db
      .from('rewards')
      .insert({
        title: reward.title,
        description: reward.description,
        xp_cost: reward.xp_cost,
        reward_type: reward.reward_type,
        discount_value: reward.discount_value,
        stock_limit: reward.stock_limit,
        is_active: reward.is_active
      })
      .select()
      .single();

    if (error) throw error;
    return { success: true, data: data as RewardRow };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin: Update an existing reward.
 */
export async function updateRewardAdmin(
  id: string,
  updates: Partial<RewardRow>
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Database not connected' };
  }

  try {
    const { error } = await db
      .from('rewards')
      .update(updates)
      .eq('id', id);

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
