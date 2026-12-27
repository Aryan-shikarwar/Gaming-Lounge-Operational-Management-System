/**
 * Menu & Food Service
 * Fetches Gamer Chow items and categories with fallback to authoritative client seeds.
 * Provides availability toggling and price adjustments.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { ARENAOS_MENU_ITEMS, type MenuItem } from '../config/arenaosData';

const db = supabase as any;

export async function getMenuItems(includeUnavailable: boolean = false): Promise<MenuItem[]> {
  if (!isSupabaseConfigured()) {
    return ARENAOS_MENU_ITEMS;
  }

  try {
    let query = db
      .from('menu_items')
      .select('*, menu_categories(slug, name)');

    if (!includeUnavailable) {
      query = query.eq('is_available', true);
    }

    const { data, error } = await query.order('display_order', { ascending: true });

    if (error || !data || data.length === 0) {
      return ARENAOS_MENU_ITEMS;
    }

    return data.map((item: any) => ({
      id: item.id,
      name: item.name,
      category: (item.menu_categories?.slug as 'mains' | 'sides' | 'desserts') || 'mains',
      categoryLabel: item.menu_categories?.name || 'Main Course',
      price: Number(item.price),
      description: item.description || '',
      isVeg: item.is_veg,
      isSpicy: item.is_spicy,
      badge: item.badge || undefined,
      servingNote: item.serving_note || undefined,
      isAvailable: item.is_available ?? true
    }));
  } catch (err) {
    console.warn('Falling back to local menu items:', err);
    return ARENAOS_MENU_ITEMS;
  }
}

/**
 * Updates menu item stock availability (Staff / Admin).
 */
export async function updateMenuItemAvailability(
  menuItemId: string,
  isAvailable: boolean
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: true };
  }

  try {
    // 1. Attempt RPC update_menu_item_availability
    const { data: rpcData, error: rpcError } = await db.rpc('update_menu_item_availability', {
      p_menu_item_id: menuItemId,
      p_is_available: isAvailable
    });

    if (!rpcError && rpcData?.success) {
      return { success: true };
    }

    if (rpcError && rpcError.code !== '42883' && rpcError.code !== 'PGRST202') {
      return { success: false, error: rpcError.message };
    }

    // 2. Fallback direct update
    const { error: updateError } = await db
      .from('menu_items')
      .update({
        is_available: isAvailable,
        updated_at: new Date().toISOString()
      })
      .eq('id', menuItemId);

    if (updateError) {
      return { success: false, error: updateError.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update item availability.' };
  }
}

/**
 * Updates menu item catalog price (Manager / Admin / Owner only).
 * Historical orders retain their original snapshotted price!
 */
export async function updateMenuItemPrice(
  menuItemId: string,
  newPrice: number
): Promise<{ success: boolean; error?: string }> {
  if (newPrice < 0) {
    return { success: false, error: 'Price must be non-negative.' };
  }

  if (!isSupabaseConfigured()) {
    return { success: true };
  }

  try {
    // 1. Attempt RPC update_menu_item_price
    const { data: rpcData, error: rpcError } = await db.rpc('update_menu_item_price', {
      p_menu_item_id: menuItemId,
      p_new_price: newPrice
    });

    if (!rpcError && rpcData?.success) {
      return { success: true };
    }

    if (rpcError && rpcError.code !== '42883' && rpcError.code !== 'PGRST202') {
      return { success: false, error: rpcError.message };
    }

    // 2. Fallback direct update
    const { error: updateError } = await db
      .from('menu_items')
      .update({
        price: newPrice,
        updated_at: new Date().toISOString()
      })
      .eq('id', menuItemId);

    if (updateError) {
      return { success: false, error: updateError.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update item price.' };
  }
}
