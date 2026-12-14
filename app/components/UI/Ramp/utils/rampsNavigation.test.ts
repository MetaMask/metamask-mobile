import Routes from '../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import {
  createBuildQuoteRoute,
  createRampsOrderDetailsRoute,
  getNavigateAfterExternalBrowserRoutes,
  resetToTokenSelection,
} from './rampsNavigation';

describe('rampsNavigation', () => {
  describe('getNavigateAfterExternalBrowserRoutes', () => {
    it('returns BuildQuote route when returnDestination is buildQuote', () => {
      const routes = getNavigateAfterExternalBrowserRoutes({
        returnDestination: 'buildQuote',
      });

      expect(routes).toHaveLength(1);
      expect(routes[0]).toEqual({
        name: Routes.RAMP.BUILD_QUOTE,
        params: {},
      });
      expect(routes[0]).toEqual(createBuildQuoteRoute());
    });

    it('returns order details route when returnDestination is order', () => {
      const routes = getNavigateAfterExternalBrowserRoutes({
        returnDestination: 'order',
        orderCode: 'ord-abc-123',
        providerCode: 'moonpay',
      });

      expect(routes).toHaveLength(1);
      expect(routes[0]).toEqual(
        createRampsOrderDetailsRoute({
          orderId: 'ord-abc-123',
          showCloseButton: true,
        }),
      );
      expect(routes[0]).toEqual({
        name: Routes.RAMP.RAMPS_ORDER_DETAILS,
        params: {
          orderId: 'ord-abc-123',
          showCloseButton: true,
        },
      });
    });

    it('accepts walletAddress in opts (order route params unchanged)', () => {
      const routes = getNavigateAfterExternalBrowserRoutes({
        returnDestination: 'order',
        orderCode: 'ord-456',
        providerCode: 'paypal',
        walletAddress: '0xabcdef',
      });

      expect(routes[0]).toEqual({
        name: Routes.RAMP.RAMPS_ORDER_DETAILS,
        params: {
          orderId: 'ord-456',
          showCloseButton: true,
        },
      });
    });

    it('returns order details route with callbackUrl when returning from external browser', () => {
      const routes = getNavigateAfterExternalBrowserRoutes({
        returnDestination: 'order',
        callbackUrl: 'metamask://on-ramp/providers/paypal?orderId=abc123',
        providerCode: 'paypal-staging',
        walletAddress: '0x1234',
      });

      expect(routes).toHaveLength(1);
      expect(routes[0]).toEqual({
        name: Routes.RAMP.RAMPS_ORDER_DETAILS,
        params: {
          callbackUrl: 'metamask://on-ramp/providers/paypal?orderId=abc123',
          providerCode: 'paypal-staging',
          walletAddress: '0x1234',
          showCloseButton: true,
        },
      });
    });
  });

  describe('resetToTokenSelection', () => {
    it('resets the parent Ramp stack to TokenSelection when parent exists', () => {
      const reset = jest.fn();
      const navigation = {
        getParent: () => ({ reset }),
      } as unknown as AppNavigationProp;

      resetToTokenSelection(navigation);

      expect(reset).toHaveBeenCalledWith({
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
    });

    it('no-ops safely when parent navigator is absent', () => {
      const navigation = {
        getParent: () => undefined,
      } as unknown as AppNavigationProp;

      expect(() => resetToTokenSelection(navigation)).not.toThrow();
    });
  });
});
