import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from '@/lib/supabase';

/** Where Google (through Supabase) sends the user back to: speakmate://auth-callback */
export const AUTH_CALLBACK = Linking.createURL('auth-callback');

/** Exchanges the one-time code from the login redirect for a session. Safe to call twice. */
export async function finishSignIn(url: string): Promise<void> {
  const code = new URL(url).searchParams.get('code');
  if (!code) return;
  const { data } = await supabase.auth.getSession();
  if (data.session) return; // already finished (the other path got there first)
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) throw error;
}

/**
 * Opens Google sign-in in a secure browser tab. Returns false if the user closed it.
 * On success the auth listener switches screens automatically.
 */
export async function signInWithGoogle(): Promise<boolean> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: AUTH_CALLBACK, skipBrowserRedirect: true },
  });
  if (error || !data.url) throw error ?? new Error('Could not start Google sign-in.');

  const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_CALLBACK);
  if (result.type !== 'success') return false;
  await finishSignIn(result.url);
  return true;
}
