import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

/** Web: share the text (browser share sheet), or copy it if sharing isn't supported. */
export async function shareViewAsImage(_view: RefObject<ComponentRef<typeof View> | null>, text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    await navigator.share({ text }).catch(() => {});
    return;
  }
  await navigator.clipboard?.writeText(text);
  alert('Copied! Paste it anywhere to share.');
}
