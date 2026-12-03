import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

import { useNavigation } from '@react-navigation/native';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  canPerformVenueAction,
  useVenueCapabilities,
} from '../../capabilities';
import { formatThresholdLine } from '../../events/shared/formatting';
import { usePredictNextDepositAvailable } from '../../funding';
import { PredictNextRoutes } from '../../navigation/routes';
import { usePredictDepositLauncher } from '../PredictDeposit';
import type {
  PredictEvent,
  PredictMarket,
  PredictOutcome,
  PredictPosition,
} from '../../types';
import { getEntryTitle, getOutcomeName } from '../../utils/entryCopy';

import {
  PredictOrderFlowSheet,
  type PredictOrderFlowIntent,
} from './internal/PredictOrderFlowSheet';

interface OpenOrderFlow {
  /** Distinguishes each opening, so support is checked per intent. */
  id: number;
  intent: PredictOrderFlowIntent;
}

interface PredictOrderFlowContextValue {
  /** Opens a buy Order sheet for an Outcome of a canonical Event Market. */
  openBuyOrder: (
    event: PredictEvent,
    market: PredictMarket,
    outcome: PredictOutcome,
  ) => void;
  /** Opens a Cash Out (sell) Order sheet for a held Position, preferring
   * live Event metadata when the caller already presents that Event. */
  openCashOut: (position: PredictPosition, event?: PredictEvent) => void;
}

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

/** Whole contracts available to sell from a Position's decimal share count. */
const wholeContracts = (shares: PredictPosition['shares']): number => {
  const count = Math.floor(Number(shares));
  return Number.isFinite(count) && count > 0 ? count : 0;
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
    maxContracts: wholeContracts(position.shares),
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
  onClose,
}: {
  intent: PredictOrderFlowIntent;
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
  const openDepositScreen = useCallback(
    () =>
      navigation.navigate(Routes.PREDICT.ROOT, {
        screen: PredictNextRoutes.DEPOSIT,
        params: { venueId: intent.venueId },
      }),
    [intent.venueId, navigation],
  );
  const launchDeposit = usePredictDepositLauncher(intent.venueId, {
    openDepositScreen,
    stack: Routes.PREDICT.ROOT,
  });
  const openDeposit = useCallback(() => {
    onClose();
    launchDeposit();
  }, [launchDeposit, onClose]);

  useEffect(() => {
    if (rejected) {
      onClose();
    }
  }, [onClose, rejected]);

  return admitted ? (
    <PredictOrderFlowSheet
      intent={intent}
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
}: {
  children: React.ReactNode;
}) => {
  const [open, setOpen] = useState<OpenOrderFlow | null>(null);

  const openIntent = useCallback((intent: OpenOrderFlow['intent']) => {
    setOpen((current) => ({ id: (current?.id ?? 0) + 1, intent }));
  }, []);
  const openBuyOrder = useCallback(
    (event: PredictEvent, market: PredictMarket, outcome: PredictOutcome) => {
      openIntent(createBuyOrderIntent(event, market, outcome));
    },
    [openIntent],
  );
  const openCashOut = useCallback(
    (position: PredictPosition, event?: PredictEvent) => {
      openIntent(createCashOutIntent(position, event));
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
