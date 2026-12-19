// Shared by ai-practice and call-feedback: the end-of-session English report.

/** Where the learner's words came from: an AI practice chat, or their own side of a real call. */
export type FeedbackSource = 'ai' | 'call';

export function feedbackSystem(level: string, source: FeedbackSource) {
  const what =
    source === 'ai'
      ? 'a voice practice conversation between a learner and an AI partner. Judge only the LEARNER\'s lines.'
      : "a transcript of the learner's own side of a voice call with another English learner (the partner's words are not included). Filler words like um and uh are kept: mention them only if they get in the way of fluency.";
  return `You are an experienced, encouraging English teacher. You will read ${what}
The words came through speech recognition, so ignore missing punctuation, capital letters and obvious recognition errors; focus on grammar, word choice and fluency.
The learner's level is ${level}.

Give:
- score: fluency and accuracy from 1 to 10 for their level (be honest but kind).
- summary: 1 or 2 sentences on what they did well.
- corrections: up to 5 real mistakes, each with the original words, a better version, and a short reason. Empty if there were none.
- phrases: up to 3 useful natural phrases related to what they wanted to say, with a short meaning.
- tip: one practical tip for next time.
Write in simple English the learner can understand.`;
}

export const FEEDBACK_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'integer' },
    summary: { type: 'string' },
    corrections: {
      type: 'array',
      items: {
        type: 'object',
        properties: { original: { type: 'string' }, better: { type: 'string' }, why: { type: 'string' } },
        required: ['original', 'better', 'why'],
        additionalProperties: false,
      },
    },
    phrases: {
      type: 'array',
      items: {
        type: 'object',
        properties: { phrase: { type: 'string' }, meaning: { type: 'string' } },
        required: ['phrase', 'meaning'],
        additionalProperties: false,
      },
    },
    tip: { type: 'string' },
  },
  required: ['score', 'summary', 'corrections', 'phrases', 'tip'],
  additionalProperties: false,
};


export function textOf(message: { content: { type: string; text?: string }[] }) {
  return message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
    .trim();
}

