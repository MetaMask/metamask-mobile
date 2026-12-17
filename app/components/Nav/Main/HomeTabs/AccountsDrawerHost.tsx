import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  type AnimatedStyle,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useNavigation } from '@react-navigation/native';
import AccountsMenu from '../../../Views/AccountsMenu';
import { useTheme } from '../../../../util/theme';
import {
  closeAccountsDrawer,
  openAccountsDrawer,
  useAccountsDrawerOpen,
} from '../../../../hooks/prototypeAccountsDrawer';

const DRAWER_WIDTH_RATIO = 0.8;
const LAYER_RADIUS = 32;
const SCRIM_MAX_OPACITY = 0.25;
const EDGE_SWIPE_WIDTH = 24;
const PUSH_COVER_DELAY_MS = 600;
const TIMING = { duration: 320, easing: Easing.bezier(0.25, 1, 0.5, 1) };

const AccountsDrawerProgressContext = createContext<SharedValue<number> | null>(
  null,
);

export const useAccountsDrawerProgress = (): SharedValue<number> | null =>
  useContext(AccountsDrawerProgressContext);

export const useAccountsDrawerSurfaceStyle = (): AnimatedStyle<{
  backgroundColor: string;
}> => {
  const { colors } = useTheme();
  const progress = useAccountsDrawerProgress();

  return useAnimatedStyle(() => ({
    backgroundColor: progress
      ? interpolateColor(
          progress.value,
          [0, 1],
          [colors.background.default, colors.background.elevated2],
        )
      : colors.background.default,
  }));
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  menu: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  layerShadow: {
    flex: 1,
    shadowOffset: { width: -6, height: 0 },
    shadowRadius: 16,
    elevation: 16,
  },
  layer: { flex: 1, overflow: 'hidden' },
  edge: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: EDGE_SWIPE_WIDTH,
  },
});

/**
 * TMCU-1969 prototype: X-style navigation drawer. The accounts menu sits
 * underneath, and the whole Home tabs layer (tab bar included) slides right
 * to reveal it. Tapping or swiping the displaced layer closes it.
 */
const AccountsDrawerHost = ({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element => {
  const { width } = useWindowDimensions();
  const { colors, themeAppearance } = useTheme();
  const navigation = useNavigation();
  const isOpen = useAccountsDrawerOpen();
  const [hasMountedMenu, setHasMountedMenu] = useState(false);
  const drawerWidth = Math.round(width * DRAWER_WIDTH_RATIO);
  const progress = useSharedValue(0);
  const isLight = themeAppearance === 'light';

  useEffect(() => {
    if (isOpen) setHasMountedMenu(true);
    progress.value = withTiming(isOpen ? 1 : 0, TIMING);
  }, [isOpen, progress]);

  // A screen pushed from the menu slides in from the right over the open
  // drawer, like X; once it covers the drawer, the drawer resets out of sight.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = navigation.addListener('blur', () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        progress.value = 0;
        closeAccountsDrawer();
      }, PUSH_COVER_DELAY_MS);
    });
    return (): void => {
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
  }, [navigation, progress]);

  const closePan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX(-10)
        .failOffsetY([-15, 15])
        .onUpdate((event) => {
          progress.value = Math.min(
            1,
            Math.max(0, 1 + event.translationX / drawerWidth),
          );
        })
        .onEnd((event) => {
          const shouldClose = event.velocityX < -300 || progress.value < 0.5;
          progress.value = withTiming(shouldClose ? 0 : 1, TIMING);
          if (shouldClose) scheduleOnRN(closeAccountsDrawer);
        }),
    [drawerWidth, progress],
  );

  const openPan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX(10)
        .failOffsetY([-15, 15])
        .onBegin(() => {
          scheduleOnRN(setHasMountedMenu, true);
        })
        .onUpdate((event) => {
          progress.value = Math.min(
            1,
            Math.max(0, event.translationX / drawerWidth),
          );
        })
        .onEnd((event) => {
          const shouldOpen = event.velocityX > 300 || progress.value > 0.5;
          progress.value = withTiming(shouldOpen ? 1 : 0, TIMING);
          if (shouldOpen) scheduleOnRN(openAccountsDrawer);
        }),
    [drawerWidth, progress],
  );

  const layerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [0, drawerWidth]) },
    ],
    borderRadius: interpolate(progress.value, [0, 0.15], [0, LAYER_RADIUS], {
      extrapolateRight: 'clamp',
    }),
    shadowOpacity: interpolate(
      progress.value,
      [0, 1],
      [0, isLight ? 0.3 : 0.18],
    ),
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [colors.background.default, colors.background.elevated2],
    ),
  }));

  const layerClipStyle = useAnimatedStyle(() => ({
    borderRadius: interpolate(progress.value, [0, 0.15], [0, LAYER_RADIUS], {
      extrapolateRight: 'clamp',
    }),
    borderWidth: isLight && progress.value > 0 ? StyleSheet.hairlineWidth : 0,
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [colors.background.default, colors.background.elevated2],
    ),
  }));

  const menuStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(progress.value, [0, 1], [-drawerWidth / 4, 0]),
      },
    ],
  }));

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: progress.value * SCRIM_MAX_OPACITY,
  }));

  return (
    <View style={[styles.root, { backgroundColor: colors.background.default }]}>
      <Animated.View style={[styles.menu, { width: drawerWidth }, menuStyle]}>
        {hasMountedMenu ? <AccountsMenu isDrawer /> : null}
      </Animated.View>
      <Animated.View
        style={[
          styles.layerShadow,
          {
            shadowColor: colors.shadow.default,
          },
          layerStyle,
        ]}
      >
        <Animated.View
          style={[
            styles.layer,
            { borderColor: colors.border.muted },
            layerClipStyle,
          ]}
        >
          <AccountsDrawerProgressContext.Provider value={progress}>
            {children}
          </AccountsDrawerProgressContext.Provider>
          {isOpen ? (
            <GestureDetector gesture={closePan}>
              <View style={StyleSheet.absoluteFill}>
                <Animated.View
                  style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: colors.background.default },
                    scrimStyle,
                  ]}
                />
                <Pressable
                  style={StyleSheet.absoluteFill}
                  onPress={closeAccountsDrawer}
                  accessibilityRole="button"
                  accessibilityLabel="Close menu"
                />
              </View>
            </GestureDetector>
          ) : (
            <GestureDetector gesture={openPan}>
              <View style={styles.edge} />
            </GestureDetector>
          )}
        </Animated.View>
      </Animated.View>
    </View>
  );
};

export default AccountsDrawerHost;
