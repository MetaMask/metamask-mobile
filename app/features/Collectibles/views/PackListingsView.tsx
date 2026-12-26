import React, { useMemo, useRef, useState } from 'react';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import {
  Icon,
  IconColor,
  IconName,
  IconSize,
  TabEmptyState,
  Text,
  TextColor,
  TextFieldSearch,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { FlashList } from '#app/components/UI/primitives/FlashList';
import { View } from '#app/components/UI/primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import {
  collectiblesRoutes,
  type CollectiblesParamList,
} from '#app/features/Collectibles/navigation';
import type { ListedPack } from '../types/packs';
import { usePacksCatalog } from '../hooks/usePacksCatalog';
import { useAnnounce } from '#app/hooks/useAnnounce';
import { PackCategoryFilter } from '../components/filters/PackCategoryFilter';
import { FilterAndSortControl } from '../components/filters/FilterAndSortControl';
import { PackListingTile } from '#app/features/Collectibles/components/packs/PackListingTile';
import { PackListingsSkeleton } from '../components/packs/PackListingsSkeleton';
import { BuySheet } from '../routes/BuySheet';
import type { SheetRef } from '../components/Sheet';
import {
  defaultPackFilters,
  getVisiblePacks,
  packSorts,
} from '../utils/packsCatalog';
import { priceLimits } from '../utils/price';

const keyExtractor = (pack: ListedPack) => pack.code;

interface Props {
  isActive?: boolean;
  headerInset?: number;
}

export function PackListingsView({ isActive = true, headerInset = 0 }: Props) {
  const { packs, categories, isLoading, isError } = usePacksCatalog();
  const { navigate } = useNavigation<NavigationProp<CollectiblesParamList>>();
  const buySheetRef = useRef<SheetRef>(null);
  const [buyPackType, setBuyPackType] = useState<string>();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>();
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState(defaultPackFilters);

  const activeCategoryId = categories.some(
    (category) => category.id === selectedCategoryId,
  )
    ? selectedCategoryId
    : undefined;

  const visiblePacks = useMemo(
    () => getVisiblePacks(packs, filters, searchQuery, activeCategoryId),
    [packs, filters, searchQuery, activeCategoryId],
  );

  const sortLabel = strings(`collectibles.packs.${filters.sort}`);
  const packCount = strings('collectibles.packs.pack_count', {
    count: visiblePacks.length,
  });
  const summary =
    filters.priceRange === 'all'
      ? strings('collectibles.packs.filter_sort', {
          filter: packCount,
          sort: sortLabel,
        })
      : strings('collectibles.packs.filter_sort_with_price', {
          countLabel: packCount,
          sort: sortLabel,
          priceRange: strings(
            filters.priceRange === 'between'
              ? 'collectibles.filter_and_sort.price_range.between'
              : `collectibles.packs.price_summary.${filters.priceRange}`,
            priceLimits,
          ),
        });

  let statusMessage = strings('collectibles.packs.empty');
  if (isError) {
    statusMessage = strings('collectibles.packs.error');
  } else if (packs.length > 0) {
    statusMessage = strings('collectibles.packs.no_results');
  }

  useAnnounce(isActive && !isLoading && !visiblePacks.length, statusMessage);

  function openBuySheet(pack: ListedPack) {
    setBuyPackType(pack.code);
    buySheetRef.current?.present();
  }

  function openPackDetail(pack: ListedPack) {
    navigate(collectiblesRoutes.packDetail, { packType: pack.code });
  }

  function renderItem({ item, index }: { item: ListedPack; index: number }) {
    return (
      <View
        className={
          index % 2 === 0 ? 'flex-1 pb-6 pl-4 pr-2' : 'flex-1 pb-6 pl-2 pr-4'
        }
      >
        <PackListingTile
          pack={item}
          onPress={openPackDetail}
          onBuyPress={openBuySheet}
        />
      </View>
    );
  }

  if (isLoading) {
    return (
      <View className="flex-1" style={{ paddingTop: headerInset }}>
        <PackListingsSkeleton />
      </View>
    );
  }

  const header = (
    <View className="gap-4 p-4">
      <TextFieldSearch
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={strings('collectibles.packs.search_placeholder')}
        inputAccessibilityLabel={strings(
          'collectibles.packs.search_placeholder',
        )}
        onPressClearButton={() => setSearchQuery('')}
      />

      <View className="flex-row items-center gap-2">
        <PackCategoryFilter
          categories={categories}
          selectedId={activeCategoryId}
          onSelect={setSelectedCategoryId}
        />
        <FilterAndSortControl
          filters={filters}
          defaultSort={defaultPackFilters.sort}
          sortOptions={packSorts}
          getSortLabel={(sort) => strings(`collectibles.packs.${sort}`)}
          onChange={setFilters}
        />
      </View>

      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {summary}
      </Text>
    </View>
  );

  return (
    <View className="flex-1">
      <FlashList
        data={visiblePacks}
        numColumns={2}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        keyboardShouldPersistTaps="handled"
        maintainVisibleContentPosition={{ disabled: true }}
        contentContainerStyle={{ paddingTop: headerInset }}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <TabEmptyState
            icon={
              <Icon
                name={IconName.Info}
                color={IconColor.IconAlternative}
                size={IconSize.Xl}
              />
            }
            description={statusMessage}
            className="max-w-full px-6 py-10"
            testID={collectiblesTestIds.packsEmpty}
          />
        }
        testID={collectiblesTestIds.packsGrid}
      />

      <BuySheet ref={buySheetRef} packType={buyPackType} />
    </View>
  );
}
