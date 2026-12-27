/**
 * Authoritative Staff Check-In & Station Assignment Service
 * Implements server-authoritative QR digital ticket redemption
 * and physical station assignment via Migration 06 RPC 'redeem_digital_ticket'.
 * 
 * SECURITY DIRECTIVES:
 * 1. The browser NEVER updates booking_tickets or check_ins directly.
 * 2. Staff identity is strictly derived from auth.uid() in Supabase session.
 * 3. Never invent stations or station inventory; the database is authoritative.
 * 4. Concurrency protections and GiST overlap constraints are enforced at the database layer.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { sha256Hex } from '../lib/ticketSecurity';
import { findDemoBooking, saveDemoBooking } from './bookingDomainService';

// Safe wrapper for database dynamic queries & RPC execution
const db = supabase as any;

export type TicketVerificationStatus =
  | 'VALID'
  | 'ALREADY_REDEEMED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'UNPAID'
  | 'INVALID'
  | 'UNAUTHENTICATED'
  | 'UNAUTHORIZED'
  | 'STATION_OCCUPIED'
  | 'STATION_SLOT_CONFLICT';

export interface StationResource {
  id: string;
  categoryId: string;
  stationCode: string;
  name: string;
  status: 'available' | 'occupied' | 'reserved' | 'maintenance' | 'offline';
  hardwareNotes?: string | null;
  isActive: boolean;
  displayOrder: number;
}

export interface VerifiedTicketDetails {
  ticketId: string;
  ticketReference: string;
  tokenHash: string;
  ticketStatus: string;
  issuedAt: string;
  expiresAt: string;
  redeemedAt?: string | null;
  redeemedBy?: string | null;
  assignedResourceId?: string | null;

  // Booking metrics
  bookingId: string;
  bookingCode: string;
  categoryName: string;
  categorySlug: string;
  categoryId: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  guestName: string;
  guestPhone: string;
  totalAmount: number;
  paymentStatus: string;
  bookingStatus: string;

  // Addons & Chow info
  addonsAmount: number;
  foodAmount: number;

  // Assigned Station (if previously redeemed or checked in)
  assignedStationName?: string | null;
  assignedStationCode?: string | null;
}

export interface TicketLookupResult {
  success: boolean;
  state: TicketVerificationStatus;
  message?: string;
  ticket?: VerifiedTicketDetails;
  rawTokenHash?: string;
}

export interface RedemptionSubmissionParams {
  tokenHash: string;
  stationId: string;
  notes?: string;
}

export interface RedemptionResult {
  success: boolean;
  state: TicketVerificationStatus;
  checkinId?: string;
  bookingCode?: string;
  ticketReference?: string;
  stationId?: string;
  checkedInAt?: string;
  message?: string;
  errorCode?: string;
}

export interface RecentCheckInItem {
  id: string;
  bookingCode: string;
  ticketReference: string;
  stationName: string;
  stationCode: string;
  categoryName: string;
  guestName: string;
  checkedInAt: string;
  status: string;
}

/**
 * Normalizes input QR scan string or manual reference string.
 * Accepts current ArenaOS QR prefixes and legacy espl: prefixes for existing passes.
 */
export function parseQrOrReference(input: string): {
  isToken: boolean;
  tokenValue?: string;
  referenceValue?: string;
} {
  const trimmed = input.trim();
  const normalized = trimmed.toLowerCase();
  const tokenPrefix = ['arenaos:token:', 'espl:token:'].find((prefix) => normalized.startsWith(prefix));
  if (tokenPrefix) {
    return { isToken: true, tokenValue: trimmed.slice(tokenPrefix.length).trim() };
  }
  const ticketPrefix = ['arenaos:ticket:', 'espl:ticket:'].find((prefix) => normalized.startsWith(prefix));
  if (ticketPrefix) {
    return { isToken: false, referenceValue: trimmed.slice(ticketPrefix.length).trim() };
  }

  // If 64 hex characters, it is a CSPRNG token
  if (/^[0-9a-f]{64}$/i.test(trimmed)) {
    return { isToken: true, tokenValue: trimmed.toLowerCase() };
  }

  // Otherwise treat as ticket reference or booking code
  return { isToken: false, referenceValue: trimmed };
}

/**
 * Checks whether the current user has staff, manager, or admin privileges.
 */
export async function verifyStaffPrivileges(): Promise<{
  isAuthenticated: boolean;
  isStaff: boolean;
  staffId?: string;
  role?: string;
}> {
  if (!isSupabaseConfigured()) {
    // In local non-configured mode, allow testing simulation
    return { isAuthenticated: true, isStaff: true, staffId: 'local-staff-id', role: 'staff' };
  }

  try {
    const { data: authData } = await db.auth.getUser();
    const user = authData?.user;
    if (!user) {
      return { isAuthenticated: false, isStaff: false };
    }

    const { data: profile } = await db
      .from('profiles')
      .select('id, role')
      .eq('id', user.id)
      .maybeSingle();

    const role = profile?.role || 'customer';
    const isStaff = role === 'staff' || role === 'manager' || role === 'admin';

    return {
      isAuthenticated: true,
      isStaff,
      staffId: user.id,
      role
    };
  } catch {
    return { isAuthenticated: false, isStaff: false };
  }
}

/**
 * Authoritative ticket lookup for staff check-in screen.
 * Resolves token or reference, loads associated booking, and computes status state.
 */
export async function lookupTicketForStaff(input: string): Promise<TicketLookupResult> {
  const staffCheck = await verifyStaffPrivileges();
  if (!staffCheck.isAuthenticated) {
    return {
      success: false,
      state: 'UNAUTHENTICATED',
      message: 'Staff login required. Please sign in with an authorized ArenaOS staff account.'
    };
  }

  if (!staffCheck.isStaff) {
    return {
      success: false,
      state: 'UNAUTHORIZED',
      message: 'Access denied. Only authorized ArenaOS staff or lounge managers can inspect tickets.'
    };
  }

  const { isToken, tokenValue, referenceValue } = parseQrOrReference(input);

  const demoMatch = findDemoBooking(referenceValue || tokenValue || input);
  if (demoMatch) {
    if (demoMatch.status === 'cancelled') {
      return { success: false, state: 'CANCELLED', message: 'This demo ticket belongs to a cancelled booking.' };
    }
    if (demoMatch.isHoldExpired) {
      return { success: false, state: 'EXPIRED', message: 'This demo reservation hold has expired.' };
    }
    if (demoMatch.status === 'checked_in') {
      return {
        success: false,
        state: 'ALREADY_REDEEMED',
        message: 'This demo ticket was already redeemed and checked in at the lounge.',
        ticket: {
          ticketId: demoMatch.ticketReference || 'DEMO-TCK-001',
          ticketReference: demoMatch.ticketReference || 'DEMO-TCK-001',
          tokenHash: demoMatch.tokenHash || '',
          ticketStatus: 'redeemed',
          issuedAt: demoMatch.createdAt,
          expiresAt: demoMatch.holdExpiresAt || new Date().toISOString(),
          bookingId: demoMatch.bookingId,
          bookingCode: demoMatch.bookingCode,
          categoryName: demoMatch.categoryName,
          categorySlug: demoMatch.categorySlug,
          categoryId: demoMatch.categoryId || `demo-cat-${demoMatch.categorySlug}`,
          startTime: demoMatch.startTime,
          endTime: demoMatch.endTime,
          durationMinutes: demoMatch.durationMinutes,
          guestName: demoMatch.guestName,
          guestPhone: demoMatch.guestPhone,
          totalAmount: demoMatch.totalAmount,
          paymentStatus: 'paid',
          bookingStatus: 'checked_in',
          addonsAmount: demoMatch.addonsAmount,
          foodAmount: demoMatch.foodAmount,
          assignedStationName: demoMatch.assignedStationName || 'PS5 Bay 01'
        }
      };
    }

    return {
      success: true,
      state: 'VALID',
      message: 'Valid demo pass verified for client presentation.',
      rawTokenHash: demoMatch.tokenHash || 'demo-token-hash-64chars000000000000000000000000000000000000000000000000',
      ticket: {
        ticketId: demoMatch.ticketReference || 'DEMO-TCK-001',
        ticketReference: demoMatch.ticketReference || 'DEMO-TCK-001',
        tokenHash: demoMatch.tokenHash || 'demo-token-hash-64chars000000000000000000000000000000000000000000000000',
        ticketStatus: 'issued',
        issuedAt: demoMatch.createdAt,
        expiresAt: demoMatch.holdExpiresAt || new Date(Date.now() + 60 * 60000).toISOString(),
        bookingId: demoMatch.bookingId,
        bookingCode: demoMatch.bookingCode,
        categoryName: demoMatch.categoryName,
        categorySlug: demoMatch.categorySlug,
        categoryId: demoMatch.categoryId || `demo-cat-${demoMatch.categorySlug}`,
        startTime: demoMatch.startTime,
        endTime: demoMatch.endTime,
        durationMinutes: demoMatch.durationMinutes,
        guestName: demoMatch.guestName,
        guestPhone: demoMatch.guestPhone,
        totalAmount: demoMatch.totalAmount,
        paymentStatus: 'paid',
        bookingStatus: 'confirmed',
        addonsAmount: demoMatch.addonsAmount,
        foodAmount: demoMatch.foodAmount
      }
    };
  }

  if (!isSupabaseConfigured()) {
    // Preview / offline fallback simulation
    if (!tokenValue && !referenceValue) {
      return { success: false, state: 'INVALID', message: 'No ticket reference or token provided.' };
    }
    const isMockExpired = referenceValue?.toLowerCase().includes('expired');
    const isMockRedeemed = referenceValue?.toLowerCase().includes('redeemed');
    const isMockCancelled = referenceValue?.toLowerCase().includes('cancel');
    const isMockUnpaid = referenceValue?.toLowerCase().includes('unpaid');

    if (isMockExpired) {
      return { success: false, state: 'EXPIRED', message: 'This ticket has expired.' };
    }
    if (isMockRedeemed) {
      return { success: false, state: 'ALREADY_REDEEMED', message: 'This ticket has already been redeemed.' };
    }
    if (isMockCancelled) {
      return { success: false, state: 'CANCELLED', message: 'This ticket belongs to a cancelled booking.' };
    }
    if (isMockUnpaid) {
      return { success: false, state: 'UNPAID', message: 'Booking payment is unconfirmed. Cannot check in unpaid booking.' };
    }

    return {
      success: true,
      state: 'VALID',
      message: 'Valid ticket pass verified.',
      rawTokenHash: 'mock-token-hash-64chars000000000000000000000000000000000000000000000000',
      ticket: {
        ticketId: 'mock-tck-id',
        ticketReference: referenceValue || 'ARENAOS-TCK-9999-PS5',
        tokenHash: 'mock-token-hash-64chars000000000000000000000000000000000000000000000000',
        ticketStatus: 'issued',
        issuedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60 * 60000).toISOString(),
        bookingId: 'mock-bkg-id',
        bookingCode: 'ARENAOS-BKG-9999-PS5',
        categoryName: 'PlayStation 5',
        categorySlug: 'ps5',
        categoryId: '11111111-1111-1111-1111-111111111111',
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 60 * 60000).toISOString(),
        durationMinutes: 60,
        guestName: 'Simulated Player',
        guestPhone: '9876543210',
        totalAmount: 120,
        paymentStatus: 'paid',
        bookingStatus: 'confirmed',
        addonsAmount: 0,
        foodAmount: 0
      }
    };
  }

  try {
    let ticketRow: any = null;

    if (isToken && tokenValue) {
      const computedHash = await sha256Hex(tokenValue);
      const { data, error } = await db
        .from('booking_tickets')
        .select('*, bookings(*, station_categories(id, name, slug))')
        .eq('token_hash', computedHash)
        .maybeSingle();

      if (!error && data) {
        ticketRow = data;
      }
    } else if (referenceValue) {
      // 1. Try matching ticket_reference directly
      const { data: tData } = await db
        .from('booking_tickets')
        .select('*, bookings(*, station_categories(id, name, slug))')
        .eq('ticket_reference', referenceValue)
        .maybeSingle();

      if (tData) {
        ticketRow = tData;
      } else {
        // 2. Try matching booking_code
        const { data: bData } = await db
          .from('bookings')
          .select('id')
          .eq('booking_code', referenceValue)
          .maybeSingle();

        if (bData) {
          const { data: tFromB } = await db
            .from('booking_tickets')
            .select('*, bookings(*, station_categories(id, name, slug))')
            .eq('booking_id', bData.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (tFromB) {
            ticketRow = tFromB;
          }
        }
      }
    }

    if (!ticketRow) {
      return {
        success: false,
        state: 'INVALID',
        message: 'No ticket found matching the scanned QR pass or ticket reference.'
      };
    }

    const booking = ticketRow.bookings;
    if (!booking) {
      return {
        success: false,
        state: 'INVALID',
        message: 'Associated booking record could not be located.'
      };
    }

    // Check optional assigned station name if present
    let assignedStationName: string | null = null;
    let assignedStationCode: string | null = null;
    if (ticketRow.assigned_resource_id || booking.station_id) {
      const targetStationId = ticketRow.assigned_resource_id || booking.station_id;
      const { data: stRow } = await db
        .from('stations')
        .select('name, station_code')
        .eq('id', targetStationId)
        .maybeSingle();
      if (stRow) {
        assignedStationName = stRow.name;
        assignedStationCode = stRow.station_code;
      }
    }

    const ticketDetails: VerifiedTicketDetails = {
      ticketId: ticketRow.id,
      ticketReference: ticketRow.ticket_reference,
      tokenHash: ticketRow.token_hash,
      ticketStatus: ticketRow.status,
      issuedAt: ticketRow.issued_at,
      expiresAt: ticketRow.expires_at,
      redeemedAt: ticketRow.redeemed_at,
      redeemedBy: ticketRow.redeemed_by,
      assignedResourceId: ticketRow.assigned_resource_id,
      bookingId: booking.id,
      bookingCode: booking.booking_code,
      categoryName: booking.station_categories?.name || 'Gaming Station',
      categorySlug: booking.station_categories?.slug || 'ps5',
      categoryId: booking.category_id,
      startTime: booking.start_time,
      endTime: booking.end_time,
      durationMinutes: booking.duration_minutes,
      guestName: booking.guest_name,
      guestPhone: booking.guest_phone,
      totalAmount: Number(booking.total_amount),
      paymentStatus: booking.payment_status,
      bookingStatus: booking.status,
      addonsAmount: Number(booking.addons_amount || 0),
      foodAmount: Number(booking.food_amount || 0),
      assignedStationName,
      assignedStationCode
    };

    // State Evaluation Logic
    const now = new Date();
    const expiresAtDate = new Date(ticketRow.expires_at);

    if (booking.payment_status !== 'paid') {
      return {
        success: false,
        state: 'UNPAID',
        message: 'Payment has not been confirmed for this booking. Unpaid passes cannot be checked in.',
        ticket: ticketDetails
      };
    }

    if (ticketRow.status === 'redeemed' || booking.status === 'checked_in') {
      return {
        success: false,
        state: 'ALREADY_REDEEMED',
        message: `This ticket was already redeemed on ${ticketRow.redeemed_at ? new Date(ticketRow.redeemed_at).toLocaleTimeString() : 'record'}.`,
        ticket: ticketDetails
      };
    }

    if (ticketRow.status === 'cancelled' || booking.status === 'cancelled') {
      return {
        success: false,
        state: 'CANCELLED',
        message: 'This reservation or ticket has been cancelled.',
        ticket: ticketDetails
      };
    }

    if (ticketRow.status === 'expired' || expiresAtDate < now) {
      return {
        success: false,
        state: 'EXPIRED',
        message: 'This digital ticket has passed its validity window and expired.',
        ticket: ticketDetails
      };
    }

    if (ticketRow.status === 'issued') {
      return {
        success: true,
        state: 'VALID',
        message: 'Pass verified. Ready for station assignment and check-in.',
        ticket: ticketDetails,
        rawTokenHash: ticketRow.token_hash
      };
    }

    return {
      success: false,
      state: 'INVALID',
      message: `Ticket cannot be redeemed from state: ${ticketRow.status}`,
      ticket: ticketDetails
    };
  } catch (err: any) {
    return {
      success: false,
      state: 'INVALID',
      message: err?.message || 'Database error verifying ticket pass.'
    };
  }
}

/**
 * Fetches physical stations configured for a given category.
 * CRITICAL RULE: Never invent stations. The live database currently contains 0 stations.
 * If zero stations are returned, the UI will display "No stations are currently configured."
 */
export async function fetchAvailableStationsForCategory(categoryId: string): Promise<StationResource[]> {
  if (categoryId.startsWith('demo-')) {
    const slug = categoryId.replace('demo-cat-', '').replace('demo-', '');
    const isPool = slug === 'pool';
    return [
      {
        id: 'demo-st-01',
        categoryId,
        stationCode: isPool ? 'POOL-01' : 'PS5-01',
        name: isPool ? 'Demo Pool Table 01 (Preview)' : 'Demo Station 01 (Preview)',
        status: 'available',
        isActive: true,
        displayOrder: 1
      },
      {
        id: 'demo-st-02',
        categoryId,
        stationCode: isPool ? 'POOL-02' : 'PS5-02',
        name: isPool ? 'Demo Pool Table 02 (Preview)' : 'Demo Station 02 (Preview)',
        status: 'available',
        isActive: true,
        displayOrder: 2
      }
    ];
  }

  if (!isSupabaseConfigured()) {
    // In preview mode with no database, return zero stations to honor zero-fake-data rule
    return [];
  }

  try {
    const { data, error } = await db
      .from('stations')
      .select('id, category_id, station_code, name, status, hardware_notes, is_active, display_order')
      .eq('category_id', categoryId)
      .eq('is_active', true)
      .order('display_order', { ascending: true })
      .order('station_code', { ascending: true });

    if (error || !data || data.length === 0) {
      return [];
    }

    return data.map((d: any) => ({
      id: d.id,
      categoryId: d.category_id,
      stationCode: d.station_code,
      name: d.name,
      status: d.status,
      hardwareNotes: d.hardware_notes,
      isActive: d.is_active,
      displayOrder: d.display_order
    }));
  } catch {
    return [];
  }
}

/**
 * Server-authoritative ticket redemption and station assignment RPC caller.
 * Invokes public.redeem_digital_ticket with exclusive station locking.
 * Never passes client-spoofed staff IDs.
 */
export async function redeemTicketByStaff(params: RedemptionSubmissionParams): Promise<RedemptionResult> {
  const staffCheck = await verifyStaffPrivileges();
  if (!staffCheck.isAuthenticated) {
    return {
      success: false,
      state: 'UNAUTHENTICATED',
      errorCode: 'UNAUTHENTICATED',
      message: 'Authentication required to redeem digital tickets.'
    };
  }

  if (!staffCheck.isStaff) {
    return {
      success: false,
      state: 'UNAUTHORIZED',
      errorCode: 'UNAUTHORIZED',
      message: 'Only authorized ArenaOS staff or lounge managers can redeem tickets.'
    };
  }

  if (!params.tokenHash || !params.stationId) {
    return {
      success: false,
      state: 'INVALID',
      errorCode: 'INVALID_PARAMETERS',
      message: 'Both ticket token hash and station assignment ID are required.'
    };
  }

  if (params.tokenHash) {
    const demo = findDemoBooking(params.tokenHash);
    if (demo) {
      demo.status = 'checked_in';
      demo.assignedStationName = params.stationId.includes('02') ? 'Demo Station 02 (Preview)' : 'Demo Station 01 (Preview)';
      saveDemoBooking(demo);
      return {
        success: true,
        state: 'VALID',
        checkinId: 'demo-chk-' + Date.now(),
        bookingCode: demo.bookingCode,
        ticketReference: demo.ticketReference || 'DEMO-TCK-001',
        stationId: params.stationId,
        checkedInAt: new Date().toISOString()
      };
    }
  }

  if (!isSupabaseConfigured()) {
    // Preview Mode Simulation
    return {
      success: true,
      state: 'VALID',
      checkinId: 'preview-checkin-id',
      bookingCode: 'ARENAOS-BKG-PREVIEW',
      ticketReference: 'ARENAOS-TCK-PREVIEW',
      stationId: params.stationId,
      checkedInAt: new Date().toISOString()
    };
  }

  try {
    // Call server-authoritative RPC
    const { data: rpcResult, error: rpcError } = await db.rpc('redeem_digital_ticket', {
      p_token_hash: params.tokenHash,
      p_station_id: params.stationId,
      p_notes: params.notes || null
    });

    if (rpcError) {
      console.warn('RPC redeem_digital_ticket error:', rpcError);
      return {
        success: false,
        state: 'INVALID',
        errorCode: 'RPC_ERROR',
        message: rpcError.message || 'Check-in transaction failed.'
      };
    }

    if (rpcResult?.success) {
      return {
        success: true,
        state: 'VALID',
        checkinId: rpcResult.checkin_id,
        bookingCode: rpcResult.booking_code,
        ticketReference: rpcResult.ticket_reference,
        stationId: rpcResult.station_id,
        checkedInAt: rpcResult.checked_in_at
      };
    }

    // Map database error code to structured status
    const errCode = rpcResult?.error_code || 'INVALID';
    let mappedState: TicketVerificationStatus = 'INVALID';

    if (errCode === 'UNAUTHENTICATED') mappedState = 'UNAUTHENTICATED';
    else if (errCode === 'UNAUTHORIZED' || errCode === 'PRIVILEGE_ESCALATION_ATTEMPT') mappedState = 'UNAUTHORIZED';
    else if (errCode === 'STATION_OCCUPIED') mappedState = 'STATION_OCCUPIED';
    else if (errCode === 'STATION_SLOT_CONFLICT') mappedState = 'STATION_SLOT_CONFLICT';
    else if (errCode === 'ALREADY_REDEEMED') mappedState = 'ALREADY_REDEEMED';
    else if (errCode === 'TICKET_EXPIRED') mappedState = 'EXPIRED';
    else if (errCode === 'TICKET_CANCELLED') mappedState = 'CANCELLED';
    else if (errCode === 'TICKET_NOT_FOUND' || errCode === 'INVALID_STATION') mappedState = 'INVALID';

    return {
      success: false,
      state: mappedState,
      errorCode: errCode,
      message: rpcResult?.message || 'Check-in redemption failed.'
    };
  } catch (err: any) {
    return {
      success: false,
      state: 'INVALID',
      errorCode: 'UNEXPECTED_EXCEPTION',
      message: err?.message || 'Unexpected exception during ticket redemption.'
    };
  }
}

/**
 * Fetches recent check-in log entries for the staff dashboard.
 */
export async function fetchRecentCheckIns(limit: number = 10): Promise<RecentCheckInItem[]> {
  if (!isSupabaseConfigured()) {
    return [];
  }

  try {
    const { data, error } = await db
      .from('check_ins')
      .select('id, checked_in_at, status, bookings(booking_code, guest_name, station_categories(name)), booking_tickets(ticket_reference), stations(name, station_code)')
      .order('checked_in_at', { ascending: false })
      .limit(limit);

    if (error || !data || data.length === 0) {
      return [];
    }

    return data.map((d: any) => ({
      id: d.id,
      bookingCode: d.bookings?.booking_code || 'UNKNOWN',
      ticketReference: d.booking_tickets?.ticket_reference || 'UNKNOWN',
      stationName: d.stations?.name || 'Unassigned',
      stationCode: d.stations?.station_code || 'N/A',
      categoryName: d.bookings?.station_categories?.name || 'Station',
      guestName: d.bookings?.guest_name || 'Guest',
      checkedInAt: d.checked_in_at,
      status: d.status
    }));
  } catch {
    return [];
  }
}
