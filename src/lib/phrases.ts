import { supabase } from '@/lib/supabase';

export type SavedPhrase = {
  id: number;
  kind: 'correction' | 'phrase';
  /** The good English. */
  phrase: string;
  /** Corrections only: what was actually said. */
  original: string | null;
  /** Why it's better / what it means. */
  note: string | null;
  created_at: string;
  box: number;
  due_at: string;
};

/** A quick daily review: at most this many cards. */
export const REVIEW_SIZE = 10;

const COLUMNS = 'id, kind, phrase, original, note, created_at, box, due_at';

export async function savePhrase(input: {
  kind: SavedPhrase['kind'];
  phrase: string;
  original?: string | null;
  note?: string | null;
}): Promise<void> {
  const { error } = await supabase.rpc('save_phrase', {
    p_kind: input.kind,
    p_phrase: input.phrase,
    p_original: input.original ?? null,
    p_note: input.note ?? null,
  });
  if (error) {
    throw new Error(
      error.message.includes('PHRASE_LIMIT')
        ? 'You have 500 saved phrases. Delete some to save more.'
        : 'Could not save.',
    );
  }
}

export async function listPhrases(): Promise<SavedPhrase[]> {
  const { data, error } = await supabase
    .from('saved_phrases')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data as SavedPhrase[]) ?? [];
}

/** Phrases due for review now (oldest due first), up to one quick session. */
export async function getDuePhrases(): Promise<SavedPhrase[]> {
  const { data, error } = await supabase
    .from('saved_phrases')
    .select(COLUMNS)
    .lte('due_at', new Date().toISOString())
    .order('due_at')
    .limit(REVIEW_SIZE);
  if (error) throw error;
  return (data as SavedPhrase[]) ?? [];
}

export async function countDuePhrases(): Promise<number> {
  const { count, error } = await supabase
    .from('saved_phrases')
    .select('id', { count: 'exact', head: true })
    .lte('due_at', new Date().toISOString());
  if (error) throw error;
  return count ?? 0;
}

export async function reviewPhrase(id: number, knew: boolean): Promise<void> {
  const { error } = await supabase.rpc('review_phrase', { p_id: id, p_knew: knew });
  if (error) throw new Error('Could not save your answer.');
}

export async function deletePhrase(id: number): Promise<void> {
  const { error } = await supabase.from('saved_phrases').delete().eq('id', id);
  if (error) throw new Error('Could not delete.');
}

/** 1-2 saved phrases to try using in a call (the ones you know least, picked at random). */
export async function getPhrasesToTry(count = 2): Promise<string[]> {
  const { data, error } = await supabase
    .from('saved_phrases')
    .select('phrase')
    .order('box')
    .order('due_at')
    .limit(8);
  if (error || !data) return [];
  const pool = data.map((p) => p.phrase as string);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}
