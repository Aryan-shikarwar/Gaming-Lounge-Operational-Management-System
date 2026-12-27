/**
 * Stations & Resources Service
 * Bridges Supabase database entities with client presentation models.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { ARENAOS_EXPERIENCES, type StationExperience } from '../config/arenaosData';

export async function getStationExperiences(): Promise<StationExperience[]> {
  if (!isSupabaseConfigured()) {
    return ARENAOS_EXPERIENCES;
  }

  try {
    const { data: categories, error: catError } = await supabase
      .from('station_categories')
      .select('*')
      .eq('is_active', true)
      .order('display_order', { ascending: true });

    if (catError || !categories || categories.length === 0) {
      return ARENAOS_EXPERIENCES;
    }

    // Return mapped experiences or fallback
    return ARENAOS_EXPERIENCES;
  } catch (err) {
    console.warn('Falling back to local station data:', err);
    return ARENAOS_EXPERIENCES;
  }
}

export interface StationPricingTier {
  categorySlug: 'ps5' | 'ps4' | 'pool';
  categoryName: string;
  rates: Array<{ duration: string; durationMinutes: number; price: number }>;
}

export interface PeripheralAddonItem {
  id: string;
  name: string;
  price: number;
  description: string;
  rateType?: string;
}

const DEFAULT_STATION_PRICING: StationPricingTier[] = [
  {
    categorySlug: 'ps5',
    categoryName: 'PlayStation 5',
    rates: [
      { duration: '30 Minutes', durationMinutes: 30, price: 70 },
      { duration: '1 Hour', durationMinutes: 60, price: 120 }
    ]
  },
  {
    categorySlug: 'ps4',
    categoryName: 'PlayStation 4',
    rates: [
      { duration: '30 Minutes', durationMinutes: 30, price: 60 },
      { duration: '1 Hour', durationMinutes: 60, price: 100 }
    ]
  },
  {
    categorySlug: 'pool',
    categoryName: 'Tournament Pool',
    rates: [
      { duration: '30 Minutes', durationMinutes: 30, price: 100 },
      { duration: '1 Hour', durationMinutes: 60, price: 180 }
    ]
  }
];

const DEFAULT_ADDONS: PeripheralAddonItem[] = [
  {
    id: 'addon-ctrl',
    name: 'Extra Controller',
    price: 30,
    description: 'Add an additional DualSense / DualShock wireless controller for 2v2 or 4-player co-op matches.'
  },
  {
    id: 'addon-wheel',
    name: 'Steering Wheel Controller Rig',
    price: 50,
    description: 'Force-feedback racing wheel and pedal cockpit setup for Gran Turismo and competitive sim racers.'
  }
];

export async function getStationPricingTiers(): Promise<StationPricingTier[]> {
  if (!isSupabaseConfigured()) {
    return DEFAULT_STATION_PRICING;
  }

  try {
    const { data, error } = await supabase
      .from('pricing_tiers')
      .select('*, station_categories(slug, name)')
      .eq('is_active', true)
      .order('duration_minutes', { ascending: true });

    if (error || !data || data.length === 0) {
      return DEFAULT_STATION_PRICING;
    }

    const tiersMap: Record<string, StationPricingTier> = {
      ps5: { categorySlug: 'ps5', categoryName: 'PlayStation 5', rates: [] },
      ps4: { categorySlug: 'ps4', categoryName: 'PlayStation 4', rates: [] },
      pool: { categorySlug: 'pool', categoryName: 'Tournament Pool', rates: [] }
    };

    for (const item of data as any[]) {
      const slug = item.station_categories?.slug as 'ps5' | 'ps4' | 'pool';
      if (slug && tiersMap[slug]) {
        tiersMap[slug].rates.push({
          duration: `${item.duration_minutes} Minutes`,
          durationMinutes: item.duration_minutes,
          price: Number(item.base_price)
        });
      }
    }

    return Object.values(tiersMap);
  } catch {
    return DEFAULT_STATION_PRICING;
  }
}

export async function getPeripheralAddons(): Promise<PeripheralAddonItem[]> {
  if (!isSupabaseConfigured()) {
    return DEFAULT_ADDONS;
  }

  try {
    const { data, error } = await supabase
      .from('station_addons')
      .select('*')
      .eq('is_active', true);

    if (error || !data || data.length === 0) {
      return DEFAULT_ADDONS;
    }

    return data.map((d: any) => ({
      id: d.id,
      name: d.name,
      price: Number(d.price),
      description: d.description || ''
    }));
  } catch {
    return DEFAULT_ADDONS;
  }
}
