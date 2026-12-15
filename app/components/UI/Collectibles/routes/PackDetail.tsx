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
  Box,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  IconName,
  Skeleton,
  TabEmptyState,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { useFormatters } from '../../../hooks/useFormatters';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';
import { View } from '../../primitives/View';
import { CardStats } from '../components/CardDetails';
import {
  PackCarouselItem,
  carouselKeyFrom,
  configurePanGesture,
  packWheelItemStyle,
  slotRatio,
  springAnimation,
  useCarouselIndex,
} from '../components/PackCarousel';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useHomePacks } from '../hooks/useHomePacks';
import { usePackTypes } from '../hooks/collectibles-api/usePackTypes';
import { useCollectiblesPacks } from '../hooks/collectibles-api/useCollectiblesPacks';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';
import { openingsFrom, topOpeningRequest } from '../utils/packOpenings';
import { featuredPackTypesRequest } from '../Collectibles.constants';
import type { CataloguePack } from '../services/clients/CollectiblesApi.types';
import type { HomePack } from '../types/packs';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';

const keyExtractor = (pack: HomePack) => pack.code;

function PackDetailSkeleton() {
  return (
    <Box
      className="items-center gap-4 px-4"
      testID={collectiblesTestIds.packDetailSkeleton}
    >
      <Skeleton className="h-[420px] w-[250px] rounded-xl" />
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-4 w-1/2" />
    </Box>
  );
}

function PackStats({ cataloguePack }: { cataloguePack?: CataloguePack }) {
  const { formatCurrency, formatNumber } = useFormatters();
  const { data: topOpenings } = useCollectiblesPacks(
    topOpeningRequest(cataloguePack?.packType ?? ''),
    { enabled: Boolean(cataloguePack) },
  );

  const topCardValue = openingsFrom(topOpenings)[0]?.card.insuredValue;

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
                  usdFromBaseUnits(cataloguePack.expectedValue),
                  'USD',
                ),
        },
        {
          label: strings('collectibles.pack_detail.top_card'),
          value:
            topCardValue == null
              ? undefined
              : formatCurrency(usdFromBaseUnits(topCardValue), 'USD'),
        },
      ]}
    />
  );
}

function PackDetailContent({
  packs,
  initialPackType,
}: {
  packs: HomePack[];
  initialPackType: string;
}) {
  const tw = useTailwind();
  const { width } = useWindowDimensions();
  const [hardwareTier] = useState(() => getHardwareTier());
  const networkTier = useNetworkTier();
  const carouselRef = useRef<CarouselRef>(null);

  const [selectedCode, setSelectedCode] = useState(initialPackType);

  const { data: catalogue } = usePackTypes(featuredPackTypesRequest);

  const selectedIndex = Math.max(
    packs.findIndex(({ code }) => code === selectedCode),
    0,
  );
  const pack = packs[selectedIndex];
  const selectIndex = (index: number) => setSelectedCode(packs[index].code);

  const progress = useCarouselIndex(packs.length, selectIndex);

  const cataloguePack = catalogue?.items.find(
    (item) => item.pack.packType === pack.code,
  )?.pack;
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
        key={carouselKeyFrom(packs)}
        ref={carouselRef}
        data={packs}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        defaultIndex={selectedIndex}
        loop
        itemSize={slot}
        itemAnimation={animateItem}
        animation={springAnimation}
        onSnapToItem={selectIndex}
        progress={progress}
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

  const { data: packs, isLoading } = useHomePacks();
  const hasPack = packs?.some(({ code }) => code === params.packType);

  return (
    <SafeAreaView
      style={style('flex-1 bg-background-default')}
      testID={collectiblesTestIds.packDetail}
    >
      <HeaderStandardGlass
        isFloating={false}
        backdrop="none"
        onBack={() => navigation.goBack()}
        backButtonProps={{ accessibilityLabel: strings('navigation.back') }}
        endAccessory={
          <CapsuleGlass className="size-10 justify-center">
            <ButtonIcon
              iconName={IconName.Chart}
              size={ButtonIconSize.Md}
              accessibilityLabel={strings('collectibles.pack_detail.stats')}
            />
          </CapsuleGlass>
        }
      />

      <ScrollView contentContainerStyle={style('pb-6')}>
        {packs && hasPack ? (
          <PackDetailContent packs={packs} initialPackType={params.packType} />
        ) : null}

        {!packs?.length && isLoading && <PackDetailSkeleton />}

        {!packs?.length && !isLoading && (
          <TabEmptyState
            className="mt-16 px-4"
            description={strings('collectibles.home.empty')}
            testID={collectiblesTestIds.packDetailEmpty}
          />
        )}

        {packs?.length && !hasPack ? (
          <View className="gap-2 p-4">
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              isDisabled
            >
              {strings('collectibles.pack_detail.open_pack')}
            </Button>
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
              {strings('collectibles.pack_detail.unavailable')}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
