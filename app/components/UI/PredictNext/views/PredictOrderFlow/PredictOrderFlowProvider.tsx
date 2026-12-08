import BigNumber from 'bignumber.js';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

import { useNavigation } from '@react-navigation/native';
import { v4 as uuidv4 } from 'uuid';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { hasViewedPredictEvent } from '../../analytics/predictSession';
import type { PredictOrderOriginComponent } from '../../analytics/sharedProperties';
import { usePredictAnalytics } from '../../analytics/usePredictAnalytics';
import type { PredictVisitEntry } from '../../analytics/visitEntry';
import {
  canPerformVenueAction,
  useVenueCapabilities,
} from '../../capabilities';
import { formatThresholdLine } from '../../events/shared/formatting';
import { usePredictNextDepositAvailable } from '../../funding';
import { PredictNextRoutes } from '../../navigation/routes';
import type {
  PredictEvent,
  PredictMarket,
  PredictOutcome,
  PredictPosition,
} from '../../types';
import { getEntryTitle, getOutcomeName } from '../../utils/entryCopy';

import {
  getOrderEventDetails,
  type PredictOrderSubject,
} from './analytics/orderAnalytics';
import {
  getOrderRetryKey,
  takeFailedOrderAttempt,
} from './analytics/orderResultReporter';
import type { OrderSheetAnalytics } from './analytics/useOrderSheetAnalytics';
import {
  PredictOrderFlowSheet,
  type PredictOrderFlowIntent,
} from './internal/PredictOrderFlowSheet';

interface OpenOrderFlow {
  /** Distinguishes each opening, so support is checked per intent. */
  id: number;
  intent: PredictOrderFlowIntent;
  analytics: OrderSheetAnalytics;
}

interface PredictOrderFlowContextValue {
  /** Opens a buy Order sheet for an Outcome of a canonical Event Market.
   * `origin` is the card or surface that opened it (`predict_component`). */
  openBuyOrder: (
    event: PredictEvent,
    market: PredictMarket,
    outcome: PredictOutcome,
    origin: PredictOrderOriginComponent,
  ) => void;
  /** Opens a Cash Out (sell) Order sheet for a held Position, preferring
   * live Event metadata when the caller already presents that Event. */
  openCashOut: (
    position: PredictPosition,
    event: PredictEvent | undefined,
    origin: PredictOrderOriginComponent,
  ) => void;
}

/** What a buy is about, as the sheet opens. */
const createBuySubject = (
  event: PredictEvent,
  market: PredictMarket,
  outcome: PredictOutcome,
): PredictOrderSubject => ({
  order_action: 'buy',
  ...getOrderEventDetails(event),
  market_id: market.id,
  market_title: market.question,
  outcome_id: outcome.id,
  outcome_side: outcome.side,
  outcome_label: outcome.label,
  ...(outcome.gameSelection ? { game_selection: outcome.gameSelection } : {}),
});

/** What a Cash Out is about, as the sheet opens. */
const createCashOutSubject = (
  position: PredictPosition,
  event: PredictEvent | undefined,
  heldShareCount: number,
): PredictOrderSubject => {
  const market = event?.markets.find(
    (candidate) => candidate.id === position.marketId,
  );
  const outcome = market?.outcomes.find(
    (candidate) => candidate.side === position.side,
  );
  return {
    order_action: 'sell',
    ...(event
      ? getOrderEventDetails(event)
      : position.context
        ? {
            event_id: position.context.eventId,
            event_title: position.context.eventTitle,
          }
        : {}),
    market_id: position.marketId,
    market_title: market?.question ?? position.context?.marketQuestion,
    outcome_id: outcome?.id,
    outcome_side: position.side,
    outcome_label: outcome?.label ?? position.context?.outcomeLabel,
    ...(outcome?.gameSelection
      ? { game_selection: outcome.gameSelection }
      : {}),
    held_share_count: heldShareCount,
  };
};

/**
 * The Outcome as the Order sheet names it. A threshold line's Outcome is just
 * "Yes" or "No", so it also names the line: "Yes · Josh Jacobs · 60+".
 */
const orderOutcomeLabel = (
  market: PredictMarket,
  outcome: PredictOutcome,
): string => {
  const line = formatThresholdLine(market);
  return line
    ? strings('predict.market_groups.threshold_order_outcome', {
        outcome: outcome.label,
        line,
      })
    : outcome.label;
};

/** Contracts available to sell from a Position's decimal share count: the
 * exact holding, in the venue's hundredths, so a fraction is never stranded. */
const sellableContracts = (shares: PredictPosition['shares']): number => {
  const count = new BigNumber(shares).decimalPlaces(2, BigNumber.ROUND_FLOOR);
  return count.isFinite() && count.isGreaterThan(0) ? count.toNumber() : 0;
};

const createBuyOrderIntent = (
  event: PredictEvent,
  market: PredictMarket,
  outcome: PredictOutcome,
): PredictOrderFlowIntent => ({
  action: 'buy',
  eventId: event.id,
  venueId: event.venueId,
  marketId: market.id,
  side: outcome.side,
  outcomeLabel: orderOutcomeLabel(market, outcome),
  eventTitle: event.title,
  eventImageUrl: event.imageUrl,
  askPrice: outcome.askPrice,
  fractionalTradingEnabled: market.fractionalTradingEnabled,
});

const createCashOutIntent = (
  position: PredictPosition,
  event?: PredictEvent,
): PredictOrderFlowIntent => {
  const market = event?.markets.find(
    (candidate) => candidate.id === position.marketId,
  );
  const outcome = market?.outcomes.find(
    (candidate) => candidate.side === position.side,
  );
  return {
    action: 'sell',
    eventId: event ? event.id : position.context?.eventId,
    venueId: event ? event.venueId : position.venueId,
    marketId: position.marketId,
    side: position.side,
    outcomeLabel:
      (market && outcome && orderOutcomeLabel(market, outcome)) ??
      getOutcomeName(position.side, position.context),
    eventTitle: event ? event.title : getEntryTitle(position.context),
    eventImageUrl: event ? event.imageUrl : position.context?.imageUrl,
    bidPrice: outcome?.bidPrice,
    maxContracts: sellableContracts(position.shares),
  };
};

/**
 * Opens the sheet only for an action the intent's Venue supports. Unknown,
 * missing, or malformed capabilities close the flow instead. Support is
 * checked when the sheet opens and then held, so a catalog refresh cannot
 * tear down an Order mid-commit; the backend authorizes the Commit anyway.
 */
const SupportedOrderFlowSheet = ({
  intent,
  analytics,
  onClose,
}: {
  intent: PredictOrderFlowIntent;
  analytics: OrderSheetAnalytics;
  onClose: () => void;
}) => {
  const capabilities = useVenueCapabilities(intent.venueId);
  const supported = canPerformVenueAction(capabilities, intent.action);
  const [admitted, setAdmitted] = useState(supported);
  if (supported && !admitted) {
    setAdmitted(true);
  }
  const rejected = !admitted && capabilities.status !== 'loading';
  // The provider wraps the PredictNext stack, so the deposit is reached
  // through the Predict root route.
  const navigation = useNavigation<AppNavigationProp>();
  const canDeposit = usePredictNextDepositAvailable(intent.venueId);
  const openDeposit = useCallback(() => {
    onClose();
    navigation.navigate(Routes.PREDICT.ROOT, {
      screen: PredictNextRoutes.DEPOSIT,
      params: {
        venueId: intent.venueId,
        sourceSurface: 'order_insufficient_balance',
      },
    });
  }, [intent.venueId, navigation, onClose]);

  useEffect(() => {
    if (rejected) {
      onClose();
    }
  }, [onClose, rejected]);

  return admitted ? (
    <PredictOrderFlowSheet
      intent={intent}
      analytics={analytics}
      service={Engine.context.PredictOrderService}
      onClose={onClose}
      onAddFunds={canDeposit ? openDeposit : undefined}
    />
  ) : null;
};

const PredictOrderFlowContext =
  createContext<PredictOrderFlowContextValue | null>(null);

/**
 * Composition point for the Order Flow: owns the one shared preview sheet.
 * Every Yes/No Outcome entry point (Event Screen buttons, Event cards) opens
 * the same flow. The Order workflow service is the Engine-registered
 * PredictOrderService — adapter composition lives at the Engine composition
 * root, never in product modules (see docs/architecture.md).
 */
export const PredictOrderFlowProvider = ({
  children,
  fallbackEntry,
}: {
  children: React.ReactNode;
  /** How a surface outside Predict (wallet homepage, Explore) was entered,
   * for orders opened there with no Predict visit. */
  fallbackEntry?: PredictVisitEntry;
}) => {
  const [open, setOpen] = useState<OpenOrderFlow | null>(null);
  const { capture } = usePredictAnalytics();

  // Captured as the sheet opens: the visit, the Venue, the origin and what
  // is traded, so every later status (results after a close or restart
  // included) carries them.
  const openIntent = useCallback(
    (
      intent: OpenOrderFlow['intent'],
      subject: PredictOrderSubject,
      origin: PredictOrderOriginComponent,
    ) => {
      const retryKey = getOrderRetryKey(
        intent.venueId,
        intent.marketId,
        intent.side,
      );
      const retryOf = takeFailedOrderAttempt(retryKey);
      const analytics: OrderSheetAnalytics = {
        tracker: capture({ component: origin, fallbackEntry }),
        properties: {
          ...subject,
          order_attempt_id: uuidv4(),
          ...(retryOf ? { retry_of_order_attempt_id: retryOf } : {}),
          has_viewed_event_screen: hasViewedPredictEvent(
            intent.venueId,
            subject.event_id,
          ),
        },
        retryKey,
        heldShareCount: subject.held_share_count,
      };
      setOpen((current) => ({
        id: (current?.id ?? 0) + 1,
        intent,
        analytics,
      }));
    },
    [capture, fallbackEntry],
  );
  const openBuyOrder = useCallback(
    (
      event: PredictEvent,
      market: PredictMarket,
      outcome: PredictOutcome,
      origin: PredictOrderOriginComponent,
    ) => {
      openIntent(
        createBuyOrderIntent(event, market, outcome),
        createBuySubject(event, market, outcome),
        origin,
      );
    },
    [openIntent],
  );
  const openCashOut = useCallback(
    (
      position: PredictPosition,
      event: PredictEvent | undefined,
      origin: PredictOrderOriginComponent,
    ) => {
      const intent = createCashOutIntent(position, event);
      openIntent(
        intent,
        createCashOutSubject(
          position,
          event,
          intent.action === 'sell' ? intent.maxContracts : 0,
        ),
        origin,
      );
    },
    [openIntent],
  );
  const closeOrderFlow = useCallback(() => setOpen(null), []);

  const contextValue = React.useMemo(
    () => ({ openBuyOrder, openCashOut }),
    [openBuyOrder, openCashOut],
  );

  return (
    <PredictOrderFlowContext.Provider value={contextValue}>
      {children}
      {open ? (
        <SupportedOrderFlowSheet
          key={open.id}
          intent={open.intent}
          analytics={open.analytics}
          onClose={closeOrderFlow}
        />
      ) : null}
    </PredictOrderFlowContext.Provider>
  );
};

/** Expresses Order intent from any PredictNext surface. */
export const usePredictOrderFlow = (): PredictOrderFlowContextValue => {
  const context = useContext(PredictOrderFlowContext);
  if (!context) {
    throw new Error(
      'usePredictOrderFlow must be used within PredictOrderFlowProvider.',
    );
  }
  return context;
};
