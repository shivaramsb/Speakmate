import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PRIVACY_URL, TERMS_URL } from '@/constants/app-info';
import { PREMIUM_BENEFITS } from '@/constants/plans';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { openLink } from '@/lib/open-link';
import { getPlan, type Plan } from '@/lib/plan';
import { buy, getPackages, purchasesAvailable, restore, type PurchasesPackage } from '@/lib/purchases';

const MANAGE_URL =
  Platform.OS === 'ios'
    ? 'https://apps.apple.com/account/subscriptions'
    : 'https://play.google.com/store/account/subscriptions?package=com.shivaramsb.speakmate';

const PERIOD: Record<string, string> = {
  WEEKLY: 'week',
  MONTHLY: 'month',
  TWO_MONTH: '2 months',
  THREE_MONTH: '3 months',
  SIX_MONTH: '6 months',
  ANNUAL: 'year',
};

function planName(pkg: PurchasesPackage) {
  if (pkg.packageType === 'ANNUAL') return 'Yearly';
  if (pkg.packageType === 'MONTHLY') return 'Monthly';
  if (pkg.packageType === 'LIFETIME') return 'Lifetime';
  return pkg.product.title;
}

export default function PremiumScreen() {
  const theme = useTheme();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [packages, setPackages] = useState<PurchasesPackage[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    getPlan()
      .then(setPlan)
      .catch(() => setPlan(null));
    getPackages()
      .then((list) => {
        setPackages(list);
        // Preselect the yearly plan if there is one (best value), else the first.
        setSelected((list.find((p) => p.packageType === 'ANNUAL') ?? list[0])?.identifier ?? null);
      })
      .catch(() => setPackages([]));
  }, []);

  async function subscribe() {
    const pkg = packages?.find((p) => p.identifier === selected);
    if (!pkg) return;
    setBusy('buy');
    setMessage(null);
    try {
      if ((await buy(pkg)) === 'premium') {
        setPlan(await getPlan());
        setMessage('Welcome to Premium! 🎉');
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'The purchase did not go through.');
    } finally {
      setBusy(null);
    }
  }

  async function restorePurchases() {
    setBusy('restore');
    setMessage(null);
    try {
      const active = await restore();
      setPlan(await getPlan());
      setMessage(active ? 'Premium restored. 🎉' : 'No active Premium found for this Google / Apple account.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not restore purchases.');
    } finally {
      setBusy(null);
    }
  }

  const loading = plan === null && packages === null;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <ThemedText type="title" style={styles.center}>
              SpeakMate Premium
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.center}>
              Practise more, get better faster.
            </ThemedText>
          </View>

          {plan?.premium && (
            <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="smallBold" style={{ color: theme.tint }}>
                ⭐ YOU HAVE PREMIUM
              </ThemedText>
              <ThemedText>
                {plan.freeUntil
                  ? `Free from invites until ${plan.freeUntil.toLocaleDateString()}. Subscribe to keep it after that.`
                  : plan.renewsAt
                    ? `Renews or ends on ${plan.renewsAt.toLocaleDateString()}.`
                    : 'Thank you for supporting SpeakMate!'}
              </ThemedText>
              {!plan.freeUntil && (
                <Button title="Manage subscription" variant="link" onPress={() => openLink(MANAGE_URL)} style={styles.left} />
              )}
            </View>
          )}

          <Button
            title="🎁 Invite a friend: you both get 7 days free"
            variant="secondary"
            onPress={() => router.push('/invite')}
          />

          <View style={styles.benefits}>
            {PREMIUM_BENEFITS.map((b) => (
              <View key={b.title} style={styles.benefit}>
                <ThemedText style={styles.icon}>{b.icon}</ThemedText>
                <View style={styles.flex}>
                  <ThemedText type="smallBold">{b.title}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {b.text}
                  </ThemedText>
                </View>
              </View>
            ))}
          </View>

          {loading ? (
            <ActivityIndicator />
          ) : !plan?.premium && !purchasesAvailable ? (
            <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={styles.center}>
                {Platform.OS === 'web'
                  ? 'Premium is available in the SpeakMate app for Android and iPhone.'
                  : 'Premium is coming soon. Stay tuned!'}
              </ThemedText>
            </View>
          ) : !plan?.premium && packages && packages.length === 0 ? (
            <ThemedText themeColor="textSecondary" style={styles.center}>
              Plans could not be loaded. Check your internet connection and try again.
            </ThemedText>
          ) : (
            !plan?.premium && (
              <View style={styles.plans}>
                {packages?.map((pkg) => {
                  const active = pkg.identifier === selected;
                  const period = PERIOD[pkg.packageType];
                  return (
                    <Pressable
                      key={pkg.identifier}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      onPress={() => setSelected(pkg.identifier)}
                      style={[
                        styles.plan,
                        { backgroundColor: theme.backgroundElement, borderColor: active ? Brand.teal : 'transparent' },
                      ]}>
                      <View style={styles.flex}>
                        <ThemedText type="smallBold">{planName(pkg)}</ThemedText>
                        {pkg.packageType === 'ANNUAL' && (
                          <ThemedText type="small" themeColor="accent">
                            Best value
                          </ThemedText>
                        )}
                      </View>
                      <ThemedText type="smallBold">
                        {pkg.product.priceString}
                        {period ? ` / ${period}` : ''}
                      </ThemedText>
                    </Pressable>
                  );
                })}
                <Button title="Subscribe" onPress={subscribe} loading={busy === 'buy'} disabled={!selected || busy !== null} />
              </View>
            )
          )}

          {message && <ThemedText style={styles.center}>{message}</ThemedText>}

          {purchasesAvailable && (
            <Button
              title="Restore purchases"
              variant="link"
              onPress={restorePurchases}
              loading={busy === 'restore'}
              disabled={busy !== null}
            />
          )}

          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            Subscriptions renew automatically until you cancel. Cancel anytime in{' '}
            {Platform.OS === 'ios' ? 'your App Store settings' : 'Google Play → Subscriptions'}, at least 24 hours
            before the renewal date. Calls with real people stay free.{'\n'}
            <ThemedText type="small" style={{ color: theme.tint }} onPress={() => openLink(TERMS_URL)}>
              Terms
            </ThemedText>
            {' · '}
            <ThemedText type="small" style={{ color: theme.tint }} onPress={() => openLink(PRIVACY_URL)}>
              Privacy Policy
            </ThemedText>
          </ThemedText>
        </ScrollView>
        <Button title="Close" variant="secondary" onPress={() => router.back()} />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth, padding: Spacing.four, gap: Spacing.three },
  content: { gap: Spacing.four, paddingBottom: Spacing.four },
  header: { gap: Spacing.two, marginTop: Spacing.four },
  center: { textAlign: 'center' },
  left: { alignSelf: 'flex-start', minHeight: 36, paddingHorizontal: 0 },
  card: { borderRadius: Spacing.four, padding: Spacing.four, gap: Spacing.two },
  benefits: { gap: Spacing.three },
  benefit: { flexDirection: 'row', gap: Spacing.three, alignItems: 'flex-start' },
  icon: { fontSize: 24, lineHeight: 30 },
  flex: { flex: 1 },
  plans: { gap: Spacing.two },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Spacing.four,
    borderWidth: 2,
    padding: Spacing.four,
  },
});
