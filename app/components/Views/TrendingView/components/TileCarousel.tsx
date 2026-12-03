import React, { useMemo } from 'react';
import { ScrollView } from 'react-native';
import { Box } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import ViewMoreCard from '../../Homepage/components/ViewMoreCard';
// LOCAL-DUO
import { useHorizontalSafeAreaBleed } from '../../../../util/prototypes/horizontalSafeArea';

/** Default number of tiles shown; sparkline fetches in `usePerpsFeed` must match. */
export const TILE_CAROUSEL_DEFAULT_MAX_TILES = 5;

export interface TileCarouselProps<T> {
  data: T[];
  isLoading: boolean;
  renderItem: (item: T, index: number) => React.ReactNode;
  keyExtractor: (item: T) => string;
  Skeleton: React.ComponentType;
  /** Optional trailing "View more" tile press handler. Omit to hide the tile. */
  onViewMore?: () => void;
  /** @default 5 */
  max?: number;
  testID?: string;
  viewMoreTestID?: string;
}

/**
 * Horizontal scrollview of fixed-width tiles. Used for perps tiles and
 * recent dapp / network tiles. Trailing `<ViewMoreCard>` is opt-in.
 */
function TileCarousel<T>({
  data,
  isLoading,
  renderItem,
  keyExtractor,
  Skeleton,
  onViewMore,
  max = TILE_CAROUSEL_DEFAULT_MAX_TILES,
  testID,
  viewMoreTestID,
}: TileCarouselProps<T>) {
  const tw = useTailwind();
  // LOCAL-DUO: bleed to the screen edges, first/last item on the safe margin.
  const { bleedStyle, contentPadding } = useHorizontalSafeAreaBleed();
  const displayItems = useMemo(() => data.slice(0, max), [data, max]);

  return (
    <>
      {isLoading ? (
        <Box twClassName="px-4">
          <Skeleton />
        </Box>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={bleedStyle}
          contentContainerStyle={[tw.style('px-4 gap-3'), contentPadding]}
          testID={testID}
        >
          {displayItems.map((item, index) => (
            <React.Fragment key={keyExtractor(item)}>
              {renderItem(item, index)}
            </React.Fragment>
          ))}
          {onViewMore && (
            <ViewMoreCard
              onPress={onViewMore}
              twClassName="w-[180px] flex-1"
              testID={viewMoreTestID}
            />
          )}
        </ScrollView>
      )}
    </>
  );
}

export default TileCarousel;
