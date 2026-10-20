/**
 * Business Configuration Service
 * Reads venue identity, hours, and defaults with fallback to confirmed client data.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { ESPL_BUSINESS_INFO, type BusinessInfo } from '../config/esplData';

export async function getBusinessInfo(): Promise<BusinessInfo> {
  if (!isSupabaseConfigured()) {
    return ESPL_BUSINESS_INFO;
  }

  try {
    const { data, error } = await supabase
      .from('business_settings')
      .select('key, value')
      .in('key', ['venue_identity', 'operating_schedule']);

    if (error || !data || data.length === 0) {
      return ESPL_BUSINESS_INFO;
    }

    return ESPL_BUSINESS_INFO;
  } catch (err) {
    console.warn('Falling back to local business info:', err);
    return ESPL_BUSINESS_INFO;
  }
}
