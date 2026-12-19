import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';

const CONFIRM_WORD = 'DELETE';

export default function DeleteAccountScreen() {
  const { session, deleteAccount } = useAuth();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmed = typed.trim().toUpperCase() === CONFIRM_WORD;

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      // On success the app signs out and shows the sign-in screen.
      await deleteAccount();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete your account.');
      setBusy(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Button title="‹ Back" variant="link" onPress={() => router.back()} style={styles.back} />
            <ThemedText type="title">Delete account</ThemedText>
            <ThemedText>
              This permanently deletes your SpeakMate account ({session?.user.email}): your profile, call
              history and blocked list. <ThemedText style={styles.bold}>This cannot be undone.</ThemedText>
            </ThemedText>
            <ThemedText themeColor="textSecondary">
              Safety reports are kept without your name. You can sign up again later with the same email, as a
              new account.
            </ThemedText>
            <ThemedText themeColor="textSecondary">
              Have Premium? Cancel it first in Google Play (or App Store) → Subscriptions. Deleting your account
              does not stop the subscription.
            </ThemedText>

            <View style={styles.section}>
              <TextField
                label={`Type ${CONFIRM_WORD} to confirm`}
                value={typed}
                onChangeText={setTyped}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder={CONFIRM_WORD}
              />
              {error && <ThemedText style={styles.error}>{error}</ThemedText>}
              <Button
                title="Delete my account"
                variant="danger"
                onPress={remove}
                loading={busy}
                disabled={!confirmed}
              />
              <Button title="Cancel" variant="link" onPress={() => router.back()} disabled={busy} />
            </View>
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
  content: { gap: Spacing.three, padding: Spacing.four },
  back: { alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 36 },
  bold: { fontWeight: '700' },
  section: { gap: Spacing.three, marginTop: Spacing.three },
  error: { color: Brand.danger },
});
