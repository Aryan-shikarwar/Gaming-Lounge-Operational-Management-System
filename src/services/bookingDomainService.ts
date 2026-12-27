/**
 * Authoritative Booking Domain Service
 * Production service layer for ArenaOS reservations, pricing integrity, and 10-minute holds.
 * 
 * CORE PRINCIPLE:
 * The frontend must NEVER be the authority for final price. Displayed estimates
 * are provided for UX, but all booking creation is verified against server-side
 * database pricing and capacity constraints.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { ARENAOS_MENU_ITEMS, type MenuItem } from '../config/arenaosData';
import { sha256Hex } from '../lib/ticketSecurity';

// Safe internal database client wrapper for dynamic queries & RPC execution
const db = supabase as any;

const DEMO_BOOKINGS_STORAGE_KEY = 'espl_demo_bookings';

export function getStoredDemoBookings(): BookingDetails[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = sessionStorage.getItem(DEMO_BOOKINGS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveDemoBooking(booking: BookingDetails): void {
  if (typeof window === 'undefined') return;
  try {
    const list = getStoredDemoBookings();
    const updated = [booking, ...list.filter((b) => b.bookingCode !== booking.bookingCode)];
    sessionStorage.setItem(DEMO_BOOKINGS_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // sessionStorage quota fallback
  }
}

export function findDemoBooking(codeOrRef: string): BookingDetails | null {
  if (!codeOrRef) return null;
  const norm = codeOrRef.trim().toUpperCase();
  const trimmed = codeOrRef.trim();
  const list = getStoredDemoBookings();
  return (
    list.find(
      (b) =>
        b.bookingCode.toUpperCase() === norm ||
        (b.ticketReference && b.ticketReference.toUpperCase() === norm) ||
        b.verificationToken === trimmed ||
        (b.tokenHash && b.tokenHash.toLowerCase() === trimmed.toLowerCase())
    ) || null
  );
}

export interface StationCategoryItem {
  id: string;
  slug: 'ps5' | 'ps4' | 'pool';
  name: string;
  description: string | null;
  display_order: number;
}

export interface PricingRate {
  durationMinutes: 30 | 60;
  basePrice: number;
}

export interface PeripheralAddon {
  id: string;
  name: string;
  description: string | null;
  price: number;
  applicableCategorySlug?: string;
}

export interface BookingSubmissionPayload {
  categorySlug: 'ps5' | 'ps4' | 'pool';
  durationMinutes: 30 | 60;
  startTime: string; // ISO 8601 string
  guestName: string;
  guestPhone: string;
  guestEmail?: string;
  extraControllersCount: number;
  hasSteeringWheel: boolean;
  selectedFoodItemIds: string[];
  isDemo?: boolean;
}

export interface BookingEstimation {
  baseStationAmount: number;
  addonsAmount: number;
  foodAmount: number;
  totalAmount: number;
  breakdown: {
    stationLabel: string;
    controllerAddonTotal: number;
    wheelAddonTotal: number;
    foodItems: Array<{ id: string; name: string; price: number }>;
  };
}

export interface AvailabilityCheckResult {
  categorySlug: string;
  isConfigured: boolean;
  totalStations: number;
  availableSlots: number;
  isAvailable: boolean;
  message?: string;
}

export interface PendingBookingResult {
  success: boolean;
  bookingId?: string;
  bookingCode?: string;
  ticketReference?: string;
  totalAmount?: number;
  holdExpiresAt?: string;
  startTime?: string;
  endTime?: string;
  durationMinutes?: number;
  categoryName?: string;
  categorySlug?: string;
  guestName?: string;
  guestPhone?: string;
  errorCode?: string;
  message?: string;
}

export interface BookingDetails {
  bookingId: string;
  bookingCode: string;
  status: 'pending' | 'payment_pending' | 'confirmed' | 'checked_in' | 'in_progress' | 'completed' | 'cancelled' | 'no_show' | 'expired';
  paymentStatus: 'unpaid' | 'paid' | 'refunded' | 'failed' | 'cancelled';
  categoryName: string;
  categorySlug: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  baseStationAmount: number;
  addonsAmount: number;
  foodAmount: number;
  totalAmount: number;
  guestName: string;
  guestPhone: string;
  holdExpiresAt: string | null;
  isHoldExpired: boolean;
  createdAt: string;
  ticketReference?: string | null;
  ticketStatus?: string | null;
  verificationToken?: string | null;
  assignedStationName?: string | null;
  categoryId?: string;
  tokenHash?: string | null;
  isDemo?: boolean;
}

/**
 * Baseline Authoritative Pricing Matrix (Verified from Client Material)
 * Used as fallback and for instant client-side estimation UI.
 */
export const AUTHORITATIVE_RATES: Record<'ps5' | 'ps4' | 'pool', Record<30 | 60, number>> = {
  ps5: { 30: 70, 60: 120 },
  ps4: { 30: 60, 60: 100 },
  pool: { 30: 100, 60: 180 }
};

export const ADDON_RATES = {
  extraController: 30,
  steeringWheel: 50 // PS5 only
};

// ==============================================================================
// 1. DATA ACCESS METHODS
// ==============================================================================

export async function fetchStationCategories(): Promise<StationCategoryItem[]> {
  const fallback: StationCategoryItem[] = [
    { id: '11111111-1111-1111-1111-111111111111', slug: 'ps5', name: 'PlayStation 5', description: 'Next-Gen Ultra 4K HDR Gaming Stations', display_order: 1 },
    { id: '22222222-2222-2222-2222-222222222222', slug: 'ps4', name: 'PlayStation 4', description: 'Classic Competitive Multiplayer & Couch Co-op', display_order: 2 },
    { id: '33333333-3333-3333-3333-333333333333', slug: 'pool', name: 'Tournament Pool', description: 'Precision Regulation Slate 8-Ball & 9-Ball Tables', display_order: 3 }
  ];

  if (!isSupabaseConfigured()) return fallback;

  try {
    const { data, error } = await db
      .from('station_categories')
      .select('id, slug, name, description, display_order')
      .eq('is_active', true)
      .order('display_order', { ascending: true });

    if (error || !data || data.length === 0) return fallback;
    return data as StationCategoryItem[];
  } catch {
    return fallback;
  }
}

export async function fetchConfiguredStationCategories(): Promise<StationCategoryItem[]> {
  if (!isSupabaseConfigured()) {
    throw new Error('Station categories are unavailable because Supabase is not configured.');
  }

  const { data, error } = await db
    .from('station_categories')
    .select('id, slug, name, description, display_order')
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  if (error) {
    throw new Error(`Failed to load configured station categories: ${error.message}`);
  }
  if (!data) {
    throw new Error('Station category query returned no data.');
  }

  return data as StationCategoryItem[];
}

export async function fetchStationAddons(categorySlug?: string): Promise<PeripheralAddon[]> {
  const fallbackAddons: PeripheralAddon[] = [
    {
      id: 'addon-ctrl',
      name: 'Extra Controller',
      description: 'Additional DualSense or DualShock 4 wireless controller for multiplayer',
      price: 30
    },
    {
      id: 'addon-wheel',
      name: 'Steering Wheel Rig',
      description: 'Force-feedback racing wheel and pedal cockpit setup for Gran Turismo (PS5 only)',
      price: 50,
      applicableCategorySlug: 'ps5'
    }
  ];

  let addons = fallbackAddons;

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await db
        .from('station_addons')
        .select('id, name, description, price')
        .eq('is_active', true);

      if (!error && data && data.length > 0) {
        addons = data.map((d: any) => ({
          id: d.id,
          name: d.name,
          description: d.description,
          price: Number(d.price),
          applicableCategorySlug: d.name?.toLowerCase().includes('steering') ? 'ps5' : undefined
        }));
      }
    } catch {
      // Use fallback
    }
  }

  if (categorySlug && categorySlug !== 'ps5') {
    // Steering wheel is only compatible with PS5
    return addons.filter((a) => !a.name.toLowerCase().includes('steering'));
  }

  return addons;
}

// ==============================================================================
// 2. CLIENT-SIDE UX ESTIMATION HELPER (NON-AUTHORITATIVE PREVIEW ONLY)
// ==============================================================================

export function calculateEstimatedPrice(payload: {
  categorySlug: 'ps5' | 'ps4' | 'pool';
  durationMinutes: 30 | 60;
  extraControllersCount: number;
  hasSteeringWheel: boolean;
  selectedFoodItemIds: string[];
}): BookingEstimation {
  const baseStationAmount = AUTHORITATIVE_RATES[payload.categorySlug][payload.durationMinutes] || 120;
  
  const controllerTotal = payload.extraControllersCount * ADDON_RATES.extraController;
  const wheelTotal = (payload.hasSteeringWheel && payload.categorySlug === 'ps5') ? ADDON_RATES.steeringWheel : 0;
  const addonsAmount = controllerTotal + wheelTotal;

  const foodItems = payload.selectedFoodItemIds
    .map((id) => ARENAOS_MENU_ITEMS.find((m) => m.id === id))
    .filter((m): m is MenuItem => Boolean(m))
    .map((m) => ({ id: m.id, name: m.name, price: m.price }));

  const foodAmount = foodItems.reduce((acc, item) => acc + item.price, 0);
  const totalAmount = baseStationAmount + addonsAmount + foodAmount;

  const stationName = payload.categorySlug === 'ps5' ? 'PlayStation 5' : payload.categorySlug === 'ps4' ? 'PlayStation 4' : 'Tournament Pool';

  return {
    baseStationAmount,
    addonsAmount,
    foodAmount,
    totalAmount,
    breakdown: {
      stationLabel: `${stationName} (${payload.durationMinutes} Mins)`,
      controllerAddonTotal: controllerTotal,
      wheelAddonTotal: wheelTotal,
      foodItems
    }
  };
}

// ==============================================================================
// 3. AVAILABILITY CHECK ENGINE
// ==============================================================================

export async function checkSlotAvailability(
  categorySlug: 'ps5' | 'ps4' | 'pool',
  startTime: string,
  durationMinutes: 30 | 60
): Promise<AvailabilityCheckResult> {
  const start = new Date(startTime);
  const end = new Date(start.getTime() + durationMinutes * 60000);

  if (!isSupabaseConfigured()) {
    // Preview Mode: Local capacity simulation
    return {
      categorySlug,
      isConfigured: true,
      totalStations: 4,
      availableSlots: 4,
      isAvailable: true,
      message: 'Local Preview Availability'
    };
  }

  try {
    // 1. Try invoking database RPC if migration 04 is applied
    const { data: rpcData, error: rpcError } = await db.rpc('get_category_slot_availability', {
      p_category_slug: categorySlug,
      p_start_time: start.toISOString(),
      p_end_time: end.toISOString()
    });

    if (!rpcError && rpcData) {
      return rpcData as AvailabilityCheckResult;
    }

    // 2. Direct fallback query if RPC is not yet registered
    const { data: category } = await db
      .from('station_categories')
      .select('id')
      .eq('slug', categorySlug)
      .maybeSingle();

    if (!category) {
      return {
        categorySlug,
        isConfigured: false,
        totalStations: 0,
        availableSlots: 0,
        isAvailable: false,
        message: 'Station category not found in database.'
      };
    }

    const { count: totalStations } = await db
      .from('stations')
      .select('*', { count: 'exact', head: true })
      .eq('category_id', category.id)
      .eq('is_active', true);

    const stationCount = totalStations ?? 0;

    if (stationCount === 0) {
      return {
        categorySlug,
        isConfigured: false,
        totalStations: 0,
        availableSlots: 0,
        isAvailable: false,
        message: 'Physical station inventory is being configured by lounge management.'
      };
    }

    // Count overlapping active bookings
    const { count: activeBookings } = await db
      .from('bookings')
      .select('*', { count: 'exact', head: true })
      .eq('category_id', category.id)
      .not('status', 'in', '("cancelled","no_show","expired")')
      .lt('start_time', end.toISOString())
      .gt('end_time', start.toISOString());

    const activeCount = activeBookings ?? 0;
    const availableSlots = Math.max(0, stationCount - activeCount);

    return {
      categorySlug,
      isConfigured: true,
      totalStations: stationCount,
      availableSlots,
      isAvailable: availableSlots > 0
    };
  } catch (err) {
    console.warn('Availability check failed, reporting unconfigured:', err);
    return {
      categorySlug,
      isConfigured: false,
      totalStations: 0,
      availableSlots: 0,
      isAvailable: false,
      message: 'Failed to verify slot availability.'
    };
  }
}

// ==============================================================================
// 4. ATOMIC PENDING BOOKING CREATION WITH 10-MINUTE HOLD
// ==============================================================================

export async function createPendingBooking(
  payload: BookingSubmissionPayload
): Promise<PendingBookingResult> {
  const start = new Date(payload.startTime);
  const end = new Date(start.getTime() + payload.durationMinutes * 60000);
  const now = new Date();
  const holdExpiresAt = new Date(now.getTime() + 10 * 60000).toISOString();

  // Validate basic constraints
  if (!payload.guestName.trim()) {
    return { success: false, errorCode: 'INVALID_NAME', message: 'Player name is required.' };
  }
  if (!payload.guestPhone.trim()) {
    return { success: false, errorCode: 'INVALID_PHONE', message: 'Phone number is required.' };
  }

  // Fallback / Explicit Demo Mode Simulation
  if (payload.isDemo || !isSupabaseConfigured()) {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const dateStr = start.toISOString().slice(2, 10).replace(/-/g, '');
    const bookingCode = `DEMO-BKG-${dateStr}-${randomSuffix}`;
    const ticketReference = `DEMO-TCK-${randomSuffix}-${payload.categorySlug.toUpperCase()}`;

    let token = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint8Array(32);
      crypto.getRandomValues(arr);
      token = Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
    } else {
      token = Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    }

    const tokenHash = await sha256Hex(token);

    const estimate = calculateEstimatedPrice({
      categorySlug: payload.categorySlug,
      durationMinutes: payload.durationMinutes,
      extraControllersCount: payload.extraControllersCount,
      hasSteeringWheel: payload.hasSteeringWheel,
      selectedFoodItemIds: payload.selectedFoodItemIds
    });

    const categoryNames: Record<string, string> = {
      ps5: 'PlayStation 5',
      ps4: 'PlayStation 4',
      pool: 'Tournament Pool'
    };

    const demoBooking: BookingDetails = {
      bookingId: `demo-${Date.now()}`,
      bookingCode,
      status: 'confirmed',
      paymentStatus: 'paid',
      categoryName: categoryNames[payload.categorySlug] || payload.categorySlug.toUpperCase(),
      categorySlug: payload.categorySlug,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      durationMinutes: payload.durationMinutes,
      baseStationAmount: estimate.baseStationAmount,
      addonsAmount: estimate.addonsAmount,
      foodAmount: estimate.foodAmount,
      totalAmount: estimate.totalAmount,
      guestName: payload.guestName.trim(),
      guestPhone: payload.guestPhone.trim(),
      holdExpiresAt,
      isHoldExpired: false,
      createdAt: now.toISOString(),
      ticketReference,
      ticketStatus: 'issued',
      verificationToken: token,
      tokenHash,
      categoryId: `demo-cat-${payload.categorySlug}`,
      isDemo: true
    };

    saveDemoBooking(demoBooking);

    return {
      success: true,
      bookingId: demoBooking.bookingId,
      bookingCode,
      ticketReference,
      totalAmount: estimate.totalAmount,
      holdExpiresAt,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      durationMinutes: payload.durationMinutes,
      categoryName: demoBooking.categoryName,
      categorySlug: payload.categorySlug,
      guestName: payload.guestName,
      guestPhone: payload.guestPhone
    };
  }

  try {
    // 1. Try atomic database RPC
    const { data: rpcResult, error: rpcError } = await db.rpc('create_pending_booking', {
      p_category_slug: payload.categorySlug,
      p_duration_minutes: payload.durationMinutes,
      p_start_time: start.toISOString(),
      p_guest_name: payload.guestName.trim(),
      p_guest_phone: payload.guestPhone.trim(),
      p_guest_email: payload.guestEmail?.trim() || null,
      p_extra_controllers: payload.extraControllersCount,
      p_has_steering_wheel: payload.hasSteeringWheel,
      p_food_item_ids: payload.selectedFoodItemIds
    });

    if (!rpcError && rpcResult) {
      if (rpcResult.success) {
        return {
          success: true,
          bookingId: rpcResult.booking_id,
          bookingCode: rpcResult.booking_code,
          totalAmount: rpcResult.total_amount,
          holdExpiresAt: rpcResult.hold_expires_at,
          startTime: rpcResult.start_time,
          endTime: rpcResult.end_time,
          durationMinutes: rpcResult.duration_minutes,
          categoryName: rpcResult.category_name,
          categorySlug: rpcResult.category_slug,
          guestName: rpcResult.guest_name,
          guestPhone: rpcResult.guest_phone
        };
      }
      return {
        success: false,
        errorCode: rpcResult.error_code,
        message: rpcResult.message
      };
    }

    // 2. Direct fallback insert if RPC is not yet present on live database
    const { data: category } = await db
      .from('station_categories')
      .select('id, name')
      .eq('slug', payload.categorySlug)
      .maybeSingle();

    if (!category) {
      return { success: false, errorCode: 'INVALID_CATEGORY', message: 'Station category not found.' };
    }

    // Compute Authoritative Prices
    const { data: priceTier } = await db
      .from('pricing_tiers')
      .select('base_price')
      .eq('category_id', category.id)
      .eq('duration_minutes', payload.durationMinutes)
      .eq('is_active', true)
      .maybeSingle();

    const baseStationAmount = priceTier?.base_price ? Number(priceTier.base_price) : AUTHORITATIVE_RATES[payload.categorySlug][payload.durationMinutes];
    const addonsAmount = (payload.extraControllersCount * ADDON_RATES.extraController) + 
      ((payload.hasSteeringWheel && payload.categorySlug === 'ps5') ? ADDON_RATES.steeringWheel : 0);
    
    let foodAmount = 0;
    if (payload.selectedFoodItemIds.length > 0) {
      const { data: foodRows } = await db
        .from('menu_items')
        .select('price')
        .in('id', payload.selectedFoodItemIds);
      if (foodRows) {
        foodAmount = foodRows.reduce((sum: number, item: any) => sum + Number(item.price), 0);
      }
    }

    const totalAmount = baseStationAmount + addonsAmount + foodAmount;
    const randomCodeSuffix = Math.floor(1000 + Math.random() * 9000);
    const bookingCode = `ARENAOS-BKG-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${randomCodeSuffix}`;

    const { data: bookingRow, error: insertError } = await db
      .from('bookings')
      .insert({
        booking_code: bookingCode,
        category_id: category.id,
        guest_name: payload.guestName.trim(),
        guest_phone: payload.guestPhone.trim(),
        guest_email: payload.guestEmail?.trim() || null,
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        duration_minutes: payload.durationMinutes,
        base_station_amount: baseStationAmount,
        addons_amount: addonsAmount,
        food_amount: foodAmount,
        discount_amount: 0,
        total_amount: totalAmount,
        status: 'pending',
        payment_status: 'unpaid',
        hold_expires_at: holdExpiresAt
      })
      .select('id')
      .single();

    if (insertError) {
      console.warn('Booking insertion error:', insertError);
      return {
        success: false,
        errorCode: 'SLOT_CONFLICT',
        message: 'Could not lock reservation slot. Please try another time window.'
      };
    }

    return {
      success: true,
      bookingId: bookingRow.id,
      bookingCode,
      totalAmount,
      holdExpiresAt,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      durationMinutes: payload.durationMinutes,
      categoryName: category.name,
      categorySlug: payload.categorySlug,
      guestName: payload.guestName,
      guestPhone: payload.guestPhone
    };
  } catch (err: any) {
    return {
      success: false,
      errorCode: 'UNEXPECTED_ERROR',
      message: err?.message || 'An unexpected error occurred while creating your reservation.'
    };
  }
}

// ==============================================================================
// 5. QUERY BOOKING BY CODE (GUEST & AUTHENTICATED)
// ==============================================================================

export async function getBookingByCode(
  bookingCode: string,
  guestPhone?: string
): Promise<{ success: boolean; booking?: BookingDetails; error?: string }> {
  const demo = findDemoBooking(bookingCode);
  if (demo) {
    const isHoldExpired = demo.holdExpiresAt ? new Date(demo.holdExpiresAt).getTime() <= Date.now() : false;
    return {
      success: true,
      booking: {
        ...demo,
        isHoldExpired
      }
    };
  }

  if (!isSupabaseConfigured()) {
    // Preview Mode Mock
    const now = new Date();
    const holdExpiresAt = new Date(now.getTime() + 8 * 60000).toISOString();
    return {
      success: true,
      booking: {
        bookingId: 'mock-bkg-id',
        bookingCode,
        status: 'pending',
        paymentStatus: 'unpaid',
        categoryName: 'PlayStation 5',
        categorySlug: 'ps5',
        startTime: now.toISOString(),
        endTime: new Date(now.getTime() + 60 * 60000).toISOString(),
        durationMinutes: 60,
        baseStationAmount: 120,
        addonsAmount: 30,
        foodAmount: 140,
        totalAmount: 290,
        guestName: 'Gamer One',
        guestPhone: guestPhone || '9876543210',
        holdExpiresAt,
        isHoldExpired: false,
        createdAt: now.toISOString()
      }
    };
  }

  try {
    const { data, error } = await db.rpc('get_booking_by_code', {
      p_booking_code: bookingCode,
      p_guest_phone: guestPhone
    });

    if (!error && data) {
      if (!data.success) {
        return { success: false, error: data.message || 'Unauthorized access or booking not found.' };
      }

      let ticketReference: string | null = null;
      let ticketStatus: string | null = null;
      try {
        const { data: tRow } = await db
          .from('booking_tickets')
          .select('ticket_reference, status')
          .eq('booking_id', data.booking_id)
          .maybeSingle();
        if (tRow) {
          ticketReference = tRow.ticket_reference;
          ticketStatus = tRow.status;
        }
      } catch {
        // Ignored if tickets are not accessible
      }

      return {
        success: true,
        booking: {
          bookingId: data.booking_id,
          bookingCode: data.booking_code,
          status: data.status,
          paymentStatus: data.payment_status,
          categoryName: data.category_name,
          categorySlug: data.category_slug,
          startTime: data.start_time,
          endTime: data.end_time,
          durationMinutes: data.duration_minutes,
          baseStationAmount: Number(data.base_station_amount),
          addonsAmount: Number(data.addons_amount),
          foodAmount: Number(data.food_amount),
          totalAmount: Number(data.total_amount),
          guestName: data.guest_name,
          guestPhone: data.guest_phone,
          holdExpiresAt: data.hold_expires_at,
          isHoldExpired: Boolean(data.is_hold_expired),
          createdAt: data.created_at,
          ticketReference,
          ticketStatus
        }
      };
    }

    // Direct select fallback with strict authorization verification
    const { data: bRow, error: bError } = await db
      .from('bookings')
      .select('*, station_categories(name, slug)')
      .eq('booking_code', bookingCode)
      .maybeSingle();

    if (bError || !bRow) {
      return { success: false, error: 'Booking reference not found.' };
    }

    // Verify phone or auth ownership in fallback
    const { data: authData } = await db.auth.getUser();
    const currentUser = authData?.user;
    const isOwner = currentUser && bRow.customer_id === currentUser.id;
    const cleanedGuestPhone = guestPhone ? guestPhone.replace(/\D/g, '').slice(-10) : '';
    const cleanedRowPhone = bRow.guest_phone ? bRow.guest_phone.replace(/\D/g, '').slice(-10) : '';
    const isVerifiedGuest = cleanedGuestPhone !== '' && cleanedGuestPhone === cleanedRowPhone;

    if (!isOwner && !isVerifiedGuest) {
      return { success: false, error: 'Unauthorized access to booking record. Phone verification required.' };
    }

    const holdExp = bRow.hold_expires_at ? new Date(bRow.hold_expires_at) : null;
    const isHoldExpired = bRow.status === 'pending' && holdExp !== null && holdExp.getTime() < Date.now();

    let ticketReference: string | null = null;
    let ticketStatus: string | null = null;
    try {
      const { data: tRow } = await db
        .from('booking_tickets')
        .select('ticket_reference, status')
        .eq('booking_id', bRow.id)
        .maybeSingle();
      if (tRow) {
        ticketReference = tRow.ticket_reference;
        ticketStatus = tRow.status;
      }
    } catch {
      // Ignored if tickets are not accessible
    }

    return {
      success: true,
      booking: {
        bookingId: bRow.id,
        bookingCode: bRow.booking_code,
        status: isHoldExpired ? 'expired' : bRow.status,
        paymentStatus: bRow.payment_status,
        categoryName: bRow.station_categories?.name || 'Gaming Station',
        categorySlug: bRow.station_categories?.slug || 'ps5',
        startTime: bRow.start_time,
        endTime: bRow.end_time,
        durationMinutes: bRow.duration_minutes,
        baseStationAmount: Number(bRow.base_station_amount),
        addonsAmount: Number(bRow.addons_amount),
        foodAmount: Number(bRow.food_amount),
        totalAmount: Number(bRow.total_amount),
        guestName: bRow.guest_name,
        guestPhone: bRow.guest_phone,
        holdExpiresAt: bRow.hold_expires_at,
        isHoldExpired,
        createdAt: bRow.created_at,
        ticketReference,
        ticketStatus
      }
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to fetch booking details.' };
  }
}

// ==============================================================================
// 6. CANCEL PENDING UNPAID BOOKING
// ==============================================================================

export async function cancelPendingBooking(
  bookingCode: string,
  guestPhone?: string
): Promise<{ success: boolean; message: string }> {
  const demo = findDemoBooking(bookingCode);
  if (demo) {
    demo.status = 'cancelled';
    saveDemoBooking(demo);
    return { success: true, message: 'Reservation has been cancelled (Demo Pass).' };
  }

  if (!isSupabaseConfigured()) {
    return { success: true, message: 'Reservation has been cancelled (Local Preview).' };
  }

  try {
    const { data, error } = await db.rpc('cancel_pending_booking', {
      p_booking_code: bookingCode,
      p_guest_phone: guestPhone
    });

    if (!error && data) {
      if (!data.success) {
        return { success: false, message: data.message || 'Unauthorized cancellation request.' };
      }
      return { success: true, message: data.message };
    }

    // Direct update fallback with ownership check
    const { data: authData } = await db.auth.getUser();
    const currentUser = authData?.user;
    const cleanedGuestPhone = guestPhone ? guestPhone.replace(/\D/g, '').slice(-10) : '';

    let cancelQuery = db
      .from('bookings')
      .update({ status: 'cancelled' })
      .eq('booking_code', bookingCode)
      .eq('status', 'pending')
      .eq('payment_status', 'unpaid');

    if (currentUser) {
      cancelQuery = cancelQuery.eq('customer_id', currentUser.id);
    } else if (cleanedGuestPhone) {
      cancelQuery = cancelQuery.filter('guest_phone', 'ilike', `%${cleanedGuestPhone}%`);
    } else {
      return { success: false, message: 'Unauthorized: Owner login or phone verification required to cancel.' };
    }

    const { error: updError } = await cancelQuery;

    if (updError) {
      return { success: false, message: 'Could not cancel booking.' };
    }

    return { success: true, message: 'Booking has been successfully cancelled.' };
  } catch {
    return { success: false, message: 'Failed to communicate with booking engine.' };
  }
}

// ==============================================================================
// 7. BYPASS PAYMENT & MARK CONFIRMED (DEMO / GATEWAY BYPASS MODE)
// ==============================================================================

export async function bypassPaymentAndConfirmBooking(
  bookingCode: string,
  guestPhone?: string
): Promise<{ success: boolean; booking?: BookingDetails; message: string }> {
  // This simulation is strictly for local preview mode. Once a Supabase
  // backend is configured, only the server-side payment verification flow
  // may transition a booking to paid or issue a live ticket.
  if (isSupabaseConfigured()) {
    return {
      success: false,
      message: 'Preview payment simulation is disabled for connected environments. Complete payment through the verified gateway flow.'
    };
  }

  // 1. Check demo/local storage
  let booking = findDemoBooking(bookingCode);
  if (!booking) {
    const res = await getBookingByCode(bookingCode, guestPhone);
    if (res.success && res.booking) {
      booking = res.booking;
    }
  }

  if (booking) {
    booking.status = 'confirmed';
    booking.paymentStatus = 'paid';
    booking.ticketStatus = 'issued';
    if (!booking.ticketReference) {
      const rand = Math.floor(1000 + Math.random() * 9000);
      booking.ticketReference = `PASS-${rand}-${(booking.categorySlug || 'ArenaOS').toUpperCase()}`;
    }
    if (!booking.verificationToken) {
      booking.verificationToken = Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    }
    saveDemoBooking(booking);

    // Also attempt DB update if permitted
    if (isSupabaseConfigured() && !booking.isDemo) {
      try {
        await db
          .from('bookings')
          .update({ status: 'confirmed', payment_status: 'paid' })
          .eq('booking_code', bookingCode);
      } catch {
        // Local state updated
      }
    }

    return {
      success: true,
      booking,
      message: 'Preview payment simulated. No real payment was taken.'
    };
  }

  return {
    success: false,
    message: 'Booking not found.'
  };
}
