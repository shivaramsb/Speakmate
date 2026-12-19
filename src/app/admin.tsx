import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  actionLabel,
  formatUntil,
  formatWhen,
  getAdminLog,
  getOverview,
  getReportedRooms,
  getReportQueue,
  getSuspensions,
  REASON_LABELS,
  roomAction,
  searchUsers,
  SERIOUS_REASONS,
  type AdminOverview,
  type LogEntry,
  type QueueItem,
  type ReportedRoom,
  type SearchResult,
  type SuspendedUser,
} from '@/lib/admin';

type Tab = 'reports' | 'suspended' | 'rooms' | 'log';

const TABS: { key: Tab; label: string }[] = [
  { key: 'reports', label: 'Reports' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'rooms', label: 'Rooms' },
  { key: 'log', label: 'Log' },
];

function openUser(userId: string) {
  router.push({ pathname: '/admin-user', params: { userId } });
}

export default function AdminScreen() {
  const theme = useTheme();
  const [tab, setTab] = useState<Tab>('reports');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bumped every time the screen comes back into view, so lists reload after a decision.
  const [refreshKey, setRefreshKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getOverview()
        .then((data) => {
          if (!active) return;
          setOverview(data);
          setError(null);
          setRefreshKey((key) => key + 1);
        })
        .catch((e: Error) => active && setError(e.message));
      return () => {
        active = false;
      };
    }, []),
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Button title="‹ Back" variant="link" onPress={() => router.back()} style={styles.back} />
            <ThemedText type="subtitle">🛡️ Admin dashboard</ThemedText>
          </View>

          {error ? (
            <ThemedText style={styles.error}>{error}</ThemedText>
          ) : !overview ? (
            <ActivityIndicator />
          ) : (
            <>
              <View style={styles.tiles}>
                <Tile label="People to review" value={overview.people_to_review} alert={overview.people_to_review > 0} />
                <Tile label="Open reports" value={overview.open_reports} />
                <Tile label="Suspended now" value={overview.active_suspensions} />
                <Tile label="Rooms to review" value={overview.rooms_to_review} alert={overview.rooms_to_review > 0} />
                <Tile label="Reports (7 days)" value={overview.reports_7d} />
                <Tile label="New users (7 days)" value={overview.new_users_7d} />
              </View>

              <UserSearch />

              <View style={[styles.tabs, { backgroundColor: theme.backgroundElement }]}>
                {TABS.map((t) => (
                  <Pressable
                    key={t.key}
                    onPress={() => setTab(t.key)}
                    style={[styles.tab, tab === t.key && { backgroundColor: Brand.teal }]}>
                    <ThemedText type="smallBold" style={tab === t.key && styles.tabActive}>
                      {t.label}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>

              {tab === 'reports' && <ReportsTab key={`r${refreshKey}`} />}
              {tab === 'suspended' && <SuspendedTab key={`s${refreshKey}`} />}
              {tab === 'rooms' && <RoomsTab key={`m${refreshKey}`} />}
              {tab === 'log' && <LogTab key={`l${refreshKey}`} />}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Tile({ label, value, alert = false }: { label: string; value: number; alert?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText style={[styles.tileValue, alert && { color: Brand.coral }]}>{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

/** Loads a list once when the tab opens. */
function useList<T>(load: () => Promise<T[]>) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    load()
      .then((data) => active && setItems(data))
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
    // Each tab is re-mounted (new key) to reload, so this runs once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { items, setItems, error };
}

function ListState({ error, loading, empty, emptyText }: { error: string | null; loading: boolean; empty: boolean; emptyText: string }) {
  if (error) return <ThemedText style={styles.error}>{error}</ThemedText>;
  if (loading) return <ActivityIndicator />;
  if (empty) return <ThemedText themeColor="textSecondary">{emptyText}</ThemedText>;
  return null;
}

function UserSearch() {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (query.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      setResults(await searchUsers(query));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.section}>
      <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={run}
          placeholder="Find a person by name or email"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          returnKeyType="search"
          style={[styles.search, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        />
        <Button title="Search" variant="secondary" loading={busy} onPress={run} />
      </View>
      {error && <ThemedText style={styles.error}>{error}</ThemedText>}
      {results?.length === 0 && <ThemedText themeColor="textSecondary">Nobody found.</ThemedText>}
      {results?.map((r) => (
        <Pressable key={r.user_id} onPress={() => openUser(r.user_id)} style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText style={styles.name}>{r.display_name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {r.email} · {r.level}
            {r.open_reports > 0 ? ` · ${r.open_reports} open report${r.open_reports === 1 ? '' : 's'}` : ''}
            {r.suspended_until ? ` · suspended until ${formatUntil(r.suspended_until)}` : ''}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

function ReasonChips({ reasons }: { reasons: string[] }) {
  const theme = useTheme();
  return (
    <View style={styles.chips}>
      {reasons.map((reason) => (
        <View
          key={reason}
          style={[styles.chip, { backgroundColor: SERIOUS_REASONS.has(reason) ? Brand.danger : theme.backgroundSelected }]}>
          <ThemedText type="small" style={SERIOUS_REASONS.has(reason) && styles.chipSerious}>
            {REASON_LABELS[reason] ?? reason}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

function ReportsTab() {
  const theme = useTheme();
  const [status, setStatus] = useState<'open' | 'done'>('open');
  const open = useList(() => getReportQueue('open'));
  const [done, setDone] = useState<QueueItem[] | null>(null);
  const [doneError, setDoneError] = useState<string | null>(null);

  function showDone() {
    setStatus('done');
    if (!done) {
      getReportQueue('done')
        .then(setDone)
        .catch((e: Error) => setDoneError(e.message));
    }
  }

  const items = status === 'open' ? open.items : done;
  const error = status === 'open' ? open.error : doneError;

  return (
    <View style={styles.section}>
      <View style={styles.row}>
        <Button title="To review" variant={status === 'open' ? 'primary' : 'secondary'} onPress={() => setStatus('open')} style={styles.flex} />
        <Button title="Reviewed" variant={status === 'done' ? 'primary' : 'secondary'} onPress={showDone} style={styles.flex} />
      </View>
      <ListState
        error={error}
        loading={items === null}
        empty={items?.length === 0}
        emptyText={status === 'open' ? 'All clear. No reports waiting. 🎉' : 'No reviewed reports yet.'}
      />
      {items?.map((item) => (
        <Pressable
          key={item.user_id}
          onPress={() => openUser(item.user_id)}
          style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <View style={styles.cardTop}>
            <ThemedText style={styles.name}>{item.display_name}</ThemedText>
            <ThemedText type="smallBold" style={item.reporter_count >= 2 && { color: Brand.coral }}>
              {item.report_count} report{item.report_count === 1 ? '' : 's'} · {item.reporter_count} people
            </ThemedText>
          </View>
          <ReasonChips reasons={item.reasons} />
          <ThemedText type="small" themeColor="textSecondary">
            Last report {formatWhen(item.last_report_at)}
            {item.level ? ` · ${item.level}` : ''}
          </ThemedText>
          {item.suspended_until && (
            <ThemedText type="small" style={styles.suspended}>
              ⏸ Suspended until {formatUntil(item.suspended_until)} ({item.suspension_reason})
            </ThemedText>
          )}
        </Pressable>
      ))}
    </View>
  );
}

function SuspendedTab() {
  const theme = useTheme();
  const { items, error } = useList(getSuspensions);
  return (
    <View style={styles.section}>
      <ListState error={error} loading={items === null} empty={items?.length === 0} emptyText="Nobody is suspended right now." />
      {items?.map((s: SuspendedUser) => (
        <Pressable key={s.user_id} onPress={() => openUser(s.user_id)} style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <View style={styles.cardTop}>
            <ThemedText style={styles.name}>{s.display_name}</ThemedText>
            <ThemedText type="smallBold" style={styles.suspended}>
              {formatUntil(s.suspended_until) === 'Permanent' ? '⛔ Banned' : `Until ${formatUntil(s.suspended_until)}`}
            </ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {s.automatic ? '🤖 Automatic' : '👤 By admin'} · {s.reason} · {s.report_count} report{s.report_count === 1 ? '' : 's'} in total
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

function RoomsTab() {
  const theme = useTheme();
  const { items, setItems, error } = useList(getReportedRooms);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function act(room: ReportedRoom, action: 'restore' | 'close') {
    setBusy(room.room_id + action);
    setActionError(null);
    try {
      await roomAction(room.room_id, action);
      setItems((list) =>
        list?.map((r) =>
          r.room_id === room.room_id
            ? { ...r, reviewed: true, hidden: action === 'close', ended: action === 'close' || r.ended }
            : r,
        ) ?? null,
      );
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not update the room.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.section}>
      {actionError && <ThemedText style={styles.error}>{actionError}</ThemedText>}
      <ListState error={error} loading={items === null} empty={items?.length === 0} emptyText="No group rooms have been reported." />
      {items?.map((room) => (
        <View key={room.room_id} style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <View style={styles.cardTop}>
            <ThemedText style={styles.name}>{room.name}</ThemedText>
            <ThemedText type="smallBold">
              {room.ended ? 'Closed' : room.hidden ? '🙈 Hidden' : '👁 Visible'}
              {room.reviewed ? ' · reviewed' : ''}
            </ThemedText>
          </View>
          {room.description ? <ThemedText type="small">{room.description}</ThemedText> : null}
          <ThemedText type="small" themeColor="textSecondary">
            {room.report_count} report{room.report_count === 1 ? '' : 's'} · {room.level} · started {formatWhen(room.created_at)}
          </ThemedText>
          <ReasonChips reasons={room.reasons} />
          <View style={styles.row}>
            {room.host_id && (
              <Button title={`Host: ${room.host_name}`} variant="link" onPress={() => openUser(room.host_id!)} style={styles.linkButton} />
            )}
          </View>
          <View style={styles.row}>
            <Button
              title="Restore"
              variant="secondary"
              disabled={room.ended}
              loading={busy === room.room_id + 'restore'}
              onPress={() => act(room, 'restore')}
              style={styles.flex}
            />
            <Button
              title="Close room"
              variant="danger"
              disabled={room.ended}
              loading={busy === room.room_id + 'close'}
              onPress={() => act(room, 'close')}
              style={styles.flex}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

function LogTab() {
  const theme = useTheme();
  const { items, error } = useList(getAdminLog);
  return (
    <View style={styles.section}>
      <ListState error={error} loading={items === null} empty={items?.length === 0} emptyText="No admin actions yet." />
      {items?.map((entry: LogEntry, index) => (
        <Pressable
          key={`${entry.created_at}-${index}`}
          disabled={!entry.target_user}
          onPress={() => entry.target_user && openUser(entry.target_user)}
          style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="smallBold">
            {actionLabel(entry.action)}: {entry.target_name ?? entry.room_name ?? '(deleted)'}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {formatWhen(entry.created_at)} · by {entry.admin_name}
            {entry.note ? ` · “${entry.note}”` : ''}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.four },
  header: { gap: Spacing.two, paddingTop: Spacing.two },
  back: { alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 36 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tile: { flexGrow: 1, flexBasis: '30%', minWidth: 100, padding: Spacing.three, borderRadius: Spacing.three, gap: 2 },
  tileValue: { fontSize: 26, fontWeight: '700', lineHeight: 32 },
  tabs: { flexDirection: 'row', borderRadius: Spacing.three, padding: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: Spacing.two, borderRadius: Spacing.two },
  tabActive: { color: '#FFFFFF' },
  section: { gap: Spacing.two },
  searchRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  search: { flex: 1, minHeight: 48, paddingHorizontal: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  name: { fontWeight: '600', flexShrink: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  chip: { paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: 999 },
  chipSerious: { color: '#FFFFFF', fontWeight: '600' },
  suspended: { color: Brand.coral },
  row: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  linkButton: { paddingHorizontal: 0, minHeight: 32 },
  error: { color: Brand.danger },
});
