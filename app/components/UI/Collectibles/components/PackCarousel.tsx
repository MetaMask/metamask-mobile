import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type NavigationState,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationEventMap } from '@react-navigation/native-stack';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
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
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { View } from '../../primitives/View';
import { Pressable } from '../../primitives/Pressable';
import { useHomePacks } from '../hooks/useHomePacks';
import type { HomePack } from '../types/packs';
import {
  collectiblesRoutes,
  type CollectiblesParamList,
  type CollectiblesStackParamList,
} from '../routeNames';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { BuySheet } from '../routes/BuySheet';
import type { SheetRef } from './Sheet';
import {
  collectorCryptUrl,
  homeCarouselPacksLimit,
} from '../Collectibles.constants';
import Routes from '../../../../constants/navigation/Routes';
import { ErrorState } from './ErrorState';
import { ArtworkFallback } from './ArtworkFallback';

export const slotRatio = 0.62;

export const springAnimation: CarouselAnimation = {
  type: 'spring',
  stiffness: 380,
  damping: 42,
};

const keyExtractor = (pack: HomePack) => pack.code;

export function PackCarouselItem({
  pack,
  onPress,
  isFocused,
  shouldRenderArtwork,
  isLowHardware,
}: {
  pack: Pick<HomePack, 'code' | 'name' | 'imageUrl'>;
  onPress: () => void;
  isFocused: boolean;
  shouldRenderArtwork: boolean;
  isLowHardware: boolean;
}) {
  const imageUrl = pack.imageUrl;
  const [failedImageUrl, setFailedImageUrl] = useState<string>();
  const hasArtFailed = failedImageUrl === imageUrl;
  const translateY = useSharedValue(0);
  const bobStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  useEffect(() => {
    cancelAnimation(translateY);

    if (isFocused && shouldRenderArtwork && !isLowHardware) {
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
  }, [isFocused, isLowHardware, shouldRenderArtwork, translateY]);

  return (
    <Pressable
      className="flex-1 items-center justify-center"
      accessibilityRole="button"
      accessibilityLabel={pack.name}
      accessibilityState={{ selected: isFocused }}
      onPress={onPress}
      testID={collectiblesTestIds.packCarouselPack(pack.code)}
    >
      {shouldRenderArtwork && (
        <Animated.View style={bobStyle}>
          {imageUrl && !hasArtFailed ? (
            <View className="h-[420px] w-[250px]">
              <Image
                source={{ uri: imageUrl }}
                contentFit="contain"
                className="flex-1"
                onError={() => setFailedImageUrl(imageUrl)}
                testID={collectiblesTestIds.packCarouselPackArt(pack.code)}
              />
            </View>
          ) : (
            <ArtworkFallback
              className="h-[420px] w-[250px] rounded-xl"
              testID={collectiblesTestIds.packCarouselPackArtFallback(
                pack.code,
              )}
            />
          )}
        </Animated.View>
      )}
    </Pressable>
  );
}

export function configurePanGesture(gesture: CarouselPanGesture) {
  gesture.activeOffsetX([-10, 10]).failOffsetY([-12, 12]);
}

export const carouselKeyFrom = (packs: Pick<HomePack, 'code'>[]) =>
  packs.map(({ code }) => code).join();

function packIndexFromProgress(progress: number, count: number) {
  'worklet';
  return ((Math.round(progress) % count) + count) % count;
}

export function useCarouselIndex(
  count: number,
  onIndexChange: (index: number) => void,
) {
  const progress = useSharedValue(0);

  useAnimatedReaction(
    () => packIndexFromProgress(progress.value, count),
    (index, previous) => {
      if (previous !== null && index !== previous) {
        scheduleOnRN(onIndexChange, index);
      }
    },
  );

  return progress;
}

export function packWheelItemStyle(
  relativeProgress: number,
  slot: number,
  centerOffset: number,
  isLowHardware: boolean,
) {
  'worklet';
  const distance = Math.abs(relativeProgress);
  const tilt = Math.max(-1, Math.min(1, relativeProgress));
  const motionScale = isLowHardware ? 0.35 : 1;
  return {
    transform: [
      { perspective: 800 },
      { translateX: centerOffset + relativeProgress * slot },
      { rotateY: `${-28 * motionScale * tilt}deg` },
      {
        scale:
          1 + 0.03 * motionScale - 0.07 * motionScale * Math.min(distance, 1),
      },
    ],
    opacity: Math.max(0, 1 - 0.08 * distance - (distance > 1.6 ? 1 : 0)),
    zIndex: 10 - Math.round(distance * 2),
  };
}

interface Props {
  packs: HomePack[];
}

function PackCarouselContent({ packs }: Props) {
  const tw = useTailwind();
  const navigation =
    useNavigation<
      NavigationProp<
        CollectiblesParamList,
        typeof collectiblesRoutes.home,
        undefined,
        NavigationState,
        object,
        NativeStackNavigationEventMap
      >
    >();
  const { params } =
    useRoute<
      RouteProp<CollectiblesStackParamList, typeof collectiblesRoutes.home>
    >();
  const { width } = useWindowDimensions();
  const { formatCurrency } = useFormatters();
  const [hardwareTier] = useState(() => getHardwareTier());
  const networkTier = useNetworkTier();
  const isLowHardware = hardwareTier === 'LOW';
  const carouselRef = useRef<CarouselRef>(null);
  const [selectedCode, setSelectedCode] = useState<string>();

  const index = Math.max(
    packs.findIndex(({ code }) => code === selectedCode),
    0,
  );
  const pack = packs[index];
  const selectIndex = (nextIndex: number) =>
    setSelectedCode(packs[nextIndex].code);

  const progress = useCarouselIndex(packs.length, selectIndex);

  const buySheetRef = useRef<SheetRef>(null);
  const [buyPackType, setBuyPackType] = useState<string>();
  const shouldOpenBuySheet = params?.openBuySheet;

  function openCarouselPack() {
    setBuyPackType(undefined);
    buySheetRef.current?.present();
  }

  useEffect(() => {
    if (!shouldOpenBuySheet) {
      return;
    }

    return navigation.addListener('transitionEnd', () => {
      navigation.setParams({ openBuySheet: undefined });
      setBuyPackType(
        shouldOpenBuySheet === true ? undefined : shouldOpenBuySheet,
      );
      buySheetRef.current?.present();
    });
  }, [navigation, shouldOpenBuySheet]);

  const slot = width * slotRatio;
  const centerOffset = (width - slot) / 2;
  const handleCollectorCryptPress = useCallback(() => {
    navigation.navigate(Routes.WEBVIEW.MAIN, {
      screen: Routes.WEBVIEW.SIMPLE,
      params: {
        url: collectorCryptUrl,
        title: strings('collectibles.carousel.provider'),
      },
    });
  }, [navigation]);

  function animateItem(relativeProgress: number) {
    'worklet';
    return packWheelItemStyle(
      relativeProgress,
      slot,
      centerOffset,
      isLowHardware,
    );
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
  }: CarouselRenderItemInfo<HomePack>) => (
    <PackCarouselItem
      pack={item}
      onPress={() =>
        itemIndex === index
          ? navigation.navigate(collectiblesRoutes.packDetail, {
              packType: item.code,
            })
          : focusPack(itemIndex)
      }
      isFocused={itemIndex === index}
      isLowHardware={isLowHardware}
      shouldRenderArtwork={
        networkTier !== 'NONE' &&
        (networkTier !== 'SLOW_CELLULAR' || itemIndex === index)
      }
    />
  );

  return (
    <View testID={collectiblesTestIds.packCarousel}>
      <Carousel
        key={carouselKeyFrom(packs)}
        ref={carouselRef}
        data={packs}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        defaultIndex={index}
        loop
        itemSize={slot}
        itemAnimation={animateItem}
        animation={springAnimation}
        onSnapToItem={selectIndex}
        progress={progress}
        onConfigurePanGesture={configurePanGesture}
        style={tw.style('h-[440px] w-full')}
        testID={collectiblesTestIds.packCarouselCarousel}
      />
      <View className="items-center px-4 pt-2">
        <Text
          variant={TextVariant.HeadingLg}
          accessibilityRole="header"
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
          {pack.subtitle}
        </Text>
      </View>
      <View className="px-4 pt-6">
        <Button
          onPress={openCarouselPack}
          variant={ButtonVariant.Primary}
          isFullWidth
          testID={collectiblesTestIds.packCarouselOpenButton}
        >
          {strings('collectibles.packs.open_price', {
            price: formatCurrency(pack.priceUsd, 'USD', {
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
          onPress={handleCollectorCryptPress}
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

      <BuySheet ref={buySheetRef} packType={buyPackType ?? pack.code} />
    </View>
  );
}

function PackCarouselSkeleton() {
  return (
    <View className="items-center gap-4 px-4">
      <Skeleton className="h-[420px] w-[250px] rounded-xl" />
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-12 w-full rounded-full" />
    </View>
  );
}

export function PackCarousel() {
  const {
    data: packs,
    isLoading,
    refetch,
  } = useHomePacks({
    availableOnly: true,
    limit: homeCarouselPacksLimit,
  });

  if (isLoading) {
    return <PackCarouselSkeleton />;
  }

  if (!packs) {
    return <ErrorState onRetry={refetch} />;
  }

  if (!packs?.length) {
    return null;
  }

  return <PackCarouselContent packs={packs} />;
}
