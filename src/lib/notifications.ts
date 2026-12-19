import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { STREAK_MINUTES, type Stats } from '@/lib/progress';
import { supabase } from '@/lib/supabase';

const TOKEN_KEY = 'speakmate.pushToken';
const REMINDERS_KEY = 'speakmate.streakReminders';
const PROMPT_DISMISSED_KEY = 'speakmate.notificationPromptDismissed';
const REMINDER_HOUR = 19; // 7 PM local time
const REMINDER_DAYS = 3;
const REMINDER_PREFIX = 'streak-reminder-';

// Show notifications even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function createChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('partners', {
    name: 'Partner alerts',
    description: 'When someone at your level is looking for a partner',
    importance: AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync('reminders', {
    name: 'Streak reminders',
    description: 'A daily reminder to practise',
    importance: AndroidImportance.DEFAULT,
  });
  await Notifications.setNotificationChannelAsync('friends', {
    name: 'Friends and messages',
    description: 'Friend requests and new messages',
    importance: AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync('calls', {
    name: 'Calls from friends',
    description: 'When a friend calls you',
    importance: AndroidImportance.MAX,
  });
}

export async function getNotificationPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

/** Asks for permission (Android 13+ / iOS show a prompt) and registers this device. */
export async function enableNotifications(): Promise<boolean> {
  await createChannels(); // Android only shows the prompt after a channel exists
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') {
    ({ status } = await Notifications.requestPermissionsAsync());
  }
  if (status !== 'granted') return false;
  await registerPushToken();
  return true;
}

/** Sends this device's push token to our server, so partner alerts can reach it. */
export async function registerPushToken(): Promise<void> {
  try {
    await createChannels();
    if ((await getNotificationPermission()) !== 'granted') return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    const { error } = await supabase.rpc('register_push_token', { p_token: token });
    if (error) throw error;
    await AsyncStorage.setItem(TOKEN_KEY, token);
  } catch (e) {
    console.warn('Could not register for push notifications', e);
  }
}

/** Call before signing out, so this device stops getting the old account's alerts. */
export async function unregisterPushToken(): Promise<void> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (!token) return;
  await supabase.rpc('unregister_push_token', { p_token: token });
  await AsyncStorage.removeItem(TOKEN_KEY);
}

export async function getRemindersEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(REMINDERS_KEY)) !== 'off';
}

export async function setRemindersEnabled(enabled: boolean, stats?: Stats | null): Promise<void> {
  await AsyncStorage.setItem(REMINDERS_KEY, enabled ? 'on' : 'off');
  if (enabled && stats) await scheduleStreakReminders(stats);
  else if (!enabled) await cancelStreakReminders();
}

async function cancelStreakReminders() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(REMINDER_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/**
 * Schedules a 7 PM reminder for each of the next few days, skipping today if the user has
 * already practised. Re-run whenever stats change (Home does this), so the messages stay current.
 */
export async function scheduleStreakReminders(stats: Stats): Promise<void> {
  try {
    if (!(await getRemindersEnabled())) return;
    if ((await getNotificationPermission()) !== 'granted') return;
    await createChannels();
    await cancelStreakReminders();

    const now = new Date();
    for (let day = 0; day < REMINDER_DAYS; day++) {
      const when = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, REMINDER_HOUR, 0, 0);
      if (when <= now) continue;
      if (day === 0 && stats.talkedToday) continue;

      const streak = stats.currentStreak;
      const body =
        day === 0 && streak > 0
          ? `Don't lose your ${streak}-day streak 🔥 Talk for ${STREAK_MINUTES} minutes today.`
          : `A ${STREAK_MINUTES}-minute chat keeps your English growing. Find a partner now 💬`;

      await Notifications.scheduleNotificationAsync({
        identifier: `${REMINDER_PREFIX}${day}`,
        content: { title: 'Time to practise English', body, data: { url: '/' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: 'reminders' },
      });
    }
  } catch (e) {
    console.warn('Could not schedule streak reminders', e);
  }
}

/** Asks the server to alert offline users at our level that we are looking for a partner. */
export async function notifyPartners(): Promise<void> {
  const { error } = await supabase.functions.invoke('notify-partners', { method: 'POST' });
  if (error) console.warn('notify-partners failed', error.message);
}

export async function isPromptDismissed(): Promise<boolean> {
  return (await AsyncStorage.getItem(PROMPT_DISMISSED_KEY)) === 'yes';
}

export async function dismissPrompt(): Promise<void> {
  await AsyncStorage.setItem(PROMPT_DISMISSED_KEY, 'yes');
}

/** Opens the screen a tapped notification points to (data.url). Returns an unsubscribe function. */
export function listenForNotificationTaps(open: (url: string) => void): () => void {
  const handle = (response: Notifications.NotificationResponse | null) => {
    const url = response?.notification.request.content.data?.url;
    if (typeof url === 'string') open(url);
  };
  // App opened by tapping a notification while it was closed.
  handle(Notifications.getLastNotificationResponse());
  Notifications.clearLastNotificationResponse();
  const sub = Notifications.addNotificationResponseReceivedListener((response) => {
    handle(response);
    Notifications.clearLastNotificationResponse();
  });
  return () => sub.remove();
}
