import { callAiFunction, type Feedback } from '@/lib/ai';

/** Starts recording the user's OWN microphone track in this call, for AI feedback afterwards. */
export async function startCallFeedback(matchId: string, trackSid: string): Promise<void> {
  await callAiFunction('call-feedback', { action: 'start', matchId, trackSid });
}

/** After the call: transcribes the user's side, deletes the audio and returns the report. */
export async function finishCallFeedback(matchId: string): Promise<Feedback> {
  const { feedback } = await callAiFunction<{ feedback: Feedback }>('call-feedback', { action: 'finish', matchId });
  return feedback;
}

/** Deletes the recording without making feedback (the user left without asking for it). */
export function discardCallFeedback(matchId: string): void {
  callAiFunction('call-feedback', { action: 'discard', matchId }).catch(() => {
    // It is also cleaned up at the user's next recording.
  });
}
