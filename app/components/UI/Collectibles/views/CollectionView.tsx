import React, { useState } from 'react';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import {
  ButtonIcon,
  FontFamily,
  IconName,
  TabEmptyState,
  Text,
  TextColor,
  TextFieldSearch,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { minuteMs } from '../Collectibles.constants';
import { collectiblesTestIds } from '../Collectibles.testIds';
import {
  collectiblesRoutes,
  type CollectiblesParamList,
  type CollectiblesTab,
} from '../routeNames';
import type { CollectiblesCard } from '../types/collectibles';
import { useCollectionCards } from '../hooks/useCollectionCards';
import { useAnnounce } from '../hooks/useAnnounce';
import { useCurrentTime } from '../hooks/useCurrentTime';
import {
  getBuybackLabel,
  getCollectionValue,
  searchCardsByName,
  sortNewestFirst,
} from '../utils/collection';
import { PackCategoryFilter } from '../components/PackCategoryFilter';
import { CardTile } from '../components/CardTile';
import { CollectionSkeleton } from '../components/CollectionSkeleton';
import { EmptyState } from '../components/EmptyState';
import { View } from '../../primitives/View';

interface Props {
  jumpTo?: (tab: CollectiblesTab) => void;
}

const keyExtractor = (card: CollectiblesCard) => card.cardId;

function getEmptyMessage(
  cards: CollectiblesCard[] | undefined,
  isError: boolean,
  query: string,
) {
  if (cards?.length) {
    return strings('collectibles.collection.no_results', { query });
  }

  if (isError) {
    return strings('collectibles.collection.error');
  }

  return strings('collectibles.collection.empty');
}

export function CollectionView({ jumpTo }: Props) {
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
  const activeCategoryId = categories.some(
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
  const emptyMessage = getEmptyMessage(cards, isError, query);
  const filterButton = (
    <ButtonIcon
      iconName={IconName.Customize}
      accessibilityLabel={`${strings('collectibles.collection.filter')}, ${strings('collectibles.collection.sort')}`}
      testID={collectiblesTestIds.collectionFilterButton}
    />
  );

  useAnnounce(!isPending && !visibleCards.length, emptyMessage);

  function openCard(card: CollectiblesCard) {
    navigation.navigate(collectiblesRoutes.cardDetails, {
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
        <EmptyState
          title={emptyMessage}
          description={strings(
            'collectibles.collection.no_results_description',
          )}
          actionLabel={strings('collectibles.collection.clear_search')}
          onAction={() => setQuery('')}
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
      <EmptyState
        icon={IconName.Image}
        title={emptyMessage}
        description={strings('collectibles.collection.empty_description')}
        actionLabel={strings('collectibles.collection.browse_packs')}
        onAction={() => jumpTo?.('packs')}
      />
    );
  }

  if (isPending) {
    return <CollectionSkeleton />;
  }

  const header = (
    <View className="gap-3 px-4 pb-3 pt-2">
      <Text
        variant={TextVariant.DisplayXl}
        fontFamily={FontFamily.Hero}
        testID={collectiblesTestIds.collectionValue}
      >
        {value}
      </Text>

      <View className="flex-row items-center gap-2">
        <TextFieldSearch
          className="min-w-0 flex-1"
          value={query}
          onChangeText={setQuery}
          placeholder={strings('collectibles.collection.search')}
          inputAccessibilityLabel={strings('collectibles.collection.search')}
          onPressClearButton={() => setQuery('')}
          inputProps={{ testID: collectiblesTestIds.collectionSearch }}
        />
        {categories.length === 0 ? filterButton : null}
      </View>

      {categories.length > 0 ? (
        <View className="flex-row items-center gap-2">
          <PackCategoryFilter
            categories={categories}
            selectedId={activeCategoryId}
            onSelect={setSelectedCategoryId}
          />
          {filterButton}
        </View>
      ) : null}

      <Text
        variant={TextVariant.BodySm}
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
  );

  return (
    <FlashList
      data={visibleCards}
      numColumns={2}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      extraData={now}
      maintainVisibleContentPosition={{ disabled: true }}
      ListHeaderComponent={header}
      ListEmptyComponent={renderEmpty()}
      testID={collectiblesTestIds.collectionView}
    />
  );
}
