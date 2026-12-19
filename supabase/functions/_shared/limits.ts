// Daily AI limits per user. Keep in sync with src/constants/plans.ts.
// "feedback" is shared by AI practice reports and real-call reports.
export const LIMITS = {
  free: { reply: 15, feedback: 1 }, // about one short AI session a day
  premium: { reply: 150, feedback: 10 },
};
