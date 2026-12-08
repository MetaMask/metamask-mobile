import React, { useEffect, useReducer, useRef } from 'react';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import {
  Button,
  ButtonSize,
  ButtonVariant,
  SectionHeader,
  Text,
  TextButton,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import { useBoolean } from '../../../hooks/useBoolean';
import { useFormatters } from '../../../hooks/useFormatters';
import { View } from '../../primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { BuySheetParams } from '../routeNames';
import type {
  CollectiblesInventoryCard,
  CollectiblesRarity,
} from '../types/collectibles';
import { useCollectiblesPackTypes } from '../hooks/collectibles-api/useCollectiblesPackTypes';
import { useCollectiblesPackTypeCards } from '../hooks/collectibles-api/useCollectiblesPackTypeCards';
import { CardListItem, CardListItemSkeleton } from '../components/CardListItem';
import { JustOpenedSection } from '../components/JustOpenedSection';
import { PackDetailHeader } from '../components/PackDetailHeader';
import { PackDetailSkeleton } from '../components/PackDetailSkeleton';
import { RarityRow } from '../components/RarityRow';
import { SectionMessage } from '../components/SectionMessage';

const seeMoreDelayMs = 4000;
const skeletonKeys = ['s1', 's2'];
const rarities: CollectiblesRarity[] = ['epic', 'rare', 'uncommon', 'common'];

const keyExtractor = (card: CollectiblesInventoryCard) => card.cardId;
const renderItem = ({ item }: { item: CollectiblesInventoryCard }) => (
  <View className="flex-1 px-2 pb-6">
    <CardListItem card={item} />
  </View>
);

interface Props {
  packType: string;
  onOpenPack: (params: BuySheetParams) => void;
}

export function PackDetailView({ packType, onOpenPack }: Props) {
  const tw = useTailwind();

  const listRef = useRef<FlashListRef<CollectiblesInventoryCard>>(null);
  const scrollOffset = useRef(0);
  const sectionOffsets = useRef<Record<string, number>>({});

  const { formatCurrency, formatNumber } = useFormatters();

  const {
    data: catalogue,
    isPending: isPackPending,
    refetch: refetchPack,
  } = useCollectiblesPackTypes();

  const cardsQuery = useCollectiblesPackTypeCards(packType);

  const { value: isSeeMoreVisible, setValue: setSeeMoreVisible } = useBoolean();

  const { value: isScrolling, setValue: setScrolling } = useBoolean();

  const [idleKey, restartIdle] = useReducer((key: number) => key + 1, 0);

  useEffect(() => {
    const timer = isScrolling
      ? undefined
      : setTimeout(() => setSeeMoreVisible(true), seeMoreDelayMs);
    return () => clearTimeout(timer);
  }, [idleKey, isScrolling, setSeeMoreVisible]);

  const pack = catalogue?.items.find((item) => item.packType === packType);
  const isAvailable = pack?.availableCount !== 0;
  const priceUsd = pack && isAvailable ? Number(pack.price) / 1e6 : undefined;
  const noValue = strings('collectibles.pack_detail.no_value');
  const formatUsd = (baseUnits: string) =>
    formatCurrency(Number(baseUnits) / 1e6, 'USD');

  const trackSection = (name: string) => (event: LayoutChangeEvent) => {
    sectionOffsets.current[name] = event.nativeEvent.layout.y;
  };

  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollOffset.current = event.nativeEvent.contentOffset.y;
  }

  function handleScrollStart() {
    setSeeMoreVisible(false);
    setScrolling(true);
  }

  function handleScrollEnd() {
    setScrolling(false);
    restartIdle();
  }

  function scrollToNextSection() {
    const nextOffset = Object.values(sectionOffsets.current)
      .sort((a, b) => a - b)
      .find((offset) => offset > scrollOffset.current + 1);

    setSeeMoreVisible(false);
    restartIdle();

    if (nextOffset !== undefined) {
      listRef.current?.scrollToOffset({ offset: nextOffset, animated: true });
    }
  }

  function openPack() {
    if (pack && priceUsd !== undefined) {
      onOpenPack({ packCode: pack.packType, name: pack.name, priceUsd });
    }
  }

  function loadMoreCards() {
    if (
      cardsQuery.hasNextPage &&
      !cardsQuery.isFetching &&
      !cardsQuery.isError
    ) {
      void cardsQuery.fetchNextPage();
    }
  }

  function retryCards() {
    if (cardsQuery.isFetchNextPageError) {
      void cardsQuery.fetchNextPage();
    } else {
      void cardsQuery.refetch();
    }
  }

  function retryPack() {
    void refetchPack();
  }

  const header = pack ? (
    <View className="gap-6 pb-2">
      <PackDetailHeader pack={pack} />
      <View onLayout={trackSection('justOpened')}>
        <JustOpenedSection packType={packType} />
      </View>
      <View onLayout={trackSection('sinceEpic')}>
        <RarityRow
          label={strings('collectibles.pack_detail.since_last_epic')}
          value={
            pack.pulledSinceLastEpic === null
              ? noValue
              : formatNumber(pack.pulledSinceLastEpic)
          }
        />
      </View>
      <View onLayout={trackSection('odds')}>
        <SectionHeader
          title={strings('collectibles.pack_detail.odds_by_rarity')}
          className="px-2"
        />
        {rarities.map((rarity) => (
          <RarityRow
            key={rarity}
            rarity={rarity}
            label={strings('collectibles.pack_detail.rarity_odds', {
              rarity: strings(`collectibles.rarity.${rarity}`),
              odds: formatNumber(pack.odds[rarity], {
                style: 'percent',
                maximumFractionDigits: 2,
              }),
            })}
            value={
              pack.tierRanges
                ? strings('collectibles.pack_detail.value_range', {
                    min: formatUsd(pack.tierRanges[rarity].start),
                    max: formatUsd(pack.tierRanges[rarity].end),
                  })
                : noValue
            }
          />
        ))}
      </View>
      <View onLayout={trackSection('inThisPack')}>
        <SectionHeader
          title={strings('collectibles.pack_detail.in_this_pack')}
          className="px-2"
        />
      </View>
    </View>
  ) : null;

  const footer =
    cardsQuery.isPending || cardsQuery.isFetchingNextPage ? (
      <View className="flex-row">
        {skeletonKeys.map((key) => (
          <CardListItemSkeleton key={key} className="flex-1 px-2 pb-6" />
        ))}
      </View>
    ) : cardsQuery.isError || !cardsQuery.cards.length ? (
      <SectionMessage
        message={strings(
          cardsQuery.isError
            ? 'collectibles.pack_detail.cards_error'
            : 'collectibles.pack_detail.no_cards',
        )}
        onRetry={cardsQuery.isError ? retryCards : undefined}
      />
    ) : null;

  return (
    <View className="flex-1" testID={collectiblesTestIds.packDetailView}>
      {pack ? (
        <FlashList
          ref={listRef}
          data={cardsQuery.cards}
          numColumns={2}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          onEndReached={loadMoreCards}
          onScroll={handleScroll}
          onScrollBeginDrag={handleScrollStart}
          onScrollEndDrag={handleScrollEnd}
          onMomentumScrollBegin={handleScrollStart}
          onMomentumScrollEnd={handleScrollEnd}
          scrollEventThrottle={16}
          contentContainerStyle={tw.style('px-2 pb-6')}
          testID={collectiblesTestIds.packDetailList}
        />
      ) : isPackPending ? (
        <PackDetailSkeleton />
      ) : (
        <SectionMessage
          message={strings('collectibles.pack_detail.error')}
          className="flex-1 justify-center"
          onRetry={retryPack}
        />
      )}
      <SafeAreaView edges={['bottom']}>
        <View className="gap-2 border-t border-muted px-4 pt-4">
          {pack && !isAvailable ? (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              className="text-center"
              testID={collectiblesTestIds.packDetailUnavailable}
            >
              {strings('collectibles.pack_detail.unavailable')}
            </Text>
          ) : null}
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            isDisabled={priceUsd === undefined}
            onPress={openPack}
            testID={collectiblesTestIds.packDetailOpen}
          >
            {priceUsd === undefined
              ? strings('collectibles.pack_detail.open')
              : strings('collectibles.packs.open_price', {
                  price: formatCurrency(priceUsd, 'USD'),
                })}
          </Button>
          <View className="h-6 items-center justify-center">
            {pack && isSeeMoreVisible ? (
              <TextButton
                variant={TextVariant.BodySm}
                onPress={scrollToNextSection}
                testID={collectiblesTestIds.packDetailSeeMore}
              >
                {strings('collectibles.pack_detail.see_more')}
              </TextButton>
            ) : null}
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
