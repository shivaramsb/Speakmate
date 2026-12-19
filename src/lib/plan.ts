import { AI_LIMITS } from '@/constants/plans';
import { supabase } from '@/lib/supabase';

export type Plan = {
  premium: boolean;
  /** When Premium ends or renews (null if not premium or lifetime). */
  renewsAt: Date | null;
  /** Premium only from invite rewards (no paid subscription): ends at this time. */
  freeUntil: Date | null;
  repliesLeft: number;
  feedbacksLeft: number;
};

/** The user's plan and today's AI allowance (days are counted in UTC, like the server). */
export async function getPlan(): Promise<Plan> {
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: premiumRow }, { data: grantRow }, { data: usage }] = await Promise.all([
    supabase.from('premium').select('expires_at').maybeSingle(),
    supabase.from('premium_grants').select('expires_at').maybeSingle(),
    supabase.from('ai_usage').select('replies, feedbacks').eq('day', today).maybeSingle(),
  ]);
  const now = new Date();
  const expires = premiumRow?.expires_at ? new Date(premiumRow.expires_at) : null;
  const paid = expires !== null && expires > now;
  const granted = grantRow?.expires_at ? new Date(grantRow.expires_at) : null;
  const free = granted !== null && granted > now;
  const premium = paid || free;
  const limits = premium ? AI_LIMITS.premium : AI_LIMITS.free;
  return {
    premium,
    renewsAt: paid && expires && expires.getFullYear() < 9000 ? expires : null,
    freeUntil: !paid && free ? granted : null,
    repliesLeft: Math.max(0, limits.replies - (usage?.replies ?? 0)),
    feedbacksLeft: Math.max(0, limits.feedbacks - (usage?.feedbacks ?? 0)),
  };
}
