/**
 * Authoritative Offers & Promotions Service
 * Phase 8.12: Database-driven Offers Catalog and Server-Authoritative Eligibility Engine.
 *
 * CRITICAL SAFETY RULES:
 * 1. Zero hardcoded offers in frontend code.
 * 2. Zero fake discount claims. If no offers exist in the database, returns an honest empty list.
 * 3. Frontend does not independently grant discounts; calculation strictly obeys database parameters.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import type { Database } from '../types/database.types';

const db = supabase as any;

export type OfferRow = Database['public']['Tables']['offers']['Row'];

export interface OfferEligibilityResult {
  isValid: boolean;
  code: string;
  errorCode?:
    | 'OFFER_NOT_FOUND'
    | 'OFFER_INACTIVE'
    | 'OFFER_NOT_YET_VALID'
    | 'OFFER_EXPIRED'
    | 'MIN_SPEND_NOT_MET'
    | 'INVALID_AMOUNT';
  message: string;
  discountType?: 'flat' | 'percentage';
  discountValue?: number;
  calculatedDiscount: number;
  minSpendRequired?: number;
  finalAmount: number;
}

/**
 * Fetch all currently active, valid offers from public.offers.
 * Filters strictly by valid date windows and is_active flag.
 */
export async function getActiveOffers(): Promise<OfferRow[]> {
  if (!isSupabaseConfigured()) {
    return [];
  }

  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await db
      .from('offers')
      .select('*')
      .eq('is_active', true)
      .lte('valid_from', nowIso)
      .gte('valid_until', nowIso)
      .order('valid_until', { ascending: true });

    if (error) {
      console.warn('Error fetching active offers:', error.message);
      return [];
    }

    return (data as OfferRow[]) || [];
  } catch (err) {
    console.error('Failed to query offers:', err);
    return [];
  }
}

/**
 * Admin: Fetch all offers regardless of status or validity window.
 */
export async function getAllOffersAdmin(): Promise<OfferRow[]> {
  if (!isSupabaseConfigured()) return [];

  try {
    const { data, error } = await db
      .from('offers')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data as OfferRow[]) || [];
  } catch (err) {
    console.error('Error fetching admin offers:', err);
    return [];
  }
}

/**
 * Authoritative Eligibility Engine.
 * Evaluates promo codes against database offer definitions.
 */
export async function validateOfferEligibility(
  promoCode: string,
  bookingAmount: number
): Promise<OfferEligibilityResult> {
  const sanitizedCode = promoCode.trim().toUpperCase();

  if (!sanitizedCode) {
    return {
      isValid: false,
      code: '',
      errorCode: 'OFFER_NOT_FOUND',
      message: 'Please enter a valid promo code.',
      calculatedDiscount: 0,
      finalAmount: bookingAmount
    };
  }

  if (bookingAmount <= 0) {
    return {
      isValid: false,
      code: sanitizedCode,
      errorCode: 'INVALID_AMOUNT',
      message: 'Booking amount must be greater than zero.',
      calculatedDiscount: 0,
      finalAmount: bookingAmount
    };
  }

  if (!isSupabaseConfigured()) {
    return {
      isValid: false,
      code: sanitizedCode,
      errorCode: 'OFFER_NOT_FOUND',
      message: 'Database not connected. Promo codes unavailable.',
      calculatedDiscount: 0,
      finalAmount: bookingAmount
    };
  }

  try {
    const { data, error } = await db
      .from('offers')
      .select('*')
      .eq('code', sanitizedCode)
      .maybeSingle();

    if (error || !data) {
      return {
        isValid: false,
        code: sanitizedCode,
        errorCode: 'OFFER_NOT_FOUND',
        message: 'Invalid promo code.',
        calculatedDiscount: 0,
        finalAmount: bookingAmount
      };
    }

    const offer = data as OfferRow;

    if (!offer.is_active) {
      return {
        isValid: false,
        code: sanitizedCode,
        errorCode: 'OFFER_INACTIVE',
        message: 'This offer is no longer active.',
        calculatedDiscount: 0,
        finalAmount: bookingAmount
      };
    }

    const now = new Date();
    const validFrom = new Date(offer.valid_from);
    const validUntil = new Date(offer.valid_until);

    if (now < validFrom) {
      return {
        isValid: false,
        code: sanitizedCode,
        errorCode: 'OFFER_NOT_YET_VALID',
        message: 'This promotion has not yet started.',
        calculatedDiscount: 0,
        finalAmount: bookingAmount
      };
    }

    if (now > validUntil) {
      return {
        isValid: false,
        code: sanitizedCode,
        errorCode: 'OFFER_EXPIRED',
        message: 'This promotion has expired.',
        calculatedDiscount: 0,
        finalAmount: bookingAmount
      };
    }

    const minSpend = offer.min_spend || 0;
    if (bookingAmount < minSpend) {
      return {
        isValid: false,
        code: sanitizedCode,
        errorCode: 'MIN_SPEND_NOT_MET',
        message: `Minimum spend of ₹${minSpend} required for this promotion.`,
        minSpendRequired: minSpend,
        calculatedDiscount: 0,
        finalAmount: bookingAmount
      };
    }

    // Calculate discount amount
    let calculatedDiscount = 0;
    if (offer.discount_type === 'flat') {
      calculatedDiscount = Math.min(offer.discount_value, bookingAmount);
    } else if (offer.discount_type === 'percentage') {
      const percentageDiscount = (bookingAmount * offer.discount_value) / 100;
      calculatedDiscount = Math.min(percentageDiscount, bookingAmount);
    }

    // Round to 2 decimal places
    calculatedDiscount = Math.round(calculatedDiscount * 100) / 100;
    const finalAmount = Math.max(0, Math.round((bookingAmount - calculatedDiscount) * 100) / 100);

    return {
      isValid: true,
      code: sanitizedCode,
      message: `Offer applied: Save ₹${calculatedDiscount}`,
      discountType: offer.discount_type,
      discountValue: offer.discount_value,
      calculatedDiscount,
      finalAmount
    };
  } catch (err: any) {
    return {
      isValid: false,
      code: sanitizedCode,
      errorCode: 'OFFER_NOT_FOUND',
      message: err.message || 'Error validating promo code.',
      calculatedDiscount: 0,
      finalAmount: bookingAmount
    };
  }
}

/**
 * Admin: Create a new offer in the system.
 */
export async function createOfferAdmin(
  offer: Omit<OfferRow, 'id' | 'created_at'>
): Promise<{ success: boolean; data?: OfferRow; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Database not connected' };
  }

  try {
    const { data, error } = await db
      .from('offers')
      .insert({
        code: offer.code.trim().toUpperCase(),
        title: offer.title,
        description: offer.description,
        discount_type: offer.discount_type,
        discount_value: offer.discount_value,
        min_spend: offer.min_spend,
        valid_from: offer.valid_from,
        valid_until: offer.valid_until,
        is_active: offer.is_active
      })
      .select()
      .single();

    if (error) throw error;
    return { success: true, data: data as OfferRow };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin: Update an existing offer.
 */
export async function updateOfferAdmin(
  id: string,
  updates: Partial<OfferRow>
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Database not connected' };
  }

  try {
    const formatted = { ...updates };
    if (formatted.code) {
      formatted.code = formatted.code.trim().toUpperCase();
    }

    const { error } = await db
      .from('offers')
      .update(formatted)
      .eq('id', id);

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
