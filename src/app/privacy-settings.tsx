import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth, type PrivacySettings, type Profile } from '@/lib/auth';

const CALL_OPTIONS: { value: Profile['friend_calls']; label: string }[] = [
  { value: 'friends', label: 'My friends' },
  { value: 'nobody', label: 'Nobody' },
];

const GENDERS: { value: NonNullable<Profile['gender']>; label: string }[] = [
  { value: 'woman', label: 'Woman' },
  { value: 'man', label: 'Man' },
  { value: 'other', label: 'Other' },
];

/** "Who can call me" and women-only matching. */
export default function PrivacySettingsScreen() {
  const { profile, savePrivacy } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Gender is set once, so ask "Are you sure?" first.
  const [pendingGender, setPendingGender] = useState<Profile['gender']>(null);

  if (!profile) return null;

  async function save(values: PrivacySettings) {
    setBusy(true);
    setError(null);
    try {
      await savePrivacy(values);
      setPendingGender(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    }
    setBusy(false);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Button title="‹ Back" variant="link" onPress={() => router.back()} />
            <ThemedText type="subtitle">Privacy & safety</ThemedText>
          </View>

          <View style={styles.section}>
            <ThemedText type="smallBold">Who can call me</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Friends can ring you directly. Choose &quot;Nobody&quot; to only talk in random calls you start yourself.
              Friends can still send you messages.
            </ThemedText>
            <Choices
              options={CALL_OPTIONS}
              value={profile.friend_calls}
              disabled={busy}
              onChange={(friend_calls) => save({ friend_calls })}
            />
          </View>

          <View style={styles.section}>
            <ThemedText type="smallBold">Women-only matching</ThemedText>
            {profile.gender === null ? (
              <>
                <ThemedText type="small" themeColor="textSecondary">
                  Women can choose to talk only with other women. To use it, tell us your gender. It is never shown to
                  other people. You can set it once; to change it later, contact support.
                </ThemedText>
                <Choices options={GENDERS} value={pendingGender} disabled={busy} onChange={setPendingGender} />
                {pendingGender && (
                  <Button
                    title={`Save: ${GENDERS.find((g) => g.value === pendingGender)?.label}`}
                    loading={busy}
                    onPress={() => save({ gender: pendingGender })}
                  />
                )}
              </>
            ) : profile.gender === 'woman' ? (
              <>
                <View style={styles.settingRow}>
                  <View style={styles.flex}>
                    <ThemedText>Only match me with women</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      Finding a partner may take a little longer.
                    </ThemedText>
                  </View>
                  <Switch
                    value={profile.women_only}
                    disabled={busy}
                    onValueChange={(women_only) => save({ women_only })}
                    accessibilityLabel="Only match me with women"
                  />
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  Gender is chosen by each user and we can&apos;t check it. If a partner in a women-only call isn&apos;t a
                  woman, end the call and report &quot;Fake profile&quot;. They will be removed from women-only matching.
                </ThemedText>
              </>
            ) : (
              <ThemedText type="small" themeColor="textSecondary">
                Women-only matching is available to women. You are matched with everyone at your level.
              </ThemedText>
            )}
          </View>

          <View style={styles.section}>
            <ThemedText type="smallBold">Leaderboards</ThemedText>
            <View style={styles.settingRow}>
              <View style={styles.flex}>
                <ThemedText>Show me on weekly leaderboards</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Only your first name and this week&apos;s XP are shown.
                </ThemedText>
              </View>
              <Switch
                value={profile.show_on_leaderboard}
                disabled={busy}
                onValueChange={(show_on_leaderboard) => save({ show_on_leaderboard })}
                accessibilityLabel="Show me on weekly leaderboards"
              />
            </View>
          </View>

          {error && <ThemedText style={styles.error}>{error}</ThemedText>}

          <View style={styles.section}>
            <ThemedText type="smallBold">Always on</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              • Only your first name is shown.{'\n'}• Friend requests only to people you talked to in the last 7 days.
              {'\n'}• Messages only after both people accept, and links are blocked.{'\n'}• Block or report anyone,
              any time.
            </ThemedText>
            <Button title="Blocked users" variant="secondary" onPress={() => router.push('/blocked')} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Choices<T extends string>({
  options,
  value,
  disabled,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.choices}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={[styles.choice, { backgroundColor: selected ? Brand.teal : theme.backgroundElement }]}>
            <ThemedText style={selected && styles.selectedText}>{option.label}</ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  content: { padding: Spacing.four, gap: Spacing.five },
  header: { alignItems: 'flex-start', gap: Spacing.one },
  section: { gap: Spacing.two },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  flex: { flex: 1 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  choice: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Spacing.three },
  selectedText: { color: '#ffffff', fontWeight: '600' },
  error: { color: Brand.danger },
});
