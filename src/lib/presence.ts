import { AppState } from 'react-native';

import { supabase } from '@/lib/supabase';

export type OnlineStats = {
  /** People at my level who used the app in the last 3 minutes (and could be matched with me). */
  online: number;
  /** Of those, how many are looking for a partner right now. */
  searching: number;
  /** Busiest hours (0-23, local time), busiest first; null until there is enough data. */
  bestHours: number[] | null;
};

/** How often the app says "I'm here" while it is open. The server counts 3 minutes as online. */
const HEARTBEAT_MS = 2 * 60_000;

/** Keeps "last seen" fresh while the app is in the foreground. Returns a stop function. */
export function startHeartbeat(): () => void {
  const beat = () => {
    supabase.rpc('heartbeat').then(
      () => {},
      () => {},
    );
  };
  let timer: ReturnType<typeof setInterval> | null = null;
  const start = () => {
    if (timer) return;
    beat();
    timer = setInterval(beat, HEARTBEAT_MS);
  };
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  if (AppState.currentState !== 'background') start();
  const sub = AppState.addEventListener('change', (state) => (state === 'active' ? start() : stop()));
  return () => {
    sub.remove();
    stop();
  };
}

export async function getOnlineStats(): Promise<OnlineStats> {
  const { data, error } = await supabase.rpc('online_stats', {
    p_utc_offset_min: new Date().getTimezoneOffset(),
  });
  if (error) throw error;
  const row = (data as { online: number; searching: number; best_hours: number[] | null }[])[0];
  return { online: row?.online ?? 0, searching: row?.searching ?? 0, bestHours: row?.best_hours ?? null };
}

/** 19 -> "7–8 PM", 11 -> "11 AM–12 PM". */
export function formatHour(hour: number): string {
  const label = (h: number) => {
    const h24 = h % 24;
    const suffix = h24 < 12 ? 'AM' : 'PM';
    return { n: h24 % 12 === 0 ? 12 : h24 % 12, suffix };
  };
  const a = label(hour);
  const b = label(hour + 1);
  return a.suffix === b.suffix ? `${a.n}–${b.n} ${b.suffix}` : `${a.n} ${a.suffix}–${b.n} ${b.suffix}`;
}
