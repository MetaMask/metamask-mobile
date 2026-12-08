import { useEffect, useRef } from 'react';
import {
  PERPS_EVENT_PROPERTY,
  type Position,
} from '@metamask/perps-controller';
import { analytics } from '../../../../util/analytics/analytics';

interface UsePerpsCrossPositionTraitParams {
  positions: Position[];
  /** False until the positions reflect the account, so an empty list is real. */
  isLoaded: boolean;
}

/**
 * Keeps the `has_cross_position` user property in step with the account's
 * open positions, identifying again only when the answer changes.
 */
export const usePerpsCrossPositionTrait = ({
  positions,
  isLoaded,
}: UsePerpsCrossPositionTraitParams): void => {
  const hasCrossPosition = positions.some(
    (position) => position.leverage?.type === 'cross',
  );
  const lastIdentifiedRef = useRef<boolean | undefined>(undefined);

  useEffect(() => {
    if (!isLoaded || lastIdentifiedRef.current === hasCrossPosition) {
      return;
    }
    lastIdentifiedRef.current = hasCrossPosition;
    analytics.identify({
      [PERPS_EVENT_PROPERTY.HAS_CROSS_POSITION]: hasCrossPosition,
    });
  }, [hasCrossPosition, isLoaded]);
};
