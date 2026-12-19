import { FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';

export type Line = { role: 'learner' | 'partner'; text: string };

export type Feedback = {
  score: number;
  summary: string;
  corrections: { original: string; better: string; why: string }[];
  phrases: { phrase: string; meaning: string }[];
  tip: string;
};

/**
 * An error the screen can show as-is. `dailyLimit` is true when today's allowance is used up;
 * `canUpgrade` when Premium would give more.
 */
export class AiError extends Error {
  constructor(
    message: string,
    public dailyLimit = false,
    public canUpgrade = false,
  ) {
    super(message);
  }
}

/** Calls one of our AI Edge Functions and turns its errors into AiError. */
export async function callAiFunction<T>(name: string, body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const info = await error.context.json().catch(() => null);
      const limit = info?.code === 'DAILY_LIMIT';
      throw new AiError(info?.error ?? 'The AI could not answer. Please try again.', limit, limit && info?.premium === false);
    }
    throw new AiError('Could not reach the server. Check your internet connection.');
  }
  return data as T;
}

function call<T>(body: object): Promise<T> {
  return callAiFunction<T>('ai-practice', body);
}

/** The AI partner's next line. With no messages yet, it greets the learner and opens the topic. */
export async function aiReply(topic: string, messages: Line[]): Promise<string> {
  const { text } = await call<{ text: string }>({ action: 'reply', topic, messages });
  return text;
}

/** End-of-session report on the learner's English. */
export async function aiFeedback(topic: string, messages: Line[]): Promise<Feedback> {
  const { feedback } = await call<{ feedback: Feedback }>({ action: 'feedback', topic, messages });
  return feedback;
}
