import type { AnyAction, Dispatch } from 'redux';
import type { RampsOrder } from '@metamask/ramps-controller';
import Logger from '../../../../util/Logger';
import { protectWalletModalVisible } from '../../../../actions/user';
import {
  emitOrderConfirmedAnalyticsFromCallback,
  emitTerminalOrderAnalyticsFromCallback,
  isTerminalOrderStatus,
} from '../../../../core/Engine/controllers/ramps-controller/event-handlers/analytics';
import { setHeadlessOrderContext } from '../../../../core/Engine/controllers/ramps-controller/headlessOrderContextRegistry';
import type { RampSurface } from '../types/depositAnalytics';
import { closeSession } from './sessionRegistry';
import type { HeadlessSession } from './types';

export interface HandleHeadlessCheckoutCallbackParams {
  sessionId: string;
  session: HeadlessSession;
  providerCode: string;
  callbackUrl: string;
  walletAddress: string;
  headlessRampSurface: RampSurface | undefined;
  regionCode: string | undefined;
  getOrderFromCallback: (
    providerCode: string,
    callbackUrl: string,
    walletAddress: string,
  ) => Promise<RampsOrder>;
  addOrder: (order: RampsOrder) => void;
  dispatch: Dispatch<AnyAction>;
  dismissActiveHeadlessFlow: () => void;
}

/**
 * Headless checkout callback: fetch order, emit mid/terminal analytics, notify
 * consumer, and tear down the session. Caller must gate on session presence.
 */
export async function handleHeadlessCheckoutCallback({
  sessionId,
  session,
  providerCode,
  callbackUrl,
  walletAddress,
  headlessRampSurface,
  regionCode,
  getOrderFromCallback,
  addOrder,
  dispatch,
  dismissActiveHeadlessFlow,
}: HandleHeadlessCheckoutCallbackParams): Promise<void> {
  const rampsOrder = await getOrderFromCallback(
    providerCode,
    callbackUrl,
    walletAddress,
  );
  if (!rampsOrder) {
    throw new Error('Order could not be retrieved from callback');
  }
  addOrder(rampsOrder);

  // TRAM-3623/3691: carry headless context for terminal RAMPS_TRANSACTION_FAILED.
  setHeadlessOrderContext(rampsOrder.providerOrderId, {
    rampSurface: headlessRampSurface,
    region: regionCode ?? '',
  });

  // TRAM-3738 / TRAM-3691: headless callback skips OrderDetails.
  if (isTerminalOrderStatus(rampsOrder.status)) {
    emitTerminalOrderAnalyticsFromCallback(rampsOrder);
  } else {
    emitOrderConfirmedAnalyticsFromCallback(rampsOrder, {
      rampType: 'HEADLESS',
      rampSurface: headlessRampSurface,
      region: regionCode,
    });
  }

  dispatch(protectWalletModalVisible());
  try {
    session.callbacks.onOrderCreated(rampsOrder.providerOrderId);
  } catch (callbackError) {
    Logger.error(
      callbackError as Error,
      'UnifiedCheckout: onOrderCreated callback threw',
    );
  }
  closeSession(sessionId, { reason: 'completed' });
  dismissActiveHeadlessFlow();
}
