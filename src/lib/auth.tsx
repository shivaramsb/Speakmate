import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import type { Level } from '@/constants/levels';
import { supabase } from '@/lib/supabase';

export type Profile = {
  id: string;
  display_name: string;
  level: Level;
};

type AuthState = {
  /** True until we know whether the user is signed in (and have loaded their profile). */
  loading: boolean;
  session: Session | null;
  /** Null when the user is signed in but has not finished profile setup yet. */
  profile: Profile | null;
  saveProfile: (values: { display_name: string; level: Level }) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, display_name, level')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    let active = true;

    async function apply(next: Session | null) {
      let nextProfile: Profile | null = null;
      if (next) {
        try {
          nextProfile = await fetchProfile(next.user.id);
        } catch (e) {
          console.warn('Could not load profile', e);
        }
      }
      if (!active) return;
      setSession(next);
      setProfile(nextProfile);
      setLoading(false);
    }

    supabase.auth.getSession().then(({ data }) => apply(data.session));

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      // Token refreshes don't change who is signed in, so skip reloading the profile.
      if (event === 'TOKEN_REFRESHED') {
        setSession(next);
        return;
      }
      // Defer: Supabase recommends not awaiting other Supabase calls inside this callback.
      setTimeout(() => apply(next), 0);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const saveProfile = useCallback(
    async (values: { display_name: string; level: Level }) => {
      if (!session) throw new Error('Not signed in');
      const { data, error } = await supabase
        .from('profiles')
        .upsert({ id: session.user.id, ...values })
        .select('id, display_name, level')
        .single();
      if (error) throw error;
      setProfile(data as Profile);
    },
    [session],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  return (
    <AuthContext.Provider value={{ loading, session, profile, saveProfile, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
