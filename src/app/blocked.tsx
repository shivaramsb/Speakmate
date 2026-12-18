import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { listBlocked, unblockUser, type BlockedUser } from '@/lib/safety';

export default function BlockedScreen() {
  const theme = useTheme();
  const [users, setUsers] = useState<BlockedUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    listBlocked()
      .then(setUsers)
      .catch((e) => setError(e.message));
  }, []);

  async function unblock(userId: string) {
    setBusyId(userId);
    setError(null);
    try {
      await unblockUser(userId);
      setUsers((current) => current?.filter((u) => u.userId !== userId) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not unblock.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Button title="‹ Back" variant="link" onPress={() => router.back()} style={styles.back} />
          <ThemedText type="subtitle">Blocked users</ThemedText>
          <ThemedText themeColor="textSecondary">You won&apos;t be matched with these people.</ThemedText>
        </View>

        {error && <ThemedText style={styles.error}>{error}</ThemedText>}

        {users === null && !error ? (
          <ActivityIndicator />
        ) : (
          <FlatList
            data={users ?? []}
            keyExtractor={(item) => item.userId}
            contentContainerStyle={styles.list}
            ListEmptyComponent={<ThemedText themeColor="textSecondary">You haven&apos;t blocked anyone.</ThemedText>}
            renderItem={({ item }) => (
              <View style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText style={styles.name}>{item.displayName}</ThemedText>
                <Button
                  title="Unblock"
                  variant="secondary"
                  loading={busyId === item.userId}
                  onPress={() => unblock(item.userId)}
                />
              </View>
            )}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth, paddingHorizontal: Spacing.four, gap: Spacing.four },
  header: { gap: Spacing.two, paddingTop: Spacing.two },
  back: { alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 36 },
  list: { gap: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  name: { fontWeight: '600', flex: 1 },
  error: { color: '#D93636' },
});
