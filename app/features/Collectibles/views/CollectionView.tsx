import React, { useMemo, useState } from 'react';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { FlashList } from '#app/components/UI/primitives/FlashList';
import {
  FontFamily,
  TabEmptyState,
  Text,
  TextColor,
  TextFieldSearch,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { minuteMs } from '../Collectibles.constants';
import { collectiblesTestIds } from '../Collectibles.testIds';
import {
  collectiblesRoutes,
  type CollectiblesParamList,
  type CollectiblesTab,
} from '#app/features/Collectibles/navigation';
import type { CollectiblesCard } from '../types/collectibles';
import { useCollectionCards } from '../hooks/useCollectionCards';
import { useAnnounce } from '#app/hooks/useAnnounce';
import { useCurrentTime } from '#app/hooks/useCurrentTime';
import {
  collectionSorts,
  defaultCollectionFilters,
  getBuybackLabel,
  getCollectionValue,
  getVisibleCollectionCards,
} from '../utils/collection';
import { FilterAndSortControl } from '../components/filters/FilterAndSortControl';
import { PackCategoryFilter } from '../components/filters/PackCategoryFilter';
import { CardTile } from '#app/features/Collectibles/components/cards/CardTile';
import { CollectionSkeleton } from '../components/CollectionSkeleton';
import { View } from '#app/components/UI/primitives/View';

interface Props {
  jumpTo?: (tab: CollectiblesTab) => void;
  headerInset?: number;
}

const keyExtractor = (card: CollectiblesCard) => card.cardId;

function getEmptyMessage(
  cards: CollectiblesCard[] | undefined,
  isError: boolean,
) {
  if (cards?.length) {
    return strings('collectibles.collection.no_results');
  }

  if (isError) {
    return strings('collectibles.collection.error');
  }

  return strings('collectibles.collection.empty');
}

export function CollectionView({ jumpTo, headerInset = 0 }: Props) {
  const { formatCurrency, formatNumber } = useFormatters();

  const navigation = useNavigation<NavigationProp<CollectiblesParamList>>();

  const {
    data: cards,
    categories = [],
    isPending,
    isError,
  } = useCollectionCards();

  const now = useCurrentTime(minuteMs);

  const [query, setQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>();
  const [filters, setFilters] = useState(defaultCollectionFilters);
  const activeCategoryId = categories.some(
    (category) => category.id === selectedCategoryId,
  )
    ? selectedCategoryId
    : undefined;
  const visibleCards = useMemo(
    () =>
      getVisibleCollectionCards(cards ?? [], filters, query, activeCategoryId),
    [cards, filters, query, activeCategoryId],
  );
  const value = cards
    ? formatCurrency(getCollectionValue(cards), 'USD')
    : strings('collectibles.collection.no_value');
  const emptyMessage = getEmptyMessage(cards, isError);
  useAnnounce(!isPending && !visibleCards.length, emptyMessage);

  function openCard(card: CollectiblesCard) {
    navigation.navigate(collectiblesRoutes.cardDetail, {
      cardId: card.cardId,
    });
  }

  const renderItem = ({ item }: { item: CollectiblesCard }) => (
    <View className="flex-1 px-2 pb-6">
      <CardTile
        card={item}
        buybackLabel={getBuybackLabel(item, now)}
        onPress={() => openCard(item)}
      />
    </View>
  );

  function renderEmpty() {
    if (cards?.length) {
      return (
        <TabEmptyState description={emptyMessage} className="px-6 py-10" />
      );
    }

    if (isError) {
      return (
        <TabEmptyState description={emptyMessage} className="px-6 py-10" />
      );
    }

    return (
      <TabEmptyState
        description={emptyMessage}
        actionButtonText={strings('collectibles.collection.browse_packs')}
        onAction={() => jumpTo?.('packs')}
        className="px-6 py-10"
      />
    );
  }

  if (isPending) {
    return (
      <View className="flex-1" style={{ paddingTop: headerInset }}>
        <CollectionSkeleton />
      </View>
    );
  }

  const header = (
    <View className="gap-4 p-4">
      <Text variant={TextVariant.DisplayXl} fontFamily={FontFamily.Hero}>
        {value}
      </Text>

      <TextFieldSearch
        value={query}
        onChangeText={setQuery}
        placeholder={strings('collectibles.collection.search')}
        inputAccessibilityLabel={strings('collectibles.collection.search')}
        onPressClearButton={() => setQuery('')}
      />

      <View className="flex-row items-center gap-2">
        <PackCategoryFilter
          categories={categories}
          selectedId={activeCategoryId}
          onSelect={setSelectedCategoryId}
        />
        <FilterAndSortControl
          filters={filters}
          defaultSort={defaultCollectionFilters.sort}
          sortOptions={collectionSorts}
          wrapSortOptions
          getSortLabel={(sort) => strings(`collectibles.collection.${sort}`)}
          onChange={setFilters}
        />
      </View>

      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {strings('collectibles.packs.filter_sort', {
          filter: strings('collectibles.collection.item_count', {
            count: visibleCards.length,
            formattedCount: formatNumber(visibleCards.length),
          }),
          sort: strings(`collectibles.collection.${filters.sort}`),
        })}
      </Text>
    </View>
  );

  return (
    <FlashList
      data={visibleCards}
      numColumns={2}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      extraData={now}
      keyboardShouldPersistTaps="handled"
      maintainVisibleContentPosition={{ disabled: true }}
      contentContainerStyle={{ paddingTop: headerInset }}
      ListHeaderComponent={header}
      ListEmptyComponent={renderEmpty()}
      testID={collectiblesTestIds.collectionView}
    />
  );
}
