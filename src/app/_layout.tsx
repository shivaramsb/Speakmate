import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { useEffect } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { ActivityIndicator, StyleSheet, useColorScheme, View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AuthProvider, useAuth } from '@/lib/auth';
import { setupLiveKit } from '@/lib/livekit-setup';
import { onIncomingCalls } from '@/lib/friends';
import { listenForNotificationTaps, registerPushToken } from '@/lib/notifications';
import { startHeartbeat } from '@/lib/presence';
import { identifyPurchaser } from '@/lib/purchases';

setupLiveKit();

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AuthProvider>
        <AnimatedSplashOverlay />
        <RootNavigator />
      </AuthProvider>
    </ThemeProvider>
  );
}

// Shows sign-in, profile setup, or the app depending on the user's state.
function RootNavigator() {
  const { loading, session, profile } = useAuth();
  const ready = !loading && Boolean(session && profile?.terms_accepted_at);
  const userId = session?.user.id;

  // Purchases belong to the SpeakMate account, not just the phone.
  useEffect(() => {
    if (userId) identifyPurchaser(userId);
  }, [userId]);

  // Once signed in: keep this device's push token current, and open screens from tapped notifications.
  useEffect(() => {
    if (!ready) return;
    registerPushToken();
    // "Online now" counts: tell the server we're here while the app is open.
    const stopHeartbeat = startHeartbeat();
    const stopTaps = listenForNotificationTaps((url) => router.push(url as never));
    return () => {
      stopHeartbeat();
      stopTaps();
    };
  }, [ready]);

  // A friend calling while the app is open: show the ringing screen straight away.
  const canTakeCalls = ready && Boolean(profile?.about_completed_at);
  useEffect(() => {
    if (!canTakeCalls || !userId) return;
    return onIncomingCalls(userId, (matchId) =>
      router.push({ pathname: '/incoming', params: { matchId } }),
    );
  }, [canTakeCalls, userId]);

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator />
      </View>
    );
  }

  const signedIn = Boolean(session);
  // Setup is finished once the user has a name, a level, and has confirmed 18+ / accepted the terms.
  const hasProfile = Boolean(profile?.age_confirmed_at && profile?.terms_accepted_at);
  // "About you" (interests etc.) is asked once; saving or skipping both count as done.
  const aboutDone = Boolean(profile?.about_completed_at);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>

      <Stack.Protected guard={signedIn && !hasProfile}>
        <Stack.Screen name="profile-setup" />
      </Stack.Protected>

      <Stack.Protected guard={signedIn && hasProfile && !aboutDone}>
        <Stack.Screen name="about-you" />
      </Stack.Protected>

      <Stack.Protected guard={signedIn && hasProfile && aboutDone}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="edit-about" />
        <Stack.Screen name="privacy-settings" />
        <Stack.Screen name="phrases" />
        <Stack.Screen name="review" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="achievements" />
        <Stack.Screen name="invite" />
        <Stack.Screen name="history" />
        <Stack.Screen name="groups" />
        <Stack.Screen name="group" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="search" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="blocked" />
        <Stack.Screen name="admin" />
        <Stack.Screen name="admin-user" />
        <Stack.Screen name="delete-account" />
        <Stack.Screen name="premium" options={{ presentation: 'modal' }} />
        <Stack.Screen name="practice" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="call" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="chat" />
        <Stack.Screen name="incoming" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
