import React from 'react';
import { PerpsStreamProvider } from '../../../../UI/Perps/providers/PerpsStreamManager';
import { usePerpsSurface } from '../../../../UI/Perps/hooks/usePerpsSurface';
import { useHasExistingPosition } from '../../../../UI/Perps/hooks/useHasExistingPosition';
import PositionSheetFooter, {
  type PositionSheetFooterProps,
} from './PositionSheetFooter';

export interface PerpsHoldingFooterProps
  extends Omit<PositionSheetFooterProps, 'isPerp' | 'heldPosition'> {
  /** Market as Perps names it (HIP-3 `xyz:` prefix kept). */
  perpTradeSymbol?: string;
}

const HoldingAwareFooter = ({
  perpTradeSymbol,
  ...footerProps
}: PerpsHoldingFooterProps) => {
  usePerpsSurface();
  const { isLoading, existingPosition } = useHasExistingPosition({
    asset: perpTradeSymbol ?? '',
  });

  // Nothing until the positions stream answers, so the footer never flashes
  // Copy trade or Long / Short before switching to Modify / Close.
  if (isLoading) {
    return null;
  }

  return (
    <PositionSheetFooter
      {...footerProps}
      isPerp
      heldPosition={existingPosition}
    />
  );
};

/**
 * Perp footer that reads the viewer's live position in this market on the
 * selected Perps account and offers Modify / Close when they hold it.
 */
const PerpsHoldingFooter = (props: PerpsHoldingFooterProps) => (
  <PerpsStreamProvider>
    <HoldingAwareFooter {...props} />
  </PerpsStreamProvider>
);

export default PerpsHoldingFooter;
