import { useState, useEffect } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import type { Database, UserRole } from '../types/database.types';

type Profile = Database['public']['Tables']['profiles']['Row'];

export type PreviewRole = 'customer' | 'staff' | 'kitchen' | 'admin';

const PREVIEW_ROLE_STORAGE_KEY = 'arenaos_preview_role';
const PREVIEW_AUTH_EVENT = 'arenaos-preview-auth-change';

function getStoredPreviewRole(): PreviewRole | null {
  if (typeof window === 'undefined' || isSupabaseConfigured()) return null;
  try {
    const raw = sessionStorage.getItem(PREVIEW_ROLE_STORAGE_KEY);
    if (raw === 'customer' || raw === 'staff' || raw === 'kitchen' || raw === 'admin') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function enterPreviewRole(role: PreviewRole): void {
  if (typeof window === 'undefined' || isSupabaseConfigured()) return;
  try {
    sessionStorage.setItem(PREVIEW_ROLE_STORAGE_KEY, role);
    window.dispatchEvent(new Event(PREVIEW_AUTH_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function exitPreviewRole(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(PREVIEW_ROLE_STORAGE_KEY);
    window.dispatchEvent(new Event(PREVIEW_AUTH_EVENT));
  } catch {
    // ignore storage errors
  }
}

function buildPreviewProfile(role: PreviewRole): Profile {
  const now = new Date().toISOString();
  return {
    id: `preview-${role}-00000000`,
    full_name: `Portfolio Demo (${role.toUpperCase()})`,
    gamer_tag: role === 'customer' ? 'DEMO_PLAYER' : `DEMO_${role.toUpperCase()}`,
    email: `${role}@arenaos-preview.local`,
    phone: null,
    avatar_url: null,
    role,
    created_at: now,
    updated_at: now
  };
}

export interface UseAuthReturn {
  user: any | null;
  profile: Profile | null;
  role: UserRole;
  isStaff: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  isPreviewAuth: boolean;
  refreshProfile: () => Promise<void>;
}

export function useAuth(): UseAuthReturn {
  const [user, setUser] = useState<any | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => isSupabaseConfigured());
  const [previewRole, setPreviewRole] = useState<PreviewRole | null>(() => getStoredPreviewRole());

  useEffect(() => {
    if (isSupabaseConfigured()) return;
    const handlePreviewChange = () => {
      setPreviewRole(getStoredPreviewRole());
    };
    window.addEventListener(PREVIEW_AUTH_EVENT, handlePreviewChange);
    return () => {
      window.removeEventListener(PREVIEW_AUTH_EVENT, handlePreviewChange);
    };
  }, []);

  const fetchProfile = async (userId: string) => {
    try {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      if (data) {
        setProfile(data);
      }
    } catch (err) {
      console.warn('Failed to load user profile:', err);
    }
  };

  const refreshProfile = async () => {
    if (user?.id) {
      await fetchProfile(user.id);
    }
  };

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      return;
    }

    let isMounted = true;

    // Safety timeout to prevent infinite spinner if network request stalls
    const timeoutTimer = setTimeout(() => {
      if (isMounted) setIsLoading(false);
    }, 4000);

    // Fetch initial session
    supabase.auth.getSession().then(
        ({ data: { session } }) => {
          if (!isMounted) return;
          if (session?.user) {
            setUser(session.user);
            supabase
              .from('profiles')
              .select('*')
              .eq('id', session.user.id)
              .single()
              .then(
                ({ data }) => {
                  if (isMounted && data) {
                    setProfile(data);
                  }
                  if (isMounted) setIsLoading(false);
                },
                (err: unknown) => {
                  console.warn('Failed to load profile for user:', err);
                  if (isMounted) setIsLoading(false);
                }
              );
          } else {
            if (isMounted) setIsLoading(false);
          }
        },
        (err: unknown) => {
          console.warn('Failed to load initial auth session:', err);
          if (isMounted) setIsLoading(false);
        }
      );

    // Listen to auth changes
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      if (session?.user) {
        setUser(session.user);
        supabase
          .from('profiles')
          .select('*')
          .eq('id', session.user.id)
          .single()
          .then(
            ({ data }) => {
              if (isMounted) setProfile(data || null);
            },
            (err: unknown) => {
              console.warn('Failed to refresh profile on auth change:', err);
            }
          );
      } else {
        setUser(null);
        setProfile(null);
      }
    });

    return () => {
      isMounted = false;
      clearTimeout(timeoutTimer);
      subscription.unsubscribe();
    };
  }, []);

  const isPreviewAuth = !isSupabaseConfigured() && Boolean(previewRole);
  const effectiveProfile = isPreviewAuth && previewRole ? buildPreviewProfile(previewRole) : profile;
  const effectiveUser = isPreviewAuth && previewRole
    ? { id: `preview-${previewRole}-00000000`, email: `${previewRole}@arenaos-preview.local` }
    : user;

  const role: UserRole = effectiveProfile?.role || 'customer';
  const isStaff = role === 'staff' || role === 'manager' || role === 'admin' || role === 'owner' || role === 'kitchen';
  const isAdmin = role === 'admin' || role === 'owner';
  const isAuthenticated = Boolean(effectiveUser);

  return {
    user: effectiveUser,
    profile: effectiveProfile,
    role,
    isStaff,
    isAdmin,
    isLoading,
    isAuthenticated,
    isPreviewAuth,
    refreshProfile
  };
}
