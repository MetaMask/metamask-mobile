import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { RefreshControl, ScrollView, useWindowDimensions } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import {
  Box,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../../../locales/i18n';
import { useNetworkTier } from '../../../../../../../hooks/useNetworkTier';
import { selectPrivacyMode } from '../../../../../../../selectors/preferencesController';
import { getHardwareTier } from '../../../../../../../util/deviceCapability';
import { useTheme } from '../../../../../../../util/theme';
import type { PredictEventLiveWindow } from '../../../../events/window';
import { portfolioQueries } from '../../../../queries/portfolioQueries';
import type {
  PredictEvent,
  PredictMarket,
  PredictOutcome,
  PredictPosition,
} from '../../../../types';
import { EventMarketListTestIds } from '../EventMarketList.testIds';
import { useEventPositions } from '../useEventPositions';
import {
  getUpDownChartHeight,
  getUpDownPagePhase,
  shouldRefreshOpenWindow,
  shouldRefreshWindowResult,
} from './upDownModel';
import { UpDownActions } from './UpDownActions';
import { UpDownCountdown } from './UpDownCountdown';
import { UpDownEventBodyTestIds } from './UpDownEventBody.testIds';
import { UpDownLiveSection } from './UpDownLiveSection';
import {
  UpDownPositionCard,
  type UpDownPositionCardTestIds,
} from './UpDownPositionCard';
import { UpDownResult } from './UpDownResult';
import { useIsWindowOver } from './useIsWindowOver';
import { useWindowResultRefresh } from './useWindowResultRefresh';

const positionTestIds = ({
  marketId,
  side,
}: PredictPosition): UpDownPositionCardTestIds => ({
  root: EventMarketListTestIds.positionRow(marketId, side),
  value: EventMarketListTestIds.positionValue(marketId, side),
  pnl: EventMarketListTestIds.positionPnl(marketId, side),
  chance: EventMarketListTestIds.positionChance(marketId, side),
  result: EventMarketListTestIds.positionResult(marketId, side),
  buy: EventMarketListTestIds.positionBuy(marketId, side),
  cashOut: EventMarketListTestIds.positionCashOut(marketId, side),
});

export interface UpDownEventBodyProps {
  event: PredictEvent;
  liveWindow: PredictEventLiveWindow;
  onOrder: (market: PredictMarket, outcome: PredictOutcome) => void;
  onCashOut: (position: PredictPosition) => void;
  /** Reads the Event again (pull to refresh, and the wait for a result). */
  onRefresh: () => Promise<unknown>;
  /** Opens the window that follows this one. */
  onNextRound: (eventId: PredictEvent['id']) => void;
}

/**
 * The Event screen of an Up/Down window, composed like the Polymarket Up/Down
 * page: the live countdown, the price to beat beside the current price (the
 * 60-second average), the full live chart with a line at the price to beat,
 * the window's Positions, and an Up and a Down button under the page. After
 * the close it shows the final price and the result, and offers the next
 * round from `window.next`.
 *
 * Mount it with `key={event.id}`: a window watched from the start and a window
 * opened after its close behave differently (see `isEndedOnOpen`).
 */
export const UpDownEventBody = ({
  event,
  liveWindow,
  onOrder,
  onCashOut,
  onRefresh,
  onNextRound,
}: UpDownEventBodyProps) => {
  const tw = useTailwind();
  const { colors } = useTheme();
  const { height: screenHeight } = useWindowDimensions();
  const { window: windowInfo, market, startsAt, endsAt } = liveWindow;
  const isPrivacyMode = useSelector(selectPrivacyMode);
  const networkTier = useNetworkTier();
  // RAM is fixed for the process. An unknown network is never LOW.
  const [hardwareTier] = useState(getHardwareTier);
  const isStaticChart = hardwareTier === 'LOW' && networkTier !== null;

  // The close (and the open) come from a timer and from the countdown, which
  // reads the shared clock: whichever sees the time pass first.
  const [hasCountdownClosed, setHasCountdownClosed] = useState(false);
  const [hasCountdownOpened, setHasCountdownOpened] = useState(false);
  const markClosed = useCallback(() => setHasCountdownClosed(true), []);
  const markOpened = useCallback(() => setHasCountdownOpened(true), []);
  const isWindowOver = useIsWindowOver(endsAt) || hasCountdownClosed;
  const hasOpenTimePassed = useIsWindowOver(startsAt);
  const hasOpened =
    !Number.isFinite(Date.parse(startsAt)) ||
    hasOpenTimePassed ||
    hasCountdownOpened;
  const phase = getUpDownPagePhase(market, isWindowOver, hasOpened);
  const isOver = phase === 'closed' || phase === 'resolved';
  const isResolved = phase === 'resolved';
  // A window opened after its close has no live series to show: the server
  // released it. Do not hold a watch that can only fail.
  const [isEndedOnOpen] = useState(() => isOver);

  const queryClient = useQueryClient();
  const positions = useEventPositions(event, true);
  const positionRows = useMemo(
    () =>
      positions.map((position) => ({
        position,
        testIds: positionTestIds(position),
      })),
    [positions],
  );
  const chartHeight = getUpDownChartHeight(screenHeight, positions.length > 0);

  const refreshPositions = useCallback(async () => {
    if (networkTier === 'NONE') {
      return;
    }
    await queryClient.invalidateQueries({
      queryKey: portfolioQueries.getPositions(event.venueId, {}).family,
    });
  }, [event.venueId, networkTier, queryClient]);

  const hasOpenPosition = positions.some(
    (position) => position.status === 'open',
  );
  const hasRefreshedResolvedPositionsRef = useRef(false);
  useEffect(() => {
    if (
      !isResolved ||
      isEndedOnOpen ||
      !hasOpenPosition ||
      networkTier === 'NONE' ||
      hasRefreshedResolvedPositionsRef.current
    ) {
      return;
    }
    hasRefreshedResolvedPositionsRef.current = true;
    refreshPositions().catch(() => undefined);
  }, [
    isResolved,
    isEndedOnOpen,
    hasOpenPosition,
    networkTier,
    refreshPositions,
  ]);

  // One bounded read policy for the window: a new window's price to beat, the
  // result, then the settled price. After the close, each read also refreshes
  // Positions the portfolio has not settled yet.
  const isAwaitingResult = shouldRefreshWindowResult(
    phase,
    windowInfo.settledPrice,
  );
  const shouldRefreshPositionsRef = useRef(false);
  shouldRefreshPositionsRef.current = isOver && hasOpenPosition;
  const refreshWindow = useCallback(
    async () =>
      Promise.all([
        onRefresh(),
        shouldRefreshPositionsRef.current ? refreshPositions() : undefined,
      ]),
    [onRefresh, refreshPositions],
  );
  const windowRefresh = useWindowResultRefresh(
    shouldRefreshOpenWindow(phase, windowInfo.priceToBeat, market.status) ||
      isAwaitingResult,
    refreshWindow,
  );
  const { restart: restartWindowRefresh } = windowRefresh;

  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    restartWindowRefresh();
    Promise.all([onRefresh(), refreshPositions()])
      .catch(() => undefined)
      .finally(() => setIsRefreshing(false));
  }, [onRefresh, refreshPositions, restartWindowRefresh]);

  // The API gives the next round's id and open time, not its close, so the
  // page does not guess whether that round is over too: the next round's own
  // page shows its state.
  const nextEventId = windowInfo.next?.eventId;
  const handleNextRound = useMemo(
    () => (isOver && nextEventId ? () => onNextRound(nextEventId) : undefined),
    [isOver, nextEventId, onNextRound],
  );

  return (
    <Box twClassName="flex-1" testID={UpDownEventBodyTestIds.ROOT}>
      <ScrollView
        testID={UpDownEventBodyTestIds.SCROLL_VIEW}
        style={tw.style('flex-1')}
        contentContainerStyle={tw.style('gap-4 px-4 pt-3 pb-6')}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary.default}
            colors={[colors.primary.default]}
          />
        }
      >
        {phase === 'live' ? (
          <UpDownCountdown mode="live" until={endsAt} onEnd={markClosed} />
        ) : null}
        {phase === 'upcoming' ? (
          <UpDownCountdown
            mode="upcoming"
            until={startsAt}
            onEnd={markOpened}
          />
        ) : null}
        <UpDownLiveSection
          event={event}
          liveWindow={liveWindow}
          isOver={isOver}
          isResolved={isResolved}
          isEndedOnOpen={isEndedOnOpen}
          chartHeight={chartHeight}
          isStaticChart={isStaticChart}
        />
        {isOver ? (
          <UpDownResult
            market={market}
            isRefreshExhausted={isAwaitingResult && windowRefresh.isExhausted}
          />
        ) : null}
        {positions.length > 0 ? (
          <Box twClassName="gap-3" testID={UpDownEventBodyTestIds.POSITIONS}>
            <Text variant={TextVariant.HeadingSm} fontWeight={FontWeight.Bold}>
              {strings('predict_next.event.your_positions')}
            </Text>
            {positionRows.map(({ position, testIds }) => (
              <UpDownPositionCard
                key={`${position.marketId}:${position.side}`}
                position={position}
                market={event.markets.find(
                  (candidate) => candidate.id === position.marketId,
                )}
                isPrivacyMode={isPrivacyMode}
                isWindowOver={isOver}
                onOrder={onOrder}
                onCashOut={onCashOut}
                testIds={testIds}
              />
            ))}
          </Box>
        ) : null}
      </ScrollView>
      <UpDownActions
        eventTitle={event.title}
        market={market}
        endsAt={endsAt}
        isLive={phase === 'live'}
        onOrder={onOrder}
        onNextRound={handleNextRound}
      />
    </Box>
  );
};
