import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

import type { Level } from '@/constants/levels';

/** Talking speed for the AI partner: slower for beginners. */
export const SPEECH_RATE: Record<Level, number> = { beginner: 0.85, intermediate: 0.95, advanced: 1 };

/**
 * Continuous listening lets learners pause to think mid-sentence; we decide when they finished.
 * Android supports it from Android 13. On the web, Chrome's own end-of-speech detection is used.
 */
export const CAN_LISTEN_CONTINUOUSLY =
  Platform.OS === 'ios' || (Platform.OS === 'android' && Number(Platform.Version) >= 33);

let chosen: Promise<string | undefined> | null = null;

/**
 * Picks the most natural-sounding English voice (once), or undefined for the default.
 * Android keeps the user's default voice: its engine already picks a good one, and some voices
 * listed there need a download or internet before they can speak.
 */
export function pickVoice(): Promise<string | undefined> {
  if (Platform.OS === 'android') return Promise.resolve(undefined);
  chosen ??= Speech.getAvailableVoicesAsync()
    .then((voices) => {
      if (voices.length === 0) {
        chosen = null; // browsers load voices lazily: try again next time
        return undefined;
      }
      let best: { id: string; score: number } | undefined;
      for (const v of voices) {
        const lang = v.language.replace('_', '-').toLowerCase();
        if (!lang.startsWith('en-')) continue;
        const name = `${v.name} ${v.identifier}`.toLowerCase();
        let score = lang === 'en-us' ? 3 : lang === 'en-gb' ? 2 : 1;
        if (v.quality === Speech.VoiceQuality.Enhanced) score += 4; // iOS premium/enhanced voices
        if (name.includes('premium') || name.includes('neural') || name.includes('natural')) score += 3;
        if (name.includes('google')) score += 2; // Chrome's "Google US English" sounds much better than the OS voice
        if (name.includes('novelty') || name.includes('eloquence')) score -= 10; // robotic/joke voices
        if (!best || score > best.score) best = { id: v.identifier, score };
      }
      return best?.id;
    })
    .catch(() => undefined);
  return chosen;
}

/** Removes things text-to-speech reads badly: emoji, markdown symbols, extra spaces. */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[*_#`~>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
