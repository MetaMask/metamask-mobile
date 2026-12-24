import React, { useState } from 'react';
import {
  Skeleton,
  TextFieldSearch,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { getHardwareTier } from '#app/util/deviceCapability';
import { View } from '#app/components/UI/primitives/View';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { FilterAndSortControl } from './filters/FilterAndSortControl';
import { CardTileSkeleton } from './cards/CardTileSkeleton';
import { collectionSorts, defaultCollectionFilters } from '../utils/collection';

const tileKeys = ['t1', 't2', 't3', 't4'];

export function CollectionSkeleton() {
  const autoPlay = getHardwareTier() !== 'LOW';
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(defaultCollectionFilters);

  return (
    <View testID={collectiblesTestIds.collectionSkeleton}>
      <View className="gap-3 px-4 pb-3 pt-2">
        <Skeleton autoPlay={autoPlay} className="h-10 w-40" />

        <TextFieldSearch
          value={query}
          onChangeText={setQuery}
          placeholder={strings('collectibles.collection.search')}
          inputAccessibilityLabel={strings('collectibles.collection.search')}
          onPressClearButton={() => setQuery('')}
          inputProps={{ testID: collectiblesTestIds.collectionSearch }}
        />

        <View className="flex-row items-center gap-2">
          <Skeleton autoPlay={autoPlay} className="h-8 flex-1 rounded-full" />
          <FilterAndSortControl
            filters={filters}
            defaultSort={defaultCollectionFilters.sort}
            sortOptions={collectionSorts}
            wrapSortOptions
            getSortLabel={(sort) => strings(`collectibles.collection.${sort}`)}
            onChange={setFilters}
          />
        </View>

        <Skeleton autoPlay={autoPlay} className="h-4 w-32" />
      </View>

      <View className="flex-row flex-wrap px-2">
        {tileKeys.map((key) => (
          <View key={key} className="w-1/2 px-2 pb-6">
            <CardTileSkeleton />
          </View>
        ))}
      </View>
    </View>
  );
}
