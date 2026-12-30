import React from 'react';
import {
  Box,
  Skeleton,
  TextFieldSearch,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { getHardwareTier } from '#app/util/deviceCapability';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { FilterAndSortControl } from './filters/FilterAndSortControl';
import { CardTileSkeleton } from './cards/CardTileSkeleton';
import { collectionSorts, defaultCollectionFilters } from '../utils/collection';

const tileKeys = ['t1', 't2', 't3', 't4'];

interface Props {
  query: string;
  onChangeQuery: (query: string) => void;
  filters: typeof defaultCollectionFilters;
  onChangeFilters: (filters: typeof defaultCollectionFilters) => void;
}

export function CollectionSkeleton({
  query,
  onChangeQuery,
  filters,
  onChangeFilters,
}: Readonly<Props>) {
  const autoPlay = getHardwareTier() !== 'LOW';

  return (
    <Box
      accessibilityState={{ busy: true }}
      testID={collectiblesTestIds.collectionSkeleton}
    >
      <Box className="gap-3 px-4 pb-3 pt-2">
        <Skeleton autoPlay={autoPlay} className="h-10 w-40" />

        <TextFieldSearch
          value={query}
          onChangeText={onChangeQuery}
          placeholder={strings('collectibles.collection.search')}
          inputAccessibilityLabel={strings('collectibles.collection.search')}
          onPressClearButton={() => onChangeQuery('')}
          inputProps={{ testID: collectiblesTestIds.collectionSearch }}
        />

        <Box className="flex-row items-center gap-2">
          <Skeleton autoPlay={autoPlay} className="h-8 flex-1 rounded-full" />
          <FilterAndSortControl
            filters={filters}
            defaultSort={defaultCollectionFilters.sort}
            sortOptions={collectionSorts}
            wrapSortOptions
            getSortLabel={(sort) => strings(`collectibles.collection.${sort}`)}
            onChange={onChangeFilters}
          />
        </Box>

        <Skeleton autoPlay={autoPlay} className="h-4 w-32" />
      </Box>

      <Box className="flex-row flex-wrap px-2">
        {tileKeys.map((key) => (
          <Box key={key} className="w-1/2 px-2 pb-6">
            <CardTileSkeleton />
          </Box>
        ))}
      </Box>
    </Box>
  );
}
