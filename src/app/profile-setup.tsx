import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LevelPicker } from '@/components/level-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { TextField } from '@/components/ui/text-field';
import { MINIMUM_AGE, PRIVACY_URL, TERMS_URL } from '@/constants/app-info';
import type { Level } from '@/constants/levels';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { openLink } from '@/lib/open-link';

export default function ProfileSetupScreen() {
  const theme = useTheme();
  const { profile, session, saveProfile, signOut } = useAuth();
  // Google sign-in gives us the person's name: suggest their first name.
  const meta = session?.user.user_metadata ?? {};
  const suggestedName = String(meta.given_name ?? meta.full_name ?? meta.name ?? '').trim().split(/\s+/)[0] ?? '';
  // Existing users who signed up before the consent step start with their saved details.
  const [name, setName] = useState(profile?.display_name ?? suggestedName.slice(0, 30));
  const [level, setLevel] = useState<Level>(profile?.level ?? 'beginner');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanName = name.trim();

  async function save() {
    if (cleanName.length < 2 || cleanName.length > 30) {
      setError('Name must be 2 to 30 characters.');
      return;
    }
    if (!agreed) {
      setError(`Please confirm you are ${MINIMUM_AGE} or older and accept the terms.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // On success the root layout switches to the Home screen automatically.
      await saveProfile({ display_name: cleanName, level, acceptTerms: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please try again.');
      setBusy(false);
    }
  }

  const link = { color: theme.tint, fontWeight: '600' as const };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.header}>
              <ThemedText type="title">About you</ThemedText>
              <ThemedText themeColor="textSecondary">
                Your partners will see your first name. Pick your level so we can match you well.
              </ThemedText>
            </View>

            <TextField
              label="First name"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Rahul"
              autoCapitalize="words"
              autoComplete="given-name"
              maxLength={30}
            />

            <View style={styles.section}>
              <ThemedText type="smallBold">Your English level</ThemedText>
              <LevelPicker value={level} onChange={setLevel} disabled={busy} />
            </View>

            <Checkbox checked={agreed} onChange={setAgreed}>
              <ThemedText>
                I am {MINIMUM_AGE} or older and I agree to the{' '}
                <ThemedText style={link} onPress={() => openLink(TERMS_URL)}>
                  Terms of Use
                </ThemedText>{' '}
                and{' '}
                <ThemedText style={link} onPress={() => openLink(PRIVACY_URL)}>
                  Privacy Policy
                </ThemedText>
                .
              </ThemedText>
            </Checkbox>

            {error && <ThemedText style={styles.error}>{error}</ThemedText>}
            <Button title="Continue" onPress={save} loading={busy} disabled={!agreed} />
            <Button title="Sign out" variant="link" onPress={signOut} disabled={busy} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', gap: Spacing.four, padding: Spacing.four },
  header: { gap: Spacing.two },
  section: { gap: Spacing.two },
  error: { color: Brand.danger },
});
