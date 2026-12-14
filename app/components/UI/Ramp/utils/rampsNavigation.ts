import type { NavigationProp } from '@react-navigation/native';
import Routes from '../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import type { RampTokenListRootParamList } from '../types/navigation';

/**
 * Resets the Ramp root stack to Token Selection as the sole main route so
 * BuildQuote (AmountInput) is not left underneath Token Selection when backing
 * out of the Buy flow.
 */
export function resetToTokenSelection(navigation: AppNavigationProp): void {
  const rootNavigation =
    navigation.getParent?.<NavigationProp<RampTokenListRootParamList>>();
  rootNavigation?.reset({
    index: 0,
    routes: [
      {
        name: Routes.RAMP.TOKEN_SELECTION_ROOT,
        state: {
          index: 0,
          routes: [{ name: Routes.RAMP.TOKEN_SELECTION }],
        },
      },
    ],
  });
}

export interface RampsOrderDetailsParams {
  orderId?: string;
  showCloseButton?: boolean;
  callbackUrl?: string;
  providerCode?: string;
  walletAddress?: string;
  /** Fallback for toast copy when the order has no crypto symbol yet. */
  cryptocurrency?: string;
}

export function createRampsOrderDetailsRoute(params: RampsOrderDetailsParams): {
  name: typeof Routes.RAMP.RAMPS_ORDER_DETAILS;
  params: RampsOrderDetailsParams;
} {
  return {
    name: Routes.RAMP.RAMPS_ORDER_DETAILS,
    params,
  };
}

export function createBuildQuoteRoute(): {
  name: typeof Routes.RAMP.BUILD_QUOTE;
  params: Record<string, never>;
} {
  return { name: Routes.RAMP.BUILD_QUOTE, params: {} };
}

export type NavigateAfterExternalBrowserOpts =
  | { returnDestination: 'buildQuote' }
  | {
      returnDestination: 'order';
      orderCode: string;
      providerCode: string;
      walletAddress?: string;
    }
  | {
      returnDestination: 'order';
      callbackUrl: string;
      providerCode: string;
      walletAddress: string;
    };

/**
 * Returns the routes array for navigation.reset() when returning from an
 * external browser (e.g. InAppBrowser, system browser). Used by BuildQuote
 * after widget checkout flows (PayPal, Moonpay, etc.).
 */
export function getNavigateAfterExternalBrowserRoutes(
  opts: NavigateAfterExternalBrowserOpts,
): (
  | ReturnType<typeof createBuildQuoteRoute>
  | ReturnType<typeof createRampsOrderDetailsRoute>
)[] {
  if (opts.returnDestination === 'order') {
    if ('callbackUrl' in opts) {
      return [
        createRampsOrderDetailsRoute({
          callbackUrl: opts.callbackUrl,
          providerCode: opts.providerCode,
          walletAddress: opts.walletAddress,
          showCloseButton: true,
        }),
      ];
    }
    return [
      createRampsOrderDetailsRoute({
        orderId: opts.orderCode,
        showCloseButton: true,
      }),
    ];
  }
  return [createBuildQuoteRoute()];
}
