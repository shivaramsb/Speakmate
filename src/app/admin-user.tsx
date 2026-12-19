import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  actionLabel,
  decide,
  dismissReport,
  formatUntil,
  formatWhen,
  getAdminUser,
  REASON_LABELS,
  SERIOUS_REASONS,
  type AdminUser,
  type Decision,
} from '@/lib/admin';

type Pending = { action: Decision; days?: number; lift?: boolean; label: string };

const CONFIRM_TEXT: Record<Decision, string> = {
  dismiss: 'Close all open reports. Nothing happens to the account.',
  warn: 'Close all open reports and send a warning notification (your note is the message, if you write one).',
  suspend: 'Close all open reports and pause the account: no calls, rooms or messages. They are removed from any room now.',
  ban: 'Close all open reports and pause the account permanently. You can lift it later.',
  unsuspend: 'Let this person use SpeakMate again straight away.',
};

export default function AdminUserScreen() {
  const theme = useTheme();
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      setUser(await getAdminUser(userId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this person.');
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    getAdminUser(userId)
      .then((data) => active && setUser(data))
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [userId]);

  async function confirm() {
    if (!pending || !userId) return;
    setBusy(true);
    setError(null);
    try {
      await decide(userId, pending.action, { days: pending.days, note: note.trim() || undefined, lift: pending.lift });
      setDone(`Done: ${pending.label}.`);
      setPending(null);
      setNote('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the decision.');
    } finally {
      setBusy(false);
    }
  }

  async function dismissOne(reportId: string) {
    setError(null);
    try {
      await dismissReport(reportId);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not dismiss the report.');
    }
  }

  if (!user) {
    return (
      <ThemedView style={[styles.container, styles.center]}>
        {error ? <ThemedText style={styles.error}>{error}</ThemedText> : <ActivityIndicator />}
        <Button title="‹ Back" variant="link" onPress={() => router.back()} />
      </ThemedView>
    );
  }

  const openReports = user.reports.filter((r) => !r.reviewed_at);
  const suspended = Boolean(user.suspended_until);
  const thumbsTotal = user.thumbs_up + user.thumbs_down;

  function choose(p: Pending) {
    setDone(null);
    setPending(p);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Button title="‹ Back" variant="link" onPress={() => router.back()} style={styles.back} />
            <ThemedText type="subtitle">{user.display_name ?? '(no profile)'}</ThemedText>
            <ThemedText themeColor="textSecondary">
              {user.email ?? 'no email'} · {user.level ?? '?'}
              {user.gender ? ` · ${user.gender}` : ''}
              {user.women_only ? ' · women-only on' : ''}
              {user.is_admin ? ' · 🛡️ admin' : ''}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Joined {formatWhen(user.joined_at)}
              {user.last_seen_at ? ` · last seen ${formatWhen(user.last_seen_at)}` : ''}
            </ThemedText>
          </View>

          {suspended && (
            <View style={[styles.banner, { borderColor: Brand.coral }]}>
              <ThemedText type="smallBold" style={styles.suspended}>
                {formatUntil(user.suspended_until!) === 'Permanent'
                  ? '⛔ Banned'
                  : `⏸ Suspended until ${formatUntil(user.suspended_until!)}`}
              </ThemedText>
              <ThemedText type="small">{user.suspension_reason}</ThemedText>
            </View>
          )}

          <View style={styles.stats}>
            <Stat label="Calls" value={String(user.calls)} />
            <Stat
              label="👍 rating"
              value={thumbsTotal ? `${Math.round((user.thumbs_up / thumbsTotal) * 100)}%` : '—'}
              hint={thumbsTotal ? `${user.thumbs_up}/${thumbsTotal}` : undefined}
            />
            <Stat label="Blocked by" value={String(user.blocked_by)} />
            <Stat label="Reports made" value={String(user.reports_made)} />
          </View>

          {/* Decision */}
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText type="smallBold">
              Decide {openReports.length ? `(${openReports.length} open report${openReports.length === 1 ? '' : 's'})` : ''}
            </ThemedText>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Note (optional): reason, or the warning text they will see"
              placeholderTextColor={theme.textSecondary}
              multiline
              maxLength={300}
              style={[styles.note, { color: theme.text, backgroundColor: theme.background }]}
            />
            {!user.is_admin && (
              <>
                <View style={styles.row}>
                  <Button
                    title="Dismiss"
                    variant="secondary"
                    disabled={!openReports.length}
                    onPress={() => choose({ action: 'dismiss', label: 'reports dismissed', lift: false })}
                    style={styles.flex}
                  />
                  <Button title="⚠️ Warn" variant="secondary" onPress={() => choose({ action: 'warn', label: 'warning sent' })} style={styles.flex} />
                </View>
                <View style={styles.row}>
                  {[1, 7, 30].map((days) => (
                    <Button
                      key={days}
                      title={`Suspend ${days}d`}
                      variant="secondary"
                      onPress={() => choose({ action: 'suspend', days, label: `suspended for ${days} day${days === 1 ? '' : 's'}` })}
                      style={styles.flex}
                    />
                  ))}
                </View>
                <View style={styles.row}>
                  <Button title="⛔ Ban" variant="danger" onPress={() => choose({ action: 'ban', label: 'banned' })} style={styles.flex} />
                  {suspended && (
                    <Button title="Lift suspension" variant="secondary" onPress={() => choose({ action: 'unsuspend', label: 'suspension lifted' })} style={styles.flex} />
                  )}
                </View>
              </>
            )}
            {user.is_admin && (
              <ThemedText type="small" themeColor="textSecondary">
                This is an admin account. Remove admin rights in the database before taking action.
              </ThemedText>
            )}

            {pending && (
              <View style={[styles.confirm, { borderColor: pending.action === 'ban' ? Brand.danger : Brand.teal }]}>
                <ThemedText type="small">{CONFIRM_TEXT[pending.action]}</ThemedText>
                {pending.action === 'dismiss' && suspended && (
                  <Button
                    title={pending.lift ? '☑ Also lift the current suspension' : '☐ Also lift the current suspension'}
                    variant="link"
                    onPress={() => setPending({ ...pending, lift: !pending.lift })}
                    style={styles.linkButton}
                  />
                )}
                <View style={styles.row}>
                  <Button title="Cancel" variant="secondary" onPress={() => setPending(null)} style={styles.flex} />
                  <Button
                    title="Confirm"
                    variant={pending.action === 'ban' ? 'danger' : 'primary'}
                    loading={busy}
                    onPress={confirm}
                    style={styles.flex}
                  />
                </View>
              </View>
            )}
            {done && <ThemedText style={styles.done}>{done}</ThemedText>}
            {error && <ThemedText style={styles.error}>{error}</ThemedText>}
          </View>

          {/* Reports */}
          <ThemedText type="smallBold">Reports about this person ({user.reports.length})</ThemedText>
          {user.reports.length === 0 && <ThemedText themeColor="textSecondary">No reports.</ThemedText>}
          {user.reports.map((r) => (
            <View key={r.id} style={[styles.card, { backgroundColor: theme.backgroundElement, opacity: r.reviewed_at ? 0.65 : 1 }]}>
              <View style={styles.cardTop}>
                <ThemedText type="smallBold" style={SERIOUS_REASONS.has(r.reason) && { color: Brand.danger }}>
                  {REASON_LABELS[r.reason] ?? r.reason}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {formatWhen(r.created_at)}
                </ThemedText>
              </View>
              {r.details ? <ThemedText>“{r.details}”</ThemedText> : null}
              <ThemedText type="small" themeColor="textSecondary">
                {r.where}
                {r.call_minutes != null ? ` · ${r.call_minutes} min` : ''} · by{' '}
                {r.reporter_name} ({r.reporter_total} report{r.reporter_total === 1 ? '' : 's'} made in total)
              </ThemedText>
              <View style={styles.row}>
                {r.reporter_id && (
                  <Button
                    title="View reporter"
                    variant="link"
                    onPress={() => router.push({ pathname: '/admin-user', params: { userId: r.reporter_id! } })}
                    style={styles.linkButton}
                  />
                )}
                {r.reviewed_at ? (
                  <ThemedText type="small" themeColor="textSecondary" style={styles.outcome}>
                    ✓ {actionLabel(r.outcome ?? 'dismiss')}
                  </ThemedText>
                ) : (
                  <Button title="Dismiss this one" variant="link" onPress={() => dismissOne(r.id)} style={styles.linkButton} />
                )}
              </View>
            </View>
          ))}

          {/* History */}
          {user.history.length > 0 && (
            <>
              <ThemedText type="smallBold">Admin history</ThemedText>
              {user.history.map((h, index) => (
                <ThemedText key={`${h.created_at}-${index}`} type="small" themeColor="textSecondary">
                  {formatWhen(h.created_at)} · {actionLabel(h.action)} by {h.admin_name}
                  {h.note ? ` · “${h.note}”` : ''}
                </ThemedText>
              ))}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText style={styles.statValue}>{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
        {hint ? ` (${hint})` : ''}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  center: { flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.three },
  header: { gap: Spacing.one, paddingTop: Spacing.two },
  back: { alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 36 },
  banner: { borderWidth: 2, borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.one },
  suspended: { color: Brand.coral },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  stat: { flexGrow: 1, flexBasis: '22%', minWidth: 80, padding: Spacing.three, borderRadius: Spacing.three },
  statValue: { fontSize: 22, fontWeight: '700', lineHeight: 28 },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  note: { minHeight: 64, borderRadius: Spacing.two, padding: Spacing.two, fontSize: 15, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center', flexWrap: 'wrap' },
  flex: { flex: 1 },
  confirm: { borderWidth: 2, borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.two },
  linkButton: { paddingHorizontal: 0, minHeight: 32 },
  outcome: { marginLeft: 'auto' },
  done: { color: Brand.teal, fontWeight: '600' },
  error: { color: Brand.danger },
});
