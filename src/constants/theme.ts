/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

/** SpeakMate brand colours. Teal = calm and trustworthy, coral = friendly conversation. */
export const Brand = {
  teal: '#0E7C7B',
  coral: '#FF6F59',
  danger: '#D93636',
} as const;

export const Colors = {
  light: {
    text: '#1B2A2A',
    background: '#FBF8F4',
    backgroundElement: '#F0EBE4',
    backgroundSelected: '#E4DDD4',
    textSecondary: '#5E6866',
    /** Links and highlights on the background. */
    tint: Brand.teal,
    accent: '#E0533D',
    secondaryButton: '#33403F',
  },
  dark: {
    text: '#F4F1EC',
    background: '#0F1717',
    backgroundElement: '#1C2626',
    backgroundSelected: '#283333',
    textSecondary: '#A9B4B2',
    tint: '#4FC3BF',
    accent: '#FF8A78',
    secondaryButton: '#33403F',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
