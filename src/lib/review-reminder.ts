import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { getNotificationPermission } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';

/** Reminder time choices (local hour), or off. */
export const REVIEW_TIMES = [
  { value: 8, label: '8 AM' },
  { value: 13, label: '1 PM' },
  { value: 18, label: '6 PM' },
  { value: 21, label: '9 PM' },
  { value: 'off', label: 'Off' },
] as const;
export type ReviewTime = (typeof REVIEW_TIMES)[number]['value'];

const KEY = 'speakmate.reviewReminder';
const PREFIX = 'review-reminder-';
const DAYS = 7;

export async function getReviewTime(): Promise<ReviewTime> {
  const raw = await AsyncStorage.getItem(KEY);
  if (raw === 'off') return 'off';
  const hour = Number(raw);
  return REVIEW_TIMES.some((t) => t.value === hour) ? (hour as ReviewTime) : 21;
}

export async function setReviewTime(time: ReviewTime): Promise<void> {
  await AsyncStorage.setItem(KEY, String(time));
  await scheduleReviewReminders();
}

async function cancelReviewReminders() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/**
 * "5 phrases ready to review" at the chosen time on each of the next 7 days, counting the phrases
 * that will be due by then. Days with nothing due get no reminder. Re-run when phrases change
 * (Home and the review screen do this).
 */
export async function scheduleReviewReminders(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await cancelReviewReminders();
    const time = await getReviewTime();
    if (time === 'off' || (await getNotificationPermission()) !== 'granted') return;

    const { data, error } = await supabase.from('saved_phrases').select('due_at').limit(500);
    if (error || !data?.length) return;
    const dueTimes = data.map((p) => new Date(p.due_at as string).getTime());

    const now = new Date();
    for (let day = 0; day < DAYS; day++) {
      const when = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, time, 0, 0);
      if (when <= now) continue;
      const due = Math.min(dueTimes.filter((t) => t <= when.getTime()).length, 10);
      if (due === 0) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: `${PREFIX}${day}`,
        content: {
          title: '📒 Time for your phrase review',
          body: `${due} phrase${due === 1 ? '' : 's'} ready to review. It only takes 2 minutes!`,
          data: { url: '/review' },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: 'reminders' },
      });
    }
  } catch (e) {
    console.warn('Could not schedule review reminders', e);
  }
}
