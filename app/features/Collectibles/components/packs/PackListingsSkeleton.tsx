import React from 'react';
import { Skeleton } from '@metamask/design-system-react-native';
import { collectiblesTestIds } from '../../Collectibles.testIds';
import { View } from '#app/components/UI/primitives/View';
import { getHardwareTier } from '#app/util/deviceCapability';

const chipKeys = ['c1', 'c2', 'c3', 'c4'];
const tileKeys = ['t1', 't2', 't3', 't4'];

export function PackListingsSkeleton() {
  const autoPlay = getHardwareTier() !== 'LOW';

  return (
    <View className="gap-4 pt-4" testID={collectiblesTestIds.packsSkeleton}>
      <View className="flex-row gap-2 overflow-hidden px-4">
        {chipKeys.map((key) => (
          <Skeleton
            key={key}
            autoPlay={autoPlay}
            className="h-8 w-20 rounded-full"
          />
        ))}
      </View>
      <View className="flex-row flex-wrap px-2">
        {tileKeys.map((key) => (
          <View key={key} className="w-1/2 gap-2 px-2 pb-6">
            <Skeleton autoPlay={autoPlay} className="h-60 w-full rounded-xl" />
            <Skeleton autoPlay={autoPlay} className="h-5 w-3/4" />
            <Skeleton autoPlay={autoPlay} className="h-8 w-full rounded-full" />
          </View>
        ))}
      </View>
    </View>
  );
}
