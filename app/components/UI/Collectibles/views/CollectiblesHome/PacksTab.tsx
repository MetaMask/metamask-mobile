import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Box,
  FilterButton,
  FilterButtonGroup,
  FilterButtonSize,
  FontWeight,
  ButtonIcon,
  IconName,
  IconColor,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { CollectiblesPacksTestIds } from '../../Collectibles.testIds';
import { showErrorToast } from '../../utils/toasts';
import { getErrorMessageFromUnknown } from '../../utils/errorMessages';
import ErrorPanel from '../../components/ErrorPanel';
import PackCard from '../../components/PackCard';
import PackCardSkeleton from '../../components/PackCard/PackCardSkeleton';
import { CategoryIcon } from '../../components/CategoryTabs';
import { useAvailableCollectiblesPackTypes } from '../../hooks/presentation/useAvailableCollectiblesPackTypes';
import type {
  CataloguePack,
  PackCatalogueRequest,
} from '../../services/clients/CollectiblesApi.types';
import type { CollectiblesPack } from '../../types/collectibles';
import {
  filterPacks,
  type PackSort,
  type PackPriceRange,
} from './discoveryFilters';
import { useCollectiblesPresentation } from '../../hooks/presentation/useCollectiblesPresentation';
import DiscoveryOptionsSheet from '../../components/CollectiblesDiscovery/DiscoveryOptionsSheet';
import CollectiblesSearchEntry from '../../components/CollectiblesSearchEntry/CollectiblesSearchEntry';

/** The catalogue loads into the same two-column tile geometry as its content. */
const PacksSkeleton = ({ withPurchase }: { withPurchase: boolean }) => (
  <Box paddingHorizontal={4} testID={CollectiblesPacksTestIds.SKELETON}>
    {[0, 1].map((row) => (
      <Box key={row} twClassName="flex-row">
        {[0, 1].map((column) => (
          <Box key={column} twClassName="w-1/2 px-1.5 pb-3">
            <PackCardSkeleton withPurchase={withPurchase} />
          </Box>
        ))}
      </Box>
    ))}
  </Box>
);

const sortRequests = {
  priceAsc: { sort: 'price', order: 'asc' },
  priceDesc: { sort: 'price', order: 'desc' },
  featured: { sort: 'featured' },
  volume: { sort: 'volume' },
  openedCount: { sort: 'openedCount' },
  epicRatio: { sort: 'epicRatio' },
} satisfies Record<PackSort, PackCatalogueRequest>;

const packKey = (pack: CataloguePack) => pack.external_id;

export interface PacksTabProps {
  bottomInset?: number;
  onOpenPack: (pack: CollectiblesPack) => void;
  onBuyPack?: (pack: CollectiblesPack) => void;
  onSearch?: (category?: string) => void;
  initialCollection?: string;
}

/** Virtualized catalogue with provider-backed search, category and price filters. */
const PacksTab = ({
  bottomInset = 0,
  onOpenPack,
  onBuyPack,
  onSearch,
  initialCollection = '',
}: PacksTabProps) => {
  const tw = useTailwind();
  const presentation = useCollectiblesPresentation();
  const { bottom } = useSafeAreaInsets();
  const listRef = useRef<FlashListRef<CataloguePack>>(null);
  const [collection, setSelectedCollection] = useState(initialCollection);
  const [query, setQuery] = useState('');
  const text = useDebouncedValue(query);
  const [sort, setSort] = useState<PackSort>('priceAsc');
  const [range, setRange] = useState<PackPriceRange>('all');
  const [sheet, setSheet] = useState<'sort' | 'price'>();
  const { packs, categories, isLoading, error, refetch } =
    useAvailableCollectiblesPackTypes({
      category: collection,
      text,
      ...sortRequests[sort],
      window: '7d',
    });
  const visiblePacks = useMemo(
    () => filterPacks(packs, { query, range }),
    [packs, query, range],
  );

  const handleRefresh = useCallback(async () => {
    const failure = await refetch();
    if (failure) {
      showErrorToast(
        strings('collectibles.packs.refresh_error'),
        getErrorMessageFromUnknown(failure),
      );
    }
  }, [refetch]);

  const handleCollectionChange = useCallback((value: string) => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    setSelectedCollection(value);
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: CataloguePack }) => (
      <Box paddingBottom={3} twClassName="w-full px-1.5">
        <PackCard
          variant="compact"
          pack={item}
          onOpen={onOpenPack}
          onBuy={onBuyPack}
          openedLast7d={item.openedCount}
        />
        {sort === 'epicRatio' &&
          item.epicDelta !== null &&
          item.epicRatio !== null && (
            <Text
              variant={TextVariant.BodyXs}
              color={
                item.epicRatio >= 1.5
                  ? TextColor.ErrorDefault
                  : item.epicRatio >= 1.1
                    ? TextColor.WarningDefault
                    : TextColor.TextAlternative
              }
            >
              {strings('collectibles_discovery.epic_interval_delta', {
                delta: item.epicDelta.toLocaleString(undefined, {
                  signDisplay: 'exceptZero',
                  maximumFractionDigits: 1,
                }),
              })}
            </Text>
          )}
      </Box>
    ),
    [onOpenPack, onBuyPack, sort],
  );

  if (!presentation.online) return null;

  if (isLoading) {
    return <PacksSkeleton withPurchase={Boolean(onBuyPack)} />;
  }

  if (error && packs.length === 0) {
    return (
      <ErrorPanel
        title={strings('collectibles.packs.error')}
        onRetry={() => void refetch()}
        testID={CollectiblesPacksTestIds.ERROR}
      />
    );
  }

  if (categories.length === 0 && packs.length === 0) {
    return (
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.TextAlternative}
        twClassName="px-8 py-8 text-center"
        testID={CollectiblesPacksTestIds.EMPTY}
      >
        {strings('collectibles.packs.empty')}
      </Text>
    );
  }

  return (
    <>
      <Box
        paddingHorizontal={4}
        paddingBottom={3}
        twClassName="flex-row items-center gap-2"
      >
        <CollectiblesSearchEntry
          label={strings('collectibles_discovery.search_packs')}
          value={query}
          onChange={setQuery}
          onSearch={onSearch && (() => onSearch(collection || undefined))}
          testID={'collectibles-packs-search-entry'}
          inputTestID={'collectibles-packs-search'}
        />
        <ButtonIcon
          iconName={IconName.Filter}
          iconProps={{
            color:
              range === 'all'
                ? IconColor.IconDefault
                : IconColor.PrimaryDefault,
          }}
          twClassName="bg-muted rounded-xl"
          accessibilityLabel={strings('collectibles_discovery.price_range')}
          onPress={() => setSheet('price')}
          testID="collectibles-price-filter"
        />
        <ButtonIcon
          iconName={IconName.SwapVertical}
          iconProps={{
            color:
              sort === 'priceAsc'
                ? IconColor.IconDefault
                : IconColor.PrimaryDefault,
          }}
          twClassName="bg-muted rounded-xl"
          accessibilityLabel={strings('collectibles_discovery.sort_packs')}
          onPress={() => setSheet('sort')}
          testID="collectibles-pack-sort"
        />
      </Box>
      <Box paddingBottom={3}>
        <FilterButtonGroup
          value={collection}
          onChange={handleCollectionChange}
          twClassName="px-4 gap-2"
          testID={CollectiblesPacksTestIds.FILTERS}
        >
          {[
            { id: '', name: strings('collectibles.packs.all_collections') },
            ...categories,
          ].map(({ id, name }) => (
            <FilterButton
              key={id}
              value={id}
              size={FilterButtonSize.Sm}
              twClassName={collection === id ? 'px-3' : 'bg-section px-3'}
              textProps={{
                variant: TextVariant.BodySm,
                fontWeight: FontWeight.Bold,
              }}
              startAccessory={
                <CategoryIcon category={name} selected={collection === id} />
              }
              accessibilityRole="tab"
              accessibilityState={{ selected: collection === id }}
              testID={CollectiblesPacksTestIds.COLLECTION_FILTER(id)}
            >
              {name}
            </FilterButton>
          ))}
        </FilterButtonGroup>
      </Box>
      <Box twClassName="flex-1" testID={CollectiblesPacksTestIds.LIST}>
        <FlashList<CataloguePack>
          ref={listRef}
          numColumns={2}
          ListEmptyComponent={
            <Text
              twClassName="p-8 text-center"
              color={TextColor.TextAlternative}
            >
              {strings('collectibles_discovery.no_results')}
            </Text>
          }
          data={visiblePacks}
          keyExtractor={packKey}
          renderItem={renderItem}
          drawDistance={presentation.drawDistance}
          maintainVisibleContentPosition={{ disabled: true }}
          // Keep the viewport edge-to-edge; only the last item needs clearance.
          contentContainerStyle={tw.style('px-2.5', {
            paddingBottom: Math.max(bottom, 16, bottomInset),
          })}
          refreshing={isLoading}
          onRefresh={() => void handleRefresh()}
        />
      </Box>
      {sheet === 'sort' && (
        <DiscoveryOptionsSheet
          title={strings('collectibles_discovery.sort_packs')}
          value={sort}
          options={(
            [
              'priceAsc',
              'priceDesc',
              'featured',
              'volume',
              'openedCount',
              'epicRatio',
            ] as const
          ).map((value) => ({
            value,
            label: strings(`collectibles_discovery.sort_${value}`),
          }))}
          onSelect={setSort}
          onClose={() => setSheet(undefined)}
        />
      )}
      {sheet === 'price' && (
        <DiscoveryOptionsSheet
          title={strings('collectibles_discovery.price_range')}
          value={range}
          options={(['all', 'under100', '100to500', 'over500'] as const).map(
            (value) => ({
              value,
              label: strings(`collectibles_discovery.price_${value}`),
            }),
          )}
          onSelect={setRange}
          onClose={() => setSheet(undefined)}
        />
      )}
    </>
  );
};

export default PacksTab;
