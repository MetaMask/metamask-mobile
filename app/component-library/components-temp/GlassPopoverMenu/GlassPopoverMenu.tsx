import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import { BLUR_INTENSITY } from '../../hooks/useBlurMaterial';
import { useLiquidGlass } from '../../hooks/useLiquidGlass';
import { useTheme } from '../../../util/theme';

const POPOVER_GAP = 8;
const SCREEN_EDGE_INSET = 16;
const POPOVER_RADIUS = 16;

const OPEN_SPRING_CONFIG = {
  damping: 22,
  stiffness: 380,
  mass: 0.85,
};
const OPEN_CONTENT_FADE_DURATION = 140;
const CLOSE_CONTENT_FADE_DURATION = 70;
const CLOSE_DURATION = 150;

export interface GlassPopoverAnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GlassPopoverMenuProps {
  visible: boolean;
  anchor: GlassPopoverAnchorRect | null;
  width: number;
  accessibilityLabel: string;
  onClose: () => void;
  onDismiss?: () => void;
  children: React.ReactNode;
}

const styles = StyleSheet.create({
  popoverShell: {
    position: 'absolute',
    borderCurve: 'continuous',
  },
  popoverClip: {
    flex: 1,
    overflow: 'hidden',
    borderCurve: 'continuous',
  },
  contentContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
  },
  measureContainer: {
    position: 'absolute',
    opacity: 0,
  },
});

/**
 * Floating Liquid Glass popover menu anchored below a top-right header button.
 * Morphs its frame down and left out of the button with an Apple-style spring
 * animation and collapses back into the button on dismiss.
 *
 * The glass/blur container stays at full opacity and unscaled because UIKit's
 * `UIVisualEffectView` (`UIGlassEffect`) drops its material when an ancestor
 * has `opacity < 1` or is scaled; only the inner menu content fades.
 */
const GlassPopoverMenu = ({
  visible,
  anchor,
  width,
  accessibilityLabel,
  onClose,
  onDismiss,
  children,
}: GlassPopoverMenuProps): React.JSX.Element => {
  const tw = useTailwind();
  const { shadows } = useTheme();
  const { isGlassEnabled, glassColorScheme, isBlurEnabled, blurTint } =
    useLiquidGlass();
  const isOpaque = !isGlassEnabled && !isBlurEnabled;
  const { width: windowWidth } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const [modalVisible, setModalVisible] = useState(visible);
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const hasAnimatedOpenRef = useRef(false);

  const progress = useSharedValue(reducedMotion ? 1 : 0);
  const contentOpacity = useSharedValue(0);

  const handleContentLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = event.nativeEvent.layout.height;
    if (nextHeight > 0) {
      setContentHeight((prev) =>
        prev !== null && Math.abs(prev - nextHeight) < 0.5 ? prev : nextHeight,
      );
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setModalVisible(true);
      if (contentHeight === null || hasAnimatedOpenRef.current) {
        return;
      }
      hasAnimatedOpenRef.current = true;
      if (reducedMotion) {
        progress.value = 1;
        contentOpacity.value = 0;
        contentOpacity.value = withTiming(1, {
          duration: OPEN_CONTENT_FADE_DURATION,
        });
      } else {
        progress.value = 0;
        contentOpacity.value = 0;
        progress.value = withSpring(1, OPEN_SPRING_CONFIG);
        contentOpacity.value = withTiming(1, {
          duration: OPEN_CONTENT_FADE_DURATION,
          easing: Easing.out(Easing.cubic),
        });
      }
      return;
    }

    hasAnimatedOpenRef.current = false;

    if (!modalVisible) {
      return;
    }

    const finishClose = (): void => {
      setModalVisible(false);
    };

    if (contentHeight === null) {
      finishClose();
      return;
    }

    if (reducedMotion) {
      contentOpacity.value = withTiming(
        0,
        { duration: CLOSE_DURATION },
        (finished) => {
          if (finished) {
            scheduleOnRN(finishClose);
          }
        },
      );
    } else {
      contentOpacity.value = withTiming(0, {
        duration: CLOSE_CONTENT_FADE_DURATION,
        easing: Easing.in(Easing.quad),
      });
      progress.value = withTiming(
        0,
        {
          duration: CLOSE_DURATION,
          easing: Easing.in(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            scheduleOnRN(finishClose);
          }
        },
      );
    }
  }, [
    contentHeight,
    contentOpacity,
    modalVisible,
    progress,
    reducedMotion,
    visible,
  ]);

  const popoverTop = anchor ? anchor.y + anchor.height + POPOVER_GAP : 0;
  const popoverRight = anchor
    ? Math.max(SCREEN_EDGE_INSET, windowWidth - (anchor.x + anchor.width))
    : SCREEN_EDGE_INSET;

  const targetHeight = contentHeight ?? anchor?.height ?? 0;
  const fromTop = anchor ? anchor.y : popoverTop;
  const fromWidth = anchor ? Math.min(anchor.width, width) : width;
  const fromHeight = anchor
    ? Math.min(anchor.height, targetHeight)
    : targetHeight;
  const fromRadius = Math.min(fromWidth, fromHeight) / 2;

  const frameAnimatedStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      top: fromTop + (popoverTop - fromTop) * p,
      right: popoverRight,
      width: Math.max(0, fromWidth + (width - fromWidth) * p),
      height: Math.max(0, fromHeight + (targetHeight - fromHeight) * p),
    };
  });

  const radiusAnimatedStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      borderRadius: Math.max(0, fromRadius + (POPOVER_RADIUS - fromRadius) * p),
    };
  });

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
  }));

  const animatedContent = (
    <Animated.View
      onLayout={handleContentLayout}
      style={[styles.contentContainer, { width }, contentAnimatedStyle]}
    >
      {children}
    </Animated.View>
  );

  const popoverSurface = isGlassEnabled ? (
    <GlassView
      glassEffectStyle="regular"
      colorScheme={glassColorScheme}
      isInteractive
      style={tw.style('flex-1 overflow-hidden rounded-2xl')}
    >
      {animatedContent}
    </GlassView>
  ) : isBlurEnabled ? (
    <BlurView
      tint={blurTint}
      intensity={BLUR_INTENSITY}
      style={tw.style('flex-1 overflow-hidden rounded-2xl border border-muted')}
    >
      {animatedContent}
    </BlurView>
  ) : (
    <View
      style={tw.style(
        'flex-1 overflow-hidden rounded-2xl border border-muted bg-section',
      )}
    >
      {animatedContent}
    </View>
  );

  return (
    <Modal
      visible={modalVisible}
      transparent
      animationType="none"
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={accessibilityLabel}
        />
        {anchor && contentHeight === null ? (
          <View
            pointerEvents="none"
            onLayout={handleContentLayout}
            style={[
              styles.measureContainer,
              {
                top: popoverTop,
                right: popoverRight,
                width,
              },
            ]}
          >
            {children}
          </View>
        ) : null}
        {anchor && contentHeight !== null ? (
          <Animated.View
            style={[
              styles.popoverShell,
              isOpaque && tw.style('bg-section'),
              shadows.size.md,
              frameAnimatedStyle,
              radiusAnimatedStyle,
            ]}
          >
            <Animated.View style={[styles.popoverClip, radiusAnimatedStyle]}>
              {popoverSurface}
            </Animated.View>
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
};

export default GlassPopoverMenu;
