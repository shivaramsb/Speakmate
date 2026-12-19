import { useRef, useState, type ComponentRef } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { WEBSITE } from '@/constants/app-info';
import type { Badge } from '@/constants/badges';
import { Brand, Spacing } from '@/constants/theme';
import { shareViewAsImage } from '@/lib/share-image';

/** A pop-up with a good-looking badge card and a Share button (image on phones). */
export function BadgeShare({ badge, name, onClose }: { badge: Badge | null; name: string; onClose: () => void }) {
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!badge) return null;

  async function share() {
    if (!badge) return;
    setBusy(true);
    setError(null);
    try {
      await shareViewAsImage(
        cardRef,
        `${badge.emoji} I just earned the "${badge.name}" badge on SpeakMate! I practise speaking English with real people every week. Join me: ${WEBSITE}`,
      );
    } catch {
      setError('Could not share. Please try again.');
    }
    setBusy(false);
  }

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ThemedView style={styles.sheet}>
          {/* This card is what gets turned into the shared picture. */}
          <View ref={cardRef} collapsable={false} style={styles.card}>
            <ThemedText style={styles.brand}>SpeakMate</ThemedText>
            <View style={styles.medal}>
              <ThemedText style={styles.emoji}>{badge.emoji}</ThemedText>
            </View>
            <ThemedText style={styles.earned}>{name} earned</ThemedText>
            <ThemedText style={styles.badgeName}>{badge.name}</ThemedText>
            <ThemedText style={styles.how}>{badge.how}</ThemedText>
            <ThemedText style={styles.footer}>Practise English with real people 🗣️</ThemedText>
          </View>

          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
          <Button title="📤 Share" loading={busy} onPress={share} />
          <Button title="Close" variant="link" onPress={onClose} />
        </ThemedView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: Spacing.four },
  sheet: { borderRadius: Spacing.four, padding: Spacing.four, gap: Spacing.two, maxWidth: 420, width: '100%', alignSelf: 'center' },
  card: {
    backgroundColor: Brand.teal,
    borderRadius: Spacing.four,
    paddingVertical: Spacing.five,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
    gap: Spacing.two,
  },
  brand: { color: '#ffffff', fontWeight: '700', fontSize: 18, opacity: 0.9 },
  medal: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#ffffff',
    borderWidth: 6,
    borderColor: Brand.coral,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: Spacing.two,
  },
  emoji: { fontSize: 60, lineHeight: 72 },
  earned: { color: '#ffffff', opacity: 0.9 },
  badgeName: { color: '#ffffff', fontSize: 28, lineHeight: 34, fontWeight: '800', textAlign: 'center' },
  how: { color: '#ffffff', opacity: 0.85, textAlign: 'center' },
  footer: { color: '#ffffff', fontWeight: '600', marginTop: Spacing.two },
  error: { color: Brand.danger, textAlign: 'center' },
});
