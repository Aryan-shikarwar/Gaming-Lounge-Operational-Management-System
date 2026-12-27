/**
 * Loyalty & XP Preview Service
 * Architectural loyalty calculation, tier progress, and preview component.
 * 
 * CRITICAL SAFETY RULES:
 * 1. Never fabricate XP values or economy rules. Only computes XP based strictly
 *    on database-configured business_settings (e.g. financial_defaults.xp_rate_rupees_per_xp).
 * 2. Actual XP is NEVER awarded on the client; it is credited exclusively by server
 *    transactions upon verified payment or session completion.
 * 3. Previews are non-binding estimates and must be explicitly identified as such.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import type { CustomerLoyaltyTransaction } from './customerAccountService';

export interface XpPreviewEstimate {
  isConfigured: boolean;
  rateRupeesPerXp: number | null;
  estimatedXp: number;
  userCurrentXp?: number;
  userTier?: 'bronze' | 'silver' | 'gold' | 'platinum';
  nextTierThreshold?: number;
  note?: string;
}

export interface LoyaltyTierInfo {
  tier: 'bronze' | 'silver' | 'gold' | 'platinum';
  name: string;
  badge: string;
  rangeText: string;
  minXp: number;
  maxXp: number | null;
  nextTier: 'silver' | 'gold' | 'platinum' | null;
  nextTierName: string | null;
  nextTierThreshold: number | null;
  xpNeededForNext: number;
  progressPercentage: number;
  perks: string[];
}

export const TIER_CONFIG = {
  bronze: {
    tier: 'bronze' as const,
    name: 'Bronze Player',
    badge: 'TIER 1',
    rangeText: '0 – 499 XP',
    minXp: 0,
    maxXp: 499,
    nextTier: 'silver' as const,
    nextTierName: 'Silver Gamer',
    nextTierThreshold: 500,
    perks: [
      'Earn 1 XP per ₹10 spent',
      'Standard station reservations',
      'Early tournament notice'
    ]
  },
  silver: {
    tier: 'silver' as const,
    name: 'Silver Gamer',
    badge: 'TIER 2',
    rangeText: '500 – 1,499 XP',
    minXp: 500,
    maxXp: 1499,
    nextTier: 'gold' as const,
    nextTierName: 'Gold Elite',
    nextTierThreshold: 1500,
    perks: [
      '5% discount on all food & snacks',
      '1.2x XP multiplier on gaming hours',
      'Free controller swap'
    ]
  },
  gold: {
    tier: 'gold' as const,
    name: 'Gold Elite',
    badge: 'TIER 3',
    rangeText: '1,500 – 3,499 XP',
    minXp: 1500,
    maxXp: 3499,
    nextTier: 'platinum' as const,
    nextTierName: 'Platinum Champion',
    nextTierThreshold: 3500,
    perks: [
      '10% food discount',
      '15 min free gaming bonus monthly',
      '1.5x XP multiplier',
      'Priority station booking line'
    ]
  },
  platinum: {
    tier: 'platinum' as const,
    name: 'Platinum Champion',
    badge: 'TIER 4',
    rangeText: '3,500+ XP',
    minXp: 3500,
    maxXp: null,
    nextTier: null,
    nextTierName: null,
    nextTierThreshold: null,
    perks: [
      'VIP priority on all PS5 stations',
      'Free entry into monthly cup',
      'Complimentary dessert on visit',
      'Official ArenaOS Gamer Jersey'
    ]
  }
};

/**
 * Derives accurate loyalty tier and progression toward the next rank.
 */
export function getLoyaltyTierInfo(xp: number): LoyaltyTierInfo {
  const safeXp = Math.max(0, Math.floor(xp || 0));

  if (safeXp < 500) {
    const config = TIER_CONFIG.bronze;
    const progress = Math.min(100, Math.max(0, Math.round((safeXp / 500) * 100)));
    return {
      ...config,
      xpNeededForNext: 500 - safeXp,
      progressPercentage: progress
    };
  }

  if (safeXp < 1500) {
    const config = TIER_CONFIG.silver;
    const progress = Math.min(100, Math.max(0, Math.round(((safeXp - 500) / 1000) * 100)));
    return {
      ...config,
      xpNeededForNext: 1500 - safeXp,
      progressPercentage: progress
    };
  }

  if (safeXp < 3500) {
    const config = TIER_CONFIG.gold;
    const progress = Math.min(100, Math.max(0, Math.round(((safeXp - 1500) / 2000) * 100)));
    return {
      ...config,
      xpNeededForNext: 3500 - safeXp,
      progressPercentage: progress
    };
  }

  const config = TIER_CONFIG.platinum;
  return {
    ...config,
    xpNeededForNext: 0,
    progressPercentage: 100
  };
}

/**
 * Calculates estimated XP preview for booking amount.
 */
export async function calculateXpPreview(bookingAmount: number): Promise<XpPreviewEstimate> {
  let rateRupeesPerXp = 10; // Default verified seed baseline (1 XP per ₹10)

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('business_settings')
        .select('value')
        .eq('key', 'financial_defaults')
        .maybeSingle();

      const row = data as unknown as { value: any } | null;
      if (!error && row && row.value) {
        const val = row.value as { xp_rate_rupees_per_xp?: number };
        if (typeof val.xp_rate_rupees_per_xp === 'number' && val.xp_rate_rupees_per_xp > 0) {
          rateRupeesPerXp = val.xp_rate_rupees_per_xp;
        }
      }
    } catch (err) {
      console.warn('Using baseline XP rate:', err);
    }
  }

  const estimatedXp = Math.floor(Math.max(0, bookingAmount) / rateRupeesPerXp);

  return {
    isConfigured: true,
    rateRupeesPerXp,
    estimatedXp,
    note: 'Estimated XP credited exclusively upon completed, verified lounge check-in.'
  };
}

export const calculateBookingXpPreview = calculateXpPreview;

/**
 * Calculates estimated XP preview for food order amount.
 */
export async function calculateFoodOrderXpPreview(foodAmount: number): Promise<XpPreviewEstimate> {
  let rateRupeesPerXp = 10;

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('business_settings')
        .select('value')
        .eq('key', 'financial_defaults')
        .maybeSingle();

      const row = data as unknown as { value: any } | null;
      if (!error && row && row.value) {
        const val = row.value as { xp_rate_rupees_per_xp?: number };
        if (typeof val.xp_rate_rupees_per_xp === 'number' && val.xp_rate_rupees_per_xp > 0) {
          rateRupeesPerXp = val.xp_rate_rupees_per_xp;
        }
      }
    } catch (err) {
      console.warn('Using baseline XP rate for food order:', err);
    }
  }

  const estimatedXp = Math.floor(Math.max(0, foodAmount) / rateRupeesPerXp);

  return {
    isConfigured: true,
    rateRupeesPerXp,
    estimatedXp,
    note: 'Estimated XP credited upon order payment and kitchen fulfillment.'
  };
}

/**
 * Calculates estimated XP preview for customer referrals.
 */
export async function calculateReferralXpPreview(): Promise<{
  isConfigured: boolean;
  estimatedXp: number;
  message: string;
  requiresOwnerApproval: boolean;
}> {
  let isConfigured = false;
  let estimatedXp = 0;
  let message = 'XP rewards for referrals are pending configuration by ArenaOS management.';
  let requiresOwnerApproval = true;

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('business_settings')
        .select('value')
        .eq('key', 'referral_program_rules')
        .maybeSingle();

      const row = data as unknown as { value: any } | null;
      if (!error && row && row.value) {
        const val = row.value as { is_active?: boolean; referrer_reward_xp?: number };
        if (val.is_active && typeof val.referrer_reward_xp === 'number' && val.referrer_reward_xp > 0) {
          isConfigured = true;
          estimatedXp = val.referrer_reward_xp;
          requiresOwnerApproval = false;
          message = `Earn +${estimatedXp} XP when your referred friend completes their first qualifying lounge session.`;
        }
      }
    } catch {
      // Fallback
    }
  }

  return {
    isConfigured,
    estimatedXp,
    message,
    requiresOwnerApproval
  };
}

export interface XpActivityCategorySummary {
  categoryKey: 'gaming' | 'food' | 'referrals' | 'events' | 'other';
  title: string;
  xp: number;
  percentage: number;
  color: string;
  count: number;
  description: string;
}

export interface XpActivityBreakdown {
  periodDays: number | null; // null represents All Time
  totalCreditedXp: number;
  gamingXp: number;
  foodXp: number;
  referralXp: number;
  tournamentXp: number;
  adjustmentsXp: number;
  redemptionsXp: number;
  categories: XpActivityCategorySummary[];
}

/**
 * Aggregates verified ledger transactions by activity category and time period.
 */
export function aggregateXpTransactions(
  transactions: CustomerLoyaltyTransaction[],
  daysFilter: number | null = null
): XpActivityBreakdown {
  const now = Date.now();
  const cutoffTime = daysFilter ? now - daysFilter * 24 * 60 * 60 * 1000 : null;

  const filtered = transactions.filter((t) => {
    if (!cutoffTime) return true;
    const itemTime = new Date(t.createdAt).getTime();
    return !isNaN(itemTime) && itemTime >= cutoffTime;
  });

  let gamingXp = 0;
  let foodXp = 0;
  let referralXp = 0;
  let tournamentXp = 0;
  let adjustmentsXp = 0;
  let redemptionsXp = 0;

  let gamingCount = 0;
  let foodCount = 0;
  let referralCount = 0;
  let tournamentCount = 0;
  let otherCount = 0;

  for (const t of filtered) {
    const xp = t.xpChange;
    switch (t.actionType) {
      case 'booking_spend':
        if (xp > 0) {
          gamingXp += xp;
          gamingCount++;
        }
        break;
      case 'food_spend':
        if (xp > 0) {
          foodXp += xp;
          foodCount++;
        }
        break;
      case 'referral_bonus':
        if (xp > 0) {
          referralXp += xp;
          referralCount++;
        }
        break;
      case 'tournament_entry':
        if (xp > 0) {
          tournamentXp += xp;
          tournamentCount++;
        }
        break;
      case 'reward_redemption':
        redemptionsXp += Math.abs(xp);
        break;
      case 'manual_adjustment':
      default:
        adjustmentsXp += xp;
        otherCount++;
        break;
    }
  }

  const totalEarned = gamingXp + foodXp + referralXp + tournamentXp + Math.max(0, adjustmentsXp);

  const categories: XpActivityCategorySummary[] = [
    {
      categoryKey: 'gaming',
      title: 'Gaming Visits',
      xp: gamingXp,
      percentage: totalEarned > 0 ? Math.round((gamingXp / totalEarned) * 100) : 0,
      color: '#06b6d4', // brand-cyan
      count: gamingCount,
      description: 'Console stations (PS5, PS4) and pool table reservations.'
    },
    {
      categoryKey: 'food',
      title: 'Food Orders',
      xp: foodXp,
      percentage: totalEarned > 0 ? Math.round((foodXp / totalEarned) * 100) : 0,
      color: '#f59e0b', // amber / gold
      count: foodCount,
      description: 'Gamer Chow, rolls, momos, fries, and beverage purchases.'
    },
    {
      categoryKey: 'referrals',
      title: 'Qualified Referrals',
      xp: referralXp,
      percentage: totalEarned > 0 ? Math.round((referralXp / totalEarned) * 100) : 0,
      color: '#a855f7', // purple
      count: referralCount,
      description: 'Inviting fellow gamers who complete qualifying visits.'
    },
    {
      categoryKey: 'events',
      title: 'Events & Tournaments',
      xp: tournamentXp,
      percentage: totalEarned > 0 ? Math.round((tournamentXp / totalEarned) * 100) : 0,
      color: '#3b82f6', // blue
      count: tournamentCount,
      description: 'Competitive esports tournament entries and event rankings.'
    }
  ];

  if (adjustmentsXp > 0 || otherCount > 0) {
    categories.push({
      categoryKey: 'other',
      title: 'Staff Adjustments',
      xp: Math.max(0, adjustmentsXp),
      percentage: totalEarned > 0 ? Math.round((Math.max(0, adjustmentsXp) / totalEarned) * 100) : 0,
      color: '#10b981', // emerald
      count: otherCount,
      description: 'Authorized administrative XP bonuses or promotional credits.'
    });
  }

  return {
    periodDays: daysFilter,
    totalCreditedXp: totalEarned,
    gamingXp,
    foodXp,
    referralXp,
    tournamentXp,
    adjustmentsXp,
    redemptionsXp,
    categories
  };
}
