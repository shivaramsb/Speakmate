import { useDataChannel } from '@livekit/components-react';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import type { Level } from '@/constants/levels';
import { Spacing } from '@/constants/theme';
import { TOPICS, topicOrder } from '@/constants/topics';
import { useTheme } from '@/hooks/use-theme';
import { noteTopic } from '@/lib/history';

type Props = {
  matchId: string;
  level: Level;
  /** Save topics shown to the call history (1:1 calls only). */
  track?: boolean;
  title?: string;
};

/**
 * A conversation prompt shared by both people in the call.
 * Both sides shuffle the cards the same way (seeded by the match id), so they start on the same card.
 * "Next topic" sends the new position (one byte) to the partner over LiveKit's data channel.
 */
export function TopicCard({ matchId, level, track = true, title = '💬 TALK ABOUT' }: Props) {
  const theme = useTheme();
  const order = useMemo(() => topicOrder(level, matchId), [level, matchId]);
  const [position, setPosition] = useState(0);

  const topic = TOPICS[level][order[position]];

  // Remember the topics talked about, for Call history.
  useEffect(() => {
    if (topic && track) noteTopic(matchId, topic);
  }, [matchId, topic, track]);

  const { send } = useDataChannel('topic', (msg) => {
    const next = msg.payload[0];
    if (typeof next === 'number' && next < order.length) setPosition(next);
  });

  function nextTopic() {
    const next = (position + 1) % order.length;
    setPosition(next);
    send(Uint8Array.of(next), { reliable: true }).catch(() => {
      // If sending fails, the partner just keeps their current card.
    });
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="smallBold" themeColor="accent">
        {title}
      </ThemedText>
      <ThemedText type="subtitle" style={styles.topic}>
        {topic}
      </ThemedText>
      <Button title="Next topic ›" variant="link" onPress={nextTopic} style={styles.next} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    padding: Spacing.four,
    borderRadius: Spacing.four,
    gap: Spacing.two,
  },
  topic: { fontSize: 22, lineHeight: 30 },
  next: { alignSelf: 'flex-end', minHeight: 36, paddingHorizontal: 0 },
});
