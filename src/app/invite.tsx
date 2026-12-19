import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { WEBSITE } from '@/constants/app-info';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getMyInvite, INVITE_DAYS, MAX_INVITE_REWARDS, redeemInvite, type MyInvite } from '@/lib/invites';

/** Share your code (you both get 7 days of Premium), or enter a friend's code. */
export default function InviteScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ code?: string }>();
  const [invite, setInvite] = useState<MyInvite | null>(null);
  const [code, setCode] = useState(params.code ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    getMyInvite()
      .then(setInvite)
      .catch(() => setMessage({ ok: false, text: 'Could not load your invite code.' }));
  }, []);

  useEffect(load, [load]);

  async function share() {
    if (!invite) return;
    await Share.share({
      message:
        `I practise speaking English with real people on SpeakMate 🗣️ Join me! ` +
        `Use my code ${invite.code} and we both get ${INVITE_DAYS} days of Premium free. ${WEBSITE}`,
    }).catch(() => {});
  }

  async function redeem() {
    setBusy(true);
    setMessage(null);
    try {
      await redeemInvite(code);
      setMessage({ ok: true, text: `🎉 Done! You have ${INVITE_DAYS} days of Premium free.` });
      setCode('');
      load();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not use the code.' });
    }
    setBusy(false);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Button title="‹ Back" variant="link" onPress={() => router.back()} />
            <ThemedText type="subtitle">🎁 Invite a friend</ThemedText>
            <ThemedText themeColor="textSecondary">
              Your friend gets {INVITE_DAYS} days of Premium as soon as they use your code. You get {INVITE_DAYS} days
              when they finish their first call. Up to {MAX_INVITE_REWARDS} friends.
            </ThemedText>
          </View>

          {!invite ? (
            <ActivityIndicator />
          ) : (
            <>
              <View style={[styles.codeCard, { backgroundColor: Brand.teal }]}>
                <ThemedText style={styles.codeLabel}>YOUR CODE</ThemedText>
                <ThemedText selectable style={styles.code}>
                  {invite.code}
                </ThemedText>
              </View>
              <Button title="📤 Share with friends" onPress={share} />

              <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText>
                  👥 {invite.invited} {invite.invited === 1 ? 'friend' : 'friends'} joined · 🎁 {invite.rewarded} rewarded
                </ThemedText>
                {invite.invited > invite.rewarded && (
                  <ThemedText type="small" themeColor="textSecondary">
                    You&apos;ll get your days when they finish a call of 2+ minutes.
                  </ThemedText>
                )}
                {invite.freeUntil && (
                  <ThemedText type="small" style={{ color: theme.tint }}>
                    ⭐ Free Premium until {invite.freeUntil.toLocaleDateString()}
                  </ThemedText>
                )}
              </View>

              {invite.canRedeem && (
                <View style={styles.section}>
                  <ThemedText type="smallBold">Got a code from a friend?</ThemedText>
                  <TextField
                    label="Invite code"
                    value={code}
                    onChangeText={(t) => setCode(t.toUpperCase())}
                    placeholder="e.g. K7M2QX"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={6}
                  />
                  <Button title="Use code" loading={busy} disabled={code.trim().length !== 6} onPress={redeem} />
                </View>
              )}
            </>
          )}

          {message && <ThemedText style={{ color: message.ok ? Brand.teal : Brand.danger }}>{message.text}</ThemedText>}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  content: { padding: Spacing.four, gap: Spacing.four },
  header: { gap: Spacing.one, alignItems: 'flex-start' },
  codeCard: { borderRadius: Spacing.four, padding: Spacing.four, alignItems: 'center', gap: Spacing.one },
  codeLabel: { color: '#ffffff', opacity: 0.85, fontWeight: '600', letterSpacing: 1 },
  code: { color: '#ffffff', fontSize: 40, lineHeight: 48, fontWeight: '800', letterSpacing: 6 },
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.one },
  section: { gap: Spacing.two },
});
