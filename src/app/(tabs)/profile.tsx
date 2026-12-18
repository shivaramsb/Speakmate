import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LevelPicker } from '@/components/level-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PRIVACY_URL, SUPPORT_EMAIL, TERMS_URL } from '@/constants/app-info';
import type { Level } from '@/constants/levels';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { openLink } from '@/lib/open-link';

export default function ProfileScreen() {
  const { session, profile, saveProfile, signOut } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!profile) return null;

  async function changeLevel(level: Level) {
    if (!profile || level === profile.level) return;
    setSaving(true);
    setError(null);
    try {
      await saveProfile({ display_name: profile.display_name, level });
    } catch {
      setError('Could not save your level. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <ThemedText type="title">{profile.display_name}</ThemedText>
          <ThemedText themeColor="textSecondary">{session?.user.email}</ThemedText>
        </View>

        <View style={styles.section}>
          <ThemedText type="smallBold">Your English level</ThemedText>
          <LevelPicker value={profile.level} onChange={changeLevel} disabled={saving} />
          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
        </View>

        <View style={styles.section}>
          <Button title="Blocked users" variant="secondary" onPress={() => router.push('/blocked')} />
          <Button title="Sign out" variant="secondary" onPress={signOut} />
        </View>

        <View style={styles.links}>
          <Button title="Privacy Policy" variant="link" onPress={() => openLink(PRIVACY_URL)} />
          <Button title="Terms of Use" variant="link" onPress={() => openLink(TERMS_URL)} />
          <Button
            title="Contact support"
            variant="link"
            onPress={() => openLink(`mailto:${SUPPORT_EMAIL}?subject=SpeakMate%20support`)}
          />
          <Button title="Delete account" variant="link" onPress={() => router.push('/delete-account')} />
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: {
    flex: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.three,
    justifyContent: 'center',
    gap: Spacing.five,
  },
  header: { gap: Spacing.one },
  section: { gap: Spacing.two },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: Spacing.two },
  error: { color: '#D93636' },
});
