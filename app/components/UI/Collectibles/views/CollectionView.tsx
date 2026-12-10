import React, { useState } from 'react';
import { FlashList } from '@shopify/flash-list';
import {
  ButtonIcon,
  FontWeight,
  IconName,
  TabEmptyState,
  Text,
  TextColor,
  TextFieldSearch,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { minuteMs } from '../Collectibles.constants';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { CollectiblesTab } from '../routeNames';
import type { CollectiblesCard } from '../types/collectibles';
import { useCollectionCards } from '../hooks/useCollectionCards';
import { useAnnounce } from '../hooks/useAnnounce';
import { useNow } from '../hooks/useNow';
import {
  getBuybackLabel,
  getCollectionValue,
  searchCardsByName,
  sortNewestFirst,
} from '../utils/collection';
import { PackCategoryFilter } from '../components/PackCategoryFilter';
import { CardTile } from '../components/CardTile';
import { CollectionSkeleton } from '../components/CollectionSkeleton';
import { View } from '../../primitives/View';

interface Props {
  jumpTo?: (tab: CollectiblesTab) => void;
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

export function CollectionView({ jumpTo }: Props) {
  const tw = useTailwind();

  const { formatCurrency, formatNumber } = useFormatters();

  const {
    data: cards,
    categories = [],
    isPending,
    isError,
  } = useCollectionCards();

  const now = useNow(minuteMs);

  const [query, setQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>();
  const heldCategories = categories.filter((category) =>
    (cards ?? []).some((card) => card.categoryId === category.id),
  );
  const activeCategoryId = heldCategories.some(
    (category) => category.id === selectedCategoryId,
  )
    ? selectedCategoryId
    : undefined;
  const cardsInCategory = activeCategoryId
    ? (cards ?? []).filter((card) => card.categoryId === activeCategoryId)
    : (cards ?? []);

  const visibleCards = searchCardsByName(
    sortNewestFirst(cardsInCategory),
    query,
  );
  const value = cards
    ? formatCurrency(getCollectionValue(cards), 'USD')
    : strings('collectibles.collection.no_value');
  const emptyMessage = getEmptyMessage(cards, isError);
  const filterButton = (
    <ButtonIcon
      iconName={IconName.Customize}
      accessibilityLabel={`${strings('collectibles.collection.filter')}, ${strings('collectibles.collection.sort')}`}
      testID={collectiblesTestIds.collectionFilterButton}
    />
  );

  useAnnounce(!isPending && !visibleCards.length, emptyMessage);

  const renderItem = ({ item }: { item: CollectiblesCard }) => (
    <View className="flex-1 px-2 pb-6">
      <CardTile card={item} buybackLabel={getBuybackLabel(item, now)} />
    </View>
  );

  function renderCards() {
    if (visibleCards.length) {
      return (
        <FlashList
          data={visibleCards}
          numColumns={2}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          extraData={now}
          contentContainerStyle={tw.style('px-2 pb-6 pt-2')}
          testID={collectiblesTestIds.collectionGrid}
        />
      );
    }

    if (cards?.length) {
      return (
        <TabEmptyState
          description={emptyMessage}
          className="px-6 py-10"
          testID={collectiblesTestIds.collectionNoResults}
        />
      );
    }

    if (isError) {
      return (
        <TabEmptyState
          description={emptyMessage}
          className="px-6 py-10"
          testID={collectiblesTestIds.collectionError}
        />
      );
    }

    return (
      <TabEmptyState
        description={emptyMessage}
        actionButtonText={strings('collectibles.collection.browse_packs')}
        onAction={() => jumpTo?.('packs')}
        className="px-6 py-10"
        testID={collectiblesTestIds.collectionEmpty}
      />
    );
  }

  if (isPending) {
    return <CollectionSkeleton />;
  }

  return (
    <View className="flex-1 pt-4" testID={collectiblesTestIds.collectionView}>
      <View className="gap-1 px-4">
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {strings('collectibles.collection.value_label')}
        </Text>
        <Text
          variant={TextVariant.DisplayMd}
          fontWeight={FontWeight.Bold}
          testID={collectiblesTestIds.collectionValue}
        >
          {value}
        </Text>
      </View>

      <View className="flex-row items-center gap-2 px-4 pt-4">
        <View className="min-w-0 flex-1">
          <TextFieldSearch
            value={query}
            onChangeText={setQuery}
            placeholder={strings('collectibles.collection.search')}
            inputAccessibilityLabel={strings('collectibles.collection.search')}
            onPressClearButton={() => setQuery('')}
            inputProps={{ testID: collectiblesTestIds.collectionSearch }}
          />
        </View>
        {heldCategories.length === 0 ? filterButton : null}
      </View>

      {heldCategories.length > 0 ? (
        <View className="flex-row items-center gap-2 px-4 pt-2">
          <View className="min-w-0 flex-1">
            <PackCategoryFilter
              categories={heldCategories}
              selectedId={activeCategoryId}
              onSelect={setSelectedCategoryId}
            />
          </View>
          {filterButton}
        </View>
      ) : null}

      <View className="px-4 pt-2">
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.TextAlternative}
          testID={collectiblesTestIds.collectionFilterSortLine}
        >
          {strings('collectibles.packs.filter_sort', {
            filter: strings('collectibles.collection.item_count', {
              count: visibleCards.length,
              formattedCount: formatNumber(visibleCards.length),
            }),
            sort: strings('collectibles.collection.newest'),
          })}
        </Text>
      </View>

      {renderCards()}
    </View>
  );
}
