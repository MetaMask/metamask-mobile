import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { usePredictAnalytics } from '../../../analytics';
import {
  getPredictEventDetails,
  getPredictEventViewDetails,
  type PredictEventInteractionType,
  type PredictEventLayout,
} from '../../../analytics/discovery';
import { markPredictSessionView } from '../../../analytics/predictSession';
import {
  PREDICT_TRADE_FUNNEL_PROPERTIES,
  type PredictEventOwnProperties,
} from '../../../analytics/sharedProperties';
import { getEventGame } from '../../../events/game';
import { portfolioQueries } from '../../../queries/portfolioQueries';
import type {
  PredictEntityId,
  PredictEvent,
  PredictPositionsPage,
} from '../../../types';
import { dedupeLatestPositions } from '../../../utils/positions';
import { EVENT_POSITIONS_PAGE_PARAMS } from './useEventPositions';

/** How the Event screen lays out `event`. */
export const getPredictEventLayout = (
  event: PredictEvent,
  isUpDown: boolean,
): PredictEventLayout => {
  if (isUpDown) {
    return 'up_down';
  }
  return getEventGame(event) ? 'game' : 'standard';
};

type TrackEventInteraction = (
  interactionType: PredictEventInteractionType,
  properties?: PredictEventOwnProperties,
) => void;

interface EventScreenAnalytics {
  /**
   * Reports the Event as viewed, with its active tab. The same Event and tab
   * reported again in a row is one view, so a redraw, a remount or a list
   * that reports its tab again sends nothing.
   */
  reportView: (
    event: PredictEvent,
    layout: PredictEventLayout,
    tabId?: string,
  ) => void;
  /** Reports the first Event shown on this route, without counting tabs or rounds. */
  reportAssetView: (event: PredictEvent) => void;
  /** Reports the Event screen's error state for `eventId`. */
  reportError: (eventId: PredictEntityId) => void;
  /** Sends Predict Event Interacted about the Event last reported viewed. */
  trackInteraction: TrackEventInteraction;
}

const EventScreenAnalyticsContext = createContext<
  EventScreenAnalytics | undefined
>(undefined);

/**
 * Owns Event analytics for one route, so tab changes and in-place rounds
 * do not count as new asset views.
 */
export const EventScreenAnalyticsProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const { trackEvent } = usePredictAnalytics();
  const queryClient = useQueryClient();
  const lastViewRef = useRef<string | undefined>(undefined);
  const hasReportedAssetView = useRef(false);
  const eventRef = useRef<PredictEvent | undefined>(undefined);

  const value = useMemo<EventScreenAnalytics>(
    () => ({
      reportView: (event, layout, tabId) => {
        eventRef.current = event;
        const key = JSON.stringify([event.venueId, event.id, tabId]);
        if (lastViewRef.current === key) {
          return;
        }
        lastViewRef.current = key;
        trackEvent(MetaMetricsEvents.PREDICT_EVENT_VIEWED, {
          ...getPredictEventViewDetails(event),
          event_layout: layout,
          event_tab_id: tabId,
          view_state: 'content',
          is_session_start: markPredictSessionView(),
        });
      },
      reportAssetView: (event) => {
        if (hasReportedAssetView.current) {
          return;
        }
        hasReportedAssetView.current = true;
        const { queryKey } = portfolioQueries.getPositions(
          event.venueId,
          EVENT_POSITIONS_PAGE_PARAMS,
        );
        const pages =
          queryClient.getQueryData<InfiniteData<PredictPositionsPage>>(
            queryKey,
          )?.pages;
        const lastPage = pages?.at(-1);
        // Count only complete cached results. Never wait for positions to load.
        let openPositionsCount: number | undefined;
        if (pages && lastPage && !lastPage.nextCursor) {
          const marketIds = new Set(event.markets.map(({ id }) => id));
          const eventPages = pages.map(({ positions }) => ({
            positions: positions.filter(
              ({ venueId, marketId }) =>
                venueId === event.venueId && marketIds.has(marketId),
            ),
          }));
          openPositionsCount = dedupeLatestPositions(eventPages).filter(
            ({ status }) => status === 'open',
          ).length;
        }
        trackEvent(MetaMetricsEvents.PREDICT_ASSET_VIEWED, {
          ...PREDICT_TRADE_FUNNEL_PROPERTIES,
          event_id: event.id,
          event_title: event.title,
          category: event.category,
          open_positions_count: openPositionsCount,
        });
      },
      reportError: (eventId) => {
        const key = JSON.stringify(['error', eventId]);
        if (lastViewRef.current === key) {
          return;
        }
        lastViewRef.current = key;
        trackEvent(MetaMetricsEvents.PREDICT_EVENT_VIEWED, {
          event_id: eventId,
          view_state: 'error',
          is_session_start: markPredictSessionView(),
        });
      },
      trackInteraction: (interactionType, properties = {}) => {
        const event = eventRef.current;
        if (!event) {
          return;
        }
        trackEvent(MetaMetricsEvents.PREDICT_EVENT_INTERACTED, {
          ...getPredictEventDetails(event),
          interaction_type: interactionType,
          ...properties,
        });
      },
    }),
    [queryClient, trackEvent],
  );

  return (
    <EventScreenAnalyticsContext.Provider value={value}>
      {children}
    </EventScreenAnalyticsContext.Provider>
  );
};

const noop = () => undefined;
const NO_ANALYTICS: EventScreenAnalytics = {
  reportView: noop,
  reportAssetView: noop,
  reportError: noop,
  trackInteraction: noop,
};

/** The Event screen's analytics; inert outside the Event route. */
export const useEventScreenAnalytics = (): EventScreenAnalytics =>
  useContext(EventScreenAnalyticsContext) ?? NO_ANALYTICS;

/** A stable sender of Predict Event Interacted. */
export const useTrackEventInteraction = (): TrackEventInteraction => {
  const { trackInteraction } = useEventScreenAnalytics();
  return useCallback<TrackEventInteraction>(
    (interactionType, properties) =>
      trackInteraction(interactionType, properties),
    [trackInteraction],
  );
};
