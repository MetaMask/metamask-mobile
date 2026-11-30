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
import { EventPositionCard } from '../EventPositionCard';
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
import { UpDownResult } from './UpDownResult';
import { useIsWindowOver } from './useIsWindowOver';
import { useWindowResultRefresh } from './useWindowResultRefresh';

const positionTestIds = ({ marketId, side }: PredictPosition) => ({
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

  const isWindowOver = useIsWindowOver(endsAt);
  const phase = getUpDownPagePhase(market, isWindowOver);
  // A window opened after its close has no live series to show: the server
  // released it. Do not hold a watch that can only fail.
  const [isEndedOnOpen] = useState(() => phase !== 'live');

  useWindowResultRefresh(
    shouldRefreshOpenWindow(phase, windowInfo.priceToBeat, market.status),
    onRefresh,
  );
  // Kalshi can determine the result before the backend stores the settled
  // price, so a resolved window keeps reading until the Final price arrives.
  useWindowResultRefresh(
    shouldRefreshWindowResult(phase, windowInfo.settledPrice),
    onRefresh,
  );

  const isOver = phase !== 'live';
  const isResolved = phase === 'resolved';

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

  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    Promise.all([onRefresh(), refreshPositions()])
      .catch(() => undefined)
      .finally(() => setIsRefreshing(false));
  }, [onRefresh, refreshPositions]);

  const nextEventId = windowInfo.next?.eventId;
  const nextOpensAt = windowInfo.next?.opensAt;
  // An old window links to the window right after it, which may be over too.
  // Offer no walk through old rounds, and drop the button if that round also
  // closes while this screen stays open.
  const nextEndsAt = useMemo(() => {
    const length = Date.parse(endsAt) - Date.parse(startsAt);
    const nextEndMs = Date.parse(nextOpensAt ?? '') + length;
    return length > 0 && Number.isFinite(nextEndMs)
      ? new Date(nextEndMs).toISOString()
      : '';
  }, [endsAt, startsAt, nextOpensAt]);
  const isNextRoundOver = useIsWindowOver(nextEndsAt);
  const handleNextRound = useMemo(
    () =>
      nextEventId && !isNextRoundOver
        ? () => onNextRound(nextEventId)
        : undefined,
    [nextEventId, isNextRoundOver, onNextRound],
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
        {phase === 'live' ? <UpDownCountdown endsAt={endsAt} /> : null}
        <UpDownLiveSection
          event={event}
          liveWindow={liveWindow}
          isOver={isOver}
          isResolved={isResolved}
          isEndedOnOpen={isEndedOnOpen}
          chartHeight={chartHeight}
          isStaticChart={isStaticChart}
        />
        {isOver ? <UpDownResult market={market} /> : null}
        {positions.length > 0 ? (
          <Box twClassName="gap-3" testID={UpDownEventBodyTestIds.POSITIONS}>
            <Text variant={TextVariant.HeadingSm} fontWeight={FontWeight.Bold}>
              {strings('predict_next.event.your_positions')}
            </Text>
            {positionRows.map(({ position, testIds }) => (
              <EventPositionCard
                key={`${position.marketId}:${position.side}`}
                position={position}
                market={event.markets.find(
                  (candidate) => candidate.id === position.marketId,
                )}
                isPrivacyMode={isPrivacyMode}
                isUpDown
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
