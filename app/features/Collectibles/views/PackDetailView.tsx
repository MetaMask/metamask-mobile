import React, { useRef, useState } from 'react';
import { type LayoutChangeEvent, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Carousel,
  Pagination,
  type CarouselRef,
  type CarouselRenderItemInfo,
} from 'react-native-reanimated-carousel';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Button,
  ButtonIcon,
  IconName,
  TabEmptyState,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { useHeaderGlassInset } from '#app/component-library/components-temp/HeaderGlass';
import HeaderStandardGlass from '#app/component-library/components-temp/HeaderStandardGlass';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import { getHardwareTier } from '#app/util/deviceCapability';
import CapsuleGlass from '#app/component-library/components-temp/CapsuleGlass';
import { FlashList } from '#app/components/UI/primitives/FlashList';
import { View } from '#app/components/UI/primitives/View';
import { CardTile } from '#app/features/Collectibles/components/cards/CardTile';
import { JustOpenedSection } from '#app/features/Collectibles/components/JustOpenedSection';
import { StatsRow } from '#app/features/Collectibles/components/StatsRow';
import { PullIntervalsSection } from '#app/features/Collectibles/components/packs/PullIntervalsSection';
import { CardTileSkeleton } from '#app/features/Collectibles/components/cards/CardTileSkeleton';
import { PackDetailSkeleton } from '#app/features/Collectibles/components/packs/PackDetailSkeleton';
import { PackOddsSheet } from '#app/features/Collectibles/components/packs/PackOddsSheet';
import { LandingSection } from '#app/features/Collectibles/components/LandingSection';
import FireSvg from '#app/features/Collectibles/assets/fire.svg';
import {
  PackCarouselItem,
  carouselKeyFrom,
  configurePanGesture,
  packWheelItemStyle,
  slotRatio,
  springAnimation,
  useCarouselIndex,
} from '#app/features/Collectibles/components/packs/PackCarousel';
import type { SheetRef } from '#app/features/Collectibles/components/Sheet';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { usePackTypes } from '#app/features/Collectibles/hooks/collectibles-api/usePackTypes';
import { featuredPackTypesRequest } from '#app/features/Collectibles/Collectibles.constants';
import { homePackFrom } from '#app/features/Collectibles/utils/packTypes';
import { usePackType } from '#app/features/Collectibles/hooks/collectibles-api/usePackType';
import { useCollectiblesPackTypeStats } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeStats';
import { useCollectiblesPacks } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPacks';
import { useCollectiblesPackTypeCards } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeCards';
import { usdFromBaseUnits } from '#app/features/Collectibles/providers/pack-partner/utils/format';
import {
  openingsFrom,
  topOpeningRequest,
} from '#app/features/Collectibles/utils/packOpenings';
import type { CataloguePack } from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import type { ApiCard } from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';
import type { HomePack } from '#app/features/Collectibles/types/packs';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '#app/features/Collectibles/navigation';
import { BuySheet } from '#app/features/Collectibles/routes/BuySheet';

interface Props {
  packType: string;
}

function columnClassName(index: number) {
  return index % 2 ? 'pl-2 pr-4' : 'pl-4 pr-2';
}

function PackStats({ pack }: { pack?: CataloguePack }) {
  const { formatCurrency, formatNumber } = useFormatters();
  const { data: topOpenings } = useCollectiblesPacks(
    topOpeningRequest(pack?.packType ?? ''),
    { enabled: Boolean(pack) },
  );

  const topCardValue = openingsFrom(topOpenings)[0]?.card.insuredValue;
  const buybackRate =
    pack &&
    formatNumber(pack.instantBuybackPercent / 100, {
      style: 'percent',
      maximumFractionDigits: 0,
    });
  const buybackLabel = strings('collectibles.pack_detail.buyback_rate');

  const stats = [
    {
      label: buybackLabel,
      info: buybackRate ? (
        <Text color={TextColor.TextAlternative}>
          {strings('collectibles.pack_detail.buyback_rate_info', {
            rate: buybackRate,
          })}
        </Text>
      ) : undefined,
      value: buybackRate,
    },
    {
      label: strings('collectibles.pack_detail.avg_card_value'),
      value:
        pack?.expectedValue == null
          ? undefined
          : formatCurrency(usdFromBaseUnits(pack.expectedValue), 'USD'),
    },
    {
      label: strings('collectibles.pack_detail.top_card'),
      value:
        topCardValue == null
          ? undefined
          : formatCurrency(usdFromBaseUnits(topCardValue), 'USD'),
    },
  ];

  return <StatsRow stats={stats} />;
}

function PacksSinceLastEpic({ packType }: { packType: string }) {
  const { color } = useTailwind();
  const { data: stats } = useCollectiblesPackTypeStats({ packType });

  const count = stats?.pulledSinceLastEpic;

  return (
    <View className="flex-row items-center justify-center gap-1">
      {count != null ? (
        <>
          <FireSvg
            width={12}
            height={12}
            color={color('text-warning-default')}
            name="fire"
          />
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {strings('collectibles.pack_detail.packs_opened_since_epic', {
              count,
            })}
          </Text>
        </>
      ) : null}
    </View>
  );
}

interface HeaderProps {
  onLayout?: (event: LayoutChangeEvent) => void;
  onOpenOdds?: () => void;
}

function PackDetailHeader({ onLayout, onOpenOdds }: HeaderProps) {
  const { goBack } = useNavigation();

  return (
    <HeaderStandardGlass
      onLayout={onLayout}
      includesTopInset
      onBack={goBack}
      backButtonProps={{ accessibilityLabel: strings('navigation.back') }}
      endAccessory={
        <CapsuleGlass className="size-10 justify-center">
          <ButtonIcon
            iconName={IconName.Chart}
            accessibilityLabel={strings(
              'collectibles.pack_detail.odds_by_rarity',
            )}
            onPress={onOpenOdds}
            testID={collectiblesTestIds.packDetailOddsButton}
          />
        </CapsuleGlass>
      }
    />
  );
}

function PackDetailContent({
  packs,
  initialPackType,
  headerInset,
  onHeaderLayout,
}: {
  packs: HomePack[];
  initialPackType: string;
  headerInset: number;
  onHeaderLayout: (event: LayoutChangeEvent) => void;
}) {
  const { style } = useTailwind();
  const { width } = useWindowDimensions();
  const { navigate } =
    useNavigation<NativeStackNavigationProp<CollectiblesStackParamList>>();
  const { formatCurrency } = useFormatters();
  const [hardwareTier] = useState(() => getHardwareTier());
  const networkTier = useNetworkTier();
  const carouselRef = useRef<CarouselRef>(null);
  const buySheetRef = useRef<SheetRef>(null);
  const oddsSheetRef = useRef<SheetRef>(null);

  const [selectedCode, setSelectedCode] = useState(initialPackType);

  const selectedIndex = packs.findIndex(({ code }) => code === selectedCode);
  const pack = packs[selectedIndex];
  const selectIndex = (index: number) => setSelectedCode(packs[index].code);

  const progress = useCarouselIndex(packs.length, selectIndex);

  const { data: packDetails, isError: isPackError } = usePackType(
    pack?.code ?? '',
  );
  const {
    cards,
    isLoading: areCardsLoading,
    isError: areCardsError,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch: refetchCards,
  } = useCollectiblesPackTypeCards(pack?.code ?? '');

  const isSoldOut = packDetails?.availableCount === 0;
  const canOpen = Boolean(packDetails) && !isPackError && !isSoldOut;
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

  function renderCard({ item, index }: { item: ApiCard; index: number }) {
    return (
      <View className={`flex-1 pb-6 ${columnClassName(index)}`}>
        <CardTile
          card={item}
          onPress={() =>
            navigate(collectiblesRoutes.cardDetail, {
              cardId: item.cardId,
            })
          }
        />
      </View>
    );
  }

  function loadMoreCards() {
    if (hasNextPage && !isFetchingNextPage && !areCardsError) {
      fetchNextPage().catch(() => undefined);
    }
  }

  function retryCards() {
    if (cards.length) {
      fetchNextPage().catch(() => undefined);
    } else {
      refetchCards().catch(() => undefined);
    }
  }

  function openBuySheet() {
    buySheetRef.current?.present();
  }

  function openOddsSheet() {
    oddsSheetRef.current?.present();
  }

  function renderCardsFooter() {
    if (areCardsError) {
      return (
        <TabEmptyState
          description={strings(
            cards.length
              ? 'collectibles.pack_detail.cards_more_error'
              : 'collectibles.pack_detail.cards_error',
          )}
          actionButtonText={strings('collectibles.pack_detail.retry')}
          onAction={retryCards}
          className="px-4 py-6"
          testID={collectiblesTestIds.packDetailCardsError}
        />
      );
    }

    if (areCardsLoading || isFetchingNextPage) {
      return (
        <View
          className="flex-row"
          testID={collectiblesTestIds.packDetailCardsSkeleton}
        >
          <View className="w-1/2 pb-6 pl-4 pr-2">
            <CardTileSkeleton />
          </View>
          <View className="w-1/2 pb-6 pl-2 pr-4">
            <CardTileSkeleton />
          </View>
        </View>
      );
    }

    if (!cards.length) {
      return (
        <TabEmptyState
          description={strings('collectibles.pack_detail.cards_empty')}
          className="px-4 py-6"
          testID={collectiblesTestIds.packDetailCardsEmpty}
        />
      );
    }

    return null;
  }

  function unavailableMessage() {
    if (isPackError) {
      return strings('collectibles.pack_detail.load_error');
    }

    if (isSoldOut) {
      return strings('collectibles.buy_sheet.pack_unavailable');
    }

    return undefined;
  }

  if (!pack) {
    return null;
  }

  const unavailable = unavailableMessage();

  const header = (
    <View className="gap-6 pb-2">
      <View className="gap-4">
        <Carousel
          key={carouselKeyFrom(packs)}
          ref={carouselRef}
          data={packs}
          renderItem={renderItem}
          keyExtractor={(pack) => pack.code}
          defaultIndex={selectedIndex}
          loop={packs.length > 1}
          itemSize={slot}
          itemAnimation={animateItem}
          animation={springAnimation}
          onSnapToItem={selectIndex}
          progress={progress}
          onConfigurePanGesture={configurePanGesture}
          style={style('h-[440px] w-full')}
        />

        {packs.length > 1 ? (
          <Pagination
            count={packs.length}
            progress={progress}
            containerStyle={style('self-center gap-1')}
            dotStyle={style('h-1.5 w-1.5 rounded-full bg-icon-muted')}
            activeDotStyle={style('w-5 bg-icon-default')}
          />
        ) : null}

        <View className="items-center gap-3 px-4">
          <Text
            variant={TextVariant.HeadingLg}
            accessibilityRole="header"
            className="text-center"
          >
            {pack.name}
          </Text>

          <PackStats pack={packDetails} />

          <View className="flex-row items-center justify-center gap-1">
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
            >
              {strings('collectibles.pack_detail.info_provided_by')}
            </Text>
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
            >
              {strings('collectibles.carousel.provider')}
            </Text>
          </View>
        </View>
      </View>

      <JustOpenedSection packType={pack.code} />

      <PullIntervalsSection packType={pack.code} />

      <LandingSection
        name="in-this-pack"
        title={strings('collectibles.pack_detail.in_this_pack')}
      />
    </View>
  );

  return (
    <View className="flex-1">
      <PackDetailHeader onLayout={onHeaderLayout} onOpenOdds={openOddsSheet} />

      <FlashList
        data={cards}
        numColumns={2}
        renderItem={renderCard}
        keyExtractor={(card) => card.cardId}
        ListHeaderComponent={header}
        ListFooterComponent={renderCardsFooter()}
        onEndReached={loadMoreCards}
        onEndReachedThreshold={0.5}
        maintainVisibleContentPosition={{ disabled: true }}
        contentContainerStyle={{ ...style('pb-6'), paddingTop: headerInset }}
        testID={collectiblesTestIds.packDetailList}
      />

      <View className="gap-2 border-t border-muted px-4 pt-3">
        {unavailable ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
            testID={collectiblesTestIds.packDetailUnavailable}
          >
            {unavailable}
          </Text>
        ) : null}
        <Button
          isFullWidth
          isDisabled={!canOpen}
          onPress={openBuySheet}
          testID={collectiblesTestIds.packDetailOpenButton}
        >
          {strings('collectibles.packs.open_price', {
            price: formatCurrency(pack.priceUsd, 'USD', {
              maximumFractionDigits: 0,
            }),
          })}
        </Button>
        <PacksSinceLastEpic packType={pack.code} />
      </View>

      <BuySheet ref={buySheetRef} packType={pack.code} />
      <PackOddsSheet ref={oddsSheetRef} pack={packDetails} />
    </View>
  );
}

export function PackDetailView({ packType }: Props) {
  const { style } = useTailwind();
  const { top: safeAreaTop } = useSafeAreaInsets();
  const { inset: headerInset, onLayout: onHeaderLayout } = useHeaderGlassInset(
    true,
    safeAreaTop,
  );

  const {
    data: catalogue,
    isLoading,
    isError,
  } = usePackTypes(featuredPackTypesRequest);

  const requestedPack = catalogue?.items.find(
    ({ pack }) => pack.packType === packType,
  );
  const categoryId = requestedPack?.pack.categoryId;
  const packs = catalogue?.items
    .filter(({ pack }) => !categoryId || pack.categoryId === categoryId)
    .map(homePackFrom)
    .sort((a, b) => a.priceUsd - b.priceUsd);

  function renderFallback() {
    if (isLoading) {
      return <PackDetailSkeleton />;
    }

    if (isError) {
      return (
        <TabEmptyState
          className="mt-16 px-4"
          description={strings('collectibles.pack_detail.load_error')}
          testID={collectiblesTestIds.packDetailError}
        />
      );
    }

    return (
      <TabEmptyState
        className="mt-16 px-4"
        description={strings('collectibles.home.empty')}
        testID={collectiblesTestIds.packDetailEmpty}
      />
    );
  }

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={style('flex-1 bg-background-default')}
      testID={collectiblesTestIds.packDetail}
    >
      {packs?.length && requestedPack ? (
        <PackDetailContent
          packs={packs}
          initialPackType={packType}
          headerInset={headerInset}
          onHeaderLayout={onHeaderLayout}
        />
      ) : (
        <>
          <PackDetailHeader onLayout={onHeaderLayout} />
          {catalogue && !isLoading && !isError ? null : (
            <View className="flex-1" style={{ paddingTop: headerInset }}>
              {renderFallback()}
            </View>
          )}
        </>
      )}
    </SafeAreaView>
  );
}
