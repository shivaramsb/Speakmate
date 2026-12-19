import { Redirect, useGlobalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AUTH_CALLBACK, finishSignIn } from '@/lib/google-sign-in';

/**
 * The page Google sign-in returns to (speakmate://auth-callback?code=...).
 * Usually the sign-in screen has already finished the login; if Android handed the link
 * to the app instead, finish it here. Then go to the start, where the right screen is chosen.
 */
export default function AuthCallback() {
  const { code } = useGlobalSearchParams<{ code?: string }>();
  const [done, setDone] = useState(!code);

  useEffect(() => {
    if (!code) return;
    const url = `${AUTH_CALLBACK || Linking.createURL('auth-callback')}?code=${encodeURIComponent(code)}`;
    finishSignIn(url)
      .catch((e) => console.warn('Google sign-in could not finish', e))
      .finally(() => setDone(true));
  }, [code]);

  if (done) return <Redirect href="/" />;
  return (
    <View style={styles.center}>
      <ActivityIndicator />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
