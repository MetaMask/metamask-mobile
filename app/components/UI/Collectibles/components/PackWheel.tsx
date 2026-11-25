import React, { useRef, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import {
  Carousel,
  type CarouselAnimation,
  type CarouselPanGesture,
  type CarouselRef,
  type CarouselRenderItemInfo,
} from 'react-native-reanimated-carousel';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  ButtonVariant,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { View } from '../../primitives/View';
import { Text } from '../../primitives/Text';
import { Button } from '../../primitives/Button';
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

function keyExtractor(pack: AvailablePopularPack) {
  return pack.code;
}

function configurePanGesture(gesture: CarouselPanGesture) {
  gesture.activeOffsetX([-10, 10]).failOffsetY([-12, 12]);
}

function PackArtPlaceholder() {
  return (
    <View className="h-[300px] w-[180px] overflow-hidden rounded-xl bg-muted p-3">
      <View className="flex-1 rounded-lg bg-alternative" />
    </View>
  );
}

export function PackWheelSkeleton() {
  return (
    <View testID={collectiblesTestIds.wheelSkeleton}>
      <View className="h-[340px] items-center justify-center">
        <Skeleton className="h-[300px] w-[180px] rounded-xl" />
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
          testID={collectiblesTestIds.wheelOpenButton}
        >
          {strings('collectibles.wheel.open')}
        </Button>
      </View>
    </View>
  );
}

interface Props {
  packs: AvailablePopularPack[];
}

function PackWheelCarousel({ packs }: Props) {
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
        { scale: 1 - 0.12 * Math.min(distance, 1) },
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

  function renderItem({
    item,
    index: itemIndex,
  }: CarouselRenderItemInfo<AvailablePopularPack>) {
    return (
      <Pressable
        className="flex-1 items-center justify-center"
        accessibilityRole="button"
        accessibilityLabel={item.name}
        onPress={() => focusPack(itemIndex)}
        testID={collectiblesTestIds.wheelPack(item.code)}
      >
        <PackArtPlaceholder />
      </Pressable>
    );
  }

  return (
    <View testID={collectiblesTestIds.wheel}>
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
        onConfigurePanGesture={configurePanGesture}
        style={tw.style('h-[340px] w-full')}
        testID={collectiblesTestIds.wheelCarousel}
      />
      <View className="items-center px-4 pt-2">
        <Text
          variant={TextVariant.HeadingLg}
          numberOfLines={1}
          testID={collectiblesTestIds.wheelName}
        >
          {pack.name}
        </Text>
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.TextAlternative}
          testID={collectiblesTestIds.wheelMeta}
        >
          {strings('collectibles.wheel.category_tier', {
            category: pack.category,
            tier: pack.tier,
          })}
        </Text>
      </View>
      <View className="px-4 pt-6">
        <Button
          variant={ButtonVariant.Primary}
          isFullWidth
          testID={collectiblesTestIds.wheelOpenButton}
        >
          {strings('collectibles.wheel.open_price', {
            price: formatCurrency(pack.price, 'USD'),
          })}
        </Button>
      </View>
    </View>
  );
}

export function PackWheel() {
  const { data: packs } = usePopularPacks();

  if (!packs?.length) {
    return <PackWheelSkeleton />;
  }

  return <PackWheelCarousel packs={packs} />;
}
