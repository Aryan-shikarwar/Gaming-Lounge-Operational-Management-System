import { useState, useEffect } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import type { Database, UserRole } from '../types/database.types';

type Profile = Database['public']['Tables']['profiles']['Row'];

export interface UseAuthReturn {
  user: any | null;
  profile: Profile | null;
  role: UserRole;
  isStaff: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  refreshProfile: () => Promise<void>;
}

export function useAuth(): UseAuthReturn {
  const [user, setUser] = useState<any | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => isSupabaseConfigured());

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

  const role: UserRole = profile?.role || 'customer';
  const isStaff = role === 'staff' || role === 'manager' || role === 'admin' || role === 'owner' || role === 'kitchen';
  const isAdmin = role === 'admin' || role === 'owner';
  const isAuthenticated = Boolean(user);

  return {
    user,
    profile,
    role,
    isStaff,
    isAdmin,
    isLoading,
    isAuthenticated,
    refreshProfile
  };
}
