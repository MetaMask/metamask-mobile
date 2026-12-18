import { useCallback } from 'react';
import { Linking } from 'react-native';
import { useDispatch } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { setHeadlessOrderContext } from '../../../../core/Engine/controllers/ramps-controller/headlessOrderContextRegistry';
import Logger from '../../../../util/Logger';
import { resetWithRoutes } from '../../../../util/navigation/navUtils';
import Device from '../../../../util/device';

import {
  closeSession,
  failSession,
  getSession,
} from '../headless/sessionRegistry';
import { dismissHeadlessFlow } from '../headless/headlessEntryNavigation';
import { handleHeadlessCheckoutCallback } from '../headless/handleHeadlessCheckoutCallback';
import { getCheckoutContext } from '../utils/buildQuoteWithRedirectUrl';
import { extractOrderCode } from '../utils/extractOrderCode';
import { getNavigateAfterExternalBrowserRoutes } from '../utils/rampsNavigation';

import { useRampsController } from './useRampsController';

export interface OpenHostedBuyWidgetParams {
  url: string;
  redirectUrl: string;
  providerCode: string;
  orderId?: string | null;
  walletAddress?: string | null;
  chainId?: string;
  /**
   * When set, the hosted widget was opened from a headless buy session.
   * Instead of resetting the ramp stack to `BuildQuote` (not registered in
   * `HEADLESS_ENTRY`) or `RAMPS_ORDER_DETAILS`, the hook terminates the
   * headless session and dismisses the transparent modal.
   */
  headlessSessionId?: string;
}

export interface UseOpenHostedBuyWidgetResult {
  /** Opens the widget in the OS browser, registers the precreated order, and navigates back on close. */
  openHostedBuyWidget: (params: OpenHostedBuyWidgetParams) => Promise<void>;
}

export function useOpenHostedBuyWidget(): UseOpenHostedBuyWidgetResult {
  const navigation = useNavigation<AppNavigationProp>();
  const dispatch = useDispatch();
  const { addPrecreatedOrder, addOrder, getOrderFromCallback, userRegion } =
    useRampsController();
  const regionCode = userRegion?.regionCode;

  const navigateAfterExternalBrowser = useCallback(
    (opts: Parameters<typeof getNavigateAfterExternalBrowserRoutes>[0]) => {
      resetWithRoutes(navigation, {
        index: 0,
        routes: getNavigateAfterExternalBrowserRoutes(opts),
      });
    },
    [navigation],
  );

  const dismissActiveHeadlessFlow = useCallback(() => {
    dismissHeadlessFlow(navigation);
  }, [navigation]);

  const dismissHeadlessAfterCancel = useCallback(
    (sessionId: string) => {
      closeSession(sessionId, { reason: 'user_dismissed' });
      dismissActiveHeadlessFlow();
    },
    [dismissActiveHeadlessFlow],
  );

  // The OS browser sends no callback back to the app, so the consumer gets the
  // precreated order to poll; reporting a dismissal would drop a paid order.
  const completeHeadlessHandoff = useCallback(
    (sessionId: string, orderId: string | null, walletAddress: string) => {
      const session = getSession(sessionId);
      if (!session || !orderId || !walletAddress) {
        dismissHeadlessAfterCancel(sessionId);
        return;
      }
      const orderCode = extractOrderCode(orderId);
      setHeadlessOrderContext(orderCode, {
        rampSurface: session.params?.rampSurface,
        region: regionCode ?? '',
      });
      try {
        session.callbacks.onOrderCreated(orderCode);
      } catch (callbackError) {
        Logger.error(
          callbackError as Error,
          'useOpenHostedBuyWidget: onOrderCreated callback threw',
        );
      }
      closeSession(sessionId, { reason: 'completed' });
      dismissActiveHeadlessFlow();
    },
    [dismissActiveHeadlessFlow, dismissHeadlessAfterCancel, regionCode],
  );

  const completeHeadlessCallback = useCallback(
    async ({
      sessionId,
      callbackUrl,
      providerCode,
      walletAddress,
    }: {
      sessionId: string;
      callbackUrl: string;
      providerCode: string;
      walletAddress: string;
    }) => {
      const session = getSession(sessionId);
      if (!session || !walletAddress) {
        failSession(
          sessionId,
          new Error('External browser checkout completed without a wallet'),
        );
        dismissActiveHeadlessFlow();
        return;
      }
      try {
        await handleHeadlessCheckoutCallback({
          sessionId,
          session,
          providerCode,
          callbackUrl,
          walletAddress,
          headlessRampSurface: session.params?.rampSurface,
          regionCode,
          getOrderFromCallback,
          addOrder,
          dispatch,
          dismissActiveHeadlessFlow,
        });
      } catch (callbackError) {
        Logger.error(callbackError as Error, {
          message: 'useOpenHostedBuyWidget: error handling headless callback',
        });
        failSession(sessionId, callbackError);
        dismissActiveHeadlessFlow();
      }
    },
    [
      addOrder,
      dismissActiveHeadlessFlow,
      dispatch,
      getOrderFromCallback,
      regionCode,
    ],
  );

  const openHostedBuyWidget = useCallback(
    async ({
      url,
      redirectUrl,
      providerCode,
      orderId,
      walletAddress,
      chainId,
      headlessSessionId,
    }: OpenHostedBuyWidgetParams) => {
      const { network, effectiveWallet, effectiveOrderId } = getCheckoutContext(
        { chainId },
        walletAddress,
        orderId,
      );

      if (effectiveOrderId && effectiveWallet && network) {
        addPrecreatedOrder({
          orderId: effectiveOrderId,
          providerCode,
          walletAddress: effectiveWallet,
          chainId: network,
        });
      }

      const inAppBrowserAvailable =
        !Device.isAndroid() && (await InAppBrowser.isAvailable());

      if (!inAppBrowserAvailable) {
        await Linking.openURL(url);
        if (headlessSessionId) {
          completeHeadlessHandoff(
            headlessSessionId,
            effectiveOrderId,
            effectiveWallet,
          );
          return;
        }
        navigateAfterExternalBrowser({ returnDestination: 'buildQuote' });
        return;
      }

      try {
        const result = await InAppBrowser.openAuth(url, redirectUrl);
        const callbackUrl = result.type === 'success' ? result.url : undefined;

        if (headlessSessionId) {
          if (callbackUrl) {
            await completeHeadlessCallback({
              sessionId: headlessSessionId,
              callbackUrl,
              providerCode,
              walletAddress: effectiveWallet,
            });
          } else {
            dismissHeadlessAfterCancel(headlessSessionId);
          }
          return;
        }

        if (!callbackUrl || !effectiveWallet) {
          navigateAfterExternalBrowser({ returnDestination: 'buildQuote' });
          return;
        }

        navigateAfterExternalBrowser({
          returnDestination: 'order',
          callbackUrl,
          providerCode,
          walletAddress: effectiveWallet,
        });
      } finally {
        InAppBrowser.closeAuth();
      }
    },
    [
      addPrecreatedOrder,
      completeHeadlessCallback,
      completeHeadlessHandoff,
      dismissHeadlessAfterCancel,
      navigateAfterExternalBrowser,
    ],
  );

  return { openHostedBuyWidget };
}

export default useOpenHostedBuyWidget;
