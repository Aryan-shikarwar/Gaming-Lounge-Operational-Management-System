/**
 * Authoritative Membership & Passes Service
 * Phase 8.12: Database-driven Membership Plans, Passes, and Customer Status.
 *
 * CRITICAL SAFETY RULES:
 * 1. Zero fake membership plans seeded. Returns honest empty list if none in database.
 * 2. Zero fabricated claims (e.g. no fake "Save 30%").
 * 3. Payment checkout boundary strictly preserved (Razorpay parked).
 * 4. Customers cannot self-grant or modify membership records.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import type { Database } from '../types/database.types';

const db = supabase as any;

export type MembershipPlanRow = Database['public']['Tables']['memberships']['Row'];
export type UserMembershipRow = Database['public']['Tables']['user_memberships']['Row'];

export interface CustomerMembershipStatus {
  hasActiveMembership: boolean;
  membership: {
    id: string;
    planId: string;
    planName: string;
    description: string | null;
    hoursRemaining: number;
    startDate: string;
    endDate: string;
    daysRemaining: number;
    isActive: boolean;
  } | null;
}

/**
 * Fetch all active membership / pass plans configured by ESPL management.
 * Returns an honest empty array if none exist in the database.
 */
export async function getActiveMembershipPlans(): Promise<MembershipPlanRow[]> {
  if (!isSupabaseConfigured()) return [];

  try {
    const { data, error } = await db
      .from('memberships')
      .select('*')
      .eq('is_active', true)
      .order('price', { ascending: true });

    if (error) {
      console.warn('Error fetching membership plans:', error.message);
      return [];
    }

    return (data as MembershipPlanRow[]) || [];
  } catch (err) {
    console.error('Failed to query memberships:', err);
    return [];
  }
}

/**
 * Admin: Fetch all membership plans.
 */
export async function getAllMembershipPlansAdmin(): Promise<MembershipPlanRow[]> {
  if (!isSupabaseConfigured()) return [];

  try {
    const { data, error } = await db
      .from('memberships')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data as MembershipPlanRow[]) || [];
  } catch (err) {
    console.error('Error fetching admin membership plans:', err);
    return [];
  }
}

/**
 * Fetch customer's active membership pass.
 */
export async function getCustomerMembership(userId: string): Promise<CustomerMembershipStatus> {
  if (!isSupabaseConfigured() || !userId) {
    return { hasActiveMembership: false, membership: null };
  }

  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await db
      .from('user_memberships')
      .select('*, plan:memberships(name, description)')
      .eq('user_id', userId)
      .eq('is_active', true)
      .lte('start_date', nowIso)
      .gte('end_date', nowIso)
      .order('end_date', { ascending: false })
      .maybeSingle();

    if (error || !data) {
      return { hasActiveMembership: false, membership: null };
    }

    const row = data as any;
    const endDate = new Date(row.end_date);
    const now = new Date();
    const diffMs = endDate.getTime() - now.getTime();
    const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));

    return {
      hasActiveMembership: true,
      membership: {
        id: row.id,
        planId: row.membership_id,
        planName: row.plan?.name || 'ESPL Pass',
        description: row.plan?.description || null,
        hoursRemaining: row.hours_remaining ?? 0,
        startDate: row.start_date,
        endDate: row.end_date,
        daysRemaining,
        isActive: row.is_active
      }
    };
  } catch (err) {
    console.error('Failed to load user membership:', err);
    return { hasActiveMembership: false, membership: null };
  }
}

/**
 * Admin: Create a new membership plan.
 */
export async function createMembershipPlanAdmin(
  plan: Omit<MembershipPlanRow, 'id' | 'created_at'>
): Promise<{ success: boolean; data?: MembershipPlanRow; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Database not connected' };
  }

  try {
    const { data, error } = await db
      .from('memberships')
      .insert({
        name: plan.name,
        description: plan.description,
        price: plan.price,
        duration_days: plan.duration_days,
        included_hours: plan.included_hours,
        is_active: plan.is_active
      })
      .select()
      .single();

    if (error) throw error;
    return { success: true, data: data as MembershipPlanRow };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin: Update an existing membership plan.
 */
export async function updateMembershipPlanAdmin(
  id: string,
  updates: Partial<MembershipPlanRow>
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Database not connected' };
  }

  try {
    const { error } = await db
      .from('memberships')
      .update(updates)
      .eq('id', id);

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
