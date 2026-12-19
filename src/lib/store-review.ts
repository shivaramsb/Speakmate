import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { Platform } from 'react-native';

import { getMyStats } from '@/lib/progress';

const KEY = 'speakmate.reviewAskedAt';
const MIN_CALLS = 3;
const MIN_TALK_SECONDS = 3 * 60;
const ASK_EVERY_DAYS = 90;

/**
 * After a good call (the user gave their partner a 👍 and talked 3+ minutes), and only once they've
 * had a few calls: show the Play Store / App Store rating pop-up, at most every 90 days.
 * The store decides whether to actually show it, and never tells us if the user rated.
 */
export async function maybeAskForReview(talkSeconds: number): Promise<void> {
  try {
    if (Platform.OS === 'web' || talkSeconds < MIN_TALK_SECONDS) return;
    const last = Number((await AsyncStorage.getItem(KEY)) ?? 0);
    if (Date.now() - last < ASK_EVERY_DAYS * 24 * 3600 * 1000) return;
    if (!(await StoreReview.hasAction())) return;
    const stats = await getMyStats();
    if (stats.totalCalls < MIN_CALLS) return;
    await AsyncStorage.setItem(KEY, String(Date.now()));
    await StoreReview.requestReview();
  } catch {
    // never let this get in the way
  }
}
