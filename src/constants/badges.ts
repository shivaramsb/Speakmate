export type BadgeCounts = {
  calls: number;
  minutes: number;
  bestStreak: number;
  friends: number;
  savedPhrases: number;
  reviews: number;
  reviewDays: number;
  aiFeedbacks: number;
  /** 0 Bronze, 1 Silver, 2 Gold, 3 Diamond. */
  bestLeague: number;
};

export type Badge = {
  id: string;
  emoji: string;
  name: string;
  /** How to earn it (shown on locked badges too). */
  how: string;
  counter: keyof BadgeCounts;
  goal: number;
};

export const BADGES: Badge[] = [
  { id: 'first-call', emoji: '📞', name: 'First call', how: 'Talk to someone for 1 minute', counter: 'calls', goal: 1 },
  { id: 'calls-10', emoji: '🗣️', name: 'Chatterbox', how: 'Finish 10 calls', counter: 'calls', goal: 10 },
  { id: 'calls-50', emoji: '🎤', name: 'Confident speaker', how: 'Finish 50 calls', counter: 'calls', goal: 50 },
  { id: 'minutes-60', emoji: '⏱️', name: 'First hour', how: 'Talk for 60 minutes in total', counter: 'minutes', goal: 60 },
  { id: 'minutes-300', emoji: '🕔', name: '5 hours', how: 'Talk for 5 hours in total', counter: 'minutes', goal: 300 },
  { id: 'minutes-1200', emoji: '🏅', name: '20 hours', how: 'Talk for 20 hours in total', counter: 'minutes', goal: 1200 },
  { id: 'streak-3', emoji: '🔥', name: 'On fire', how: 'Practise 3 days in a row', counter: 'bestStreak', goal: 3 },
  { id: 'streak-7', emoji: '📅', name: 'One week', how: 'Practise 7 days in a row', counter: 'bestStreak', goal: 7 },
  { id: 'streak-30', emoji: '🌟', name: 'Unstoppable', how: 'Practise 30 days in a row', counter: 'bestStreak', goal: 30 },
  { id: 'friend-1', emoji: '👥', name: 'New friend', how: 'Make your first friend', counter: 'friends', goal: 1 },
  { id: 'friends-5', emoji: '🤝', name: 'Social', how: 'Have 5 friends', counter: 'friends', goal: 5 },
  { id: 'saved-10', emoji: '📒', name: 'Collector', how: 'Save 10 phrases', counter: 'savedPhrases', goal: 10 },
  { id: 'reviews-50', emoji: '🧠', name: 'Good memory', how: 'Review 50 phrases', counter: 'reviews', goal: 50 },
  { id: 'review-days-7', emoji: '📚', name: 'Study habit', how: 'Review phrases on 7 different days', counter: 'reviewDays', goal: 7 },
  { id: 'league-silver', emoji: '🥈', name: 'Silver league', how: 'Finish a week in the top 5 of Bronze', counter: 'bestLeague', goal: 1 },
  { id: 'league-gold', emoji: '🥇', name: 'Gold league', how: 'Reach the Gold league', counter: 'bestLeague', goal: 2 },
  { id: 'league-diamond', emoji: '💎', name: 'Diamond league', how: 'Reach the Diamond league', counter: 'bestLeague', goal: 3 },
  { id: 'ai-feedback', emoji: '🤖', name: 'Feedback fan', how: 'Get your first AI feedback report', counter: 'aiFeedbacks', goal: 1 },
];
