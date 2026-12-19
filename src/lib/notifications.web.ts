// Notifications are phone-only. The web version (used for testing on a PC) does nothing,
// except partner alerts, which a web user can still trigger for phone users.
import type { Stats } from '@/lib/progress';
import { supabase } from '@/lib/supabase';

export async function getNotificationPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  return 'denied';
}
export async function enableNotifications(): Promise<boolean> {
  return false;
}
export async function registerPushToken(): Promise<void> {}
export async function unregisterPushToken(): Promise<void> {}
export async function getRemindersEnabled(): Promise<boolean> {
  return false;
}
export async function setRemindersEnabled(_enabled: boolean, _stats?: Stats | null): Promise<void> {}
export async function scheduleStreakReminders(_stats: Stats): Promise<void> {}
export async function notifyPartners(): Promise<void> {
  const { error } = await supabase.functions.invoke('notify-partners', { method: 'POST' });
  if (error) console.warn('notify-partners failed', error.message);
}
export async function isPromptDismissed(): Promise<boolean> {
  return true;
}
export async function dismissPrompt(): Promise<void> {}
export function listenForNotificationTaps(_open: (url: string) => void): () => void {
  return () => {};
}
