import React, { useRef, useState } from 'react';
import { ScrollView, useWindowDimensions } from 'react-native';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import {
  Carousel,
  type CarouselRef,
  type CarouselRenderItemInfo,
} from 'react-native-reanimated-carousel';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Button,
  ButtonIcon,
  ButtonIconSize,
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
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import { View } from '../../primitives/View';
import { CardStats } from '../components/CardDetails';
import {
  PackCarouselItem,
  configurePanGesture,
  packWheelItemStyle,
  slotRatio,
  springAnimation,
} from '../components/PackCarousel';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useHomePacks } from '../hooks/useHomePacks';
import { useCollectiblesPackTypes } from '../hooks/collectibles-api/useCollectiblesPackTypes';
import { useCollectiblesPackTypeCards } from '../hooks/collectibles-api/useCollectiblesPackTypeCards';
import type { CataloguePack } from '../services/clients/CollectiblesApi.types';
import type { HomePack } from '../types/packs';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';

const keyExtractor = (pack: HomePack) => pack.code;

function PackDetailSkeleton() {
  return (
    <View
      className="items-center gap-4 px-4"
      testID={collectiblesTestIds.packDetailSkeleton}
    >
      <Skeleton className="h-[420px] w-[250px] rounded-xl" />
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-4 w-1/2" />
    </View>
  );
}

function PackStats({ cataloguePack }: { cataloguePack?: CataloguePack }) {
  const { formatCurrency, formatNumber } = useFormatters();

  const { cards } = useCollectiblesPackTypeCards(
    cataloguePack?.packType ?? '',
    {},
    { enabled: Boolean(cataloguePack) },
  );

  const topCardValue = cards.reduce<number | undefined>(
    (max, card) =>
      card.insuredValue == null
        ? max
        : Math.max(max ?? 0, Number(card.insuredValue)),
    undefined,
  );

  return (
    <CardStats
      stats={[
        {
          label: strings('collectibles.pack_detail.buyback_rate'),
          value:
            cataloguePack &&
            formatNumber(cataloguePack.instantBuybackPercent / 100, {
              style: 'percent',
              maximumFractionDigits: 0,
            }),
        },
        {
          label: strings('collectibles.pack_detail.avg_card_value'),
          value:
            cataloguePack?.expectedValue == null
              ? undefined
              : formatCurrency(
                  Number(cataloguePack.expectedValue) / 1e6,
                  'USD',
                ),
        },
        {
          label: strings('collectibles.pack_detail.top_card'),
          value:
            topCardValue === undefined
              ? undefined
              : formatCurrency(topCardValue / 1e6, 'USD'),
        },
      ]}
    />
  );
}

function PackDetailContent({
  packs,
  initialIndex,
}: {
  packs: HomePack[];
  initialIndex: number;
}) {
  const tw = useTailwind();
  const { width } = useWindowDimensions();
  const [hardwareTier] = useState(() => getHardwareTier());
  const networkTier = useNetworkTier();
  const carouselRef = useRef<CarouselRef>(null);

  const [selectedIndex, setSelectedIndex] = useState(initialIndex);

  const { data: catalogue } = useCollectiblesPackTypes();

  const pack = packs[selectedIndex] ?? packs[0];
  const cataloguePack = catalogue?.items.find(
    (item) => item.packType === pack.code,
  );
  const isLowHardware = hardwareTier === 'LOW';
  const slot = width * slotRatio;
  const centerOffset = (width - slot) / 2;

  function animateItem(relativeProgress: number) {
    'worklet';
    return packWheelItemStyle(
      relativeProgress,
      slot,
      centerOffset,
      isLowHardware,
    );
  }

  const renderItem = ({ item, index }: CarouselRenderItemInfo<HomePack>) => (
    <PackCarouselItem
      pack={item}
      onPress={() => carouselRef.current?.scrollTo({ index, animated: true })}
      isFocused={index === selectedIndex}
      isLowHardware={isLowHardware}
      shouldRenderArtwork={
        networkTier !== 'NONE' &&
        (networkTier !== 'SLOW_CELLULAR' || index === selectedIndex)
      }
    />
  );

  return (
    <View className="gap-4">
      <Carousel
        ref={carouselRef}
        data={packs}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        defaultIndex={initialIndex}
        loop
        itemSize={slot}
        itemAnimation={animateItem}
        animation={springAnimation}
        onSnapToItem={setSelectedIndex}
        onConfigurePanGesture={configurePanGesture}
        style={tw.style('h-[440px] w-full')}
      />

      <View className="items-center gap-4 px-4">
        <Text
          variant={TextVariant.HeadingLg}
          accessibilityRole="header"
          className="text-center"
        >
          {pack.name}
        </Text>

        <PackStats cataloguePack={cataloguePack} />

        <View className="flex-row items-center justify-center gap-1">
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            {strings('collectibles.pack_detail.info_provided_by')}
          </Text>
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            {strings('collectibles.carousel.provider')}
          </Text>
        </View>
      </View>
    </View>
  );
}

export function PackDetail() {
  const { style } = useTailwind();
  const navigation = useNavigation();
  const { params } =
    useRoute<
      RouteProp<
        CollectiblesStackParamList,
        typeof collectiblesRoutes.packDetail
      >
    >();

  const { data: packs, isPending, refetch } = useHomePacks();

  const tappedIndex =
    packs?.findIndex((item) => item.code === params.packType) ?? -1;

  return (
    <SafeAreaView
      style={style('flex-1 bg-background-default')}
      testID={collectiblesTestIds.packDetail}
    >
      <View className="flex-row items-center justify-between px-4 py-2">
        <CapsuleGlass className="justify-center">
          <ButtonIcon
            iconName={IconName.ArrowLeft}
            size={ButtonIconSize.Md}
            accessibilityLabel={strings('navigation.back')}
            onPress={() => navigation.goBack()}
          />
        </CapsuleGlass>
        <CapsuleGlass className="justify-center">
          <ButtonIcon
            iconName={IconName.Chart}
            size={ButtonIconSize.Md}
            accessibilityLabel={strings('collectibles.pack_detail.stats')}
          />
        </CapsuleGlass>
      </View>

      <ScrollView contentContainerStyle={style('pb-6')}>
        {packs?.length ? (
          <PackDetailContent
            packs={packs}
            initialIndex={Math.max(tappedIndex, 0)}
          />
        ) : null}

        {!packs?.length && isPending && <PackDetailSkeleton />}

        {!packs?.length && !isPending && (
          <View
            className="mx-4 mt-16 items-center gap-3 rounded-xl bg-muted p-5"
            testID={collectiblesTestIds.packDetailError}
          >
            <Icon
              name={IconName.Danger}
              size={IconSize.Lg}
              color={IconColor.IconAlternative}
            />
            <Text variant={TextVariant.BodyMd} className="text-center">
              {strings('collectibles.pack_detail.load_error')}
            </Text>
            <Button
              variant={ButtonVariant.Secondary}
              onPress={() => {
                refetch().catch(() => undefined);
              }}
            >
              {strings('collectibles.pack_detail.retry')}
            </Button>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
