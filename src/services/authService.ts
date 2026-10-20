/**
 * Authentication Service
 * Wraps Supabase Auth and Profile resolution.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import type { Database } from '../types/database.types';

type Profile = Database['public']['Tables']['profiles']['Row'];

export interface AuthState {
  user: any | null;
  profile: Profile | null;
  isLoading: boolean;
}

export async function getCurrentProfile(): Promise<Profile | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const { data: profile, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (error) {
      console.warn('Could not fetch user profile:', error.message);
      return null;
    }

    return profile;
  } catch (err) {
    console.error('Error getting profile:', err);
    return null;
  }
}

export async function signInWithEmail(email: string, password: string) {
  if (!isSupabaseConfigured()) {
    return { error: new Error('Supabase is not configured yet. Please bind project credentials.') };
  }
  return await supabase.auth.signInWithPassword({ email, password });
}

/**
 * Computes deterministic auth redirect URLs matching current origin or configured site URL.
 * Prevents Supabase Auth default fallback to unconfigured localhost port.
 */
export function getAuthRedirectUrl(path: string = '/account'): string {
  const origin = typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : ((import.meta.env?.VITE_SITE_URL as string) || 'http://localhost:5173');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${cleanPath}`;
}

export async function signUpWithEmail(
  email: string, 
  password: string, 
  fullName: string, 
  phone?: string,
  gamerTag?: string
) {
  if (!isSupabaseConfigured()) {
    return { error: new Error('Supabase is not configured yet. Please bind project credentials.') };
  }
  return await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: getAuthRedirectUrl('/account?confirmed=true'),
      data: {
        full_name: fullName,
        phone: phone || null,
        gamer_tag: gamerTag || null
      }
    }
  });
}

export async function signInWithMagicLink(email: string) {
  if (!isSupabaseConfigured()) {
    return { error: new Error('Supabase is not configured yet. Please bind project credentials.') };
  }
  return await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: getAuthRedirectUrl('/account?magic=true')
    }
  });
}

export async function resetPasswordForEmail(email: string) {
  if (!isSupabaseConfigured()) {
    return { error: new Error('Supabase is not configured yet. Please bind project credentials.') };
  }
  return await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: getAuthRedirectUrl('/account?action=reset-password')
  });
}

export async function signOut() {
  if (!isSupabaseConfigured()) return { error: null };
  return await supabase.auth.signOut();
}
