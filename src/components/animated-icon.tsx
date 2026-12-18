import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Brand } from '@/constants/theme';

const DURATION = 600;

// Same picture and size as the native splash screen (app.json), so the hand-off is seamless.
const LOGO_SIZE = 160;

/** Covers the app at launch, then gently zooms and fades the logo away. */
export function AnimatedSplashOverlay() {
  const [animate, setAnimate] = useState(false);
  const [visible, setVisible] = useState(true);

  if (!visible) return null;

  const fadeOut = new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    30: { opacity: 1, transform: [{ scale: 1.05 }] },
    100: { opacity: 0, transform: [{ scale: 1.15 }], easing: Easing.out(Easing.cubic) },
  });

  const logo = <Image style={styles.logo} source={require('@/assets/images/splash-icon.png')} />;

  return animate ? (
    <Animated.View
      entering={fadeOut.duration(DURATION).withCallback((finished) => {
        'worklet';
        if (finished) scheduleOnRN(setVisible, false);
      })}
      style={styles.overlay}>
      {logo}
    </Animated.View>
  ) : (
    <View
      onLayout={() => {
        SplashScreen.hideAsync().finally(() => setAnimate(true));
      }}
      style={styles.overlay}>
      {logo}
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { width: LOGO_SIZE, height: LOGO_SIZE },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Brand.teal,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
});
