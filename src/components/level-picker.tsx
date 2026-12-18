import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { LEVELS, type Level } from '@/constants/levels';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = { value: Level; onChange: (level: Level) => void; disabled?: boolean };

export function LevelPicker({ value, onChange, disabled }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      {LEVELS.map((item) => {
        const selected = item.value === value;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(item.value)}
            style={[styles.chip, { backgroundColor: selected ? Brand.teal : theme.backgroundElement }]}>
            <ThemedText type="small" style={selected && styles.selectedText}>
              {item.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  chip: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Spacing.four },
  selectedText: { color: '#ffffff' },
});
