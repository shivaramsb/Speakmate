import { ActivityIndicator, Pressable, StyleSheet, type PressableProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = Omit<PressableProps, 'children'> & {
  title: string;
  variant?: 'primary' | 'secondary' | 'danger' | 'link';
  loading?: boolean;
};

const BACKGROUNDS = {
  primary: Brand.teal,
  secondary: '#33403F',
  danger: Brand.danger,
  link: 'transparent',
} as const;

export function Button({ title, variant = 'primary', loading = false, disabled, style, ...rest }: Props) {
  const theme = useTheme();
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      style={(state) => [
        styles.base,
        { backgroundColor: BACKGROUNDS[variant], opacity: isDisabled ? 0.5 : state.pressed ? 0.8 : 1 },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator color="#ffffff" />
      ) : (
        <ThemedText style={variant === 'link' ? [styles.linkText, { color: theme.tint }] : styles.text}>{title}</ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { color: '#ffffff', fontWeight: '700', fontSize: 17 },
  linkText: { fontWeight: '600' },
});
