import { Box } from '@metamask/design-system-react-native';
import React, { PropsWithChildren } from 'react';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';

interface PreviousSeasonSummaryTileProps extends PropsWithChildren {
  /** Additional Tailwind classes for the tile. */
  className?: string;
  /**
   * Additional Tailwind classes for the tile.
   *
   * @deprecated Use `className` instead. Both are merged and `className` wins
   * on conflicts.
   */
  twClassName?: string;
  isLoading?: boolean;
  loadingHeight?: number;
  testID?: string;
}
const PreviousSeasonSummaryTile = ({
  twClassName,
  className,
  children,
  isLoading,
  loadingHeight,
  testID,
}: PreviousSeasonSummaryTileProps) => (
  <Box
    className={['bg-section rounded-lg p-4', twClassName, className]
      .filter(Boolean)
      .join(' ')}
    testID={testID}
  >
    {isLoading ? (
      <Skeleton height={loadingHeight || '100%'} width="100%" />
    ) : (
      children
    )}
  </Box>
);

export default PreviousSeasonSummaryTile;
