/** The RevenueCat entitlement that unlocks Premium. Keep in sync with supabase/functions/_shared/premium.ts. */
export const ENTITLEMENT = 'premium';

/** Daily AI limits (enforced on the server in supabase/functions/ai-practice; these are for display). */
export const AI_LIMITS = {
  free: { replies: 15, feedbacks: 1 },
  premium: { replies: 150, feedbacks: 10 },
} as const;

/** What Premium gives, shown on the Premium screen. */
export const PREMIUM_BENEFITS = [
  { icon: '🤖', title: '10× more AI practice', text: 'About 10 sessions with Sam every day instead of 1.' },
  { icon: '📝', title: 'Feedback after every session', text: 'Score, corrections and useful phrases, up to 10 reports a day.' },
  { icon: '💛', title: 'Support SpeakMate', text: 'Calls with real people stay free for everyone.' },
] as const;
