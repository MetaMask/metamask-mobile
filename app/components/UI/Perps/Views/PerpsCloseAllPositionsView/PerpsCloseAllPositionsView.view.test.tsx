/**
 * Component view tests for PerpsCloseAllPositionsView.
 * State-driven via Redux and stream overrides; no hook mocks.
 */
import '../../../../../../tests/component-view/mocks';

import React, { useRef } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { BottomSheetRef } from '@metamask/design-system-react-native';
import type { Position } from '@metamask/perps-controller';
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

describe('PerpsCloseAllPositionsView', () => {
  const calculateFees = Engine.context.PerpsController
    .calculateFees as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    calculateFees.mockReset().mockResolvedValue({});
  });

  it('confirms closing all open positions from the bulk close sheet', async () => {
    const closePositions = Engine.context.PerpsController
      .closePositions as jest.Mock;

    renderPerpsCloseAllPositionsView({
      streamOverrides: { positions },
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
      screen.getByText(strings('perps.close_all_modal.you_will_receive')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.close_all_modal.includes_pnl_label')),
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
      streamOverrides: { positions },
    });

    const closeLabel = strings('perps.close_all_modal.close_count', {
      count: 2,
    });
    fireEvent.press(await screen.findByText(closeLabel));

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
      screen.queryByText(strings('perps.close_all_modal.includes_pnl_label')),
    ).not.toBeOnTheScreen();
  });

  it('shows the loading skeleton and a disabled Close until the close fee is quoted', async () => {
    calculateFees.mockReturnValue(new Promise(() => undefined));

    const { stream } = renderPerpsCloseAllPositionsView({
      streamOverrides: { positions },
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

  it('shows the receive amount as unavailable when the close fee quote fails', async () => {
    calculateFees.mockRejectedValue(new Error('fee quote failed'));

    const { stream } = renderPerpsCloseAllPositionsView({
      streamOverrides: { positions },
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
      screen.queryByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.LOADING_SKELETON,
      ),
    ).not.toBeOnTheScreen();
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
      streamOverrides: { positions },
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
      { streamOverrides: { positions } },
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
      .mockResolvedValue({});
  });

  it('offers each exchange and closes only the selected one', async () => {
    const closePositions = Engine.context.PerpsController
      .closePositions as jest.Mock;
    const twoVenue = perpsTwoExchangeState('sameMarketOnBoth');
    const hyperliquidPosition: Position = {
      ...positions[0],
      providerId: 'hyperliquid',
    };
    const lighterPosition: Position = {
      ...positions[1],
      providerId: 'lighter',
    };

    renderPerpsCloseAllPositionsView({
      ...twoVenue,
      streamOverrides: {
        ...twoVenue.streamOverrides,
        positions: [hyperliquidPosition, lighterPosition],
      },
    });

    expect(await screen.findByText('Hyperliquid (1)')).toBeOnTheScreen();
    expect(screen.getByText('Lighter (1)')).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('perps.close_all_modal.description_all_exchanges'),
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Close (1)')).toBeOnTheScreen();

    fireEvent.press(screen.getByText('Lighter (1)'));
    fireEvent.press(await screen.findByText('Close (1)'));

    await waitFor(() => {
      expect(closePositions).toHaveBeenCalledWith({
        providerId: 'lighter',
        symbols: ['BTC'],
      });
    });
  });

  it('shows the loading skeleton and disables Close while the selected exchange is requoted', async () => {
    const calculateFees = Engine.context.PerpsController
      .calculateFees as jest.Mock;
    const twoVenue = perpsTwoExchangeState('sameMarketOnBoth');
    const hyperliquidPosition: Position = {
      ...positions[0],
      providerId: 'hyperliquid',
    };
    const lighterPosition: Position = {
      ...positions[1],
      providerId: 'lighter',
    };
    let releaseLighterQuote: (() => void) | undefined;
    calculateFees.mockImplementation(({ symbol }: { symbol: string }) => {
      if (symbol === 'BTC') {
        return new Promise((resolve) => {
          releaseLighterQuote = () =>
            resolve({
              feeRate: 0.00145,
              feeAmount: 0,
              protocolFeeRate: 0.00045,
              protocolFeeAmount: 0,
              metamaskFeeRate: 0.001,
              metamaskFeeAmount: 0,
            });
        });
      }
      return Promise.resolve({
        feeRate: 0.00145,
        feeAmount: 0,
        protocolFeeRate: 0.00045,
        protocolFeeAmount: 0,
        metamaskFeeRate: 0.001,
        metamaskFeeAmount: 0,
      });
    });

    renderPerpsCloseAllPositionsView({
      ...twoVenue,
      streamOverrides: {
        ...twoVenue.streamOverrides,
        positions: [hyperliquidPosition, lighterPosition],
      },
    });

    expect(
      await screen.findByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.RECEIVE_VALUE,
      ),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByText('Lighter (1)'));

    expect(
      await screen.findByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.LOADING_SKELETON,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
      ),
    ).toBeDisabled();

    await act(async () => {
      releaseLighterQuote?.();
    });

    expect(
      await screen.findByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.RECEIVE_VALUE,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON,
      ),
    ).toBeEnabled();
  });
});
