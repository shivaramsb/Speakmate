import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { dismissPrompt, enableNotifications, getNotificationPermission, isPromptDismissed } from '@/lib/notifications';

/** Home card asking to turn on notifications. Hidden once granted or dismissed. */
export function NotificationPrompt({ onEnabled }: { onEnabled?: () => void }) {
  const theme = useTheme();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      if (await isPromptDismissed()) return;
      if ((await getNotificationPermission()) === 'granted') return;
      setVisible(true);
    })();
  }, []);

  if (!visible) return null;

  async function enable() {
    setBusy(true);
    const ok = await enableNotifications();
    setBusy(false);
    setVisible(false);
    if (ok) onEnabled?.();
    else await dismissPrompt(); // they said no; don't ask on every visit
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="smallBold">🔔 Never miss a partner</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Get a nudge when someone at your level wants to talk, and a daily reminder to keep your streak.
      </ThemedText>
      <View style={styles.row}>
        <Button title="Turn on" onPress={enable} loading={busy} style={styles.flex} />
        <Button
          title="Not now"
          variant="link"
          onPress={() => {
            setVisible(false);
            dismissPrompt();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', borderRadius: Spacing.four, padding: Spacing.four, gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.one },
  flex: { flex: 1 },
});
