import React from 'react';
import { Skeleton } from '@metamask/design-system-react-native';
import { View } from '#app/components/UI/primitives/View';

/** Loading placeholder with the same footprint as PackTile. */
export function PackTileSkeleton() {
  return (
    <View className="w-48 gap-2">
      <Skeleton className="h-[302px] w-full rounded-xl" />
      <View className="gap-1">
        <Skeleton className="h-6 w-11/12" />
        <Skeleton className="h-5 w-24" />
      </View>
    </View>
  );
}
