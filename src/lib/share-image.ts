import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import { Share, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

/**
 * Shares a picture of `view` (e.g. a badge card) with WhatsApp, Instagram, etc.
 * Falls back to sharing `text` if images can't be shared on this device.
 */
export async function shareViewAsImage(view: RefObject<ComponentRef<typeof View> | null>, text: string): Promise<void> {
  if (view.current && (await Sharing.isAvailableAsync())) {
    const uri = await captureRef(view, { format: 'png', quality: 1, result: 'tmpfile' });
    await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share your badge', UTI: 'public.png' });
    return;
  }
  await Share.share({ message: text });
}
