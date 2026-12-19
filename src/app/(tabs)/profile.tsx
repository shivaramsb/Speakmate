import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LevelPicker } from '@/components/level-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PRIVACY_URL, SUPPORT_EMAIL, TERMS_URL } from '@/constants/app-info';
import type { Level } from '@/constants/levels';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import {
  enableNotifications,
  getNotificationPermission,
  getRemindersEnabled,
  setRemindersEnabled,
} from '@/lib/notifications';
import { openLink } from '@/lib/open-link';
import { getMyStats } from '@/lib/progress';
import { amIAdmin } from '@/lib/admin';

export default function ProfileScreen() {
  const { session, profile, saveProfile, signOut, setPartnerAlerts } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // The admin button only shows for admins; the server checks again on every admin action.
  useEffect(() => {
    amIAdmin().then(setIsAdmin);
  }, []);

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

        {Platform.OS !== 'web' && <NotificationSettings partnerAlerts={profile.partner_alerts} onPartnerAlerts={setPartnerAlerts} />}

        <View style={styles.section}>
          <Button title="About you: interests & goals" variant="secondary" onPress={() => router.push('/edit-about')} />
          <Button title="⭐ SpeakMate Premium" onPress={() => router.push('/premium')} />
          <Button title="🎁 Invite friends: get Premium free" variant="secondary" onPress={() => router.push('/invite')} />
          <Button title="📜 Call history" variant="secondary" onPress={() => router.push('/history')} />
          <Button title="🔒 Privacy & safety" variant="secondary" onPress={() => router.push('/privacy-settings')} />
          {isAdmin && <Button title="🛡️ Admin dashboard" variant="secondary" onPress={() => router.push('/admin')} />}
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

function NotificationSettings({
  partnerAlerts,
  onPartnerAlerts,
}: {
  partnerAlerts: boolean;
  onPartnerAlerts: (enabled: boolean) => Promise<void>;
}) {
  const { profile, savePrivacy } = useAuth();
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined' | null>(null);
  const [reminders, setReminders] = useState(true);

  useEffect(() => {
    getNotificationPermission().then(setPermission);
    getRemindersEnabled().then(setReminders);
  }, []);

  if (permission === null) return null;

  if (permission !== 'granted') {
    return (
      <View style={styles.section}>
        <ThemedText type="smallBold">Notifications</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {permission === 'denied'
            ? 'Notifications are off. Turn them on in your phone settings for SpeakMate.'
            : 'Get partner alerts and streak reminders.'}
        </ThemedText>
        {permission === 'undetermined' && (
          <Button
            title="Turn on notifications"
            variant="secondary"
            onPress={async () => setPermission((await enableNotifications()) ? 'granted' : 'denied')}
          />
        )}
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <ThemedText type="smallBold">Notifications</ThemedText>
      <SettingRow
        label="Partner alerts"
        hint="When someone at your level wants to talk"
        value={partnerAlerts}
        onChange={(v) => onPartnerAlerts(v).catch(() => {})}
      />
      <SettingRow
        label="Streak reminders"
        hint="A reminder at 7 PM if you haven't practised"
        value={reminders}
        onChange={async (v) => {
          setReminders(v);
          await setRemindersEnabled(v, v ? await getMyStats().catch(() => null) : null);
        }}
      />
      <SettingRow
        label="Weekly recap"
        hint="Sunday evening: your minutes and league rank"
        value={profile?.weekly_recap ?? true}
        onChange={(v) => savePrivacy({ weekly_recap: v }).catch(() => {})}
      />
    </View>
  );
}

function SettingRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.settingRow}>
      <View style={styles.flex}>
        <ThemedText>{label}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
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
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  flex: { flex: 1 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: Spacing.two },
  error: { color: '#D93636' },
});
