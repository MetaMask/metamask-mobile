import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import {
  MarketCategory,
  PERPS_EVENT_PROPERTY,
} from '@metamask/perps-controller';
import { usePerpsEventTracking } from './usePerpsEventTracking';
import {
  PERPS_MARKET_ABOUT_EVENT_PROPERTY,
  PERPS_MARKET_ABOUT_INTERACTION_TYPE,
  PERPS_MARKET_ABOUT_VISIBILITY_THRESHOLD,
} from '../components/PerpsMarketAboutSection/PerpsMarketAboutSection.constants';

export interface UsePerpsMarketAboutTrackingParams {
  /**
   * Market symbol (e.g. 'BTC', 'NVDA', 'CL'). Also acts as the screen-session
   * key: changing symbol resets the one-shot "viewed" tracking.
   */
  symbol?: string;
  /**
   * Market asset classification (e.g. 'crypto', 'stock', 'commodity', 'forex').
   */
  marketType?: string;
  /**
   * Raw description string from the market metadata.
   */
  description?: string;
}

export interface UsePerpsMarketAboutTrackingResult {
  /**
   * Whether a non-empty description exists (i.e. the section should render).
   */
  hasDescription: boolean;
  /**
   * onLayout handler for the About section container. Captures the section's
   * position within its parent so viewport visibility can be computed.
   */
  handleAboutLayout: (event: LayoutChangeEvent) => void;
  handleAboutContainerLayout: (event: LayoutChangeEvent) => void;
  setAboutTrackingEnabled: (enabled: boolean) => void;
  /**
   * onScroll handler for the scroll container. Fires the "viewed" event at most
   * once per screen session when the section scrolls into the viewport.
   */
  handleAboutScroll: (
    event: Pick<NativeScrollEvent, 'contentOffset' | 'layoutMeasurement'>,
  ) => void;
}

/**
 * Tracks analytics for the market About section.
 *
 * `market_about_section_displayed` fires once when the section is rendered
 * because a non-empty description is available (AC4).
 *
 * `market_about_section_viewed` fires once per screen session when the section
 * scrolls into the viewport (AC5).
 */
export function usePerpsMarketAboutTracking({
  symbol,
  marketType,
  description,
}: UsePerpsMarketAboutTrackingParams): UsePerpsMarketAboutTrackingResult {
  const { track } = usePerpsEventTracking();

  const trimmedDescription = description?.trim() ?? '';
  const hasDescription = trimmedDescription.length > 0;

  const sectionThreshold = useSharedValue<number | null>(null);
  const containerTop = useSharedValue(0);
  const trackingEnabled = useSharedValue(true);
  const session = useSharedValue({ generation: 0, viewed: false });
  const generation = useRef(0);

  useLayoutEffect(() => {
    generation.current += 1;
    sectionThreshold.set(null);
    session.set({ generation: generation.current, viewed: false });
  }, [sectionThreshold, session, symbol]);

  const baseProperties = useMemo(
    () => ({
      [PERPS_MARKET_ABOUT_EVENT_PROPERTY.MARKET_SYMBOL]: symbol,
      [PERPS_MARKET_ABOUT_EVENT_PROPERTY.MARKET_TYPE]:
        marketType ?? MarketCategory.CryptoCurrency,
      [PERPS_MARKET_ABOUT_EVENT_PROPERTY.DESCRIPTION_LENGTH]:
        trimmedDescription.length,
    }),
    [symbol, marketType, trimmedDescription.length],
  );

  // AC4 — fire "displayed" once when the section renders with a description.
  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_UI_INTERACTION,
    conditions: [hasDescription],
    resetKey: symbol,
    properties: {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_MARKET_ABOUT_INTERACTION_TYPE.DISPLAYED,
      ...baseProperties,
    },
  });

  const handleAboutLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { y, height } = event.nativeEvent.layout;
      const threshold = y + height * PERPS_MARKET_ABOUT_VISIBILITY_THRESHOLD;
      sectionThreshold.set(height === 0 ? null : threshold);
    },
    [sectionThreshold],
  );

  const handleAboutContainerLayout = useCallback(
    (event: LayoutChangeEvent) => {
      containerTop.set(event.nativeEvent.layout.y);
    },
    [containerTop],
  );

  const setAboutTrackingEnabled = useCallback(
    (enabled: boolean) => {
      trackingEnabled.set(enabled);
      if (!enabled) sectionThreshold.set(null);
    },
    [sectionThreshold, trackingEnabled],
  );

  const trackViewed = useCallback(
    (viewedGeneration: number) => {
      // Drop work queued by a previous market before the RN thread caught up.
      if (viewedGeneration !== generation.current) return;
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_MARKET_ABOUT_INTERACTION_TYPE.VIEWED,
        ...baseProperties,
      });
    },
    [track, baseProperties],
  );

  const handleAboutScroll = useCallback(
    ({
      contentOffset,
      layoutMeasurement,
    }: Pick<NativeScrollEvent, 'contentOffset' | 'layoutMeasurement'>) => {
      'worklet';
      if (!hasDescription || !trackingEnabled.get()) return;
      const currentSession = session.get();
      if (currentSession.viewed) return;

      const threshold = sectionThreshold.get();
      if (threshold === null) return;
      const viewportBottom = contentOffset.y + layoutMeasurement.height;
      if (viewportBottom >= containerTop.get() + threshold) {
        session.set({ ...currentSession, viewed: true });
        scheduleOnRN(trackViewed, currentSession.generation);
      }
    },
    [
      containerTop,
      hasDescription,
      sectionThreshold,
      session,
      trackViewed,
      trackingEnabled,
    ],
  );

  return {
    hasDescription,
    handleAboutLayout,
    handleAboutContainerLayout,
    setAboutTrackingEnabled,
    handleAboutScroll,
  };
}
