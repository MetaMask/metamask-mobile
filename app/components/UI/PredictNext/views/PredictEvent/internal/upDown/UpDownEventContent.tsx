import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { getEventLiveWindow } from '../../../../events/window';
import { useEventWithLiveData } from '../../../../hooks/useEventWithLiveData';
import type { LiveMarketWatchScope } from '../../../../hooks/useEventsWithLiveData';
import type { PredictNextStackParamList } from '../../../../navigation/types';
import { marketDataQueries } from '../../../../queries/marketDataQueries';
import type {
  PredictEvent,
  PredictMarket,
  PredictOutcome,
  PredictPosition,
} from '../../../../types';
import { usePredictOrderFlow } from '../../../PredictOrderFlow';
import { StandardEventHeader } from '../EventHeaders';
import { EventScreenChrome } from '../EventScreenChrome';
import RulesBottomSheet from '../RulesBottomSheet';
import { usePredictNextEventShare } from '../usePredictNextEventShare';
import WindowSettlementSheet from '../WindowSettlementSheet';
import { UpDownEventBody } from './UpDownEventBody';
import { useTrackEventInteraction } from '../eventAnalytics';

const NO_MARKET_IDS: readonly PredictMarket['id'][] = [];

export interface UpDownEventContentProps {
  /** The Event as read from the backend. Its window decided this page. */
  event: PredictEvent;
  titleSnapshot?: string;
  onBack: () => void;
}

/**
 * The Event screen for an Up/Down window: its header with the end time and
 * the settlement info, the Up/Down page, and its two sheets. Live prices
 * follow the window's one Market only.
 */
export const UpDownEventContent = ({
  event,
  titleSnapshot,
  onBack,
}: UpDownEventContentProps): React.ReactElement | null => {
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
  const queryClient = useQueryClient();
  const { openBuyOrder, openCashOut } = usePredictOrderFlow();
  const windowMarketId = getEventLiveWindow(event)?.market.id;
  const marketScope = useMemo<LiveMarketWatchScope>(
    () => ({
      type: 'visible',
      marketIds: windowMarketId ? [windowMarketId] : NO_MARKET_IDS,
    }),
    [windowMarketId],
  );
  const liveEvent =
    useEventWithLiveData(event.venueId, event, { marketScope }) ?? event;
  const liveEventRef = useRef(liveEvent);
  liveEventRef.current = liveEvent;
  const liveWindow = useMemo(() => getEventLiveWindow(liveEvent), [liveEvent]);

  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [isSettlementInfoOpen, setIsSettlementInfoOpen] = useState(false);
  useEffect(() => {
    setIsRulesOpen(false);
    setIsSettlementInfoOpen(false);
  }, [event.id]);

  const trackInteraction = useTrackEventInteraction();
  const handleRulesPress = useCallback(() => {
    trackInteraction('rules_opened', { rules_scope: 'event' });
    setIsRulesOpen(true);
  }, [trackInteraction]);
  const handleRulesClose = useCallback(() => setIsRulesOpen(false), []);
  const { handleSharePress } = usePredictNextEventShare({
    venueId: liveEvent.venueId,
    eventId: liveEvent.id,
  });
  const handleSettlementInfoPress = useCallback(() => {
    trackInteraction('settlement_info_opened');
    setIsSettlementInfoOpen(true);
  }, [trackInteraction]);
  const handleSettlementInfoClose = useCallback(
    () => setIsSettlementInfoOpen(false),
    [],
  );
  // `refetch()` would be answered from PredictMarketDataService's own cache
  // (60 s stale time). Invalidating marks that cache stale too, so the read
  // reaches the backend.
  const handleRefresh = useCallback(
    async () =>
      queryClient.invalidateQueries({
        queryKey: marketDataQueries.getEvent(event.venueId, event.id).queryKey,
      }),
    [event.id, event.venueId, queryClient],
  );
  /** Moves the screen to the next Up/Down window in place, as the Polymarket
   * Up/Down page moves to the live window, so Back still leaves the Event. */
  const handleNextRound = useCallback(
    (nextEventId: PredictEvent['id']) => {
      // The next round's Predict Event Viewed carries its new event_id.
      trackInteraction('next_round_opened');
      navigation.setParams({
        eventId: nextEventId,
        titleSnapshot: liveEventRef.current.title || titleSnapshot,
      });
    },
    [navigation, titleSnapshot, trackInteraction],
  );
  const handleOrder = useCallback(
    (market: PredictMarket, outcome: PredictOutcome) => {
      openBuyOrder(liveEventRef.current, market, outcome, 'up_down_card');
    },
    [openBuyOrder],
  );
  const handleCashOut = useCallback(
    (position: PredictPosition) => {
      openCashOut(position, liveEventRef.current, 'up_down_card');
    },
    [openCashOut],
  );

  if (!liveWindow) {
    return null;
  }
  const eventRules = liveEvent.rules?.trim();

  return (
    <>
      <EventScreenChrome
        header={
          <StandardEventHeader
            event={liveEvent}
            window={{
              endsAt: liveWindow.endsAt,
              onInfoPress: handleSettlementInfoPress,
            }}
            onBack={onBack}
            onRulesPress={eventRules ? handleRulesPress : undefined}
            onSharePress={handleSharePress}
          />
        }
      >
        <UpDownEventBody
          key={liveEvent.id}
          event={liveEvent}
          liveWindow={liveWindow}
          onOrder={handleOrder}
          onCashOut={handleCashOut}
          onRefresh={handleRefresh}
          onNextRound={handleNextRound}
        />
      </EventScreenChrome>
      <RulesBottomSheet
        isVisible={isRulesOpen}
        eventRules={eventRules}
        settlementSources={liveEvent.settlementSources}
        onClose={handleRulesClose}
      />
      <WindowSettlementSheet
        isVisible={isSettlementInfoOpen}
        window={liveWindow.window}
        onClose={handleSettlementInfoClose}
      />
    </>
  );
};
