import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ScrollView } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Box,
  Button,
  ButtonVariant,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import {
  findWinnerMarketQuotes,
  getEventGame,
  getGameMoneylineMarkets,
  isTennisEvent,
} from '../../events/game';
import { isOutcomeTradeable } from '../../events/shared/tradeable';
import { marketDataQueries } from '../../queries/marketDataQueries';
import { useEvent } from '../../hooks/useEvent';
import { useEventWithLiveData } from '../../hooks/useEventWithLiveData';
import type { LiveMarketWatchScope } from '../../hooks/useEventsWithLiveData';
import { useEventWindow } from '../../events/window';
import { usePredictNextMeasurement } from '../../hooks/usePredictNextMeasurement';
import { PredictNextRoutes } from '../../navigation/routes';
import type { PredictNextStackParamList } from '../../navigation/types';
import type { PredictEvent, PredictMarket, PredictPosition } from '../../types';
import { usePredictOrderFlow } from '../PredictOrderFlow';
import { TraceName } from '../../../../../util/trace';
import {
  PredictGameMarketHistory,
  PredictMarketHistory,
  PredictTopMarketsHistory,
} from './internal/PredictMarketHistory';
import { selectTopChartMarkets } from './internal/selectTopChartMarkets';
import {
  EventLoadingHeader,
  EventTitleHeader,
  GameEventHeader,
  StandardEventHeader,
} from './internal/EventHeaders';
import { TennisEventHeader } from './internal/TennisEventHeader';
import RulesBottomSheet from './internal/RulesBottomSheet';
import { EventMarketList } from './internal/EventMarketList';
import { EventScreenChrome } from './internal/EventScreenChrome';
import { UpDownEventContent } from './internal/upDown/UpDownEventContent';
import {
  createMarketGroupProjection,
  refreshMarketGroupProjection,
  type MarketGroupProjection,
} from './internal/createMarketGroupProjection';
import { usePredictNextEventShare } from './internal/usePredictNextEventShare';
import { markPredictEventViewed } from '../../analytics/predictSession';
import { PredictEventScreenTestIds } from './PredictEventScreen.testIds';
import {
  EventScreenAnalyticsProvider,
  useEventScreenAnalytics,
} from './internal/eventAnalytics';

type RulesTarget =
  | { type: 'event' }
  | { type: 'market'; marketId: PredictMarket['id'] }
  | null;

type WinnerQuotes = NonNullable<ReturnType<typeof findWinnerMarketQuotes>>;

const NO_MARKET_IDS: readonly PredictMarket['id'][] = [];
const NO_MARKETS: readonly PredictMarket[] = [];

/**
 * The single Market the header charts when there is neither a Game chart nor
 * a top-Markets chart: the first moneyline, else the first listed Market.
 */
const getHistoryMarket = (
  event: PredictEvent,
  marketProjection: readonly MarketGroupProjection[],
): PredictMarket | undefined => {
  const firstProjectedMarket =
    marketProjection[0]?.type === 'group'
      ? marketProjection[0].markets[0]
      : marketProjection[0]?.market;
  return (
    getGameMoneylineMarkets(event)[0] ??
    firstProjectedMarket ??
    event.markets[0]
  );
};

/**
 * Market ids the header chart prices, following the same choice as
 * {@link EventLoadedHeader}: the winner lines of a Game (and the draw of a
 * 3-way result), the top Markets of a multi-Market Event, or the single
 * history Market. Picking these Markets reads only their identity, so the
 * REST Event answers before live data does.
 */
const getChartMarketIds = (
  event: PredictEvent,
  topChartMarketIds: readonly PredictMarket['id'][],
): readonly PredictMarket['id'][] => {
  const game = getEventGame(event);
  const winnerQuotes = game ? findWinnerMarketQuotes(event) : undefined;
  if (winnerQuotes) {
    return [
      winnerQuotes.away.market.id,
      winnerQuotes.home.market.id,
      ...(winnerQuotes.draw ? [winnerQuotes.draw.market.id] : []),
    ];
  }
  if (!game && event.markets.length > 1) {
    return topChartMarketIds;
  }
  const historyMarket = getHistoryMarket(
    event,
    createMarketGroupProjection(event.markets),
  );
  return historyMarket ? [historyMarket.id] : NO_MARKET_IDS;
};

const EventScreenLayout = ({
  children,
  onBack,
  title,
}: {
  children: React.ReactNode;
  onBack: () => void;
  title?: string;
}): React.ReactElement => {
  const tw = useTailwind();

  return (
    <EventScreenChrome
      header={<EventTitleHeader title={title} onBack={onBack} />}
    >
      <ScrollView contentContainerStyle={tw.style('flex-grow')}>
        <Box className="flex-1 px-4 pb-8">{children}</Box>
      </ScrollView>
    </EventScreenChrome>
  );
};

interface EventLoadedHeaderProps {
  event: PredictEvent;
  winnerQuotes?: WinnerQuotes;
  historyMarket?: PredictMarket;
  topChartMarkets: readonly PredictMarket[];
}

// Live quote ticks produce a new event object even when the header's game
// snapshot and charted markets did not change; compare only what the header reads.
const areEventLoadedHeaderPropsEqual = (
  previous: EventLoadedHeaderProps,
  next: EventLoadedHeaderProps,
): boolean =>
  previous.winnerQuotes === next.winnerQuotes &&
  previous.historyMarket === next.historyMarket &&
  previous.topChartMarkets === next.topChartMarkets &&
  previous.event.venueId === next.event.venueId &&
  previous.event.startsAt === next.event.startsAt &&
  previous.event.sports?.sport.id === next.event.sports?.sport.id &&
  previous.event.sports?.competition?.label ===
    next.event.sports?.competition?.label &&
  getEventGame(previous.event) === getEventGame(next.event) &&
  previous.event.markets.length > 1 === next.event.markets.length > 1;

/** The Game header for the Event's sport: the tennis scoreboard or Teams. */
const MatchHeader = ({ event }: { event: PredictEvent }): React.ReactElement =>
  isTennisEvent(event) ? (
    <TennisEventHeader event={event} />
  ) : (
    <GameEventHeader event={event} />
  );

const EventLoadedHeader = React.memo(
  ({
    event,
    winnerQuotes,
    historyMarket,
    topChartMarkets,
  }: EventLoadedHeaderProps): React.ReactElement => {
    const game = getEventGame(event);

    const renderMarketHistory = (): React.ReactNode => {
      if (game && winnerQuotes) {
        return (
          <PredictGameMarketHistory
            venueId={event.venueId}
            game={game}
            home={{
              market: winnerQuotes.home.market,
              outcome: winnerQuotes.home.outcome,
              team: game.homeTeam,
            }}
            away={{
              market: winnerQuotes.away.market,
              outcome: winnerQuotes.away.outcome,
              team: game.awayTeam,
            }}
            draw={winnerQuotes.draw}
          />
        );
      }

      if (!game && event.markets.length > 1) {
        return topChartMarkets.length > 0 ? (
          <PredictTopMarketsHistory
            venueId={event.venueId}
            markets={topChartMarkets}
          />
        ) : null;
      }

      if (historyMarket) {
        return (
          <PredictMarketHistory
            venueId={event.venueId}
            market={historyMarket}
            isStandardEvent={!game}
          />
        );
      }

      return null;
    };

    const marketHistory = renderMarketHistory();

    return (
      <Box>
        {game ? <MatchHeader event={event} /> : null}
        {marketHistory ? (
          <Box className="mb-6 mt-4">{marketHistory}</Box>
        ) : null}
      </Box>
    );
  },
  areEventLoadedHeaderPropsEqual,
);

interface StandardEventContentProps {
  /** The Event as read from the backend. */
  event: PredictEvent;
  onBack: () => void;
}

/**
 * The standard Event screen: the Game or Market header with its chart, the
 * Market list, and the rules sheet. Live prices follow what is on screen.
 */
const StandardEventContent = ({
  event: restEvent,
  onBack,
}: StandardEventContentProps): React.ReactElement => {
  const { venueId } = restEvent;
  // The Markets the list renders in its current state (open sections, the
  // selected period and line). Reported by the list, which owns that state.
  const [listMarketIds, setListMarketIds] =
    useState<readonly PredictMarket['id'][]>(NO_MARKET_IDS);
  // The top chart Markets are picked once per Event, so live quotes update
  // their prices without swapping which Markets are charted.
  const [topChart, setTopChart] = useState<{
    eventId: PredictEvent['id'];
    marketIds: readonly PredictMarket['id'][];
  }>();
  const topChartMarketIds =
    topChart?.eventId === restEvent.id ? topChart?.marketIds : undefined;
  // Live prices follow what is on screen: the chart's Markets and the list's,
  // never the whole Event, so a full Game stays under the connection cap.
  const marketScope = useMemo<LiveMarketWatchScope>(
    () => ({
      type: 'visible',
      marketIds: [
        ...getChartMarketIds(restEvent, topChartMarketIds ?? NO_MARKET_IDS),
        ...listMarketIds,
      ],
    }),
    [listMarketIds, restEvent, topChartMarketIds],
  );
  const event =
    useEventWithLiveData(venueId, restEvent, { marketScope }) ?? restEvent;
  const liveEventRef = useRef(event);
  liveEventRef.current = event;
  const { openBuyOrder, openCashOut } = usePredictOrderFlow();
  const [rulesTarget, setRulesTarget] = useState<RulesTarget>(null);
  if (topChart?.eventId !== event.id) {
    setTopChart({
      eventId: event.id,
      marketIds: selectTopChartMarkets(event.markets).map(
        (market) => market.id,
      ),
    });
  }
  const prevTopChartMarketsRef = useRef<readonly PredictMarket[]>(NO_MARKETS);
  const topChartMarkets = useMemo(() => {
    const next = (topChart?.marketIds ?? []).flatMap((marketId) => {
      const market = event.markets.find(
        (candidate) => candidate.id === marketId,
      );
      return market ? [market] : [];
    });
    const previous = prevTopChartMarketsRef.current;
    if (
      previous.length === next.length &&
      previous.every((market, index) => market === next[index])
    ) {
      return previous;
    }
    prevTopChartMarketsRef.current = next;
    return next;
  }, [event.markets, topChart]);
  const prevWinnerQuotesRef = useRef<WinnerQuotes | undefined>(undefined);
  const winnerQuotes = useMemo(() => {
    const next = findWinnerMarketQuotes(event);
    const previous = prevWinnerQuotesRef.current;
    if (previous && next) {
      const isSame =
        previous.away.market === next.away.market &&
        previous.away.outcome === next.away.outcome &&
        previous.home.market === next.home.market &&
        previous.home.outcome === next.home.outcome &&
        previous.draw?.market === next.draw?.market &&
        previous.draw?.outcome === next.draw?.outcome;
      if (isSame) {
        return previous;
      }
    }
    prevWinnerQuotesRef.current = next;
    return next;
  }, [event]);
  const marketGroupCache = useRef<{
    markets: readonly PredictMarket[];
    projection: readonly MarketGroupProjection[];
  } | null>(null);
  const liveMarkets = event.markets;
  // The header only needs which Market to chart. Reuse the grouping across
  // quotes and swap in the quoted Market instead of regrouping the Event.
  const marketProjection = useMemo(() => {
    const markets = liveMarkets;
    const cached = marketGroupCache.current;
    const projection = cached
      ? refreshMarketGroupProjection(cached.markets, cached.projection, markets)
      : createMarketGroupProjection(markets);
    marketGroupCache.current = { markets, projection };
    return projection;
  }, [liveMarkets]);
  useEffect(() => {
    setRulesTarget(null);
  }, [event.id]);
  const { trackInteraction } = useEventScreenAnalytics();
  const handleEventRulesPress = useCallback(() => {
    trackInteraction('rules_opened', { rules_scope: 'event' });
    setRulesTarget({ type: 'event' });
  }, [trackInteraction]);
  const handleMarketRulesPress = useCallback(
    (market: PredictMarket) => {
      trackInteraction('rules_opened', {
        rules_scope: 'market',
        market_id: market.id,
      });
      setRulesTarget({ type: 'market', marketId: market.id });
    },
    [trackInteraction],
  );
  const handleRulesClose = useCallback(() => {
    setRulesTarget(null);
  }, []);
  const { handleSharePress } = usePredictNextEventShare({
    venueId: event.venueId,
    eventId: event.id,
  });
  const handlePositionCashOut = useCallback(
    (position: PredictPosition) => {
      openCashOut(position, liveEventRef.current, 'event_position_card');
    },
    [openCashOut],
  );
  const handleMarketOrder = useCallback(
    (market: PredictMarket, outcome: (typeof market.outcomes)[number]) => {
      openBuyOrder(liveEventRef.current, market, outcome, 'event_market_card');
    },
    [openBuyOrder],
  );

  const eventRules = event.rules?.trim();
  const onEventRulesPress = eventRules ? handleEventRulesPress : undefined;
  const isGameEvent = Boolean(getEventGame(event));
  const historyMarket = getHistoryMarket(event, marketProjection);
  const rulesMarket =
    rulesTarget?.type === 'market'
      ? event.markets.find((market) => market.id === rulesTarget.marketId)
      : undefined;

  return (
    <>
      <EventScreenChrome
        header={
          isGameEvent ? (
            <EventTitleHeader
              title={event.title}
              onBack={onBack}
              onRulesPress={onEventRulesPress}
              onSharePress={handleSharePress}
            />
          ) : (
            <StandardEventHeader
              event={event}
              onBack={onBack}
              onRulesPress={onEventRulesPress}
              onSharePress={handleSharePress}
            />
          )
        }
      >
        <EventMarketList
          event={event}
          onOrder={handleMarketOrder}
          onRulesPress={handleMarketRulesPress}
          onCashOut={handlePositionCashOut}
          onVisibleMarketIdsChange={setListMarketIds}
        >
          <EventLoadedHeader
            event={event}
            winnerQuotes={winnerQuotes}
            historyMarket={historyMarket}
            topChartMarkets={topChartMarkets}
          />
        </EventMarketList>
      </EventScreenChrome>
      <RulesBottomSheet
        isVisible={rulesTarget !== null}
        eventRules={eventRules}
        market={rulesMarket}
        settlementSources={event.settlementSources}
        onClose={handleRulesClose}
      />
    </>
  );
};

/**
 * The Event route: reads the Event, handles loading, errors and Back, and
 * shows the composition for the Event's kind. An Up/Down window (a Kalshi
 * Event with a parsed `window`) gets the Up/Down page; everything else the
 * standard Event screen.
 */
const PredictEventRoute = (): React.ReactElement => {
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
  const { venueId, eventId, titleSnapshot, resumeBuy } =
    useRoute<RouteProp<PredictNextStackParamList, 'PredictNextEvent'>>().params;
  // "Go to the next round" changes `eventId` on this screen: keep the round
  // on screen until the next one arrives instead of the loading state.
  const query = useEvent(venueId, eventId, { keepPreviousEvent: true });
  const { openBuyOrder } = usePredictOrderFlow();
  const queryClient = useQueryClient();
  const { refetch } = query;
  useEffect(() => {
    if (!resumeBuy || !navigation.isFocused()) {
      return undefined;
    }
    let cancelled = false;
    const resume = async (): Promise<void> => {
      // Invalidate the service cache too. A UI refetch alone can return the
      // Event from before setup, even after trading has stopped.
      await queryClient.invalidateQueries({
        queryKey: marketDataQueries.getEvent(venueId, eventId).queryKey,
        refetchType: 'none',
      });
      if (cancelled) {
        return;
      }
      const { data: event } = await refetch({ throwOnError: true });
      if (
        cancelled ||
        !navigation.isFocused() ||
        event?.id !== eventId ||
        event.venueId !== venueId
      ) {
        return;
      }
      navigation.setParams({ resumeBuy: undefined });
      const market = event.markets.find(({ id }) => id === resumeBuy.marketId);
      const outcome = market?.outcomes.find(
        ({ side }) => side === resumeBuy.side,
      );
      if (market && outcome && isOutcomeTradeable(market, outcome)) {
        openBuyOrder(event, market, outcome, 'event_market_card');
      }
    };
    resume().catch(() => {
      // Leave the Event open for manual selection; never fall back to cached prices.
      if (!cancelled) {
        navigation.setParams({ resumeBuy: undefined });
      }
    });
    return (): void => {
      cancelled = true;
    };
  }, [
    eventId,
    navigation,
    openBuyOrder,
    queryClient,
    refetch,
    resumeBuy,
    venueId,
  ]);
  const [hasBlockingError, setHasBlockingError] = useState(false);
  const upDownWindow = useEventWindow(query.data);
  usePredictNextMeasurement({
    traceName: TraceName.PredictNextEventView,
    conditions: [!query.isLoading],
    debugContext: {
      hasEvent: Boolean(query.data),
      error: query.isError,
      marketCount: query.data?.markets.length ?? 0,
      isUpDown: Boolean(upDownWindow),
    },
  });
  const viewedEventId = query.data?.id;
  useEffect(() => {
    if (viewedEventId !== undefined) {
      markPredictEventViewed(venueId, viewedEventId);
    }
  }, [venueId, viewedEventId]);
  useEffect(() => {
    if (query.isError) {
      setHasBlockingError(true);
    } else if (query.data) {
      setHasBlockingError(false);
    }
  }, [query.data, query.isError]);
  const handleBack = useCallback(
    () =>
      navigation.canGoBack()
        ? navigation.goBack()
        : navigation.navigate(PredictNextRoutes.HOME),
    [navigation],
  );
  // The standard screen reports its view from the Market list, which owns
  // the active tab. The error state and the Up/Down page, which has no tabs,
  // report here.
  const { reportView, reportAssetView, reportError } =
    useEventScreenAnalytics();
  const shownEvent = query.data;
  const shownEventRef = useRef(shownEvent);
  shownEventRef.current = shownEvent;
  useEffect(() => {
    if (shownEventRef.current) {
      reportAssetView(shownEventRef.current);
    }
  }, [viewedEventId, reportAssetView]);
  const isErrorShown = !shownEvent && (query.isError || hasBlockingError);
  useEffect(() => {
    if (isErrorShown) {
      reportError(eventId);
    }
  }, [eventId, isErrorShown, reportError]);
  const isUpDown = Boolean(upDownWindow);
  useEffect(() => {
    if (isUpDown && shownEventRef.current) {
      reportView(shownEventRef.current, 'up_down');
    }
  }, [isUpDown, shownEvent?.id, reportView]);

  if (query.data) {
    return upDownWindow ? (
      <UpDownEventContent
        event={query.data}
        titleSnapshot={titleSnapshot}
        onBack={handleBack}
      />
    ) : (
      <StandardEventContent
        key={query.data.id}
        event={query.data}
        onBack={handleBack}
      />
    );
  }

  if (query.isError || hasBlockingError) {
    return (
      <EventScreenLayout title={titleSnapshot} onBack={handleBack}>
        <Box className="gap-6">
          <Box
            testID={PredictEventScreenTestIds.ERROR}
            className="items-start gap-3 py-4"
          >
            <Text
              testID={PredictEventScreenTestIds.ERROR_MESSAGE}
              variant={TextVariant.BodyMd}
            >
              {strings('predict.event.unable_to_load')}
            </Text>
            <Button
              testID={PredictEventScreenTestIds.RETRY}
              variant={ButtonVariant.Tertiary}
              isDisabled={query.isFetching}
              isLoading={query.isFetching}
              onPress={() => query.refetch()}
            >
              {strings('predict.error.retry')}
            </Button>
          </Box>
        </Box>
      </EventScreenLayout>
    );
  }

  return (
    <EventScreenLayout title={titleSnapshot} onBack={handleBack}>
      <EventLoadingHeader />
    </EventScreenLayout>
  );
};

export const PredictEventScreen = (): React.ReactElement => (
  <EventScreenAnalyticsProvider>
    <PredictEventRoute />
  </EventScreenAnalyticsProvider>
);
