import { useEffect, useRef } from 'react';
import { PERPS_EVENT_PROPERTY } from '@metamask/perps-controller';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { usePerpsEventTracking } from './usePerpsEventTracking';
import type { CrossMarginRatioAlert } from '../utils/crossMarginSummary';

interface UsePerpsCrossMarginTierTrackingParams {
  /** `PERPS_EVENT_VALUE.INTERACTION_TYPE` of the "shown" event. */
  interactionType: string;
  /** Alert tier currently shown, or undefined while nothing is shown. */
  tier: CrossMarginRatioAlert | undefined;
  /** Properties sent with the event; read when the tier changes. */
  properties: Record<string, unknown>;
}

/**
 * Tracks a margin health surface as shown once per tier it enters, so a ratio
 * that ticks within a tier does not repeat the event.
 */
export const usePerpsCrossMarginTierTracking = ({
  interactionType,
  tier,
  properties,
}: UsePerpsCrossMarginTierTrackingParams): void => {
  const { track } = usePerpsEventTracking();
  const lastTierRef = useRef<CrossMarginRatioAlert | undefined>(undefined);

  useEffect(() => {
    if (tier === lastTierRef.current) {
      return;
    }
    lastTierRef.current = tier;
    if (!tier) {
      return;
    }
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]: interactionType,
      ...properties,
    });
  }, [interactionType, properties, tier, track]);
};
