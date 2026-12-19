// "About you" choices. The keys are stored in the database; the database only accepts these
// keys (see supabase/migrations/20261219030000_about_you.sql), so keep both lists in sync.

export type Choice = { value: string; label: string; emoji?: string };

export const INTERESTS: Choice[] = [
  { value: 'travel', label: 'Travel', emoji: '✈️' },
  { value: 'movies', label: 'Movies & TV', emoji: '🎬' },
  { value: 'music', label: 'Music', emoji: '🎵' },
  { value: 'sports', label: 'Sports', emoji: '⚽' },
  { value: 'cricket', label: 'Cricket', emoji: '🏏' },
  { value: 'food', label: 'Food & cooking', emoji: '🍳' },
  { value: 'technology', label: 'Technology', emoji: '💻' },
  { value: 'business', label: 'Business', emoji: '📈' },
  { value: 'books', label: 'Books', emoji: '📚' },
  { value: 'gaming', label: 'Gaming', emoji: '🎮' },
  { value: 'fitness', label: 'Fitness', emoji: '🏋️' },
  { value: 'art', label: 'Art & design', emoji: '🎨' },
  { value: 'science', label: 'Science', emoji: '🔬' },
  { value: 'nature', label: 'Nature', emoji: '🌿' },
  { value: 'fashion', label: 'Fashion', emoji: '👗' },
  { value: 'photography', label: 'Photography', emoji: '📷' },
  { value: 'pets', label: 'Pets', emoji: '🐶' },
  { value: 'history', label: 'History', emoji: '🏛️' },
  { value: 'cars', label: 'Cars & bikes', emoji: '🏍️' },
  { value: 'news', label: 'News & current affairs', emoji: '📰' },
];

export const OCCUPATIONS: Choice[] = [
  { value: 'student', label: 'Student' },
  { value: 'working', label: 'Working professional' },
  { value: 'job_seeker', label: 'Looking for a job' },
  { value: 'business', label: 'Business owner' },
  { value: 'homemaker', label: 'Homemaker' },
  { value: 'retired', label: 'Retired' },
  { value: 'other', label: 'Other' },
];

export const GOALS: Choice[] = [
  { value: 'job', label: 'Job interviews', emoji: '💼' },
  { value: 'work', label: 'Speaking at work', emoji: '🏢' },
  { value: 'study_abroad', label: 'Studying abroad', emoji: '🎓' },
  { value: 'exams', label: 'IELTS / TOEFL / PTE', emoji: '📝' },
  { value: 'travel', label: 'Travel', emoji: '🌍' },
  { value: 'daily', label: 'Everyday conversation', emoji: '☕' },
  { value: 'confidence', label: 'Confidence speaking', emoji: '💪' },
];

export const NATIVE_LANGUAGES: Choice[] = [
  { value: 'hindi', label: 'Hindi' },
  { value: 'marathi', label: 'Marathi' },
  { value: 'bengali', label: 'Bengali' },
  { value: 'telugu', label: 'Telugu' },
  { value: 'tamil', label: 'Tamil' },
  { value: 'gujarati', label: 'Gujarati' },
  { value: 'kannada', label: 'Kannada' },
  { value: 'malayalam', label: 'Malayalam' },
  { value: 'punjabi', label: 'Punjabi' },
  { value: 'odia', label: 'Odia' },
  { value: 'urdu', label: 'Urdu' },
  { value: 'nepali', label: 'Nepali' },
  { value: 'arabic', label: 'Arabic' },
  { value: 'spanish', label: 'Spanish' },
  { value: 'portuguese', label: 'Portuguese' },
  { value: 'french', label: 'French' },
  { value: 'chinese', label: 'Chinese' },
  { value: 'indonesian', label: 'Indonesian' },
  { value: 'other', label: 'Other' },
];

export const MIN_INTERESTS = 3;
export const MAX_INTERESTS = 8;
export const MAX_GOALS = 3;

/** "✈️ Travel" for a stored key, or undefined if unknown. */
export function choiceLabel(list: Choice[], value: string | null | undefined): string | undefined {
  const c = list.find((x) => x.value === value);
  return c ? (c.emoji ? `${c.emoji} ${c.label}` : c.label) : undefined;
}
