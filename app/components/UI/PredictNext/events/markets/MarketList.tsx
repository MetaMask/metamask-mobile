import React, { useCallback, useMemo, useRef } from 'react';
import {
  FlatList,
  type FlatListProps,
  type ListRenderItemInfo,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Box } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { MarketListTestIds } from './MarketList.testIds';

const MarketSeparator = () => (
  <Box twClassName="h-3" testID={MarketListTestIds.SEPARATOR} />
);

export interface MarketListProps<T>
  extends Pick<
    FlatListProps<T>,
    | 'initialNumToRender'
    | 'maxToRenderPerBatch'
    | 'windowSize'
    | 'onViewableItemsChanged'
    | 'viewabilityConfig'
  > {
  data: readonly T[];
  keyExtractor: (item: T) => string;
  renderItem: (item: T) => React.ReactElement | null;
  ListHeaderComponent?: React.ReactElement | null;
  extraData?: unknown;
  testID?: string;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** Whether two adjacent rows get the 12px gap; every pair by default. */
  isSeparated?: (leadingItem: T, trailingItem: T) => boolean;
}

export const MarketList = <T,>({
  data,
  keyExtractor,
  renderItem,
  ListHeaderComponent,
  extraData,
  testID = MarketListTestIds.ROOT,
  contentContainerStyle,
  initialNumToRender,
  maxToRenderPerBatch,
  windowSize,
  onViewableItemsChanged,
  viewabilityConfig,
  isSeparated,
}: MarketListProps<T>) => {
  const tw = useTailwind();
  const listStyle = useMemo(() => tw.style('flex-1'), [tw]);
  const listContentContainerStyle = useMemo(
    () => [tw.style('flex-grow pb-8'), contentContainerStyle],
    [contentContainerStyle, tw],
  );
  // FlatList passes a separator only the row above it, so precompute each
  // leading row's gap and keep the component identity stable while placement
  // stays unchanged (avoiding separator unmount/remount on live quote ticks).
  const separatorState = useMemo(() => {
    if (!isSeparated) {
      return null;
    }
    const separated = new Map<T, boolean>();
    let signature = '';
    for (let index = 0; index < data.length - 1; index += 1) {
      const leading = data[index];
      const hasGap = isSeparated(leading, data[index + 1]);
      separated.set(leading, hasGap);
      signature += hasGap ? '1' : '0';
    }
    return { separated, signature };
  }, [data, isSeparated]);
  const separatedRef = useRef<Map<T, boolean> | null>(null);
  separatedRef.current = separatorState?.separated ?? null;
  const separatorSignature = separatorState?.signature ?? null;
  const ItemSeparator = useMemo(() => {
    if (separatorSignature === null) {
      return MarketSeparator;
    }
    return ({ leadingItem }: { leadingItem: T }) =>
      separatedRef.current?.get(leadingItem) === false ? null : (
        <MarketSeparator />
      );
  }, [separatorSignature]);
  const handleRenderItem = useCallback(
    ({ item }: ListRenderItemInfo<T>) => renderItem(item),
    [renderItem],
  );

  return (
    <FlatList
      testID={testID}
      style={listStyle}
      data={data as T[]}
      initialNumToRender={initialNumToRender}
      maxToRenderPerBatch={maxToRenderPerBatch}
      windowSize={windowSize}
      onViewableItemsChanged={onViewableItemsChanged}
      viewabilityConfig={viewabilityConfig}
      extraData={extraData}
      renderItem={handleRenderItem}
      keyExtractor={keyExtractor}
      ListHeaderComponent={ListHeaderComponent}
      ItemSeparatorComponent={ItemSeparator}
      contentContainerStyle={listContentContainerStyle}
      showsVerticalScrollIndicator={false}
    />
  );
};
