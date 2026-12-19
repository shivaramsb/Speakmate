import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { choiceLabel, GOALS, INTERESTS, OCCUPATIONS } from '@/constants/about';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { getPartnerCard, type PartnerCard as Card } from '@/lib/matching';

/** "Student · wants: Job interviews" and "You both like: ✈️ Travel, 🎵 Music" — an easy way to start talking. */
export function PartnerCard({ matchId }: { matchId: string }) {
  const theme = useTheme();
  const { profile } = useAuth();
  const [card, setCard] = useState<Card | null>(null);

  useEffect(() => {
    let active = true;
    getPartnerCard(matchId).then((c) => active && setCard(c));
    return () => {
      active = false;
    };
  }, [matchId]);

  if (!card) return null;

  const shared = card.interests.filter((i) => profile?.interests.includes(i));
  const shown = (shared.length > 0 ? shared : card.interests).slice(0, 4);
  const interestText = shown.map((i) => choiceLabel(INTERESTS, i)).filter(Boolean).join(', ');
  const occupation = choiceLabel(OCCUPATIONS, card.occupation);
  const goals = card.goals.map((g) => choiceLabel(GOALS, g)?.replace(/^\S+ /, '')).filter(Boolean).join(', ');
  const about = [occupation, goals && `learning for: ${goals}`].filter(Boolean).join(' · ');

  if (!about && !interestText) return null;
  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      {about !== '' && (
        <ThemedText type="small" themeColor="textSecondary">
          {card.display_name}: {about}
        </ThemedText>
      )}
      {interestText !== '' && (
        <ThemedText type="small">
          <ThemedText type="smallBold">{shared.length > 0 ? 'You both like: ' : `${card.display_name} likes: `}</ThemedText>
          {interestText}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.one },
});
