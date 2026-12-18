import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { PRIVACY_URL, TERMS_URL } from '@/constants/app-info';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { openLink } from '@/lib/open-link';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignInScreen() {
  const theme = useTheme();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanEmail = email.trim().toLowerCase();

  async function sendCode() {
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setCode('');
    setStep('code');
  }

  async function verifyCode() {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: code.trim(),
      type: 'email',
    });
    setBusy(false);
    // On success the auth listener switches screens automatically.
    if (err) setError('That code is wrong or has expired. Try again or send a new code.');
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.content}>
          <View style={styles.header}>
            <ThemedText type="title">Welcome to SpeakMate</ThemedText>
            <ThemedText themeColor="textSecondary">
              {step === 'email'
                ? 'Sign in with your email. We will send you a code.'
                : `Enter the code we sent to ${cleanEmail}`}
            </ThemedText>
          </View>

          {!isSupabaseConfigured && (
            <ThemedText style={styles.error}>
              Supabase is not set up. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
              to .env and restart.
            </ThemedText>
          )}

          {step === 'email' ? (
            <>
              <TextField
                label="Email"
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                returnKeyType="send"
                onSubmitEditing={sendCode}
              />
              {error && <ThemedText style={styles.error}>{error}</ThemedText>}
              <Button title="Send code" onPress={sendCode} loading={busy} />
            </>
          ) : (
            <>
              <TextField
                label="Code"
                value={code}
                onChangeText={(text) => setCode(text.replace(/\D/g, ''))}
                placeholder="123456"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={8}
                autoFocus
              />
              {error && <ThemedText style={styles.error}>{error}</ThemedText>}
              <Button title="Verify" onPress={verifyCode} loading={busy} disabled={code.length < 6} />
              <Button
                title="Use a different email"
                variant="link"
                onPress={() => {
                  setStep('email');
                  setError(null);
                }}
              />
              <Button title="Send a new code" variant="link" onPress={sendCode} disabled={busy} />
            </>
          )}
          <ThemedText type="small" themeColor="textSecondary" style={styles.legal}>
            SpeakMate is for adults (18+). By continuing you agree to our{' '}
            <ThemedText type="small" style={{ color: theme.tint }} onPress={() => openLink(TERMS_URL)}>
              Terms
            </ThemedText>{' '}
            and{' '}
            <ThemedText type="small" style={{ color: theme.tint }} onPress={() => openLink(PRIVACY_URL)}>
              Privacy Policy
            </ThemedText>
            .
          </ThemedText>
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
  error: { color: '#D93636' },
  legal: { textAlign: 'center' },
});
