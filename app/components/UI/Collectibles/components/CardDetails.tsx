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
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  FontFamily,
  FontWeight,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { Image } from '../../primitives/Image';
import { View } from '../../primitives/View';
import { rarityColors } from '../Collectibles.constants';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { ApiCard } from '../services/clients/CollectiblesApiCard.schema';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';

const styles = StyleSheet.create({
  grayscale: { filter: [{ grayscale: 1 }] },
  saturationBlend: { mixBlendMode: 'saturation' },
});

type CardDetailsData = Pick<
  ApiCard,
  | 'name'
  | 'year'
  | 'set'
  | 'gradingCompany'
  | 'grade'
  | 'rarity'
  | 'insuredValue'
  | 'imageUrl'
  | 'thumbnailUrl'
  | 'backImageUrl'
  | 'backThumbnailUrl'
>;

function CardRarityGlow({ rarity }: { rarity: keyof typeof rarityColors }) {
  const { style } = useTailwind();
  const color = rarityColors[rarity];

  return (
    <Svg
      width="100%"
      height="100%"
      style={style('absolute inset-0')}
      pointerEvents="none"
    >
      <Defs>
        <RadialGradient id="slabGlow" cx="45%" cy="48%" rx="44%" ry="47%">
          <Stop offset="0" stopColor={color} stopOpacity={0.55} />
          <Stop offset="0.55" stopColor={color} stopOpacity={0.26} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#slabGlow)" />
    </Svg>
  );
}

function SlabFace({
  uri,
  isBack,
  isSold,
  onLoad,
  onError,
}: {
  uri?: string;
  isBack?: boolean;
  isSold?: boolean;
  onLoad?: () => void;
  onError?: () => void;
}) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>(
    'loading',
  );
  return (
    <View
      className="flex-1"
      style={isSold ? styles.grayscale : undefined}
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
    </View>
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

function Slab({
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
  const backSide = useSharedValue(false);
  const progress = useSharedValue(0);
  const direction = useSharedValue(1);
  const idleProgress = useSharedValue(0);
  const idleStrength = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const animateFlip = allowMotion && !reduceMotion;
  const canFlip = isFrontLoaded && Boolean(backUri);
  const { height, width } = useWindowDimensions();
  const slabHeight = Math.min(360, Math.max(220, height * 0.43), width * 1.25);
  const slabWidth = slabHeight * 0.6;
  const faceStyle = tw.style('absolute inset-0', {
    backfaceVisibility: 'hidden',
  });

  useEffect(() => {
    if (!isFrontLoaded || !allowMotion || reduceMotion) return;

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
  }, [allowMotion, idleProgress, idleStrength, isFrontLoaded, reduceMotion]);

  const idleStyle = useAnimatedStyle(() => {
    const phase = idleProgress.value * 2 * Math.PI;
    const cornerAngle = Math.PI / 4 - phase;
    const tilt = 5 * idleStrength.value;

    return {
      transform: [
        { perspective: 700 },
        { translateY: -3 * (1 - Math.cos(phase)) },
        { rotateX: `${tilt * Math.cos(cornerAngle)}deg` },
        { rotateY: `${tilt * Math.sin(cornerAngle)}deg` },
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
      if (!animateFlip) return;
      const drag = Math.min(Math.abs(translationX) / slabWidth, 1);
      direction.value = (translationX < 0 ? -1 : 1) * (backSide.value ? -1 : 1);
      progress.value = backSide.value ? 1 - drag : drag;
    })
    .onFinalize(({ translationX }, success) => {
      if (canFlip && success && Math.abs(translationX) >= slabWidth / 3) {
        backSide.value = !backSide.value;
        scheduleOnRN(setIsBackVisible, backSide.value);
      }
      const target = backSide.value ? 1 : 0;
      progress.value = animateFlip
        ? withTiming(target, { duration: 180 })
        : target;
    });

  const frontStyle = useAnimatedStyle(() => ({
    opacity: progress.value < 0.5 ? 1 : 0,
    transform: [
      { perspective: 700 },
      { rotateY: `${progress.value * direction.value * 180}deg` },
    ],
  }));
  const backStyle = useAnimatedStyle(() => ({
    opacity: progress.value >= 0.5 ? 1 : 0,
    transform: [
      { perspective: 700 },
      { rotateY: `${180 + progress.value * direction.value * 180}deg` },
    ],
  }));

  const flipForAccessibility = () => {
    const showBack = !isBackVisible;
    setHasRequestedBack(true);
    setIsBackVisible(showBack);
    backSide.value = showBack;
    const target = showBack ? 1 : 0;
    progress.value = animateFlip
      ? withTiming(target, { duration: 180 })
      : target;
  };
  const sideAction = isBackVisible
    ? 'collectibles.revealed_card.show_front'
    : 'collectibles.revealed_card.show_back';

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        collapsable={false}
        style={[{ height: slabHeight, width: slabWidth }, idleStyle]}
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
        <Animated.View style={[faceStyle, frontStyle]}>
          <SlabFace
            uri={uri}
            isSold={isSold}
            onLoad={() => setIsFrontLoaded(true)}
            onError={() => setIsFrontLoaded(false)}
          />
          {isSold && <SoldRibbon />}
        </Animated.View>
        {backUri && (
          <Animated.View style={[faceStyle, backStyle]}>
            <SlabFace
              uri={hasRequestedBack ? backUri : undefined}
              isBack
              isSold={isSold}
            />
            {isSold && <SoldRibbon />}
          </Animated.View>
        )}
      </Animated.View>
    </GestureDetector>
  );
}

interface CardStat {
  label: string;
  value?: string | null;
}

interface Props {
  stats: CardStat[];
}

export function CardStats({ stats }: Props) {
  return (
    <View className="mt-6 w-full flex-row">
      {stats.map(({ label, value }, index) => (
        <View
          key={label}
          className={`flex-1 items-center gap-1.5 px-1 ${index ? 'border-l border-border-muted' : ''}`}
        >
          <Text
            variant={TextVariant.BodyLg}
            fontWeight={FontWeight.Bold}
            className="text-center"
          >
            {value === '' ? '-' : (value ?? '-')}
          </Text>
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function CardDetails({
  card,
  isSold,
}: {
  card: CardDetailsData;
  isSold?: boolean;
}) {
  const { formatCurrency } = useFormatters();
  const hardware = getHardwareTier();
  const network = useNetworkTier();
  const prefersThumbnail = hardware === 'LOW' || network === 'SLOW_CELLULAR';
  const getImageUri = (full?: string | null, thumbnail?: string | null) => {
    if (network === 'NONE') return undefined;

    const [preferred, fallback] = prefersThumbnail
      ? [thumbnail, full]
      : [full, thumbnail];
    return (
      (preferred === '' ? undefined : preferred) ??
      (fallback === '' ? undefined : fallback) ??
      undefined
    );
  };
  const slabUri = getImageUri(card.imageUrl, card.thumbnailUrl);
  const backUri = getImageUri(card.backImageUrl, card.backThumbnailUrl);
  const name =
    (card.name === '' ? undefined : card.name) ??
    strings('collectibles.revealed_card.unnamed');
  const subtitle = [card.year, card.set].filter(Boolean).join(' ');
  const grading = [card.gradingCompany, card.grade].filter(Boolean).join(' ');
  const rarity = card.rarity
    ? strings(`collectibles.revealed_card.rarity.${card.rarity}`)
    : undefined;
  const marketValue =
    card.insuredValue == null
      ? undefined
      : formatCurrency(usdFromBaseUnits(card.insuredValue), 'USD');

  return (
    <View className="items-center">
      {card.rarity && <CardRarityGlow rarity={card.rarity} />}
      <View className="z-10 w-full items-center pb-4">
        <Slab
          key={JSON.stringify([slabUri, backUri])}
          uri={slabUri}
          backUri={backUri}
          name={name}
          allowMotion={hardware !== 'LOW'}
          isSold={isSold}
        />
      </View>
      <View className="items-center gap-1.5">
        <Text
          accessibilityRole="header"
          variant={TextVariant.HeadingMd}
          className="text-center"
        >
          {name}
        </Text>
        {subtitle ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {subtitle}
          </Text>
        ) : null}
        {grading || rarity ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {[grading, rarity].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
      <CardStats
        stats={[
          {
            label: strings('collectibles.revealed_card.year'),
            value: card.year,
          },
          {
            label: strings('collectibles.revealed_card.market_value'),
            value: marketValue,
          },
          {
            label: strings('collectibles.revealed_card.grade'),
            value: grading,
          },
        ]}
      />
    </View>
  );
}

export function CardDetailsSkeleton() {
  return (
    <View
      className="items-center gap-4"
      testID={collectiblesTestIds.revealedCardSkeleton}
    >
      <Slab name="" />
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="h-16 w-full rounded-xl" />
    </View>
  );
}
