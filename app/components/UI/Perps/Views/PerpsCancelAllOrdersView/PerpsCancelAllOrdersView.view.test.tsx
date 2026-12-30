/**
 * Component view tests for PerpsCancelAllOrdersView.
 * State-driven via Redux and stream overrides; no hook mocks.
 * Toast matrix / overlay-close decision lives in
 * resolveCancelAllOrdersFeedback unit tests; toast copy in usePerpsToasts.
 */
import '../../../../../../tests/component-view/mocks';

import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import React, { useRef } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { BottomSheetRef } from '@metamask/design-system-react-native';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_ERROR_CODES,
  type Order,
} from '@metamask/perps-controller';
import { analytics } from '../../../../../util/analytics/analytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import Engine from '../../../../../core/Engine';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { getRouteProbeTestId } from '../../../../../../tests/component-view/render';
import { withWatchOnlyKeyring } from '../../../../../util/test/watchOnlyKeyring';
import { withWatchOnlyBuildEnabled } from '../../../../../util/test/watchOnlyBuildEnv';
import {
  defaultOrderForViews,
  renderPerpsCancelAllOrdersView,
  renderPerpsView,
} from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import { PerpsCancelAllOrdersViewSelectorsIDs } from '../../Perps.testIds';
import PerpsCancelAllOrdersView from './PerpsCancelAllOrdersView';
import { perpsTwoExchangeState } from '../../../../../../tests/component-view/presets/perpsTwoExchangePresets';
import { withLighterBuildEnabled } from '../../../../../../tests/component-view/helpers/perpsViewTestHelpers';

const orders: Order[] = [
  defaultOrderForViews,
  {
    ...defaultOrderForViews,
    orderId: 'order_view_2',
    symbol: 'BTC',
    side: 'sell',
    size: '0.2',
    originalSize: '0.2',
    price: '52000',
  },
];

const perpsHomeExtraRoutes = [
  { name: Routes.PERPS.PERPS_HOME, mount: 'perps-root' as const },
];

const netInfo = NetInfo as unknown as typeof NetInfoMock;
beforeEach(() =>
  netInfo.__setMockNetInfo({ type: 'wifi', isInternetReachable: true }),
);
afterEach(() => netInfo.__resetMockNetInfo());

describe('PerpsCancelAllOrdersView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Tests below swap the cancelOrders implementation (pending, failing,
    // partial-success); re-establish the framework default so later cases
    // never inherit an earlier swap.
    (Engine.context.PerpsController.cancelOrders as jest.Mock)
      .mockReset()
      .mockResolvedValue({ success: true, successCount: 1, failureCount: 0 });
  });

  it('confirms cancelling every open order from the bulk cancel sheet', async () => {
    const cancelOrders = Engine.context.PerpsController
      .cancelOrders as jest.Mock;

    renderPerpsCancelAllOrdersView({
      streamOverrides: { orders },
      extraRoutes: perpsHomeExtraRoutes,
    });

    expect(
      await screen.findByText(strings('perps.cancel_all_modal.title')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('perps.cancel_all_modal.description_exchange', {
          count: 2,
          exchange: 'Hyperliquid',
        }),
      ),
    ).toBeOnTheScreen();

    fireEvent.press(
      screen.getByText(strings('perps.cancel_all_modal.confirm')),
    );

    await waitFor(() => {
      expect(cancelOrders).toHaveBeenCalledWith({
        providerId: 'hyperliquid',
        cancelAll: true,
      });
    });
  });

  it('does not expose the cancel action when there are no open orders', async () => {
    const cancelOrders = Engine.context.PerpsController
      .cancelOrders as jest.Mock;

    renderPerpsCancelAllOrdersView({
      streamOverrides: { orders: [] },
    });

    expect(
      await screen.findByText(strings('perps.order.no_orders')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(strings('perps.cancel_all_modal.confirm')),
    ).not.toBeOnTheScreen();
    expect(cancelOrders).not.toHaveBeenCalled();
  });

  it('navigates to Perps home when keep orders is pressed without back history', async () => {
    const { findByTestId } = renderPerpsCancelAllOrdersView({
      streamOverrides: { orders },
      extraRoutes: perpsHomeExtraRoutes,
    });

    expect(
      await screen.findByText(strings('perps.cancel_all_modal.keep_orders')),
    ).toBeOnTheScreen();

    fireEvent.press(
      screen.getByText(strings('perps.cancel_all_modal.keep_orders')),
    );

    expect(
      await findByTestId(getRouteProbeTestId(Routes.PERPS.PERPS_HOME)),
    ).toBeOnTheScreen();
  });

  it('keeps confirm available while cancel all is in progress', async () => {
    const cancelOrders = Engine.context.PerpsController
      .cancelOrders as jest.Mock;

    let resolveCancel: (value: {
      success: boolean;
      successCount: number;
      failureCount: number;
    }) => void = () => undefined;
    cancelOrders.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCancel = resolve;
        }),
    );

    renderPerpsCancelAllOrdersView({
      streamOverrides: { orders },
      extraRoutes: perpsHomeExtraRoutes,
    });

    fireEvent.press(
      await screen.findByText(strings('perps.cancel_all_modal.confirm')),
    );

    expect(
      screen.getByText(
        strings('perps.cancel_all_modal.description_exchange', {
          count: 2,
          exchange: 'Hyperliquid',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.cancel_all_modal.confirm')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(strings('perps.cancel_all_modal.canceling')),
    ).toBeNull();

    resolveCancel({ success: true, successCount: 2, failureCount: 0 });

    await waitFor(() => {
      expect(cancelOrders).toHaveBeenCalled();
    });
  });

  it('closes the overlay when header close is pressed with an external sheetRef', async () => {
    const onClose = jest.fn();

    const OverlayCancelAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return <PerpsCancelAllOrdersView sheetRef={sheetRef} onClose={onClose} />;
    };

    renderPerpsView(
      OverlayCancelAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
      { streamOverrides: { orders } },
    );

    fireEvent.press(await screen.findByTestId('header-close'));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('closes the overlay when keep orders is pressed with an external sheetRef', async () => {
    const onClose = jest.fn();

    const OverlayCancelAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return <PerpsCancelAllOrdersView sheetRef={sheetRef} onClose={onClose} />;
    };

    renderPerpsView(
      OverlayCancelAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
      { streamOverrides: { orders } },
    );

    fireEvent.press(
      await screen.findByText(strings('perps.cancel_all_modal.keep_orders')),
    );

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('closes the overlay when cancel all succeeds with an external sheetRef', async () => {
    const onClose = jest.fn();
    const cancelOrders = Engine.context.PerpsController
      .cancelOrders as jest.Mock;
    cancelOrders.mockResolvedValue({
      success: true,
      successCount: 2,
      failureCount: 0,
    });

    const OverlayCancelAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return <PerpsCancelAllOrdersView sheetRef={sheetRef} onClose={onClose} />;
    };

    renderPerpsView(
      OverlayCancelAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
      { streamOverrides: { orders } },
    );

    fireEvent.press(
      await screen.findByText(strings('perps.cancel_all_modal.confirm')),
    );

    await waitFor(() => {
      expect(cancelOrders).toHaveBeenCalledWith({
        providerId: 'hyperliquid',
        cancelAll: true,
      });
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('keeps the overlay open when cancel all reports a partial success', async () => {
    const onClose = jest.fn();
    const cancelOrders = Engine.context.PerpsController
      .cancelOrders as jest.Mock;
    cancelOrders.mockResolvedValue({
      success: false,
      successCount: 1,
      failureCount: 1,
    });

    const OverlayCancelAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return <PerpsCancelAllOrdersView sheetRef={sheetRef} onClose={onClose} />;
    };

    renderPerpsView(
      OverlayCancelAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
      { streamOverrides: { orders } },
    );

    fireEvent.press(
      await screen.findByText(strings('perps.cancel_all_modal.confirm')),
    );

    await waitFor(() => {
      expect(cancelOrders).toHaveBeenCalledWith({
        providerId: 'hyperliquid',
        cancelAll: true,
      });
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByText(strings('perps.cancel_all_modal.confirm')),
    ).toBeOnTheScreen();
  });

  it('keeps the overlay open when cancel all fails', async () => {
    const onClose = jest.fn();
    const cancelOrders = Engine.context.PerpsController
      .cancelOrders as jest.Mock;

    let rejectCancel: (reason?: unknown) => void = () => undefined;
    cancelOrders.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectCancel = reject;
        }),
    );

    const OverlayCancelAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return <PerpsCancelAllOrdersView sheetRef={sheetRef} onClose={onClose} />;
    };

    renderPerpsView(
      OverlayCancelAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
      { streamOverrides: { orders } },
    );

    fireEvent.press(
      await screen.findByText(strings('perps.cancel_all_modal.confirm')),
    );

    await waitFor(() => {
      expect(cancelOrders).toHaveBeenCalledWith({
        providerId: 'hyperliquid',
        cancelAll: true,
      });
    });

    rejectCancel(new Error('Network timeout'));

    // Wait until cancel finishes (confirm re-enabled) before asserting no close.
    await waitFor(() => {
      expect(
        screen.getByText(strings('perps.cancel_all_modal.confirm')),
      ).toBeEnabled();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByText(strings('perps.cancel_all_modal.title')),
    ).toBeOnTheScreen();
  });

  it('does not close the overlay when cancel all reports zero successes', async () => {
    const onClose = jest.fn();
    const cancelOrders = Engine.context.PerpsController
      .cancelOrders as jest.Mock;

    let resolveCancel: (value: {
      success: boolean;
      successCount: number;
      failureCount: number;
    }) => void = () => undefined;
    cancelOrders.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCancel = resolve;
        }),
    );

    const OverlayCancelAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return <PerpsCancelAllOrdersView sheetRef={sheetRef} onClose={onClose} />;
    };

    renderPerpsView(
      OverlayCancelAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
      { streamOverrides: { orders } },
    );

    fireEvent.press(
      await screen.findByText(strings('perps.cancel_all_modal.confirm')),
    );

    await waitFor(() => {
      expect(cancelOrders).toHaveBeenCalledWith({
        providerId: 'hyperliquid',
        cancelAll: true,
      });
    });

    resolveCancel({
      success: false,
      successCount: 0,
      failureCount: 2,
    });

    // Wait until cancel finishes (confirm re-enabled) before asserting no close.
    await waitFor(() => {
      expect(
        screen.getByText(strings('perps.cancel_all_modal.confirm')),
      ).toBeEnabled();
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  const renderFilteredCancelAll = (filtered: Order[]) => {
    const FilteredCancelAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return (
        <PerpsCancelAllOrdersView
          sheetRef={sheetRef}
          onClose={jest.fn()}
          orders={filtered}
          isFiltered
        />
      );
    };

    return renderPerpsView(
      FilteredCancelAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
      { streamOverrides: { orders } },
    );
  };

  it('counts only the passed orders in the confirmation copy', async () => {
    renderFilteredCancelAll([orders[0]]);

    expect(
      await screen.findByText(strings('perps.cancel_all_modal.title')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('perps.cancel_all_modal.description_exchange', {
          count: 1,
          exchange: 'Hyperliquid',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(
        strings('perps.cancel_all_modal.description_exchange', {
          count: 2,
          exchange: 'Hyperliquid',
        }),
      ),
    ).not.toBeOnTheScreen();
  });

  it('cancels only the passed orders when filtered', async () => {
    const cancelOrders = Engine.context.PerpsController
      .cancelOrders as jest.Mock;
    cancelOrders.mockResolvedValue({
      success: true,
      successCount: 1,
      failureCount: 0,
      results: [],
    });

    renderFilteredCancelAll([orders[0]]);

    await screen.findByTestId(
      PerpsCancelAllOrdersViewSelectorsIDs.CANCEL_ALL_BUTTON,
    );

    // Cancelling is async and toggles isCanceling on both sides of the await.
    // Await the press itself, not just the act() wrapper, so the handler and its
    // final loading-state update are joined to the test boundary.
    await act(async () => {
      await fireEvent.press(
        screen.getByTestId(
          PerpsCancelAllOrdersViewSelectorsIDs.CANCEL_ALL_BUTTON,
        ),
      );
    });

    await waitFor(() => {
      expect(cancelOrders).toHaveBeenCalledWith({
        providerId: 'hyperliquid',
        orderIds: [orders[0].orderId],
      });
    });
  });

  it('cancels the listed orders by id when a caller supplies them unfiltered', async () => {
    const cancelOrders = Engine.context.PerpsController
      .cancelOrders as jest.Mock;
    cancelOrders.mockResolvedValue({
      success: true,
      successCount: 2,
      failureCount: 0,
      results: [],
    });

    const SuppliedCancelAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return (
        <PerpsCancelAllOrdersView
          sheetRef={sheetRef}
          onClose={jest.fn()}
          orders={orders}
        />
      );
    };

    renderPerpsView(
      SuppliedCancelAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
      { streamOverrides: { orders } },
    );

    await screen.findByTestId(
      PerpsCancelAllOrdersViewSelectorsIDs.CANCEL_ALL_BUTTON,
    );

    await act(async () => {
      await fireEvent.press(
        screen.getByTestId(
          PerpsCancelAllOrdersViewSelectorsIDs.CANCEL_ALL_BUTTON,
        ),
      );
    });

    // The Pro panel supplies TP/SL orders that provider-side cancelAll skips,
    // so the listed orders must be cancelled by id even with no active filter.
    await waitFor(() => {
      expect(cancelOrders).toHaveBeenCalledWith({
        providerId: 'hyperliquid',
        orderIds: orders.map((order) => order.orderId),
      });
    });
    expect(cancelOrders).not.toHaveBeenCalledWith({
      providerId: 'hyperliquid',
      cancelAll: true,
    });
  });

  it('keeps the confirm label fixed while the body carries the count', async () => {
    const FilteredCancelAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return (
        <PerpsCancelAllOrdersView
          sheetRef={sheetRef}
          onClose={jest.fn()}
          orders={orders}
          isFiltered
        />
      );
    };

    renderPerpsView(
      FilteredCancelAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
      { streamOverrides: { orders } },
    );

    expect(
      await screen.findByText(strings('perps.cancel_all_modal.confirm')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('perps.cancel_all_modal.description_exchange', {
          count: 2,
          exchange: 'Hyperliquid',
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('describes the whole book when no filter is applied', async () => {
    const UnfilteredCancelAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return (
        <PerpsCancelAllOrdersView
          sheetRef={sheetRef}
          onClose={jest.fn()}
          orders={orders}
        />
      );
    };

    renderPerpsView(
      UnfilteredCancelAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
      { streamOverrides: { orders } },
    );

    expect(
      await screen.findByText(strings('perps.cancel_all_modal.title')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('perps.cancel_all_modal.description_exchange', {
          count: 2,
          exchange: 'Hyperliquid',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.cancel_all_modal.confirm')),
    ).toBeOnTheScreen();
  });
  describe('watch-only account', () => {
    withWatchOnlyKeyring();
    withWatchOnlyBuildEnabled();

    it('refuses cancel all with the watch-only message and sends no request', async () => {
      renderPerpsCancelAllOrdersView({
        streamOverrides: { orders },
        includeToasts: true,
      });

      fireEvent.press(
        await screen.findByTestId(
          PerpsCancelAllOrdersViewSelectorsIDs.CANCEL_ALL_BUTTON,
        ),
      );

      expect(
        await screen.findByText(strings('watch_only.blocked_message')),
      ).toBeOnTheScreen();
      expect(
        Engine.context.PerpsController.cancelOrders,
      ).not.toHaveBeenCalled();
    });
  });
});

describe('PerpsCancelAllOrdersView with two exchanges', () => {
  withLighterBuildEnabled();

  beforeEach(() => {
    jest.clearAllMocks();
    (Engine.context.PerpsController.cancelOrders as jest.Mock)
      .mockReset()
      .mockResolvedValue({ success: true, successCount: 1, failureCount: 0 });
  });

  it.each([0, 1])(
    'warns instead of reporting a definitive result for an unconfirmed Lighter batch with %i successes',
    async (successCount) => {
      const items = orders.map((item) => ({
        ...item,
        providerId: 'lighter' as const,
      }));
      const results = items.map((item, index) => ({
        ...item,
        success: index < successCount,
        error:
          index < successCount
            ? undefined
            : PERPS_ERROR_CODES.BATCH_SUBMISSION_UNCONFIRMED,
      }));
      jest
        .mocked(Engine.context.PerpsController.cancelOrders)
        .mockResolvedValueOnce({
          status: successCount ? 'partial' : 'none',
          success: Boolean(successCount),
          successCount,
          failureCount: items.length - successCount,
          results,
        });
      renderPerpsCancelAllOrdersView({
        ...perpsTwoExchangeState('sameMarketOnBoth'),
        includeToasts: true,
        streamOverrides: { orders: items },
      });
      const button = await screen.findByTestId(
        PerpsCancelAllOrdersViewSelectorsIDs.CANCEL_ALL_BUTTON,
      );
      await waitFor(() => expect(button).toBeEnabled());
      fireEvent.press(button);
      expect(
        await screen.findByText(
          strings('perps.errors.batchSubmissionUnconfirmed'),
        ),
      ).toBeOnTheScreen();
      expect(button).toBeOnTheScreen();
    },
  );

  it('never retargets when the initially selected exchange loses its last order', async () => {
    const other = { ...orders[1], providerId: 'lighter' as const };
    const { stream } = renderPerpsCancelAllOrdersView({
      ...perpsTwoExchangeState('sameMarketOnBoth'),
      streamOverrides: {
        orders: [{ ...orders[0], providerId: 'hyperliquid' }, other],
      },
    });
    await screen.findByText('Hyperliquid (1)');
    act(() => stream.emitOrders([other]));
    expect(
      await screen.findByText(
        strings('perps.cancel_all_modal.exchange_empty', {
          exchange: 'Hyperliquid',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        PerpsCancelAllOrdersViewSelectorsIDs.CANCEL_ALL_BUTTON,
      ),
    ).not.toBeOnTheScreen();
    expect(Engine.context.PerpsController.cancelOrders).not.toHaveBeenCalled();
  });

  it('offers each exchange and cancels only the selected one', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const cancelOrders = Engine.context.PerpsController
      .cancelOrders as jest.Mock;
    const twoVenue = perpsTwoExchangeState('sameMarketOnBoth');
    const twoVenueOrders: Order[] = [
      { ...defaultOrderForViews, providerId: 'hyperliquid' },
      {
        ...defaultOrderForViews,
        orderId: 'order_lighter_view',
        symbol: 'BTC',
        side: 'sell',
        size: '0.2',
        originalSize: '0.2',
        price: '52000',
        providerId: 'lighter',
      },
    ];

    renderPerpsCancelAllOrdersView({
      ...twoVenue,
      streamOverrides: {
        ...twoVenue.streamOverrides,
        orders: twoVenueOrders,
      },
    });

    expect(await screen.findByText('Hyperliquid (1)')).toBeOnTheScreen();
    expect(screen.getByText('Lighter (1)')).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('perps.cancel_all_modal.description_all_exchanges'),
      ),
    ).toBeOnTheScreen();

    expect(trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PERPS_SCREEN_VIEWED.category,
        properties: expect.objectContaining({
          [PERPS_EVENT_PROPERTY.OPEN_POSITION]: 2,
        }),
      }),
    );
    trackEvent.mockRestore();
    fireEvent.press(screen.getByText('Lighter (1)'));
    fireEvent.press(
      screen.getByText(strings('perps.cancel_all_modal.confirm')),
    );

    await waitFor(() => {
      expect(cancelOrders).toHaveBeenCalledWith({
        providerId: 'lighter',
        cancelAll: true,
      });
    });
  });
});
