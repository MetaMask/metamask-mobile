import React from 'react';
import { Box, Skeleton } from '@metamask/design-system-react-native';
import { getHardwareTier } from '#app/util/deviceCapability';
import { collectiblesTestIds } from '../Collectibles.testIds';

const tileKeys = ['t1', 't2', 't3', 't4'];

export function CollectionSkeleton() {
  const autoPlay = getHardwareTier() !== 'LOW';

  return (
    <Box className="gap-4 pt-4" testID={collectiblesTestIds.collectionSkeleton}>
      <Box className="gap-2 px-4">
        <Skeleton autoPlay={autoPlay} className="h-4 w-24" />
        <Skeleton autoPlay={autoPlay} className="h-10 w-40" />
        <Skeleton autoPlay={autoPlay} className="mt-2 h-12 w-full rounded-xl" />
      </Box>
      <Box className="flex-row flex-wrap px-2">
        {tileKeys.map((key) => (
          <Box key={key} className="w-1/2 gap-2 px-2 pb-6">
            <Skeleton autoPlay={autoPlay} className="h-60 w-full rounded-xl" />
            <Skeleton autoPlay={autoPlay} className="h-5 w-3/4" />
            <Skeleton autoPlay={autoPlay} className="h-5 w-1/3" />
          </Box>
        ))}
      </Box>
    </Box>
  );
}
