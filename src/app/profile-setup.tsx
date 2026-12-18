import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LevelPicker } from '@/components/level-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import type { Level } from '@/constants/levels';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';

export default function ProfileSetupScreen() {
  const { saveProfile, signOut } = useAuth();
  const [name, setName] = useState('');
  const [level, setLevel] = useState<Level>('beginner');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanName = name.trim();

  async function save() {
    if (cleanName.length < 2 || cleanName.length > 30) {
      setError('Name must be 2 to 30 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // On success the root layout switches to the Home screen automatically.
      await saveProfile({ display_name: cleanName, level });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please try again.');
      setBusy(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.content}>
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

          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
          <Button title="Continue" onPress={save} loading={busy} />
          <Button title="Sign out" variant="link" onPress={signOut} disabled={busy} />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth, paddingHorizontal: Spacing.four },
  content: { flex: 1, justifyContent: 'center', gap: Spacing.four },
  header: { gap: Spacing.two },
  section: { gap: Spacing.two },
  error: { color: '#D93636' },
});
