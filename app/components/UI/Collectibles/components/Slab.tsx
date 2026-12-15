import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  FontFamily,
  Skeleton,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useSlabRevealFlip } from '../hooks/useSlabRevealFlip';
import { Image } from '../../primitives/Image';
import { View } from '../../primitives/View';

const styles = StyleSheet.create({
  grayscale: { filter: [{ grayscale: 1 }] },
  saturationBlend: { mixBlendMode: 'saturation' },
});

const slabHeightToWidth = 1.692;
const slabCornerRadiusRatio = 0.03;
const slabPerspective = 1000;
const interactiveFlipMs = 180;

function slabSize(viewportWidth: number, viewportHeight: number) {
  const slabHeight = Math.min(
    360,
    Math.max(220, viewportHeight * 0.43),
    viewportWidth * 1.25,
  );
  return { slabHeight, slabWidth: slabHeight / slabHeightToWidth };
}

function SlabFace({
  uri,
  isBack,
  isSold,
  onLoad,
  onError,
  cornerRadius,
  faceRotateYDeg,
}: {
  uri?: string;
  isBack?: boolean;
  isSold?: boolean;
  onLoad?: () => void;
  onError?: () => void;
  cornerRadius: number;
  faceRotateYDeg?: string;
}) {
  const tw = useTailwind();
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>(
    'loading',
  );

  return (
    <Animated.View
      style={[
        tw.style('absolute inset-0', { backfaceVisibility: 'hidden' }),
        { borderRadius: cornerRadius },
        isSold ? styles.grayscale : undefined,
        faceRotateYDeg
          ? { transform: [{ rotateY: faceRotateYDeg }] }
          : undefined,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {status !== 'loaded' && (
        <Skeleton
          className="size-full rounded-xl"
          testID={
            isBack
              ? collectiblesTestIds.slabBackSkeleton
              : collectiblesTestIds.slabSkeleton
          }
        />
      )}
      {uri && status !== 'failed' && (
        <Image
          source={{ uri }}
          className="absolute inset-0"
          contentFit="contain"
          style={{ borderRadius: cornerRadius }}
          onLoad={() => {
            setStatus('loaded');
            onLoad?.();
          }}
          onError={() => {
            setStatus('failed');
            onError?.();
          }}
          testID={
            isBack
              ? collectiblesTestIds.slabBackImage
              : collectiblesTestIds.slabImage
          }
        />
      )}
      {/* iOS ignores the grayscale filter, so a neutral saturation blend drops the color instead. */}
      {isSold && Platform.OS === 'ios' && (
        <View
          pointerEvents="none"
          className="absolute inset-0 bg-background-default"
          style={styles.saturationBlend}
          testID={collectiblesTestIds.slabGrayscale}
        />
      )}
      {isSold && <SoldRibbon />}
    </Animated.View>
  );
}

function SoldRibbon() {
  return (
    <View
      pointerEvents="none"
      className="absolute inset-0 overflow-hidden rounded-xl"
      testID={collectiblesTestIds.soldRibbon}
    >
      <View className="absolute -left-16 top-8 h-12 w-56 -rotate-45 items-center justify-center bg-accent01-normal">
        <Text
          variant={TextVariant.DisplayLg}
          fontFamily={FontFamily.Hero}
          className="uppercase text-accent01-dark"
        >
          {strings('collectibles.sold_card.sold')}
        </Text>
      </View>
    </View>
  );
}

export function Slab({
  uri,
  backUri,
  name,
  allowMotion,
  isSold,
}: {
  uri?: string;
  backUri?: string;
  name: string;
  allowMotion?: boolean;
  isSold?: boolean;
}) {
  const tw = useTailwind();
  const [isFrontLoaded, setIsFrontLoaded] = useState(false);
  const [hasRequestedBack, setHasRequestedBack] = useState(false);
  const [isBackVisible, setIsBackVisible] = useState(false);
  const [isRevealComplete, setIsRevealComplete] = useState(false);
  const backSide = useSharedValue(false);
  const flipProgress = useSharedValue(0);
  const direction = useSharedValue(1);
  const idleProgress = useSharedValue(0);
  const idleStrength = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const animateFlip = Boolean(allowMotion) && !reduceMotion;
  const revealComplete = useSharedValue(animateFlip ? 0 : 1);
  const canFlip = isFrontLoaded && Boolean(backUri);
  const { width, height } = useWindowDimensions();
  const { slabWidth, slabHeight } = slabSize(width, height);
  const cornerRadius = slabCornerRadiusRatio * slabWidth;

  const { revealRotateY, startReveal } = useSlabRevealFlip({
    enabled: animateFlip,
    onComplete: () => {
      revealComplete.value = 1;
      setIsRevealComplete(true);
    },
  });

  useEffect(() => {
    if (!animateFlip) {
      revealComplete.value = 1;
      setIsRevealComplete(true);
    } else {
      revealComplete.value = 0;
      setIsRevealComplete(false);
    }
  }, [animateFlip, revealComplete]);

  useEffect(() => {
    if (!isFrontLoaded || !animateFlip) return;
    setHasRequestedBack(true);
    startReveal();
  }, [animateFlip, isFrontLoaded, startReveal]);

  useEffect(() => {
    if (!isFrontLoaded || !allowMotion || reduceMotion || !isRevealComplete) {
      return;
    }

    idleStrength.value = withTiming(1, { duration: 300 });
    idleProgress.value = withRepeat(
      withTiming(1, { duration: 10_000, easing: Easing.linear }),
      -1,
    );

    return () => {
      cancelAnimation(idleProgress);
      cancelAnimation(idleStrength);
      idleProgress.value = 0;
      idleStrength.value = 0;
    };
  }, [
    allowMotion,
    idleProgress,
    idleStrength,
    isFrontLoaded,
    isRevealComplete,
    reduceMotion,
  ]);

  const rootStyle = useAnimatedStyle(() => {
    const phase = idleProgress.value * 2 * Math.PI;
    const cornerAngle = Math.PI / 4 - phase;
    const tilt = 5 * idleStrength.value;
    const flipDeg = flipProgress.value * direction.value * 180;

    return {
      transform: [
        { perspective: slabPerspective },
        { translateY: -3 * (1 - Math.cos(phase)) * idleStrength.value },
        { rotateX: `${tilt * Math.cos(cornerAngle)}deg` },
        {
          rotateY: `${
            revealRotateY.value + flipDeg + tilt * Math.sin(cornerAngle)
          }deg`,
        },
      ],
    };
  });

  const pan = Gesture.Pan()
    .withTestId(collectiblesTestIds.slabPan)
    .enabled(canFlip)
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .onStart(() => {
      if (canFlip && !hasRequestedBack) scheduleOnRN(setHasRequestedBack, true);
    })
    .onUpdate(({ translationX }) => {
      if (!animateFlip || !revealComplete.value) return;
      const drag = Math.min(Math.abs(translationX) / slabWidth, 1);
      direction.value = (translationX < 0 ? -1 : 1) * (backSide.value ? -1 : 1);
      flipProgress.value = backSide.value ? 1 - drag : drag;
    })
    .onFinalize(({ translationX }, success) => {
      if (canFlip && success && Math.abs(translationX) >= slabWidth / 3) {
        backSide.value = !backSide.value;
        scheduleOnRN(setIsBackVisible, backSide.value);
      }
      const target = backSide.value ? 1 : 0;
      flipProgress.value = animateFlip
        ? withTiming(target, { duration: interactiveFlipMs })
        : target;
    });

  const flipForAccessibility = () => {
    if (!isRevealComplete) return;
    const showBack = !isBackVisible;
    setHasRequestedBack(true);
    setIsBackVisible(showBack);
    backSide.value = showBack;
    const target = showBack ? 1 : 0;
    flipProgress.value = animateFlip
      ? withTiming(target, { duration: interactiveFlipMs })
      : target;
  };

  const sideAction = isBackVisible
    ? 'collectibles.revealed_card.show_front'
    : 'collectibles.revealed_card.show_back';

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        collapsable={false}
        style={[
          tw.style('self-center'),
          { height: slabHeight, width: slabWidth },
          rootStyle,
        ]}
        accessible={isFrontLoaded}
        accessibilityRole={canFlip ? 'button' : 'image'}
        accessibilityLabel={name}
        accessibilityHint={canFlip ? strings(sideAction) : undefined}
        accessibilityActions={
          canFlip
            ? [{ name: 'activate', label: strings(sideAction) }]
            : undefined
        }
        onAccessibilityAction={({ nativeEvent }) => {
          if (canFlip && nativeEvent.actionName === 'activate') {
            flipForAccessibility();
          }
        }}
        testID={collectiblesTestIds.slab}
      >
        <SlabFace
          uri={uri}
          isSold={isSold}
          cornerRadius={cornerRadius}
          onLoad={() => setIsFrontLoaded(true)}
          onError={() => setIsFrontLoaded(false)}
        />
        {backUri && (
          <SlabFace
            uri={hasRequestedBack ? backUri : undefined}
            isBack
            isSold={isSold}
            cornerRadius={cornerRadius}
            faceRotateYDeg="180deg"
          />
        )}
      </Animated.View>
    </GestureDetector>
  );
}
