import { supabase } from '@/lib/supabase';

export const AUTH_CALLBACK = '';

/** On the web, Supabase reads the code from the page address by itself. */
export async function finishSignIn(_url: string): Promise<void> {}

/** Sends the whole page to Google; Google sends it back here, signed in. */
export async function signInWithGoogle(): Promise<boolean> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
  if (error) throw error;
  return true;
}
