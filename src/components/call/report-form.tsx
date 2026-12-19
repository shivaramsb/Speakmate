import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { REPORT_REASONS, reportUser, type ReportReason } from '@/lib/safety';

type Props = {
  /** The 1:1 call to report from. Not needed when `submit` is given (e.g. group rooms). */
  matchId?: string;
  /** Custom way to send the report. */
  submit?: (reason: ReportReason, details: string) => Promise<void>;
  partnerName: string;
  onDone: () => void;
  onCancel: () => void;
};

export function ReportForm({ matchId, submit: customSubmit, partnerName, onDone, onCancel }: Props) {
  const theme = useTheme();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      if (customSubmit) await customSubmit(reason, details);
      else if (matchId) await reportUser(matchId, reason, details);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the report.');
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ThemedText type="subtitle">Report {partnerName}</ThemedText>
      <ThemedText themeColor="textSecondary">
        What happened? {partnerName} will also be blocked, so you won&apos;t be matched again.
      </ThemedText>

      <View style={styles.reasons}>
        {REPORT_REASONS.map((item) => {
          const selected = item.value === reason;
          return (
            <Pressable
              key={item.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => setReason(item.value)}
              style={[
                styles.reason,
                { backgroundColor: selected ? Brand.teal : theme.backgroundElement },
              ]}>
              <ThemedText style={selected && styles.selectedText}>{item.label}</ThemedText>
            </Pressable>
          );
        })}
      </View>

      <TextField
        label="More details (optional)"
        value={details}
        onChangeText={setDetails}
        placeholder="Tell us what they said or did"
        multiline
        maxLength={500}
        style={styles.details}
      />

      {error && <ThemedText style={styles.error}>{error}</ThemedText>}
      <Button title="Send report" variant="danger" onPress={submit} loading={busy} disabled={!reason} />
      <Button title="Cancel" variant="link" onPress={onCancel} disabled={busy} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.three, padding: Spacing.four, paddingTop: Spacing.six },
  reasons: { gap: Spacing.two },
  reason: { padding: Spacing.three, borderRadius: Spacing.three },
  selectedText: { color: '#ffffff', fontWeight: '600' },
  details: { minHeight: 90, paddingTop: Spacing.three, textAlignVertical: 'top' },
  error: { color: Brand.danger },
});
