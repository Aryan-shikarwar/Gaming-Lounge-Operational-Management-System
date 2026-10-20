/**
 * Authoritative Customer Account Service
 * Phase 8.11: Customer account foundation, loyalty ledger, booking history,
 * active session monitoring, and authoritative session extension boundary.
 *
 * CRITICAL SAFETY RULES:
 * 1. Zero fake rewards or fabricated XP rules.
 * 2. XP is progression/status, never cash. No client-side XP mutation.
 * 3. Never invent station numbers if unassigned ("Station will be assigned by ESPL staff").
 * 4. Never trust client-provided extension prices.
 * 5. Payment boundary is strictly preserved (Razorpay parked).
 * 6. Machine-readable failure states: EXTENSION_NOT_CONFIGURED, PAYMENT_REQUIRED, etc.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import type { Database, BookingStatus, PaymentStatus, LoyaltyTier } from '../types/database.types';

const db = supabase as any;

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export interface CustomerLoyaltyTransaction {
  id: string;
  xpChange: number;
  actionType: string;
  referenceId: string | null;
  description: string;
  createdAt: string;
}

export interface CustomerLoyaltySummary {
  accountId: string | null;
  currentXp: number;
  lifetimeXp: number;
  tier: LoyaltyTier;
  configuredRateRupeesPerXp: number;
  hasConfiguredRewards: boolean;
  transactions: CustomerLoyaltyTransaction[];
}

export interface CustomerTicketInfo {
  id: string;
  ticketReference: string;
  tokenHash: string;
  status: string;
  expiresAt: string;
  redeemedAt: string | null;
  assignedResourceId: string | null;
}

export interface CustomerCheckInInfo {
  id: string;
  stationId: string;
  stationName: string | null;
  checkedInAt: string;
  status: string;
}

export interface CustomerBookingRecord {
  id: string;
  bookingCode: string;
  categoryId: string;
  categoryName: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  totalAmount: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  ticket: CustomerTicketInfo | null;
  checkIn: CustomerCheckInInfo | null;
  createdAt: string;
}

export interface ActiveSessionDetails {
  booking: CustomerBookingRecord;
  isActive: boolean;
  stationDisplay: string;
  startTime: string;
  endTime: string;
  remainingMinutes: number;
  elapsedMinutes: number;
  progressPercent: number;
  canExtend: boolean;
  statusLabel: string;
}

export interface ExtensionResult {
  success: boolean;
  code:
    | 'EXTENSION_ALLOWED'
    | 'EXTENSION_NOT_CONFIGURED'
    | 'BOOKING_NOT_FOUND'
    | 'UNAUTHORIZED'
    | 'INVALID_BOOKING_STATE'
    | 'EXTENSION_TOO_EARLY'
    | 'EXTENSION_NOT_AVAILABLE'
    | 'RESOURCE_CONFLICT'
    | 'INVALID_DURATION'
    | 'PAYMENT_REQUIRED'
    | 'INTERNAL_ERROR';
  message: string;
  extensionMinutes?: number;
  extensionPrice?: number;
  newEndTime?: string;
}

/**
 * Fallback category name resolver when category relation is not populated.
 */
function getFallbackCategoryName(categoryId: string, slug?: string): string {
  if (slug === 'ps5' || categoryId.toLowerCase().includes('ps5')) return 'PlayStation 5 Lounge';
  if (slug === 'ps4' || categoryId.toLowerCase().includes('ps4')) return 'PlayStation 4 Arena';
  if (slug === 'pool' || categoryId.toLowerCase().includes('pool')) return 'Tournament Pool Table';
  return 'ESPL Gaming Session';
}

/**
 * 1. Profile Service
 */
export async function getCustomerProfile(userId: string): Promise<ProfileRow | null> {
  if (!isSupabaseConfigured() || !userId) return null;

  try {
    const { data, error } = await db
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.warn('Could not fetch customer profile:', error.message);
      return null;
    }
    return data;
  } catch (err) {
    console.error('Error fetching customer profile:', err);
    return null;
  }
}

export async function updateCustomerProfile(
  userId: string,
  updates: {
    fullName?: string;
    gamerTag?: string;
    phone?: string;
    avatarUrl?: string;
  }
): Promise<{ success: boolean; message: string; profile?: ProfileRow }> {
  if (!isSupabaseConfigured()) {
    return { success: false, message: 'Database connection is not configured.' };
  }

  try {
    const updatePayload: Record<string, any> = {};
    if (updates.fullName !== undefined) updatePayload.full_name = updates.fullName.trim();
    if (updates.gamerTag !== undefined) updatePayload.gamer_tag = updates.gamerTag.trim();
    if (updates.phone !== undefined) updatePayload.phone = updates.phone.trim() || null;
    if (updates.avatarUrl !== undefined) updatePayload.avatar_url = updates.avatarUrl.trim() || null;

    // Never permit role changes from customer side
    delete updatePayload.role;
    delete updatePayload.id;

    const { data, error } = await db
      .from('profiles')
      .update(updatePayload)
      .eq('id', userId)
      .select('*')
      .single();

    if (error) {
      return { success: false, message: error.message };
    }

    return {
      success: true,
      message: 'Profile updated successfully.',
      profile: data
    };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Failed to update profile.' };
  }
}

/**
 * 2. Loyalty / XP Service
 */
export async function getCustomerLoyalty(userId: string): Promise<CustomerLoyaltySummary> {
  const defaultRate = 10; // Baseline configurable default from migration 01

  if (!isSupabaseConfigured() || !userId) {
    return {
      accountId: null,
      currentXp: 0,
      lifetimeXp: 0,
      tier: 'bronze',
      configuredRateRupeesPerXp: defaultRate,
      hasConfiguredRewards: false,
      transactions: []
    };
  }

  try {
    // 1. Fetch loyalty account
    const { data: account, error: accountErr } = await db
      .from('loyalty_accounts')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (accountErr) {
      console.warn('Loyalty account fetch error:', accountErr.message);
    }

    // 2. Fetch configurable XP rate from business settings
    let configuredRate = defaultRate;
    try {
      const { data: settingsRow } = await db
        .from('business_settings')
        .select('value')
        .eq('key', 'financial_defaults')
        .maybeSingle();

      const val = (settingsRow as any)?.value;
      if (val && typeof val.xp_rate_rupees_per_xp === 'number' && val.xp_rate_rupees_per_xp > 0) {
        configuredRate = val.xp_rate_rupees_per_xp;
      }
    } catch {
      // Fallback to default
    }

    // 3. Check if rewards catalog has active items
    let hasRewards = false;
    try {
      const { data: rewardsData } = await db
        .from('rewards')
        .select('id')
        .eq('is_active', true)
        .limit(1);

      hasRewards = Boolean(rewardsData && rewardsData.length > 0);
    } catch {
      hasRewards = false;
    }

    // 4. Fetch transactions if account exists
    const transactions: CustomerLoyaltyTransaction[] = [];
    if (account?.id) {
      const { data: txns, error: txnErr } = await db
        .from('loyalty_transactions')
        .select('*')
        .eq('account_id', account.id)
        .order('created_at', { ascending: false })
        .limit(20);

      if (!txnErr && txns) {
        for (const t of txns) {
          // Handle both xp_change (live DB) and amount_xp (type fallback)
          const change = typeof (t as any).xp_change === 'number'
            ? (t as any).xp_change
            : (typeof (t as any).amount_xp === 'number' ? (t as any).amount_xp : 0);

          transactions.push({
            id: t.id,
            xpChange: change,
            actionType: t.action_type,
            referenceId: t.reference_id,
            description: t.description || 'Loyalty activity',
            createdAt: t.created_at
          });
        }
      }
    }

    return {
      accountId: account?.id || null,
      currentXp: account?.current_xp ?? 0,
      lifetimeXp: account?.lifetime_xp ?? 0,
      tier: account?.tier ?? 'bronze',
      configuredRateRupeesPerXp: configuredRate,
      hasConfiguredRewards: hasRewards,
      transactions
    };
  } catch (err) {
    console.error('Error fetching customer loyalty:', err);
    return {
      accountId: null,
      currentXp: 0,
      lifetimeXp: 0,
      tier: 'bronze',
      configuredRateRupeesPerXp: defaultRate,
      hasConfiguredRewards: false,
      transactions: []
    };
  }
}

/**
 * 3. Booking History Service
 */
export async function getCustomerBookings(userId: string): Promise<CustomerBookingRecord[]> {
  if (!isSupabaseConfigured() || !userId) return [];

  try {
    // 1. Fetch bookings owned by current user
    const { data: bookingsData, error: bookingsErr } = await db
      .from('bookings')
      .select('*')
      .eq('customer_id', userId)
      .order('start_time', { ascending: false });

    if (bookingsErr || !bookingsData || bookingsData.length === 0) {
      return [];
    }

    const bookingIds = bookingsData.map((b: any) => b.id);

    // 2. Parallel fetch associated categories, tickets, and check-ins
    const [categoriesRes, ticketsRes, checkInsRes] = await Promise.all([
      db.from('station_categories').select('id, name, slug'),
      db.from('booking_tickets').select('*').in('booking_id', bookingIds),
      db.from('check_ins').select('*').in('booking_id', bookingIds)
    ]);

    const categoryMap = new Map<string, string>();
    if (categoriesRes.data) {
      for (const cat of categoriesRes.data) {
        categoryMap.set(cat.id, cat.name);
      }
    }

    const ticketMap = new Map<string, CustomerTicketInfo>();
    if (ticketsRes.data) {
      for (const t of ticketsRes.data) {
        ticketMap.set(t.booking_id, {
          id: t.id,
          ticketReference: t.ticket_reference,
          tokenHash: t.token_hash,
          status: t.status,
          expiresAt: t.expires_at,
          redeemedAt: t.redeemed_at,
          assignedResourceId: t.assigned_resource_id
        });
      }
    }

    // Station names for check-ins if available
    const checkInStationIds = (checkInsRes.data || [])
      .map((c: any) => c.station_id)
      .filter(Boolean);

    let stationMap = new Map<string, string>();
    if (checkInStationIds.length > 0) {
      const { data: stationsData } = await db
        .from('stations')
        .select('id, name, station_code')
        .in('id', checkInStationIds);

      if (stationsData) {
        for (const st of stationsData) {
          stationMap.set(st.id, st.name || st.station_code);
        }
      }
    }

    const checkInMap = new Map<string, CustomerCheckInInfo>();
    if (checkInsRes.data) {
      for (const c of checkInsRes.data) {
        checkInMap.set(c.booking_id, {
          id: c.id,
          stationId: c.station_id,
          stationName: stationMap.get(c.station_id) || null,
          checkedInAt: c.checked_in_at,
          status: c.status
        });
      }
    }

    // 3. Assemble structured records
    return bookingsData.map((b: any) => {
      const catName = categoryMap.get(b.category_id) || getFallbackCategoryName(b.category_id);
      return {
        id: b.id,
        bookingCode: b.booking_code,
        categoryId: b.category_id,
        categoryName: catName,
        startTime: b.start_time,
        endTime: b.end_time,
        durationMinutes: b.duration_minutes,
        totalAmount: Number(b.total_amount),
        status: b.status,
        paymentStatus: b.payment_status,
        ticket: ticketMap.get(b.id) || null,
        checkIn: checkInMap.get(b.id) || null,
        createdAt: b.created_at
      };
    });
  } catch (err) {
    console.error('Error fetching customer bookings:', err);
    return [];
  }
}

/**
 * 4. Active / Current Session Resolver
 * Evaluates whether the customer is currently in an active or impending session.
 */
export function resolveActiveSession(
  bookings: CustomerBookingRecord[],
  currentDate: Date = new Date()
): ActiveSessionDetails | null {
  if (!bookings || bookings.length === 0) return null;

  const nowMs = currentDate.getTime();

  for (const b of bookings) {
    // Only confirmed, checked_in, or in_progress sessions can be active
    const isSessionState =
      b.status === 'checked_in' ||
      b.status === 'in_progress' ||
      b.status === 'confirmed';

    if (!isSessionState) continue;

    const startMs = new Date(b.startTime).getTime();
    const endMs = new Date(b.endTime).getTime();

    // Active session window: starts within 15 minutes before slot or currently in slot
    // Plus a 5-minute buffer after scheduled end time for staff closeout
    const isWithinWindow =
      nowMs >= startMs - 15 * 60 * 1000 &&
      nowMs <= endMs + 5 * 60 * 1000;

    // Or if check-in status is explicitly active
    const hasActiveCheckIn = b.checkIn && b.checkIn.status === 'active';

    if (isWithinWindow || hasActiveCheckIn) {
      const totalMinutes = Math.max(1, Math.round((endMs - startMs) / (60 * 1000)));
      const elapsedMinutes = Math.max(0, Math.round((nowMs - startMs) / (60 * 1000)));
      const remainingMinutes = Math.max(0, Math.round((endMs - nowMs) / (60 * 1000)));
      const progressPercent = Math.min(100, Math.max(0, Math.round((elapsedMinutes / totalMinutes) * 100)));

      let stationDisplay = 'Station will be assigned by ESPL staff';
      if (b.checkIn?.stationName) {
        stationDisplay = b.checkIn.stationName;
      } else if (b.ticket?.assignedResourceId) {
        stationDisplay = `Station #${b.ticket.assignedResourceId.substring(0, 6).toUpperCase()}`;
      }

      // Eligibility for extension:
      // - Must not be cancelled/completed/expired
      // - Session must still have some time or be in grace period
      const canExtend =
        b.status !== 'cancelled' &&
        b.status !== 'completed' &&
        b.status !== 'expired' &&
        b.status !== 'no_show';

      let statusLabel = 'ACTIVE SESSION';
      if (b.status === 'confirmed' && nowMs < startMs) {
        statusLabel = 'STARTING SOON';
      } else if (remainingMinutes === 0 && nowMs > endMs) {
        statusLabel = 'SESSION EXPIRING';
      }

      return {
        booking: b,
        isActive: true,
        stationDisplay,
        startTime: b.startTime,
        endTime: b.endTime,
        remainingMinutes,
        elapsedMinutes,
        progressPercent,
        canExtend,
        statusLabel
      };
    }
  }

  return null;
}

/**
 * 5. Authoritative Session Extension Flow
 *
 * Checks database configuration and invokes public.extend_booking_session.
 * If extension is not configured or payments are parked, returns machine-readable
 * safe error code rather than fabricating prices or simulating payment success.
 */
export async function requestSessionExtension(
  bookingId: string,
  extensionMinutes: number
): Promise<ExtensionResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      code: 'INTERNAL_ERROR',
      message: 'Database connection is not configured.'
    };
  }

  if (!bookingId || !extensionMinutes || extensionMinutes <= 0) {
    return {
      success: false,
      code: 'INVALID_DURATION',
      message: 'Invalid extension duration requested.'
    };
  }

  try {
    // 1. Check if session_extension_rules is configured in business_settings
    try {
      const { data: extSetting } = await db
        .from('business_settings')
        .select('value')
        .eq('key', 'session_extension_rules')
        .maybeSingle();

      if (!extSetting || !(extSetting as any).value || !(extSetting as any).value?.is_active) {
        return {
          success: false,
          code: 'EXTENSION_NOT_CONFIGURED',
          message:
            'Session extension is currently unavailable. Lounge management has not configured extension pricing or rules.'
        };
      }
    } catch {
      // Proceed to RPC execution
    }

    // 2. Invoke authoritative stored procedure public.extend_booking_session
    const { data, error } = await db.rpc('extend_booking_session', {
      p_booking_id: bookingId,
      p_extension_minutes: extensionMinutes,
      p_is_staff_override: false,
      p_staff_notes: null
    });

    if (error) {
      // If RPC is not yet created in live DB (Migration 07 candidate pending authorization)
      if (error.code === '42883' || error.message.includes('function') || error.code === 'PGRST202') {
        return {
          success: false,
          code: 'EXTENSION_NOT_CONFIGURED',
          message:
            'Session extension is currently unavailable. Lounge management has not configured extension pricing or rules.'
        };
      }

      return {
        success: false,
        code: 'INTERNAL_ERROR',
        message: error.message
      };
    }

    const res = data as any;
    if (!res) {
      return {
        success: false,
        code: 'INTERNAL_ERROR',
        message: 'No response received from extension processor.'
      };
    }

    return {
      success: Boolean(res.success),
      code: res.code || (res.success ? 'EXTENSION_ALLOWED' : 'INTERNAL_ERROR'),
      message: res.message || (res.success ? 'Session extended successfully.' : 'Unable to extend session.'),
      extensionMinutes: res.extension_minutes,
      extensionPrice: res.extension_price,
      newEndTime: res.new_end_time
    };
  } catch (err: any) {
    console.error('Error invoking session extension:', err);
    return {
      success: false,
      code: 'INTERNAL_ERROR',
      message: err?.message || 'An unexpected error occurred during extension request.'
    };
  }
}
