/**
 * ArenaOS Supabase Client Singleton & Environment Guard
 * 
 * SECURITY DIRECTIVE:
 * - Only public VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are consumed here.
 * - Service-role credentials must NEVER be placed in client code.
 * - If credentials are not yet configured in .env, falls back gracefully to prevent runtime crashes.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-id') &&
    !supabaseAnonKey.includes('your-anon-key-here') &&
    !supabaseAnonKey.includes('your-publishable-key-here')
  );
};

// Fallback dummy URL and Key for type initialization when credentials are not yet bound
const fallbackUrl = 'https://placeholder-arenaos.supabase.co';
const fallbackKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.placeholder';

export const supabase: SupabaseClient<Database> = createClient<Database>(
  supabaseUrl || fallbackUrl,
  supabaseAnonKey || fallbackKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);
