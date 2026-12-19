import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import {
  GOALS,
  INTERESTS,
  MAX_GOALS,
  MAX_INTERESTS,
  MIN_INTERESTS,
  NATIVE_LANGUAGES,
  OCCUPATIONS,
  type Choice,
} from '@/constants/about';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';

/** A pill-shaped option that can be switched on and off. */
function Chip({ choice, selected, onPress }: { choice: Choice; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: selected ? Brand.teal : theme.backgroundElement, opacity: pressed ? 0.8 : 1 },
      ]}>
      <ThemedText type="small" style={selected ? styles.chipTextOn : undefined}>
        {choice.emoji ? `${choice.emoji} ` : ''}
        {choice.label}
      </ThemedText>
    </Pressable>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="smallBold">{title}</ThemedText>
      {hint && (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      )}
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

/**
 * "About you": interests, what you do, goals and native language.
 * Used once after sign-up (with "Skip for now") and later from Profile.
 */
export function AboutForm({ onDone, allowSkip }: { onDone?: () => void; allowSkip?: boolean }) {
  const { profile, saveAbout } = useAuth();
  const [interests, setInterests] = useState<string[]>(profile?.interests ?? []);
  const [occupation, setOccupation] = useState<string | null>(profile?.occupation ?? null);
  const [goals, setGoals] = useState<string[]>(profile?.goals ?? []);
  const [language, setLanguage] = useState<string | null>(profile?.native_language ?? null);
  const [busy, setBusy] = useState<'save' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);

  function toggle(list: string[], set: (v: string[]) => void, value: string, max: number) {
    if (list.includes(value)) set(list.filter((v) => v !== value));
    else if (list.length < max) set([...list, value]);
  }

  async function save(skip: boolean) {
    setBusy(skip ? 'skip' : 'save');
    setError(null);
    try {
      await saveAbout(
        skip
          ? {
              interests: profile?.interests ?? [],
              occupation: profile?.occupation ?? null,
              goals: profile?.goals ?? [],
              native_language: profile?.native_language ?? null,
            }
          : { interests, occupation, goals, native_language: language },
      );
      onDone?.();
    } catch {
      setError('Could not save. Please try again.');
      setBusy(null);
    }
  }

  const enoughInterests = interests.length >= MIN_INTERESTS;

  return (
    <View style={styles.wrapper}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <ThemedText type="title">About you</ThemedText>
          <ThemedText themeColor="textSecondary">
            This helps us find partners you will enjoy talking to, and gives you both something to talk about.
          </ThemedText>
        </View>

        <Section
          title={`What do you like talking about? (${interests.length}/${MAX_INTERESTS})`}
          hint={`Pick at least ${MIN_INTERESTS}.`}>
          {INTERESTS.map((c) => (
            <Chip
              key={c.value}
              choice={c}
              selected={interests.includes(c.value)}
              onPress={() => toggle(interests, setInterests, c.value, MAX_INTERESTS)}
            />
          ))}
        </Section>

        <Section title="What do you do?">
          {OCCUPATIONS.map((c) => (
            <Chip
              key={c.value}
              choice={c}
              selected={occupation === c.value}
              onPress={() => setOccupation(occupation === c.value ? null : c.value)}
            />
          ))}
        </Section>

        <Section title="Why are you learning English?" hint={`Up to ${MAX_GOALS}.`}>
          {GOALS.map((c) => (
            <Chip
              key={c.value}
              choice={c}
              selected={goals.includes(c.value)}
              onPress={() => toggle(goals, setGoals, c.value, MAX_GOALS)}
            />
          ))}
        </Section>

        <Section
          title="Your native language"
          hint="Only used for matching: we try to pair you with someone who speaks a different language, so you both speak English.">
          {NATIVE_LANGUAGES.map((c) => (
            <Chip
              key={c.value}
              choice={c}
              selected={language === c.value}
              onPress={() => setLanguage(language === c.value ? null : c.value)}
            />
          ))}
        </Section>

        <ThemedText type="small" themeColor="textSecondary">
          Your partners see your interests, what you do and your goals. Your native language stays private.
        </ThemedText>
      </ScrollView>

      <View style={styles.actions}>
        {error && <ThemedText style={styles.error}>{error}</ThemedText>}
        <Button
          title={enoughInterests ? 'Save' : `Pick ${MIN_INTERESTS - interests.length} more interest${MIN_INTERESTS - interests.length === 1 ? '' : 's'}`}
          onPress={() => save(false)}
          loading={busy === 'save'}
          disabled={!enoughInterests || busy !== null}
        />
        {allowSkip && (
          <Button title="Skip for now" variant="link" onPress={() => save(true)} loading={busy === 'skip'} disabled={busy !== null} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, gap: Spacing.three },
  content: { gap: Spacing.four, paddingBottom: Spacing.four },
  header: { gap: Spacing.two, marginTop: Spacing.three },
  section: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { borderRadius: 999, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three },
  chipTextOn: { color: '#ffffff' },
  actions: { gap: Spacing.one },
  error: { color: Brand.danger, textAlign: 'center' },
});
