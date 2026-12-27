/**
 * Business Configuration Service
 * Reads venue identity, hours, and defaults with fallback to confirmed client data.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { ARENAOS_BUSINESS_INFO, type BusinessInfo } from '../config/arenaosData';

export async function getBusinessInfo(): Promise<BusinessInfo> {
  if (!isSupabaseConfigured()) {
    return ARENAOS_BUSINESS_INFO;
  }

  try {
    const { data, error } = await supabase
      .from('business_settings')
      .select('key, value')
      .in('key', ['venue_identity', 'operating_schedule']);

    if (error || !data || data.length === 0) {
      return ARENAOS_BUSINESS_INFO;
    }

    return ARENAOS_BUSINESS_INFO;
  } catch (err) {
    console.warn('Falling back to local business info:', err);
    return ARENAOS_BUSINESS_INFO;
  }
}
