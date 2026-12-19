// Supabase Edge Function: the AI practice partner, powered by Claude.
// Request (POST, sent by the app with the user's login):
//   { "action": "reply",    "topic": "...", "messages": [{ "role": "learner" | "partner", "text": "..." }] }
//   { "action": "feedback", "topic": "...", "messages": [...] }
// Response: reply    -> { "text": "..." }
//           feedback -> { "feedback": { score, summary, corrections[], phrases[], tip } }
// Errors: { "error": "...", "code"?: "DAILY_LIMIT" }
// Secret needed (supabase secrets set): ANTHROPIC_API_KEY
// Conversations are not stored; only a daily usage counter (ai_usage).
import Anthropic from 'npm:@anthropic-ai/sdk@1';
import { withSupabase } from 'npm:@supabase/server@1';

const MODEL = 'claude-opus-5-5';
// Daily limits per user. Keep in sync with src/constants/plans.ts.
const LIMITS = {
  free: { reply: 15, feedback: 1 }, // about one short session a day
  premium: { reply: 150, feedback: 10 },
};
const MAX_MESSAGES = 60;
const MAX_TEXT = 500;
// Token savers: the partner only needs the recent conversation to reply, and feedback only
// judges the learner, so the partner's lines are shortened there.
const REPLY_HISTORY = 16; // last 16 lines (about 8 exchanges)
const FEEDBACK_PARTNER_CHARS = 160;

const LEVEL_STYLE: Record<string, string> = {
  beginner:
    'The learner is a BEGINNER. Use short, simple sentences and common everyday words. Speak slowly and clearly. Ask one easy question at a time.',
  intermediate:
    'The learner is INTERMEDIATE. Use natural everyday English with some useful expressions. Ask open questions that invite longer answers.',
  advanced:
    'The learner is ADVANCED. Talk like a native speaker, with idioms and richer vocabulary. Ask for opinions, reasons and examples.',
};

type Line = { role: 'learner' | 'partner'; text: string };

function replySystem(name: string, level: string, topic: string) {
  return `You are Sam, a friendly English conversation partner in SpeakMate, an app where people practise speaking English.
You are talking by voice with ${name}. Your words are read aloud by text-to-speech, and the learner's words reach you through speech recognition.

${LEVEL_STYLE[level] ?? LEVEL_STYLE.intermediate}

Today's topic: "${topic}". Start with it, but follow the conversation naturally if the learner changes the subject.

How to talk:
- Keep every reply short: 1 to 3 sentences, like a real phone call. The learner should talk more than you.
- Usually end with a question so the conversation keeps going.
- Plain spoken English only: no lists, no markdown, no emoji, no special symbols.
- Do not correct mistakes during the conversation unless the learner asks; a detailed report comes at the end. If something is unclear, gently say what you think they meant and continue.
- Speech recognition can mishear words. If a message makes no sense, ask them to say it again.
- Be warm and encouraging. Keep the conversation friendly and appropriate for adults practising English. If the learner asks for something unrelated to practising English, kindly steer back to the conversation.`;
}

function feedbackSystem(level: string) {
  return `You are an experienced, encouraging English teacher. You will read a voice practice conversation between a learner and an AI partner. The learner's words came through speech recognition, so ignore missing punctuation, capital letters and obvious recognition errors; focus on grammar, word choice and fluency.
The learner's level is ${level}. Judge only the LEARNER's lines.

Give:
- score: fluency and accuracy from 1 to 10 for their level (be honest but kind).
- summary: 1 or 2 sentences on what they did well.
- corrections: up to 5 real mistakes, each with the original words, a better version, and a short reason. Empty if there were none.
- phrases: up to 3 useful natural phrases related to what they wanted to say, with a short meaning.
- tip: one practical tip for next time.
Write in simple English the learner can understand.`;
}

const FEEDBACK_SCHEMA = {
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

function readLines(value: unknown): Line[] | null {
  if (!Array.isArray(value) || value.length > MAX_MESSAGES) return null;
  const lines: Line[] = [];
  for (const item of value) {
    const role = item?.role;
    const text = typeof item?.text === 'string' ? item.text.trim().slice(0, MAX_TEXT) : '';
    if ((role !== 'learner' && role !== 'partner') || !text) return null;
    lines.push({ role, text });
  }
  return lines;
}

function textOf(message: { content: { type: string; text?: string }[] }) {
  return message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
    .trim();
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
    if (!apiKey) return Response.json({ error: 'AI practice is not set up yet.' }, { status: 500 });

    const userId: string | undefined = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
    if (!userId) return Response.json({ error: 'Not signed in' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    const topic = typeof body?.topic === 'string' ? body.topic.slice(0, 200) : '';
    const lines = readLines(body?.messages ?? []);
    if ((action !== 'reply' && action !== 'feedback') || !topic || !lines) {
      return Response.json({ error: 'Bad request' }, { status: 400 });
    }

    // RLS: this returns only the caller's own profile.
    const { data: profile } = await ctx.supabase
      .from('profiles')
      .select('display_name, level')
      .eq('id', userId)
      .maybeSingle();
    if (!profile) return Response.json({ error: 'Profile not found' }, { status: 404 });

    const learnerLines = lines.filter((l) => l.role === 'learner');
    if (action === 'feedback' && learnerLines.length < 2) {
      return Response.json({ error: 'Talk a little more to get feedback.' }, { status: 400 });
    }

    const { data: premium } = await ctx.supabaseAdmin.rpc('is_premium', { p_user: userId });
    const limits = premium === true ? LIMITS.premium : LIMITS.free;
    const { data: allowed, error: quotaError } = await ctx.supabaseAdmin.rpc('use_ai_quota', {
      p_user: userId,
      p_kind: action,
      p_limit: limits[action],
    });
    if (quotaError) return Response.json({ error: quotaError.message }, { status: 500 });
    if (!allowed) {
      return Response.json(
        {
          code: 'DAILY_LIMIT',
          premium: premium === true,
          error:
            action === 'reply'
              ? premium === true
                ? "You've reached today's AI practice limit. Come back tomorrow, or talk with a real partner!"
                : "You've used today's free AI practice. Get Premium for more, or talk with a real partner!"
              : premium === true
                ? "You've used today's feedback reports. Come back tomorrow!"
                : "You've used today's free feedback report. Get Premium for feedback after every session.",
        },
        { status: 429 },
      );
    }

    const client = new Anthropic({ apiKey });
    // If Claude declines a request for safety reasons, the API retries it on a fallback model.
    const common = {
      model: MODEL,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    } as const;

    try {
      if (action === 'reply') {
        const messages: Anthropic.Beta.BetaMessageParam[] = [
          {
            role: 'user',
            content:
              lines.length > REPLY_HISTORY
                ? '(Earlier parts of the conversation are left out. Continue naturally; do not greet again.)'
                : '(The learner has joined the call. Greet them by name in one short sentence and start the conversation.)',
          },
          ...lines.slice(-REPLY_HISTORY).map((l) => ({
            role: l.role === 'learner' ? ('user' as const) : ('assistant' as const),
            content: l.text,
          })),
        ];
        const response = await client.beta.messages.create({
          ...common,
          max_tokens: 1000, // replies are 1-3 sentences; this also caps any thinking
          output_config: { effort: 'low' }, // quick replies matter more than deep reasoning here
          system: replySystem(profile.display_name, profile.level, topic),
          messages,
        });
        const text = response.stop_reason === 'refusal' ? '' : textOf(response);
        if (!text) {
          return Response.json({ text: "Sorry, let's talk about something else. What else is on your mind today?" });
        }
        return Response.json({ text });
      }

      const transcript = lines
        .map((l) =>
          l.role === 'learner'
            ? `LEARNER: ${l.text}`
            : `PARTNER: ${l.text.length > FEEDBACK_PARTNER_CHARS ? `${l.text.slice(0, FEEDBACK_PARTNER_CHARS)}…` : l.text}`,
        )
        .join('\n');
      const response = await client.beta.messages.create({
        ...common,
        max_tokens: 4000,
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: FEEDBACK_SCHEMA } },
        system: feedbackSystem(profile.level),
        messages: [{ role: 'user', content: `Topic: ${topic}\n\nConversation:\n${transcript}` }],
      });
      if (response.stop_reason === 'refusal') {
        return Response.json({ error: 'Feedback is not available for this conversation.' }, { status: 422 });
      }
      const feedback = JSON.parse(textOf(response));
      return Response.json({ feedback });
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) {
        return Response.json({ error: 'The AI is busy right now. Please try again in a minute.' }, { status: 503 });
      }
      if (e instanceof Anthropic.AuthenticationError) {
        return Response.json({ error: 'AI practice is not set up correctly.' }, { status: 500 });
      }
      if (e instanceof Anthropic.APIError) {
        console.error('Claude API error', e.status, e.message);
        return Response.json({ error: 'The AI could not answer. Please try again.' }, { status: 502 });
      }
      console.error('ai-practice failed', e);
      return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
  }),
};
