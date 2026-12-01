import React, { useEffect, useRef, useState } from 'react';
import { Linking, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import {
  Carousel,
  type CarouselAnimation,
  type CarouselPanGesture,
  type CarouselRef,
  type CarouselRenderItemInfo,
} from 'react-native-reanimated-carousel';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { Image } from '../../primitives/Image';
import {
  Button,
  ButtonVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { View } from '../../primitives/View';
import { Pressable } from '../../primitives/Pressable';
import { Skeleton } from '../../primitives/Skeleton';
import { usePopularPacks } from '../hooks/usePopularPacks';
import type { AvailablePopularPack } from '../types/packs';
import { collectiblesTestIds } from '../Collectibles.testIds';

const slotRatio = 0.62;

const springAnimation: CarouselAnimation = {
  type: 'spring',
  stiffness: 380,
  damping: 42,
};

const keyExtractor = (pack: AvailablePopularPack) => pack.code;

function PackCarouselItem({
  pack,
  onPress,
  isFocused,
}: {
  pack: AvailablePopularPack;
  onPress: () => void;
  isFocused: boolean;
}) {
  const imageUrl = pack.imageUrl;
  const translateY = useSharedValue(0);
  const bobStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  useEffect(() => {
    cancelAnimation(translateY);

    if (isFocused) {
      translateY.value = -3;
      translateY.value = withRepeat(
        withTiming(3, {
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
        }),
        -1,
        true,
      );
      return;
    }

    translateY.value = withTiming(0, { duration: 250 });
  }, [isFocused, translateY]);

  return (
    <Pressable
      className="flex-1 items-center justify-center"
      accessibilityRole="button"
      accessibilityLabel={pack.name}
      onPress={onPress}
      testID={collectiblesTestIds.packCarouselPack(pack.code)}
    >
      {imageUrl && (
        <Animated.View style={bobStyle}>
          <View className="h-[420px] w-[250px]">
            <Image
              source={{ uri: imageUrl }}
              contentFit="contain"
              className="flex-1"
              testID={collectiblesTestIds.packCarouselPackArt(pack.code)}
            />
          </View>
        </Animated.View>
      )}
    </Pressable>
  );
}

function configurePanGesture(gesture: CarouselPanGesture) {
  gesture.activeOffsetX([-10, 10]).failOffsetY([-12, 12]);
}

export function PackCarouselSkeleton() {
  return (
    <View testID={collectiblesTestIds.packCarouselSkeleton}>
      <View className="h-[440px] items-center justify-center">
        <Skeleton className="h-[420px] w-[250px]" />
      </View>
      <View className="items-center gap-1 px-4 pt-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-24" />
      </View>
      <View className="px-4 pt-6">
        <Button
          variant={ButtonVariant.Primary}
          isFullWidth
          isDisabled
          testID={collectiblesTestIds.packCarouselOpenButton}
        >
          {strings('collectibles.carousel.open')}
        </Button>
      </View>
    </View>
  );
}

interface Props {
  packs: AvailablePopularPack[];
}

function PackCarouselContent({ packs }: Props) {
  const tw = useTailwind();
  const { width } = useWindowDimensions();
  const { formatCurrency } = useFormatters();
  const carouselRef = useRef<CarouselRef>(null);
  const [index, setIndex] = useState(0);
  const pack = packs[index] ?? packs[0];
  const slot = width * slotRatio;
  const centerOffset = (width - slot) / 2;

  function animateItem(relativeProgress: number) {
    'worklet';
    const distance = Math.abs(relativeProgress);
    const tilt = Math.max(-1, Math.min(1, relativeProgress));
    return {
      transform: [
        { perspective: 800 },
        { translateX: centerOffset + relativeProgress * slot },
        { rotateY: `${-28 * tilt}deg` },
        { scale: 1.03 - 0.07 * Math.min(distance, 1) },
      ],
      opacity: Math.max(0, 1 - 0.08 * distance - (distance > 1.6 ? 1 : 0)),
      zIndex: 10 - Math.round(distance * 2),
    };
  }

  function focusPack(target: number) {
    const delta = (target - index + packs.length) % packs.length;
    if (delta === 0) {
      return;
    }
    if (delta <= packs.length / 2) {
      carouselRef.current?.next({ count: delta });
    } else {
      carouselRef.current?.prev({ count: packs.length - delta });
    }
  }

  const renderItem = ({
    item,
    index: itemIndex,
  }: CarouselRenderItemInfo<AvailablePopularPack>) => (
    <PackCarouselItem
      pack={item}
      onPress={() => focusPack(itemIndex)}
      isFocused={itemIndex === index}
    />
  );

  return (
    <View className="relative" testID={collectiblesTestIds.packCarousel}>
      {pack.imageUrl && (
        <View
          pointerEvents="none"
          className="absolute top-5 h-[340px] opacity-40"
          style={{ left: width * 0.1, width: width * 0.8 }}
        >
          <Image
            source={{ uri: pack.imageUrl }}
            contentFit="cover"
            blurRadius={64}
            className="flex-1"
          />
        </View>
      )}
      <Carousel
        ref={carouselRef}
        data={packs}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        loop
        itemSize={slot}
        itemAnimation={animateItem}
        animation={springAnimation}
        onSnapToItem={setIndex}
        onProgressChange={(progress) => {
          const nextIndex =
            ((Math.round(progress) % packs.length) + packs.length) %
            packs.length;
          setIndex((currentIndex) =>
            currentIndex === nextIndex ? currentIndex : nextIndex,
          );
        }}
        onConfigurePanGesture={configurePanGesture}
        style={tw.style('h-[440px] w-full')}
        testID={collectiblesTestIds.packCarouselCarousel}
      />
      <View className="items-center px-4 pt-2">
        <Text
          variant={TextVariant.HeadingLg}
          numberOfLines={1}
          testID={collectiblesTestIds.packCarouselName}
        >
          {pack.name}
        </Text>
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.TextAlternative}
          testID={collectiblesTestIds.packCarouselMeta}
        >
          {strings('collectibles.carousel.category_tier', {
            category: pack.category,
            tier: pack.tier,
          })}
        </Text>
      </View>
      <View className="px-4 pt-6">
        <Button
          variant={ButtonVariant.Primary}
          isFullWidth
          testID={collectiblesTestIds.packCarouselOpenButton}
        >
          {strings('collectibles.packs.open_price', {
            price: formatCurrency(pack.priceUsd, 'USD', {
              minimumFractionDigits: 0,
              maximumFractionDigits: 0,
            }),
          })}
        </Button>
      </View>
      <View className="flex-row items-center justify-center gap-1 pt-4">
        <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
          {strings('collectibles.carousel.powered_by')}
        </Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={strings('collectibles.carousel.provider')}
          className="flex-row items-center gap-1"
          onPress={() => Linking.openURL('https://collectorcrypt.com/')}
        >
          <Icon
            name={IconName.Category}
            size={IconSize.Sm}
            color={IconColor.IconAlternative}
          />
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            {strings('collectibles.carousel.provider')}
          </Text>
          <Icon
            name={IconName.Arrow2UpRight}
            size={IconSize.Xs}
            color={IconColor.IconAlternative}
          />
        </Pressable>
      </View>
    </View>
  );
}

export function PackCarousel() {
  const { data: packs } = usePopularPacks();

  if (!packs?.length) {
    return <PackCarouselSkeleton />;
  }

  return <PackCarouselContent packs={packs} />;
}
