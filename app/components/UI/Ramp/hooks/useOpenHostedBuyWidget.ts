import { useCallback } from 'react';
import { Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import Logger from '../../../../util/Logger';
import { resetWithRoutes } from '../../../../util/navigation/navUtils';
import Device from '../../../../util/device';

import {
  closeSession,
  failSession,
  getSession,
} from '../headless/sessionRegistry';
import { dismissHeadlessFlow } from '../headless/headlessEntryNavigation';
import { getCheckoutContext } from '../utils/buildQuoteWithRedirectUrl';
import { getNavigateAfterExternalBrowserRoutes } from '../utils/rampsNavigation';

import { useRampsController } from './useRampsController';

function extractOrderIdFromCallbackUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return (
      parsed.searchParams.get('orderId') ??
      parsed.searchParams.get('transactionId') ??
      undefined
    );
  } catch {
    return undefined;
  }
}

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
  const { addPrecreatedOrder } = useRampsController();

  const navigateAfterExternalBrowser = useCallback(
    (opts: Parameters<typeof getNavigateAfterExternalBrowserRoutes>[0]) => {
      resetWithRoutes(navigation, {
        index: 0,
        routes: getNavigateAfterExternalBrowserRoutes(opts),
      });
    },
    [navigation],
  );

  const dismissHeadlessAfterExternalBrowser = useCallback(
    (sessionId: string) => {
      closeSession(sessionId, { reason: 'user_dismissed' });
      dismissHeadlessFlow(navigation);
    },
    [navigation],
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

      const isAndroid = Device.isAndroid();
      const inAppBrowserAvailable =
        !isAndroid && (await InAppBrowser.isAvailable());

      if (isAndroid || !inAppBrowserAvailable) {
        await Linking.openURL(url);
        if (headlessSessionId) {
          dismissHeadlessAfterExternalBrowser(headlessSessionId);
          return;
        }
        navigateAfterExternalBrowser({ returnDestination: 'buildQuote' });
        return;
      }

      try {
        const result = await InAppBrowser.openAuth(url, redirectUrl);

        if (result.type !== 'success' || !result.url) {
          if (headlessSessionId) {
            dismissHeadlessAfterExternalBrowser(headlessSessionId);
            return;
          }
          navigateAfterExternalBrowser({ returnDestination: 'buildQuote' });
          return;
        }

        if (headlessSessionId) {
          const session = getSession(headlessSessionId);
          const resolvedOrderId =
            extractOrderIdFromCallbackUrl(result.url) ?? effectiveOrderId;

          if (session && effectiveWallet && resolvedOrderId) {
            try {
              session.callbacks.onOrderCreated(resolvedOrderId);
            } catch (callbackError) {
              Logger.error(
                callbackError as Error,
                'useOpenHostedBuyWidget: onOrderCreated callback threw',
              );
            }
            closeSession(headlessSessionId, { reason: 'completed' });
          } else {
            failSession(
              headlessSessionId,
              new Error(
                'External browser checkout completed without an order id',
              ),
            );
          }
          dismissHeadlessFlow(navigation);
          return;
        }

        if (!effectiveWallet) {
          navigateAfterExternalBrowser({ returnDestination: 'buildQuote' });
          return;
        }

        navigateAfterExternalBrowser({
          returnDestination: 'order',
          callbackUrl: result.url,
          providerCode,
          walletAddress: effectiveWallet,
        });
      } finally {
        InAppBrowser.closeAuth();
      }
    },
    [
      addPrecreatedOrder,
      dismissHeadlessAfterExternalBrowser,
      navigateAfterExternalBrowser,
      navigation,
    ],
  );

  return { openHostedBuyWidget };
}

export default useOpenHostedBuyWidget;
