/**
 * Component view tests for PerpsCloseAllPositionsView.
 * State-driven via Redux and stream overrides; no hook mocks.
 */
import '../../../../../../tests/component-view/mocks';

import { createDeferredPromise } from '@metamask/utils';
import { getTotalMemorySync } from 'react-native-device-info';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import React, { useRef } from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { BottomSheetRef } from '@metamask/design-system-react-native';
import { PERPS_ERROR_CODES, type Position } from '@metamask/perps-controller';
import { usePerpsLivePositions } from '../../hooks/stream/usePerpsLivePositions';
import Engine from '../../../../../core/Engine';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import {
  defaultPositionForViews,
  renderPerpsCloseAllPositionsView,
  renderPerpsView,
} from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import { PerpsCloseAllPositionsViewSelectorsIDs } from '../../Perps.testIds';
import PerpsCloseAllPositionsView from './PerpsCloseAllPositionsView';
import { perpsTwoExchangeState } from '../../../../../../tests/component-view/presets/perpsTwoExchangePresets';
import { withLighterBuildEnabled } from '../../../../../../tests/component-view/helpers/perpsViewTestHelpers';

const positions: Position[] = [
  defaultPositionForViews,
  {
    ...defaultPositionForViews,
    symbol: 'BTC',
    size: '0.2',
    marginUsed: '800',
    entryPrice: '50000',
    liquidationPrice: '45000',
    unrealizedPnl: '-50',
    returnOnEquity: '-0.05',
    positionValue: '10000',
  },
];

/** Live prices for both positions; Core prices the close at them. */
const livePrices = {
  ETH: {
    symbol: 'ETH',
    price: '2500',
    timestamp: Date.now(),
    isTradable: true,
  },
  BTC: {
    symbol: 'BTC',
    price: '50000',
    timestamp: Date.now(),
    isTradable: true,
  },
};

const netInfo = NetInfo as unknown as typeof NetInfoMock;
beforeEach(() =>
  netInfo.__setMockNetInfo({ type: 'wifi', isInternetReachable: true }),
);
afterEach(() => netInfo.__resetMockNetInfo());

describe('PerpsCloseAllPositionsView', () => {
  const calculateFees = Engine.context.PerpsController
    .calculateFees as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    calculateFees.mockReset().mockResolvedValue({ feeRate: 0.001 });
  });

  it('confirms closing all open positions from the bulk close sheet', async () => {
    const closePositions = Engine.context.PerpsController
      .closePositions as jest.Mock;

    renderPerpsCloseAllPositionsView({
      streamOverrides: { positions, prices: livePrices },
    });

    expect(
      await screen.findByText(strings('perps.close_all_modal.title')),
    ).toBeOnTheScreen();
    // Literal copy rather than `strings(...)`: asserting against the same call
    // the component makes would pass even if pluralization resolved to nothing.
    expect(
      screen.getByText(
        "We'll close your 2 open positions on Hyperliquid at current market price.",
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.close_position.total_receive')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.close_position.included_pnl')),
    ).toBeOnTheScreen();

    fireEvent.press(
      screen.getByText(
        strings('perps.close_all_modal.close_count', {
          count: positions.length,
        }),
      ),
    );

    await waitFor(() => {
      expect(closePositions).toHaveBeenCalledWith({
        providerId: 'hyperliquid',
        symbols: positions.map((p) => p.symbol),
      });
    });
  });

  it('shows the partial close count and keeps the bulk close sheet open', async () => {
    const closePositions = jest.mocked(
      Engine.context.PerpsController.closePositions,
    );
    closePositions.mockResolvedValueOnce({
      success: true,
      status: 'partial',
      successCount: 1,
      failureCount: 1,
      results: [
        { symbol: positions[0].symbol, success: true },
        { symbol: positions[1].symbol, success: false },
      ],
    });
    renderPerpsCloseAllPositionsView({
      includeToasts: true,
      streamOverrides: { positions, prices: livePrices },
    });

    const closeLabel = strings('perps.close_all_modal.close_count', {
      count: 2,
    });
    await waitFor(() =>
      expect(
        screen.getByTestId(
          PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
        ),
      ).toBeEnabled(),
    );
    fireEvent.press(screen.getByText(closeLabel));

    expect(
      await screen.findByText('Closed 1 of 2 positions'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Positions closed')).not.toBeOnTheScreen();
    expect(screen.getByText(closeLabel)).toBeOnTheScreen();
  });

  it('shows the receive amount Core estimates for isolated and cross positions', async () => {
    // 0.145% close fee quoted for both positions
    calculateFees.mockResolvedValue({
      feeRate: 0.00145,
      feeAmount: 0,
      protocolFeeRate: 0.00045,
      protocolFeeAmount: 0,
      metamaskFeeRate: 0.001,
      metamaskFeeAmount: 0,
    });
    const isolatedLong: Position = {
      ...defaultPositionForViews,
      size: '1',
      entryPrice: '2500',
      marginUsed: '983.33',
      unrealizedPnl: '150',
      leverage: { type: 'isolated', value: 3 },
    };
    const crossShort: Position = {
      ...positions[1],
      size: '-0.2',
      entryPrice: '50000',
      marginUsed: '800',
      unrealizedPnl: '100',
      leverage: { type: 'cross', value: 12 },
    };

    const { stream } = renderPerpsCloseAllPositionsView({
      crossMarginEnabled: true,
      streamOverrides: { positions: [isolatedLong, crossShort] },
    });
    act(() => {
      stream.emitPrices({
        ETH: { ...livePrices.ETH, price: '2650' },
        BTC: { ...livePrices.BTC, price: '49500' },
      });
    });

    // Isolated long: 983.33 - 150 + (2650 - 2500) = 983.33, fee 3.8425
    // Cross short: 800 margin + (50000 - 49500) × 0.2 = 900 received, fee 14.355
    // Receive: (983.33 - 3.84) + (900 - 14.36) = 1865.13
    // With a cross position, every margin excludes its P&L:
    // (983.33 - 150) isolated + 800 cross = 1633.33, and
    // 1633.33 margin + 250 P&L - 18.20 fees = 1865.13 receive.
    expect(
      await screen.findByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.RECEIVE_VALUE,
      ),
    ).toHaveTextContent('$1,865.13');
    expect(
      screen.getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.MARGIN_VALUE),
    ).toHaveTextContent('$1,633.33');
    expect(screen.getByText('+$250')).toBeOnTheScreen();
    // Cross margin never holds P&L, so the row is labelled P&L, not "includes P&L".
    expect(
      screen.getByText(strings('perps.close_position.pnl')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(strings('perps.close_position.included_pnl')),
    ).not.toBeOnTheScreen();
  });

  it('does not enable Close on a settled fee rate without the selected market price', async () => {
    const { stream } = renderPerpsCloseAllPositionsView({
      streamOverrides: { positions, prices: {} },
    });
    await waitFor(() =>
      expect(calculateFees).toHaveBeenCalledTimes(positions.length),
    );
    expect(
      screen.getByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
      ),
    ).toBeDisabled();
    act(() => stream.emitPrices(livePrices));
    await waitFor(() =>
      expect(
        screen.getByTestId(
          PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
        ),
      ).toBeEnabled(),
    );
  });

  it('shows the loading skeleton and a disabled Close until the close fee is quoted', async () => {
    calculateFees.mockReturnValue(new Promise(() => undefined));

    const { stream } = renderPerpsCloseAllPositionsView({
      streamOverrides: { positions, prices: livePrices },
    });
    act(() => {
      stream.emitPrices(livePrices);
    });

    expect(
      await screen.findByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.LOADING_SKELETON,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.RECEIVE_VALUE,
      ),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
      ),
    ).toBeDisabled();
  });

  it('shows a static loading message instead of animated skeletons on low-memory hardware', async () => {
    jest.mocked(getTotalMemorySync).mockReturnValueOnce(1024 ** 3);
    calculateFees.mockReturnValue(new Promise(() => undefined));
    renderPerpsCloseAllPositionsView({
      streamOverrides: { positions, prices: livePrices },
    });
    expect(
      await screen.findByText(strings('perps.close_all_modal.loading_quote')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.LOADING_SKELETON,
      ),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
      ),
    ).toBeDisabled();
  });

  it('stays local while offline and requests a fresh quote on reconnect', async () => {
    netInfo.__setMockNetInfo({ type: 'none', isInternetReachable: false });
    renderPerpsCloseAllPositionsView({
      streamOverrides: { positions, prices: livePrices },
    });
    expect(
      await screen.findByText(strings('perps.close_all_modal.offline')),
    ).toBeOnTheScreen();
    expect(calculateFees).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
      ),
    ).not.toBeOnTheScreen();
    act(() =>
      netInfo.__setMockNetInfo({ type: 'wifi', isInternetReachable: true }),
    );
    await waitFor(() =>
      expect(
        screen.getByTestId(
          PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
        ),
      ).toBeEnabled(),
    );
    expect(calculateFees).toHaveBeenCalled();
  });

  it('reports when the confirmed batch no longer matches a position', async () => {
    jest
      .mocked(Engine.context.PerpsController.closePositions)
      .mockResolvedValueOnce({
        success: false,
        status: 'none',
        successCount: 0,
        failureCount: 0,
        results: [],
      });
    renderPerpsCloseAllPositionsView({
      includeToasts: true,
      streamOverrides: { positions, prices: livePrices },
    });
    const button = await screen.findByTestId(
      PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
    );
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.press(button);
    expect(
      await screen.findByText(strings('perps.position.no_positions')),
    ).toBeOnTheScreen();
  });

  it('shows the receive amount as unavailable when the close fee quote fails', async () => {
    calculateFees.mockRejectedValue(new Error('fee quote failed'));

    const { stream } = renderPerpsCloseAllPositionsView({
      streamOverrides: { positions, prices: livePrices },
    });
    act(() => {
      stream.emitPrices(livePrices);
    });

    expect(
      await screen.findByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.RECEIVE_VALUE,
      ),
    ).toHaveTextContent('--');
    expect(
      screen.getByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
      ),
    ).toBeDisabled();
    expect(
      screen.queryByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.LOADING_SKELETON,
      ),
    ).not.toBeOnTheScreen();
  });

  it('announces the quote failure that disables Close', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    calculateFees.mockRejectedValue(new Error('fee quote failed'));

    const { stream } = renderPerpsCloseAllPositionsView({
      streamOverrides: { positions, prices: livePrices },
    });
    act(() => {
      stream.emitPrices(livePrices);
    });

    const failure = await screen.findByText(
      strings('perps.close_all_modal.quote_failed'),
    );
    expect(failure.props.accessibilityRole).toBe('alert');
    expect(announce).toHaveBeenCalledWith(
      strings('perps.close_all_modal.quote_failed'),
    );
    announce.mockRestore();
  });

  it('re-quotes from the error state when retry is pressed', async () => {
    calculateFees.mockRejectedValueOnce(new Error('fee quote failed'));
    const { stream } = renderPerpsCloseAllPositionsView({
      streamOverrides: { positions, prices: livePrices },
    });
    act(() => {
      stream.emitPrices(livePrices);
    });
    const retry = await screen.findByTestId(
      PerpsCloseAllPositionsViewSelectorsIDs.QUOTE_RETRY_BUTTON,
    );
    calculateFees.mockReset().mockResolvedValue({ feeRate: 0.001 });
    fireEvent.press(retry);
    await waitFor(() =>
      expect(
        screen.getByTestId(
          PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
        ),
      ).toBeEnabled(),
    );
    expect(
      screen.queryByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.QUOTE_RETRY_BUTTON,
      ),
    ).not.toBeOnTheScreen();
  });

  it('settles the first quote while the Pro position list is revalued on every mark', async () => {
    const pending = createDeferredPromise<{ feeRate: number }>();
    calculateFees.mockReturnValue(pending.promise);
    const ProCloseSheet = () => {
      const live = usePerpsLivePositions({ useLivePnl: true });
      return <PerpsCloseAllPositionsView positions={live.positions} />;
    };
    const { stream } = renderPerpsView(
      ProCloseSheet,
      Routes.PERPS.MODALS.CLOSE_ALL_POSITIONS,
      { streamOverrides: { positions: [positions[0]] } },
    );
    await waitFor(() => expect(calculateFees).toHaveBeenCalledTimes(1));
    for (const price of ['2600', '2700', '2800']) {
      act(() => stream.emitPrices({ ETH: { ...livePrices.ETH, price } }));
    }
    const button = screen.getByTestId(
      PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
    );
    expect(button).toBeDisabled();
    await act(async () => pending.resolve({ feeRate: 0.001 }));
    expect(calculateFees).toHaveBeenCalledTimes(1);
    expect(button).toBeEnabled();
  });

  it('keeps the receive amount when a live tick carries only one symbol', async () => {
    calculateFees.mockResolvedValue({
      feeRate: 0.00145,
      feeAmount: 0,
      protocolFeeRate: 0.00045,
      protocolFeeAmount: 0,
      metamaskFeeRate: 0.001,
      metamaskFeeAmount: 0,
    });

    const { stream } = renderPerpsCloseAllPositionsView({
      streamOverrides: { positions, prices: livePrices },
    });
    act(() => {
      stream.emitPrices(livePrices);
    });

    // Both positions price at their live marks: ETH 2500, BTC 50000.
    expect(
      await screen.findByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.RECEIVE_VALUE,
      ),
    ).toHaveTextContent('$2,476.44');
    expect(
      screen.getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.PNL_VALUE),
    ).toHaveTextContent('+$1,250');

    // A live WebSocket tick can carry only the symbol whose price changed.
    // The other position's price must survive so the summary does not collapse
    // to the unavailable fallback, and both totals must reprice from it.
    act(() => {
      stream.emitPrices({ ETH: { ...livePrices.ETH, price: '2600' } });
    });

    expect(
      screen.getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.RECEIVE_VALUE),
    ).toHaveTextContent('$2,726.07');
    expect(
      screen.getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.PNL_VALUE),
    ).toHaveTextContent('+$1,500');
  });

  it('drops the count and singularises the copy for a lone position', async () => {
    renderPerpsCloseAllPositionsView({
      streamOverrides: { positions: [positions[0]] },
    });

    expect(
      await screen.findByText(
        "We'll close your open position on Hyperliquid at current market price.",
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Close (1)')).toBeOnTheScreen();
  });

  it('does not expose the close action when there are no open positions', async () => {
    const closePositions = Engine.context.PerpsController
      .closePositions as jest.Mock;

    renderPerpsCloseAllPositionsView({
      streamOverrides: { positions: [] },
    });

    expect(
      await screen.findByText(strings('perps.position.no_positions')),
    ).toBeOnTheScreen();
    // A missing key renders this fallback, which the `strings(...)` match above accepts.
    expect(
      screen.queryByText(/\[missing ".*" translation\]/),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByText(
        strings('perps.close_all_modal.close_count', { count: 0 }),
      ),
    ).not.toBeOnTheScreen();
    expect(closePositions).not.toHaveBeenCalled();
  });

  const renderFilteredCloseAll = (filtered: Position[]) => {
    const FilteredCloseAll = () => {
      const sheetRef = useRef<BottomSheetRef | null>(null);
      return (
        <PerpsCloseAllPositionsView
          sheetRef={sheetRef}
          onClose={jest.fn()}
          positions={filtered}
          isFiltered
        />
      );
    };

    return renderPerpsView(
      FilteredCloseAll as unknown as React.ComponentType,
      Routes.PERPS.MODALS.CLOSE_ALL_POSITIONS,
      { streamOverrides: { positions, prices: livePrices } },
    );
  };

  it('names the filtered scope in the sheet title', async () => {
    renderFilteredCloseAll([positions[0]]);

    expect(
      await screen.findByText(strings('perps.close_all_modal.title_filtered')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(strings('perps.close_all_modal.title')),
    ).not.toBeOnTheScreen();
  });

  it('counts only the passed positions', async () => {
    renderFilteredCloseAll([positions[0]]);

    expect(
      await screen.findByText(
        strings('perps.close_all_modal.description_exchange', {
          count: 1,
          exchange: 'Hyperliquid',
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('perps.close_all_modal.close_count', { count: 1 }),
      ),
    ).toBeOnTheScreen();
  });
});

describe('PerpsCloseAllPositionsView with two exchanges', () => {
  withLighterBuildEnabled();

  beforeEach(() => {
    jest.clearAllMocks();
    (Engine.context.PerpsController.calculateFees as jest.Mock)
      .mockReset()
      .mockResolvedValue({ feeRate: 0.001 });
  });

  it.each([0, 1])(
    'warns instead of reporting a definitive result for an unconfirmed Lighter batch with %i successes',
    async (successCount) => {
      const items = positions.map((item) => ({
        ...item,
        providerId: 'lighter' as const,
        allocatedMargin: item.marginUsed,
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
        .mocked(Engine.context.PerpsController.closePositions)
        .mockResolvedValueOnce({
          status: successCount ? 'partial' : 'none',
          success: Boolean(successCount),
          successCount,
          failureCount: items.length - successCount,
          results,
        });
      renderPerpsCloseAllPositionsView({
        ...perpsTwoExchangeState('sameMarketOnBoth'),
        includeToasts: true,
        streamOverrides: { positions: items, prices: livePrices },
      });
      const button = await screen.findByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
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

  it('never retargets when the selected exchange loses its last position', async () => {
    const twoVenue = perpsTwoExchangeState('sameMarketOnBoth');
    const other = { ...positions[0], providerId: 'hyperliquid' as const };
    const { stream } = renderPerpsCloseAllPositionsView({
      ...twoVenue,
      streamOverrides: {
        positions: [other, { ...positions[1], providerId: 'lighter' }],
      },
    });
    fireEvent.press(await screen.findByText('Lighter (1)'));
    act(() => stream.emitPositions([other]));
    expect(
      await screen.findByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.EMPTY_STATE,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
      ),
    ).not.toBeOnTheScreen();
    expect(
      Engine.context.PerpsController.closePositions,
    ).not.toHaveBeenCalled();
  });

  it('keeps the scoped close available when a Lighter leg omits optional allocatedMargin', async () => {
    const lighterLeg: Position = {
      ...positions[0],
      providerId: 'lighter',
      leverage: { type: 'isolated', value: 5 },
    };
    delete lighterLeg.allocatedMargin;
    renderPerpsCloseAllPositionsView({
      ...perpsTwoExchangeState('sameMarketOnBoth'),
      streamOverrides: { positions: [lighterLeg], prices: livePrices },
    });
    const ids = PerpsCloseAllPositionsViewSelectorsIDs;
    await waitFor(() =>
      expect(screen.getByTestId(ids.CLOSE_ALL_BUTTON)).toBeEnabled(),
    );
    expect(screen.getByTestId(ids.MARGIN_VALUE)).toHaveTextContent('--');
    expect(screen.getByTestId(ids.RECEIVE_VALUE)).toHaveTextContent('--');
    expect(screen.getByTestId(ids.FEES_VALUE)).toHaveTextContent('$6.25');
    fireEvent.press(screen.getByTestId(ids.CLOSE_ALL_BUTTON));
    await waitFor(() =>
      expect(
        Engine.context.PerpsController.closePositions,
      ).toHaveBeenCalledWith({ providerId: 'lighter', symbols: ['ETH'] }),
    );
  });

  it('waits for the selected venue quote and uses its price, margin and fee for the same symbol', async () => {
    const twoVenue = perpsTwoExchangeState('sameMarketOnBoth');
    const btc = {
      ...positions[1],
      size: '1',
      entryPrice: '100',
      unrealizedPnl: '0',
      leverage: { type: 'cross' as const, value: 2 },
    };
    const pending = createDeferredPromise<{ feeRate: number }>();
    jest
      .mocked(Engine.context.PerpsController.calculateFees)
      .mockImplementation(async ({ providerId }) =>
        providerId === 'lighter' ? pending.promise : { feeRate: 0.01 },
      );
    const { stream } = renderPerpsCloseAllPositionsView({
      ...twoVenue,
      streamOverrides: {
        positions: [
          { ...btc, providerId: 'hyperliquid', marginUsed: '50' },
          { ...btc, providerId: 'lighter', marginUsed: '80' },
        ],
        prices: { BTC: { ...livePrices.BTC, price: '100' } },
      },
    });
    const ids = PerpsCloseAllPositionsViewSelectorsIDs;
    await waitFor(() =>
      expect(screen.getByTestId(ids.RECEIVE_VALUE)).toHaveTextContent('$49'),
    );
    expect(screen.getByTestId(ids.FEES_VALUE)).toHaveTextContent('$1');
    expect(screen.getByTestId(ids.PNL_VALUE)).toHaveTextContent('+$0');
    fireEvent.press(screen.getByText('Lighter (1)'));
    expect(screen.getByTestId(ids.CLOSE_ALL_BUTTON)).toBeDisabled();
    expect(screen.queryByTestId(ids.RECEIVE_VALUE)).not.toBeOnTheScreen();
    act(() => stream.emitPrices({ BTC: { ...livePrices.BTC, price: '200' } }));
    await act(async () => pending.resolve({ feeRate: 0.02 }));
    expect(screen.getByTestId(ids.FEES_VALUE)).toHaveTextContent('$4');
    expect(screen.getByTestId(ids.RECEIVE_VALUE)).toHaveTextContent('$176');
    expect(screen.getByTestId(ids.CLOSE_ALL_BUTTON)).toBeEnabled();
    fireEvent.press(screen.getByTestId(ids.CLOSE_ALL_BUTTON));
    expect(Engine.context.PerpsController.closePositions).toHaveBeenCalledWith({
      providerId: 'lighter',
      symbols: ['BTC'],
    });
  });
});
