import React, { useCallback, useMemo } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { SectionDivider } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import type { RefreshConfig } from '../../../Views/TrendingView/hooks/useExploreRefresh';
import { useFeedRefresh } from '../../../Views/TrendingView/hooks/useFeedRefresh';
import { useExploreActiveTab } from '../../../Views/TrendingView/ExploreActiveTabContext';
import {
  PREDICT_SURFACE_FEED_KEYS,
  getVenueLiveCompanionFeedId,
  useVenueCapabilities,
} from '../capabilities';
import { LIVE_WINDOW_FEED_PARAMS, useLiveWindowEvents } from '../events/window';
import { useUpDownEnabled } from '../events/window/useUpDownEnabled';
import { usePredictImplementation } from '../implementation';
import { marketDataQueries } from '../queries/marketDataQueries';
import { PredictTrendingCarousel } from './PredictTrendingCarousel';
import { usePredictTrendingFeed } from './usePredictTrendingFeed';
import { NO_VENUE } from './internal/next/useNextTrendingFeed';
import { toNextTrendingMarket } from './internal/nextMarkets';
import type { PredictTrendingFeed } from './types';

/**
 * The live Up/Down windows for Explore's Crypto tab. Only a next Venue whose
 * catalog serves the tab's live Feed key reads anything, and only while the
 * Up/Down flag is on. The legacy lane, a Venue without the key, and a flag
 * that is off all read nothing and give an empty, settled feed.
 */
const usePredictCryptoLiveFeed = (
  refresh: RefreshConfig | undefined,
): PredictTrendingFeed => {
  const queryClient = useQueryClient();
  const resolution = usePredictImplementation();
  const nextVenueId =
    resolution.status === 'ready' && resolution.implementation === 'next'
      ? resolution.venueId
      : NO_VENUE;
  // With the flag off, not even the Venue catalog is read for this tab.
  const venueId = useUpDownEnabled(nextVenueId) ? nextVenueId : NO_VENUE;
  const capabilities = useVenueCapabilities(venueId);
  const feedId =
    venueId === NO_VENUE
      ? undefined
      : getVenueLiveCompanionFeedId(
          capabilities,
          PREDICT_SURFACE_FEED_KEYS.exploreTabs.crypto,
        );
  // The recovery read runs only while the Crypto tab shows: Explore keeps
  // its other tabs mounted.
  const isFocused = useIsFocused();
  const isTabActive = useExploreActiveTab() === 'Crypto';
  const { events, isLoading } = useLiveWindowEvents(
    venueId,
    feedId,
    LIVE_WINDOW_FEED_PARAMS,
    { isVisible: isFocused && isTabActive },
  );

  // Invalidates through the data service, so a pull to refresh reads the
  // backend instead of the service's cache.
  const refetch = useCallback(async () => {
    if (feedId === undefined) return;
    await queryClient.invalidateQueries({
      queryKey: marketDataQueries.getFeed(
        venueId,
        feedId,
        LIVE_WINDOW_FEED_PARAMS,
      ).queryKey,
      exact: true,
    });
  }, [feedId, queryClient, venueId]);
  useFeedRefresh(refresh, refetch, feedId !== undefined);

  const data = useMemo(() => events.map(toNextTrendingMarket), [events]);
  return useMemo(
    () => ({ data, isLoading, refetch }),
    [data, isLoading, refetch],
  );
};

interface PredictCryptoCarouselProps {
  refresh?: RefreshConfig;
  /** Opens the Crypto Feed Screen, like the other Predictions sections. */
  onViewAll: () => void;
}

/**
 * Explore's Crypto tab section: the live Up/Down cards (BTC and ETH) on top,
 * then the standard Crypto cards, in the Predictions carousel layout. It
 * renders nothing, and no divider, until there are live windows to show (not
 * while they load), so a Venue with no live Feed (and the legacy lane) keeps
 * the tab as it was and reads no standard Crypto Feed.
 */
export const PredictCryptoCarousel = ({
  refresh,
  onViewAll,
}: PredictCryptoCarouselProps) => {
  const live = usePredictCryptoLiveFeed(refresh);
  // Nothing shows, and the standard Crypto Feed is not read, until a live
  // window is there: a loading skeleton would only vanish for a Venue with none.
  const hasLive = live.data.length > 0;
  const standard = usePredictTrendingFeed({
    tab: 'crypto',
    refresh,
    enabled: hasLive,
  });
  const feed = useMemo(() => {
    const liveIds = new Set(live.data.map((market) => market.id));
    return {
      data: [
        ...live.data,
        ...standard.data.filter((market) => !liveIds.has(market.id)),
      ],
      isLoading: false,
    };
  }, [live.data, standard.data]);

  if (!hasLive) {
    return null;
  }

  return (
    <>
      <PredictTrendingCarousel
        feed={feed}
        tabName="Crypto"
        sectionName="predictions_crypto"
        title={strings('predict_next.up_down.section_title')}
        testIdPrefix="predict-crypto-market-row-item"
        idPrefix="crypto_predictions"
        onViewAll={onViewAll}
        isEnabled
      />
      <SectionDivider />
    </>
  );
};
