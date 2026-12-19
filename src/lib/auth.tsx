import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import type { Level } from '@/constants/levels';
import { unregisterPushToken } from '@/lib/notifications';
import { resetPurchaser } from '@/lib/purchases';
import { supabase } from '@/lib/supabase';

export type Profile = {
  id: string;
  display_name: string;
  level: Level;
  /** Set when the user confirmed they are 18+ and accepted the Terms and Privacy Policy. */
  age_confirmed_at: string | null;
  terms_accepted_at: string | null;
  /** "Someone is looking for a partner" push alerts. */
  partner_alerts: boolean;
  /** "About you" (keys from src/constants/about.ts). Partners see these in calls. */
  interests: string[];
  occupation: string | null;
  goals: string[];
  native_language: string | null;
  /** Set once the user saved or skipped the "About you" step. */
  about_completed_at: string | null;
  /** Self-declared, optional, set once. Only used for women-only matching; never shown to others. */
  gender: 'woman' | 'man' | 'other' | null;
  /** Only match with other women (women only). */
  women_only: boolean;
  /** Who can ring this person directly. */
  friend_calls: 'friends' | 'nobody';
  /** Appear (first name only) on weekly leaderboards. */
  show_on_leaderboard: boolean;
  /** Sunday "Your week on SpeakMate" push. */
  weekly_recap: boolean;
};

export type PrivacySettings = Partial<Pick<Profile, 'gender' | 'women_only' | 'friend_calls' | 'show_on_leaderboard' | 'weekly_recap'>>;

export type AboutInput = Pick<Profile, 'interests' | 'occupation' | 'goals' | 'native_language'>;

const PROFILE_COLUMNS =
  'id, display_name, level, age_confirmed_at, terms_accepted_at, partner_alerts, interests, occupation, goals, native_language, about_completed_at, gender, women_only, friend_calls, show_on_leaderboard, weekly_recap';

type ProfileInput = {
  display_name: string;
  level: Level;
  /** Pass true when the user ticks the 18+ / terms box; records the time. */
  acceptTerms?: boolean;
};

type AuthState = {
  /** True until we know whether the user is signed in (and have loaded their profile). */
  loading: boolean;
  session: Session | null;
  /** Null when the user is signed in but has not finished profile setup yet. */
  profile: Profile | null;
  saveProfile: (values: ProfileInput) => Promise<void>;
  signOut: () => Promise<void>;
  /** Permanently deletes the account on the server, then signs out. */
  deleteAccount: () => Promise<void>;
  setPartnerAlerts: (enabled: boolean) => Promise<void>;
  /** Saves "About you" (also used for "Skip for now" with empty values). */
  saveAbout: (values: AboutInput) => Promise<void>;
  /** Saves "Who can call me", gender and women-only matching. */
  savePrivacy: (values: PrivacySettings) => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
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
    async ({ acceptTerms, ...values }: ProfileInput) => {
      if (!session) throw new Error('Not signed in');
      const now = new Date().toISOString();
      const consent = acceptTerms ? { age_confirmed_at: now, terms_accepted_at: now } : {};
      const { data, error } = await supabase
        .from('profiles')
        .upsert({ id: session.user.id, ...values, ...consent })
        .select(PROFILE_COLUMNS)
        .single();
      if (error) throw error;
      setProfile(data as Profile);
    },
    [session],
  );

  const signOut = useCallback(async () => {
    await unregisterPushToken().catch(() => {});
    await resetPurchaser();
    await supabase.auth.signOut();
  }, []);

  const setPartnerAlerts = useCallback(
    async (enabled: boolean) => {
      if (!session) throw new Error('Not signed in');
      const { data, error } = await supabase
        .from('profiles')
        .update({ partner_alerts: enabled })
        .eq('id', session.user.id)
        .select(PROFILE_COLUMNS)
        .single();
      if (error) throw error;
      setProfile(data as Profile);
    },
    [session],
  );

  const saveAbout = useCallback(
    async (values: AboutInput) => {
      if (!session) throw new Error('Not signed in');
      const { data, error } = await supabase
        .from('profiles')
        .update({ ...values, about_completed_at: new Date().toISOString() })
        .eq('id', session.user.id)
        .select(PROFILE_COLUMNS)
        .single();
      if (error) throw error;
      setProfile(data as Profile);
    },
    [session],
  );

  const savePrivacy = useCallback(
    async (values: PrivacySettings) => {
      if (!session) throw new Error('Not signed in');
      const { data, error } = await supabase
        .from('profiles')
        .update(values)
        .eq('id', session.user.id)
        .select(PROFILE_COLUMNS)
        .single();
      if (error) {
        throw new Error(
          error.message.includes('GENDER_LOCKED')
            ? 'Your gender is already set. To change it, contact support.'
            : 'Could not save. Please try again.',
        );
      }
      setProfile(data as Profile);
    },
    [session],
  );

  const deleteAccount = useCallback(async () => {
    const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
    if (error) throw new Error('Could not delete your account. Please try again.');
    // The login no longer exists on the server; clear it on this device too.
    await supabase.auth.signOut({ scope: 'local' });
  }, []);

  return (
    <AuthContext.Provider value={{ loading, session, profile, saveProfile, signOut, deleteAccount, setPartnerAlerts, saveAbout, savePrivacy }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
