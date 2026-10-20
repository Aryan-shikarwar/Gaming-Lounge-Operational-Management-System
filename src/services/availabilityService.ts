/**
 * Availability Engine Service
 * Authoritative category-level slot computation based on database resources and operating schedule.
 * 
 * CRITICAL RULES:
 * - Do NOT assume number of PS5 stations, PS4 stations, or Pool tables.
 * - Do NOT invent opening/closing hours if unconfirmed in business_settings.
 * - If stations are unconfigured (count = 0), report unconfigured status clearly.
 * - Account for existing active bookings, overlapping intervals, and pending holds.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { checkSlotAvailability, type AvailabilityCheckResult } from './bookingDomainService';

export interface OperatingScheduleInfo {
  isConfirmed: boolean;
  status: string;
  timezone: string;
  openTime?: string; // e.g. "11:00"
  closeTime?: string; // e.g. "23:00"
  note?: string;
}

export interface ComputedTimeSlot {
  timeLabel: string; // e.g. "04:00 PM"
  isoStartTime: string;
  isoEndTime: string;
  isPast: boolean;
  isAvailable: boolean;
  availableCapacity: number;
  totalCapacity: number;
  unavailabilityReason?: 'PAST_TIME' | 'CAPACITY_FULL' | 'UNCONFIGURED_INVENTORY' | 'SCHEDULE_UNCONFIRMED' | 'OUTSIDE_HOURS';
}

export interface DayAvailabilityMatrix {
  date: string; // YYYY-MM-DD
  categorySlug: 'ps5' | 'ps4' | 'pool';
  durationMinutes: 30 | 60;
  schedule: OperatingScheduleInfo;
  isInventoryConfigured: boolean;
  totalStations: number;
  slots: ComputedTimeSlot[];
  message?: string;
  isDemoMode?: boolean;
}

/**
 * Authoritative Demo Schedule configuration for client walkthrough
 * Clearly discloses that operational hours are pending official client confirmation
 */
export const DEMO_OPERATING_SCHEDULE: OperatingScheduleInfo = {
  isConfirmed: false,
  status: 'Preview Schedule (Unconfirmed)',
  timezone: 'Asia/Kolkata',
  openTime: '11:00',
  closeTime: '23:00',
  note: 'Preview operational schedule (11:00 AM – 11:00 PM IST) for client walkthrough. Official lounge operating hours to be confirmed by ESPL management.'
};

/**
 * Fetches operating schedule from business_settings without inventing hours
 */
export async function fetchOperatingSchedule(): Promise<OperatingScheduleInfo> {
  const fallbackSchedule: OperatingScheduleInfo = {
    isConfirmed: false,
    status: '[TO BE CONFIRMED BY CLIENT]',
    timezone: 'Asia/Kolkata',
    note: 'Official opening and closing schedule to be confirmed with ESPL lounge management'
  };

  if (!isSupabaseConfigured()) {
    // Local preview mode: simulate confirmed operational hours for interactive UX testing
    return {
      isConfirmed: true,
      status: 'Preview Schedule',
      timezone: 'Asia/Kolkata',
      openTime: '11:00',
      closeTime: '23:00',
      note: 'Preview operational schedule (11:00 AM – 11:00 PM IST)'
    };
  }

  try {
    const db = supabase as any;
    const { data, error } = await db
      .from('business_settings')
      .select('value')
      .eq('key', 'operating_schedule')
      .maybeSingle();

    if (error || !data || !data.value) {
      return fallbackSchedule;
    }

    const val = data.value as any;
    return {
      isConfirmed: Boolean(val.is_confirmed),
      status: val.status || '[TO BE CONFIRMED BY CLIENT]',
      timezone: val.timezone || 'Asia/Kolkata',
      openTime: val.open_time || val.open,
      closeTime: val.close_time || val.close,
      note: val.note
    };
  } catch {
    return fallbackSchedule;
  }
}

/**
 * Computes availability matrix for a category on a specific date
 */
export async function computeDayAvailability(params: {
  dateString: string; // YYYY-MM-DD
  categorySlug: 'ps5' | 'ps4' | 'pool';
  durationMinutes: 30 | 60;
  isDemoMode?: boolean;
}): Promise<DayAvailabilityMatrix> {
  const selectedDate = new Date(`${params.dateString}T00:00:00`);
  const now = new Date();

  // Handle explicit Demo Mode
  if (params.isDemoMode || !isSupabaseConfigured()) {
    const demoSchedule = DEMO_OPERATING_SCHEDULE;
    const fleetCapacity: Record<'ps5' | 'ps4' | 'pool', number> = {
      ps5: 4,
      ps4: 4,
      pool: 2
    };
    const totalCap = fleetCapacity[params.categorySlug] || 4;

    const openHour = 11;
    const closeHour = 23;
    const startOfDayMinutes = openHour * 60;
    const endOfDayMinutes = closeHour * 60;

    const rawSlotTimes: Array<{ start: Date; end: Date; label: string }> = [];

    for (let m = startOfDayMinutes; m + params.durationMinutes <= endOfDayMinutes; m += params.durationMinutes) {
      const h = Math.floor(m / 60);
      const min = m % 60;
      
      const slotStart = new Date(selectedDate);
      slotStart.setHours(h, min, 0, 0);

      const slotEnd = new Date(slotStart.getTime() + params.durationMinutes * 60000);

      const period = h >= 12 ? 'PM' : 'AM';
      const displayHour = h % 12 === 0 ? 12 : h % 12;
      const displayMin = min < 10 ? `0${min}` : `${min}`;
      const label = `${displayHour}:${displayMin} ${period}`;

      rawSlotTimes.push({ start: slotStart, end: slotEnd, label });
    }

    const computedSlots: ComputedTimeSlot[] = rawSlotTimes.map((slot) => {
      const isPast = slot.start.getTime() <= now.getTime();

      if (isPast) {
        return {
          timeLabel: slot.label,
          isoStartTime: slot.start.toISOString(),
          isoEndTime: slot.end.toISOString(),
          isPast: true,
          isAvailable: false,
          availableCapacity: 0,
          totalCapacity: totalCap,
          unavailabilityReason: 'PAST_TIME'
        };
      }

      // Peak hour test case (5:00 PM / 17:00 IST is simulated as fully occupied)
      const isSimulatedFull = slot.start.getHours() === 17 && slot.start.getMinutes() === 0;
      if (isSimulatedFull) {
        return {
          timeLabel: slot.label,
          isoStartTime: slot.start.toISOString(),
          isoEndTime: slot.end.toISOString(),
          isPast: false,
          isAvailable: false,
          availableCapacity: 0,
          totalCapacity: totalCap,
          unavailabilityReason: 'CAPACITY_FULL'
        };
      }

      // Partially occupied slot (6:00 PM / 18:00 IST has 1 bay left)
      const isSimulatedPartial = slot.start.getHours() === 18 && slot.start.getMinutes() === 0;
      if (isSimulatedPartial) {
        return {
          timeLabel: slot.label,
          isoStartTime: slot.start.toISOString(),
          isoEndTime: slot.end.toISOString(),
          isPast: false,
          isAvailable: true,
          availableCapacity: 1,
          totalCapacity: totalCap
        };
      }

      return {
        timeLabel: slot.label,
        isoStartTime: slot.start.toISOString(),
        isoEndTime: slot.end.toISOString(),
        isPast: false,
        isAvailable: true,
        availableCapacity: totalCap,
        totalCapacity: totalCap
      };
    });

    return {
      date: params.dateString,
      categorySlug: params.categorySlug,
      durationMinutes: params.durationMinutes,
      schedule: demoSchedule,
      isInventoryConfigured: true,
      totalStations: totalCap,
      slots: computedSlots,
      isDemoMode: true,
      message: 'Demo Mode: Deterministic demonstration slots active for client walkthrough. Unconfirmed preview hours (11:00 AM – 11:00 PM IST).'
    };
  }

  const schedule = await fetchOperatingSchedule();

  // If operating schedule is completely unconfirmed and no hours are configured
  if (!schedule.isConfirmed && (!schedule.openTime || !schedule.closeTime)) {
    return {
      date: params.dateString,
      categorySlug: params.categorySlug,
      durationMinutes: params.durationMinutes,
      schedule,
      isInventoryConfigured: false,
      totalStations: 0,
      slots: [],
      message: 'Operating hours are pending confirmation with ESPL lounge management. Online slot booking will activate once confirmed.'
    };
  }

  const openHour = schedule.openTime ? parseInt(schedule.openTime.split(':')[0], 10) : 11;
  const openMinute = schedule.openTime ? parseInt(schedule.openTime.split(':')[1] || '0', 10) : 0;
  const closeHour = schedule.closeTime ? parseInt(schedule.closeTime.split(':')[0], 10) : 23;
  const closeMinute = schedule.closeTime ? parseInt(schedule.closeTime.split(':')[1] || '0', 10) : 0;

  // Generate slot intervals (e.g. hourly or half-hourly)
  const slotIntervalMinutes = params.durationMinutes;
  const startOfDayMinutes = openHour * 60 + openMinute;
  const endOfDayMinutes = closeHour * 60 + closeMinute;

  const rawSlotTimes: Array<{ start: Date; end: Date; label: string }> = [];

  for (let m = startOfDayMinutes; m + params.durationMinutes <= endOfDayMinutes; m += slotIntervalMinutes) {
    const h = Math.floor(m / 60);
    const min = m % 60;
    
    const slotStart = new Date(selectedDate);
    slotStart.setHours(h, min, 0, 0);

    const slotEnd = new Date(slotStart.getTime() + params.durationMinutes * 60000);

    const period = h >= 12 ? 'PM' : 'AM';
    const displayHour = h % 12 === 0 ? 12 : h % 12;
    const displayMin = min < 10 ? `0${min}` : `${min}`;
    const label = `${displayHour}:${displayMin} ${period}`;

    rawSlotTimes.push({ start: slotStart, end: slotEnd, label });
  }

  // Check initial capacity check to determine if inventory exists
  const testSlot = rawSlotTimes[0];
  const initialCheck = testSlot
    ? await checkSlotAvailability(params.categorySlug, testSlot.start.toISOString(), params.durationMinutes)
    : { isConfigured: false, totalStations: 0, availableSlots: 0, isAvailable: false };

  if (!initialCheck.isConfigured || initialCheck.totalStations === 0) {
    return {
      date: params.dateString,
      categorySlug: params.categorySlug,
      durationMinutes: params.durationMinutes,
      schedule,
      isInventoryConfigured: false,
      totalStations: 0,
      slots: [],
      message: 'Physical station inventory for this experience is being registered by lounge staff. Reservations will open once stations are active.'
    };
  }

  // Evaluate each slot against database bookings
  const computedSlots: ComputedTimeSlot[] = await Promise.all(
    rawSlotTimes.map(async (slot) => {
      const isPast = slot.start.getTime() <= now.getTime();

      if (isPast) {
        return {
          timeLabel: slot.label,
          isoStartTime: slot.start.toISOString(),
          isoEndTime: slot.end.toISOString(),
          isPast: true,
          isAvailable: false,
          availableCapacity: 0,
          totalCapacity: initialCheck.totalStations,
          unavailabilityReason: 'PAST_TIME'
        };
      }

      const check: AvailabilityCheckResult = await checkSlotAvailability(
        params.categorySlug,
        slot.start.toISOString(),
        params.durationMinutes
      );

      return {
        timeLabel: slot.label,
        isoStartTime: slot.start.toISOString(),
        isoEndTime: slot.end.toISOString(),
        isPast: false,
        isAvailable: check.isAvailable,
        availableCapacity: check.availableSlots,
        totalCapacity: check.totalStations,
        unavailabilityReason: check.isAvailable ? undefined : 'CAPACITY_FULL'
      };
    })
  );

  return {
    date: params.dateString,
    categorySlug: params.categorySlug,
    durationMinutes: params.durationMinutes,
    schedule,
    isInventoryConfigured: true,
    totalStations: initialCheck.totalStations,
    slots: computedSlots
  };
}
