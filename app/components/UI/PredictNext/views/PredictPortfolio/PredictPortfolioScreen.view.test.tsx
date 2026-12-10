import '../../../../../../tests/component-view/mocks';
import {
  renderPredictPortfolioScreen,
  waitForDepositSheetClosed,
} from '../../../../../../tests/component-view/renderers/predictNext';
import { createComponentViewQueryClient } from '../../../../../../tests/component-view/render';
import { AccessibilityInfo } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { fireEvent, waitFor, within, act } from '@testing-library/react-native';
import { focusManager, onlineManager } from '@tanstack/react-query';
import {
  composePredictNextPortfolioTrading,
  configurePredictNextCatalog,
  configurePredictNextFeeds,
  makePredictNextPlayerPropsEvent,
  makePredictNextPosition,
  makePredictNextSettlement,
  makePredictNextSummary,
  makePredictNextThresholdEntry,
  makePredictNextTrade,
  messengerCall,
  mockPredictNextMessenger,
  resetPredictNextCatalog,
  routePredictPortfolioServicesTo,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import Engine from '../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { KALSHI_STATIC_VENUE_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';
// eslint-disable-next-line import-x/no-namespace -- spy on named `endTrace` export
import * as Trace from '../../../../../util/trace';
import { PredictHomeTestIds } from '../PredictHome/PredictHome.testIds';
import { PredictEventScreenTestIds } from '../PredictEvent/PredictEventScreen.testIds';
import { PredictDepositScreenTestIds } from '../PredictDeposit/PredictDepositScreen.testIds';
import { PredictPortfolioScreenTestIds } from './PredictPortfolioScreen.testIds';
import awaitingTransferDeposit from '../../contracts/v1/fixtures/funding-contract/awaiting-transfer.json';
import cancelledDeposit from '../../contracts/v1/fixtures/funding-contract/cancelled.json';
import needsReviewDeposit from '../../contracts/v1/fixtures/funding-contract/needs-review.json';
import transferReportedDeposit from '../../contracts/v1/fixtures/funding-contract/transfer-reported.json';
import {
  DEFAULT_DEPOSIT_TX_HASH,
  makeDepositTransferTx,
  makeFailedDeposit,
} from '../../funding/deposit/testUtils';
import { encodeUsdcTransfer } from '../../funding/deposit/usdcTransfer';
import {
  clearAllSessionDepositTransfers,
  recordSessionDepositTransfer,
} from '../../funding';
import type { PredictAmount, PredictHex, PredictTimestamp } from '../../types';
import { strings } from '../../../../../../locales/i18n';

describe('PredictPortfolioScreen', () => {
  const activityTransportRestores: (() => void)[] = [];

  /** Exercises the UI data-query messenger protocol through the real service:
   * its cursor is a separate messenger argument, then an HTTP query field. */
  const composeActivityTransport = (
    activity: (url: string) => Promise<{ body: unknown; status?: number }>,
  ) => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn(async (input, init) => {
      const url = String(input);
      const parsed = new URL(url);
      let status = 200;
      let body: unknown;
      if (parsed.pathname.endsWith('/activity')) {
        if (!new Headers(init?.headers).has('venue-authorization')) {
          body = {
            kind: 'sign_required',
            request: {
              method: 'GET',
              path: '/portfolio/fills',
              query: 'limit=20',
            },
          };
        } else {
          const response = await activity(url);
          status = response.status ?? 200;
          body = response.body;
        }
      } else if (parsed.pathname.endsWith('/portfolio/summary')) {
        body = makePredictNextSummary();
      } else if (parsed.pathname.endsWith('/balance')) {
        body = { venueId: 'kalshi', currency: 'USD', available: '123.13' };
      } else if (parsed.pathname.endsWith('/positions')) {
        body = { venueId: 'kalshi', positions: [] };
      } else {
        status = 404;
        body = {};
      }
      const response = {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
        clone: () => response,
      } as Response;
      return response;
    }) as typeof fetch;
    const composed = composePredictNextPortfolioTrading();
    const restoreMessenger = routePredictPortfolioServicesTo(
      composed.rootMessenger,
    );
    activityTransportRestores.push(() => {
      restoreMessenger();
      composed.destroy();
      globalThis.fetch = originalFetch;
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    configurePredictNextFeeds();
  });

  afterEach(() => {
    clearAllSessionDepositTransfers();
    // The resume tests seed a matching submitted transaction straight into
    // the controller state; drop it here like PredictHome does, or it leaks
    // into later tests and suppresses the loading and unavailable copy.
    Engine.context.TransactionController.state.transactions = [];
    activityTransportRestores.splice(0).forEach((restore) => restore());
    jest.restoreAllMocks();
    resetPredictNextCatalog();
    onlineManager.setOnline(true);
  });

  it('renders the Portfolio Summary read, not a sum of loaded rows', async () => {
    const endTraceSpy = jest.spyOn(Trace, 'endTrace');
    // The loaded page values one Position at $45.00; the Summary covers
    // every holding, so its figures differ and are the ones shown.
    configurePredictNextFeeds({
      positions: [makePredictNextPosition()],
      summary: makePredictNextSummary({
        availableBalance: '120.50',
        positionsValue: '33.00',
        totalValue: '153.50',
        unrealizedPnl: '0.64',
        unrealizedPnlPercent: '2.32',
      }),
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    const summaryCard = view.getByTestId(
      PredictPortfolioScreenTestIds.SUMMARY_CARD,
    );
    expect(
      await within(summaryCard).findByTestId(
        PredictPortfolioScreenTestIds.BALANCE_VALUE,
      ),
    ).toHaveTextContent('$120.50');
    expect(
      within(summaryCard).getByTestId(
        PredictPortfolioScreenTestIds.UNREALIZED_PNL,
      ),
    ).toHaveTextContent('+$0.64 (+2.32%)');
    expect(
      within(summaryCard).queryByTestId(
        PredictPortfolioScreenTestIds.SUMMARY_INCOMPLETE,
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(summaryCard).queryByText(
        strings('predict_next.portfolio.total_value'),
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(summaryCard).queryByText(
        strings('predict_next.portfolio.positions_value'),
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(summaryCard).queryByText(
        strings('predict_next.portfolio.claimable_value'),
      ),
    ).not.toBeOnTheScreen();
    expect(
      view.queryByText(strings('predict_next.withdraw.title')),
    ).not.toBeOnTheScreen();
    expect(
      view.queryByText(strings('predict_next.portfolio.add_funds')),
    ).not.toBeOnTheScreen();
    expect(messengerCall).toHaveBeenCalledWith(
      'PredictPortfolioService:getPortfolioSummary',
      KALSHI_VENUE_ID,
    );
    expect(messengerCall).not.toHaveBeenCalledWith(
      'PredictPortfolioService:getBalance',
      KALSHI_VENUE_ID,
    );
    await waitFor(() =>
      expect(endTraceSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: Trace.TraceName.PredictNextPortfolioView,
          data: { success: true },
        }),
      ),
    );
  });

  it('sends Predict Balance Viewed once from the summary card when the balance loads', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    configurePredictNextFeeds({
      positions: [makePredictNextPosition()],
      summary: makePredictNextSummary({ availableBalance: '120.50' }),
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE);
    const balanceViews = () =>
      trackEvent.mock.calls
        .map(([event]) => event as { name: string; properties: object })
        .filter(
          (event) =>
            event.name === MetaMetricsEvents.PREDICT_BALANCE_VIEWED.category,
        )
        .map((event) => event.properties);
    await waitFor(() =>
      expect(balanceViews()).toEqual([
        expect.objectContaining({
          balance_usd: 120.5,
          has_open_positions: true,
          predict_component: 'portfolio_summary_card',
        }),
      ]),
    );
  });

  it('flags an incomplete Summary instead of hiding or zeroing it', async () => {
    configurePredictNextFeeds({
      summary: makePredictNextSummary({
        availableBalance: '50.00',
        positionsValue: '24.40',
        totalValue: '74.40',
        unrealizedPnl: '1.78',
        unrealizedPnlPercent: '7.85',
        complete: false,
      }),
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.SUMMARY_INCOMPLETE),
    ).toHaveTextContent(
      "Partial P&L: some positions couldn't be valued right now.",
    );
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
    ).toHaveTextContent('$50.00');
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.UNREALIZED_PNL),
    ).toHaveTextContent('+$1.78 (+7.85%)');
  });

  it('renders a Summary PnL without a percent when the backend sends none', async () => {
    configurePredictNextFeeds({
      summary: makePredictNextSummary({
        positionsValue: '0',
        totalValue: '123.13',
        unrealizedPnl: '0',
        unrealizedPnlPercent: undefined,
      }),
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.UNREALIZED_PNL),
    ).toHaveTextContent('$0.00');
    expect(view.queryByText(/%/u)).not.toBeOnTheScreen();
  });

  it('masks the Summary in privacy mode', async () => {
    const view = renderPredictPortfolioScreen(
      { venueId: KALSHI_VENUE_ID },
      true,
    );

    await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE);

    expect(view.queryByText('$123.13')).not.toBeOnTheScreen();
    expect(view.queryByText('+$3.75 (+9.09%)')).not.toBeOnTheScreen();
  });

  it('retries a failed Summary read', async () => {
    let fails = true;
    mockPredictNextMessenger((action: string) =>
      action === 'PredictPortfolioService:getPortfolioSummary'
        ? fails
          ? Promise.reject(new Error('Summary failed'))
          : Promise.resolve(
              makePredictNextSummary({
                availableBalance: '5',
                positionsValue: '0',
                totalValue: '5',
              }),
            )
        : Promise.resolve({
            venueId: 'kalshi',
            positions: [],
            activity: [],
          }),
    );
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.SUMMARY_ERROR);
    expect(
      view.queryByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
    ).not.toBeOnTheScreen();

    fails = false;
    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.SUMMARY_RETRY),
    );

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
    ).toHaveTextContent('$5.00');
  });

  it('keeps the cached Summary visible when a later refetch fails', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE);

    messengerCall.mockClear();
    mockPredictNextMessenger((action: string) =>
      action === 'PredictPortfolioService:getPortfolioSummary'
        ? Promise.reject(new Error('Summary refetch failed'))
        : Promise.resolve({
            venueId: 'kalshi',
            positions: [],
            activity: [],
          }),
    );
    now.mockReturnValue(61_001);
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() =>
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictPortfolioService:getPortfolioSummary',
        KALSHI_VENUE_ID,
      ),
    );
    // Let the failed refetch settle before asserting the cached Summary
    // survives it.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
    ).toHaveTextContent('$123.13');
    expect(
      view.queryByTestId(PredictPortfolioScreenTestIds.SUMMARY_ERROR),
    ).not.toBeOnTheScreen();
  });

  it('keeps loading while the first Summary read is offline', async () => {
    const endTraceSpy = jest.spyOn(Trace, 'endTrace');
    onlineManager.setOnline(false);

    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    await waitFor(() =>
      expect(
        view.getByTestId(PredictPortfolioScreenTestIds.SUMMARY_LOADING),
      ).toBeOnTheScreen(),
    );
    expect(endTraceSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: Trace.TraceName.PredictNextPortfolioView,
        data: { success: true },
      }),
    );
  });

  it('switches between mounted empty-state tabs', async () => {
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE);

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
    );

    expect(
      await within(
        view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_CONTENT),
      ).findByText('No activity yet'),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.POSITIONS_CONTENT, {
        includeHiddenElements: true,
      }),
    ).toHaveProp('pointerEvents', 'none');
  });

  it('opens the Activity tab from route params', async () => {
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });

    await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE);

    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB).props
        .accessibilityState,
    ).toEqual({ selected: true });
  });

  it('returns to Home from the empty-state CTA', async () => {
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE);

    // The Positions panel swaps its loading placeholders for the empty state
    // once its own read settles.
    fireEvent.press(
      await view.findByTestId(PredictPortfolioScreenTestIds.BROWSE_MARKETS),
    );

    expect(await view.findByTestId(PredictHomeTestIds.HOME)).toBeOnTheScreen();
  });

  it('does not fetch Activity until the History tab is opened', async () => {
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.EMPTY_STATE);

    expect(messengerCall).toHaveBeenCalledWith(
      'PredictPortfolioService:getPositions',
      KALSHI_VENUE_ID,
      { limit: 20 },
    );
    expect(messengerCall).not.toHaveBeenCalledWith(
      'PredictPortfolioService:getActivity',
      KALSHI_VENUE_ID,
      { limit: 20 },
    );

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
    );
    await view.findByText('No activity yet');

    expect(messengerCall).toHaveBeenCalledWith(
      'PredictPortfolioService:getActivity',
      KALSHI_VENUE_ID,
      { limit: 20 },
    );
  });

  it('does not fetch Positions when Portfolio opens on History', async () => {
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });
    await view.findByText('No activity yet');

    expect(messengerCall).toHaveBeenCalledWith(
      'PredictPortfolioService:getActivity',
      KALSHI_VENUE_ID,
      { limit: 20 },
    );
    expect(messengerCall).not.toHaveBeenCalledWith(
      'PredictPortfolioService:getPositions',
      KALSHI_VENUE_ID,
      { limit: 20 },
    );
  });

  it('does not complete Portfolio TTI while the active list is still loading', async () => {
    const endTraceSpy = jest.spyOn(Trace, 'endTrace');
    mockPredictNextMessenger((action: string) => {
      if (action === 'PredictPortfolioService:getPortfolioSummary') {
        return Promise.resolve(makePredictNextSummary());
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return new Promise(() => undefined);
      }
      return Promise.resolve({ venueId: 'kalshi', activity: [] });
    });

    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.POSITIONS_LOADING),
    ).toBeOnTheScreen();
    expect(endTraceSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: Trace.TraceName.PredictNextPortfolioView,
        data: { success: true },
      }),
    );
  });

  it('renders every valued field of open and resolved Positions', async () => {
    configurePredictNextFeeds({
      positions: [
        makePredictNextPosition(),
        makePredictNextPosition({
          marketId: 'KXNBAGAME-20MAY01-LALBOS-LAL',
          status: 'settled',
          shares: '5',
          costBasis: '3.22',
          currentValue: '5.00',
          unrealizedPnl: '1.78',
          unrealizedPnlPercent: '55.28',
        }),
        makePredictNextPosition({
          marketId: 'KXNBAGAME-21MAY01-LALBOS-LAL',
          status: 'claimable',
          shares: '4',
          costBasis: '2.00',
          currentValue: '4.00',
          unrealizedPnl: '2.00',
          unrealizedPnlPercent: '100',
        }),
      ],
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    await view.findByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST);
    const [open, settled, claimable] = view.getAllByTestId(
      PredictPortfolioScreenTestIds.POSITION_ROW,
    );

    expect(within(open).getByText('Lakers vs Celtics')).toBeOnTheScreen();
    expect(within(open).getByText('Will the Lakers win?')).toBeOnTheScreen();
    expect(within(open).getByText('Lakers · 75 shares')).toBeOnTheScreen();
    expect(
      within(open).getByTestId(
        PredictPortfolioScreenTestIds.POSITION_ROW_VALUE,
      ),
    ).toHaveTextContent('$45.00');
    expect(
      within(open).getByTestId(PredictPortfolioScreenTestIds.POSITION_ROW_PNL),
    ).toHaveTextContent('+$3.75 (+9.09%)');
    expect(
      within(settled).getByTestId(
        PredictPortfolioScreenTestIds.POSITION_ROW_STATUS,
      ),
    ).toHaveTextContent('Settled');
    expect(
      within(settled).getByTestId(
        PredictPortfolioScreenTestIds.POSITION_ROW_VALUE,
      ),
    ).toHaveTextContent('$5.00');
    expect(
      within(claimable).getByTestId(
        PredictPortfolioScreenTestIds.POSITION_ROW_STATUS,
      ),
    ).toHaveTextContent('Claimable');
    expect(
      view.queryByText(strings('predict_next.portfolio.cash_out')),
    ).not.toBeOnTheScreen();
    expect(messengerCall).toHaveBeenCalledWith(
      'PredictPortfolioService:getPositions',
      KALSHI_VENUE_ID,
      { limit: 20 },
    );
  });

  it('names threshold Positions by their Market labels, so two Players in one Game read differently', async () => {
    const event = makePredictNextPlayerPropsEvent();
    configurePredictNextFeeds({
      positions: [
        makePredictNextPosition(
          makePredictNextThresholdEntry(
            event,
            'Rhamondre Stevenson',
            60,
            'yes',
          ),
        ),
        makePredictNextPosition(
          makePredictNextThresholdEntry(event, 'Kenneth Walker', 50, 'yes'),
        ),
        makePredictNextPosition(),
      ],
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    await view.findByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST);
    const [stevenson, walker, lakers] = view.getAllByTestId(
      PredictPortfolioScreenTestIds.POSITION_ROW,
    );

    expect(
      await within(stevenson).findByText(
        'Yes · Rhamondre Stevenson · 60+ · 75 shares',
      ),
    ).toBeOnTheScreen();
    expect(
      await within(walker).findByText('Yes · Kenneth Walker · 50+ · 75 shares'),
    ).toBeOnTheScreen();
    expect(within(lakers).getByText('Lakers · 75 shares')).toBeOnTheScreen();
    // The entry context names the Market: no Event is read for it.
    expect(messengerCall).not.toHaveBeenCalledWith(
      'PredictMarketDataService:getEvent',
      expect.anything(),
      expect.anything(),
    );
  });

  it('shows an unquoted Position as having no price, never $0.00', async () => {
    configurePredictNextFeeds({
      positions: [
        makePredictNextPosition({
          currentValue: undefined,
          unrealizedPnl: undefined,
          unrealizedPnlPercent: undefined,
        }),
      ],
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    const row = await view.findByTestId(
      PredictPortfolioScreenTestIds.POSITION_ROW,
    );

    expect(
      within(row).getByTestId(
        PredictPortfolioScreenTestIds.POSITION_ROW_VALUE_UNAVAILABLE,
      ),
    ).toHaveTextContent('No price');
    expect(
      within(row).queryByTestId(
        PredictPortfolioScreenTestIds.POSITION_ROW_VALUE,
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(row).queryByTestId(PredictPortfolioScreenTestIds.POSITION_ROW_PNL),
    ).not.toBeOnTheScreen();
    expect(within(row).queryByText(/\$0\.00/u)).not.toBeOnTheScreen();
  });

  it('shows the latest copy of a Position repeated across pages', async () => {
    configurePredictNextFeeds({
      positionPages: [
        {
          positions: [makePredictNextPosition()],
          nextCursor: 'page-2',
        },
        {
          cursor: 'page-2',
          positions: [
            makePredictNextPosition({
              status: 'settled',
              currentValue: '75.00',
              unrealizedPnl: '33.75',
              unrealizedPnlPercent: '81.82',
            }),
          ],
        },
      ],
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST);

    await act(async () => {
      fireEvent(
        view.getByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST),
        'onEndReached',
      );
    });

    await waitFor(() =>
      expect(
        view.getByTestId(PredictPortfolioScreenTestIds.POSITION_ROW_STATUS),
      ).toHaveTextContent('Settled'),
    );
    expect(
      view.getAllByTestId(PredictPortfolioScreenTestIds.POSITION_ROW),
    ).toHaveLength(1);
  });

  it('renders a Position without catalog context with neutral copy, never its ticker', async () => {
    configurePredictNextFeeds({
      positions: [makePredictNextPosition({ context: undefined, side: 'no' })],
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    const row = await view.findByTestId(
      PredictPortfolioScreenTestIds.POSITION_ROW,
    );

    expect(
      within(row).getByText('Market details unavailable'),
    ).toBeOnTheScreen();
    expect(within(row).getByText('No · 75 shares')).toBeOnTheScreen();
    expect(within(row).queryByText(/KXNBAGAME/u)).not.toBeOnTheScreen();
  });

  it('renders trades and Settlements in the pinned order with their amounts', async () => {
    const timestamp = '2026-09-01T12:00:00.000Z';
    configurePredictNextFeeds({
      // The backend's pinned order: newest first, then trades before
      // Settlements at an equal timestamp.
      activity: [
        makePredictNextTrade({ timestamp }),
        makePredictNextSettlement({ timestamp }),
        makePredictNextTrade({
          id: '0199e2b4-1f0d-7c55-8a10-6b7c8d9e0f1a',
          action: 'buy',
          shares: '50',
          price: '0.55',
          amount: '28.28',
          fee: '0.78',
          realizedPnl: undefined,
          timestamp: '2026-08-30T16:30:02.118Z',
        }),
      ],
    });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });

    await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LIST);
    const rows = view.getAllByTestId(
      PredictPortfolioScreenTestIds.ACTIVITY_ROW,
    );

    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText('Sold Lakers')).toBeOnTheScreen();
    expect(
      within(rows[0]).getByTestId(
        PredictPortfolioScreenTestIds.ACTIVITY_ROW_AMOUNT,
      ),
    ).toHaveTextContent('+$5.93');
    expect(within(rows[0]).getByText('10 @ $0.61')).toBeOnTheScreen();
    expect(within(rows[1]).getByText('Settled · Lakers')).toBeOnTheScreen();
    expect(
      within(rows[1]).getByTestId(
        PredictPortfolioScreenTestIds.ACTIVITY_ROW_AMOUNT,
      ),
    ).toHaveTextContent('+$10.00');
    expect(within(rows[2]).getByText('Bought Lakers')).toBeOnTheScreen();
    expect(
      within(rows[2]).getByTestId(
        PredictPortfolioScreenTestIds.ACTIVITY_ROW_AMOUNT,
      ),
    ).toHaveTextContent('-$28.28');
    expect(
      view.queryByTestId(
        PredictPortfolioScreenTestIds.ACTIVITY_SETTLEMENTS_HORIZON,
      ),
    ).not.toBeOnTheScreen();
    expect(messengerCall).toHaveBeenCalledWith(
      'PredictPortfolioService:getActivity',
      KALSHI_VENUE_ID,
      { limit: 20 },
    );
  });

  it('names threshold trades and Settlements by their Market labels', async () => {
    const event = makePredictNextPlayerPropsEvent();
    configurePredictNextFeeds({
      activity: [
        makePredictNextTrade(
          makePredictNextThresholdEntry(
            event,
            'Rhamondre Stevenson',
            60,
            'yes',
          ),
        ),
        makePredictNextSettlement(
          makePredictNextThresholdEntry(event, 'Kenneth Walker', 50, 'no'),
        ),
      ],
    });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });

    await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LIST);
    const [trade, settlement] = view.getAllByTestId(
      PredictPortfolioScreenTestIds.ACTIVITY_ROW,
    );

    expect(
      await within(trade).findByText('Sold Yes · Rhamondre Stevenson · 60+'),
    ).toBeOnTheScreen();
    expect(
      await within(settlement).findByText(
        'Settled · No · Kenneth Walker · 50+',
      ),
    ).toBeOnTheScreen();
  });

  it('renders a losing Settlement without context as $0.00 with neutral copy', async () => {
    configurePredictNextFeeds({
      activity: [
        makePredictNextSettlement({
          side: 'no',
          result: 'yes',
          proceeds: '0',
          realizedPnl: '-3.36',
          context: undefined,
        }),
      ],
    });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });

    const row = await view.findByTestId(
      PredictPortfolioScreenTestIds.ACTIVITY_ROW,
    );

    expect(within(row).getByText('Settled · No')).toBeOnTheScreen();
    expect(
      within(row).getByText('Market details unavailable'),
    ).toBeOnTheScreen();
    expect(
      within(row).getByTestId(
        PredictPortfolioScreenTestIds.ACTIVITY_ROW_AMOUNT,
      ),
    ).toHaveTextContent('$0.00');
  });

  it('says from when Settlements are complete when a page reaches the archive', async () => {
    const horizon = '2026-08-27T00:00:00.000Z';
    configurePredictNextFeeds({
      activity: [makePredictNextTrade()],
      settlementsCompleteFrom: horizon,
    });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });

    const notice = await view.findByTestId(
      PredictPortfolioScreenTestIds.ACTIVITY_SETTLEMENTS_HORIZON,
    );

    const date = new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(horizon));
    expect(notice).toHaveTextContent(
      `Settlements are complete from ${date}. Earlier ones may be missing.`,
    );
  });

  it('renders deliberate empty states on both tabs', async () => {
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.EMPTY_STATE),
    ).toBeOnTheScreen();
    expect(view.getByText('No positions yet')).toBeOnTheScreen();

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
    );

    expect(await view.findByText('No activity yet')).toBeOnTheScreen();
    expect(
      view.getByText('Your trades and settlements will appear here.'),
    ).toBeOnTheScreen();
  });

  it('fetches the next Positions page on end reached', async () => {
    mockPredictNextMessenger((action: string) => {
      if (action === 'PredictPortfolioService:getPortfolioSummary') {
        return Promise.resolve(makePredictNextSummary());
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return Promise.resolve({
          venueId: 'kalshi',
          positions: [makePredictNextPosition()],
          nextCursor: 'page-2',
        });
      }
      if (action === 'PredictPortfolioService:getActivity') {
        return Promise.resolve({ venueId: 'kalshi', activity: [] });
      }
      return Promise.resolve(undefined);
    });

    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST);

    let resolveNextPage: (value: unknown) => void = () => undefined;
    await act(async () => {
      mockPredictNextMessenger((action: string) => {
        if (action === 'PredictPortfolioService:getPositions') {
          return new Promise((resolve) => {
            resolveNextPage = resolve;
          });
        }
        return Promise.resolve(undefined);
      });
      fireEvent(
        view.getByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST),
        'onEndReached',
      );
    });

    expect(
      await view.findByTestId(
        PredictPortfolioScreenTestIds.POSITIONS_NEXT_PAGE_LOADING,
      ),
    ).toBeOnTheScreen();

    await act(async () => {
      resolveNextPage({
        venueId: 'kalshi',
        positions: [makePredictNextPosition({ marketId: 'market-2' })],
      });
    });

    await waitFor(() =>
      expect(
        view.queryByTestId(
          PredictPortfolioScreenTestIds.POSITIONS_NEXT_PAGE_LOADING,
        ),
      ).not.toBeOnTheScreen(),
    );
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST),
    ).toBeOnTheScreen();
  });

  it('fetches the next Activity page on end reached', async () => {
    mockPredictNextMessenger((action: string) => {
      if (action === 'PredictPortfolioService:getPortfolioSummary') {
        return Promise.resolve(makePredictNextSummary());
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return Promise.resolve({ venueId: 'kalshi', positions: [] });
      }
      if (action === 'PredictPortfolioService:getActivity') {
        return Promise.resolve({
          venueId: 'kalshi',
          activity: [makePredictNextTrade()],
          nextCursor: 'page-2',
        });
      }
      return Promise.resolve(undefined);
    });

    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE);
    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
    );
    await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LIST);

    let resolveNextPage: (value: unknown) => void = () => undefined;
    await act(async () => {
      mockPredictNextMessenger((action: string) => {
        if (action === 'PredictPortfolioService:getActivity') {
          return new Promise((resolve) => {
            resolveNextPage = resolve;
          });
        }
        return Promise.resolve(undefined);
      });
      fireEvent(
        view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LIST),
        'onEndReached',
      );
    });

    expect(
      await view.findByTestId(
        PredictPortfolioScreenTestIds.ACTIVITY_NEXT_PAGE_LOADING,
      ),
    ).toBeOnTheScreen();

    await act(async () => {
      resolveNextPage({
        venueId: 'kalshi',
        activity: [makePredictNextSettlement()],
      });
    });

    await waitFor(() =>
      expect(
        view.queryByTestId(
          PredictPortfolioScreenTestIds.ACTIVITY_NEXT_PAGE_LOADING,
        ),
      ).not.toBeOnTheScreen(),
    );
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LIST),
    ).toBeOnTheScreen();
  });

  it('loads one explicitly requested page at a time through empty Activity scan pages', async () => {
    const activityRequests: string[] = [];
    // The app targets ES2022, before Promise.withResolvers.
    let resolveNextPage: (value: { body: unknown }) => void = () => undefined;
    composeActivityTransport(async (url) => {
      activityRequests.push(url);
      if (activityRequests.length === 1) {
        return {
          body: {
            venueId: 'kalshi',
            activity: [],
            nextCursor: 'opaque-v2-scan-2',
            settlementsCompleteFrom: '2026-08-27T00:00:00.000Z',
          },
        };
      }
      if (activityRequests.length === 2) {
        return new Promise((resolve) => {
          resolveNextPage = resolve;
        });
      }
      return {
        body: { venueId: 'kalshi', activity: [makePredictNextTrade()] },
      };
    });
    const view = renderPredictPortfolioScreen(
      { venueId: KALSHI_VENUE_ID, initialTab: 'activity' },
      true,
    );

    const loadMore = await view.findByTestId(
      PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE,
    );
    expect(view.queryByText('No activity yet')).not.toBeOnTheScreen();
    expect(activityRequests).toEqual([
      'https://predict.example/v1/venues/kalshi/activity?limit=20',
    ]);
    expect(
      view.getByTestId(
        PredictPortfolioScreenTestIds.ACTIVITY_SETTLEMENTS_HORIZON,
      ),
    ).toBeOnTheScreen();

    fireEvent.press(loadMore);
    await waitFor(() =>
      expect(
        view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE),
      ).toBeDisabled(),
    );
    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE),
    );
    expect(activityRequests).toEqual([
      'https://predict.example/v1/venues/kalshi/activity?limit=20',
      'https://predict.example/v1/venues/kalshi/activity?limit=20&cursor=opaque-v2-scan-2',
    ]);

    await act(async () => {
      resolveNextPage({
        body: {
          venueId: 'kalshi',
          activity: [],
          nextCursor: 'opaque-v2-scan-3',
        },
      });
    });
    await waitFor(() =>
      expect(
        view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE),
      ).toBeEnabled(),
    );
    expect(activityRequests).toHaveLength(2);

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE),
    );
    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ROW),
    ).toBeOnTheScreen();
    expect(activityRequests).toEqual([
      'https://predict.example/v1/venues/kalshi/activity?limit=20',
      'https://predict.example/v1/venues/kalshi/activity?limit=20&cursor=opaque-v2-scan-2',
      'https://predict.example/v1/venues/kalshi/activity?limit=20&cursor=opaque-v2-scan-3',
    ]);
    expect(
      view.queryByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE),
    ).not.toBeOnTheScreen();
    expect(view.queryByText('+$5.93')).not.toBeOnTheScreen();
  });

  it('stops scroll-driven loading after an empty page without discarding cached Activity', async () => {
    let activityRequests = 0;
    mockPredictNextMessenger((action) => {
      if (action === 'PredictPortfolioService:getPortfolioSummary') {
        return Promise.resolve(makePredictNextSummary());
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return Promise.resolve({ venueId: 'kalshi', positions: [] });
      }
      if (action === 'PredictPortfolioService:getActivity') {
        activityRequests += 1;
        return Promise.resolve(
          activityRequests === 1
            ? {
                venueId: 'kalshi',
                activity: [makePredictNextTrade()],
                nextCursor: 'scan-2',
              }
            : { venueId: 'kalshi', activity: [], nextCursor: 'scan-3' },
        );
      }
      return Promise.resolve(undefined);
    });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });
    const list = await view.findByTestId(
      PredictPortfolioScreenTestIds.ACTIVITY_LIST,
    );
    fireEvent(list, 'onEndReached');
    await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE);
    expect(activityRequests).toBe(2);
    fireEvent(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LIST),
      'onEndReached',
    );
    expect(activityRequests).toBe(2);
    expect(
      view.getAllByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ROW),
    ).toHaveLength(1);
    expect(view.queryByText('No activity yet')).not.toBeOnTheScreen();

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE),
    );
    await waitFor(() => expect(activityRequests).toBe(3));
  });

  it('retries a failed empty-page continuation at the same cursor before showing an exhausted empty state', async () => {
    const announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockReturnValue(undefined);
    const activityRequests: string[] = [];
    composeActivityTransport(async (url) => {
      activityRequests.push(url);
      if (activityRequests.length === 1) {
        return {
          body: {
            venueId: 'kalshi',
            activity: [],
            nextCursor: 'opaque-v2-retry-cursor',
          },
        };
      }
      if (activityRequests.length === 2) {
        return { status: 400, body: { code: 'invalid_request' } };
      }
      return { body: { venueId: 'kalshi', activity: [] } };
    });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });

    fireEvent.press(
      await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE),
    );
    await view.findByText("Couldn't load.");
    expect(announceSpy).toHaveBeenCalledTimes(1);
    expect(announceSpy).toHaveBeenCalledWith("Couldn't load.");
    expect(activityRequests).toHaveLength(2);
    expect(view.queryByText('No activity yet')).not.toBeOnTheScreen();
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
    ).toBeOnTheScreen();

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE),
    );
    await view.findByText('No activity yet');
    expect(activityRequests).toEqual([
      'https://predict.example/v1/venues/kalshi/activity?limit=20',
      'https://predict.example/v1/venues/kalshi/activity?limit=20&cursor=opaque-v2-retry-cursor',
      'https://predict.example/v1/venues/kalshi/activity?limit=20&cursor=opaque-v2-retry-cursor',
    ]);
    expect(
      view.queryByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOAD_MORE),
    ).not.toBeOnTheScreen();
  });

  it('names explicit demo settlement permission degradation while retaining archive and trade displays', async () => {
    const horizon = '2026-08-27T00:00:00.000Z';
    mockPredictNextMessenger((action) => {
      if (action === 'PredictPortfolioService:getPortfolioSummary') {
        return Promise.resolve(makePredictNextSummary());
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return Promise.resolve({ venueId: 'kalshi', positions: [] });
      }
      if (action === 'PredictPortfolioService:getActivity') {
        return Promise.resolve({
          venueId: 'kalshi',
          activity: [makePredictNextTrade()],
          settlementsCompleteFrom: horizon,
          settlementsDegradedReason: 'venue_permission_denied',
        });
      }
      return Promise.resolve(undefined);
    });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });

    await waitFor(() =>
      expect(
        view.getByTestId(
          PredictPortfolioScreenTestIds.ACTIVITY_SETTLEMENTS_DEGRADED,
        ),
      ).toHaveTextContent(
        'Settlements are unavailable in this demo environment. Your trades are still shown.',
      ),
    );
    // The Balance section settles on its own Summary read.
    await waitFor(() =>
      expect(
        view.getByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
      ).toBeOnTheScreen(),
    );
    expect(
      view.getByTestId(
        PredictPortfolioScreenTestIds.ACTIVITY_SETTLEMENTS_HORIZON,
      ),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ROW),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ERROR),
    ).not.toBeOnTheScreen();
  });

  it('retries a failed Activity read independently of the Summary', async () => {
    configurePredictNextFeeds({
      activity: new Error('Activity failed'),
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE);
    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
    );
    await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ERROR);
    expect(
      view.queryByTestId(
        PredictPortfolioScreenTestIds.ACTIVITY_SETTLEMENTS_DEGRADED,
      ),
    ).not.toBeOnTheScreen();
    // The Summary stays independently loaded.
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
    ).toBeOnTheScreen();

    configurePredictNextFeeds({
      activity: [makePredictNextTrade()],
    });
    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_RETRY),
    );

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LIST),
    ).toBeOnTheScreen();
  });

  it('navigates an Activity entry to its Event when catalog identity is available', async () => {
    configurePredictNextFeeds({
      activity: [
        makePredictNextSettlement({
          context: {
            eventId: 'nfl-1',
            eventTitle: 'Lakers vs Celtics',
            marketQuestion: 'Will the Lakers win?',
            outcomeLabel: 'Lakers',
          },
        }),
      ],
    });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });

    fireEvent.press(
      await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ROW),
    );

    await waitFor(() =>
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictMarketDataService:getEvent',
        'kalshi',
        'nfl-1',
      ),
    );
    expect(
      await view.findByTestId(PredictEventScreenTestIds.GAME_HEADER),
    ).toBeOnTheScreen();
  });

  it('renders first-load placeholders for the Summary, Positions and Activity', async () => {
    // Never-resolving reads keep every panel in its loading state.
    mockPredictNextMessenger(() => new Promise(() => undefined));

    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    const summaryLoading = await view.findByTestId(
      PredictPortfolioScreenTestIds.SUMMARY_LOADING,
    );
    expect(
      view.getAllByTestId(PredictPortfolioScreenTestIds.SUMMARY_LOADING),
    ).toHaveLength(1);
    expect(
      within(summaryLoading).getByText('Available balance'),
    ).toBeOnTheScreen();
    expect(
      within(summaryLoading).getByText('Unrealized P&L'),
    ).toBeOnTheScreen();
    expect(
      within(summaryLoading).queryByText(
        strings('predict_next.portfolio.total_value'),
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(summaryLoading).queryByText(
        strings('predict_next.portfolio.positions_value'),
      ),
    ).not.toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
    ).not.toBeOnTheScreen();
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.POSITIONS_LOADING),
    ).toBeOnTheScreen();

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
    );

    expect(
      view.getAllByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LOADING),
    ).toHaveLength(1);
  });

  it('retries a failed Positions read independently of the Summary', async () => {
    configurePredictNextFeeds({
      positions: new Error('Positions failed'),
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    await view.findByTestId(PredictPortfolioScreenTestIds.POSITIONS_ERROR);
    // The Summary stays independently loaded; wait for its own read.
    await waitFor(() =>
      expect(
        view.getByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
      ).toBeOnTheScreen(),
    );

    mockPredictNextMessenger((action: string) => {
      if (action === 'PredictPortfolioService:getPositions') {
        return Promise.resolve({
          venueId: 'kalshi',
          positions: [makePredictNextPosition()],
        });
      }
      if (action === 'PredictPortfolioService:getActivity') {
        return Promise.resolve({ venueId: 'kalshi', activity: [] });
      }
      if (action === 'PredictPortfolioService:getPortfolioSummary') {
        return Promise.resolve(makePredictNextSummary());
      }
      return Promise.resolve(undefined);
    });

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.POSITIONS_RETRY),
    );

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST),
    ).toBeOnTheScreen();
    expect(view.getByText('Lakers vs Celtics')).toBeOnTheScreen();
  });

  it('keeps Activity failing on its own when Positions load', async () => {
    configurePredictNextFeeds({
      positions: [makePredictNextPosition()],
      activity: new Error('Activity failed'),
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST),
    ).toBeOnTheScreen();

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
    );

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ERROR),
    ).toBeOnTheScreen();
    // The hidden Positions panel keeps its loaded rows.
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST, {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictPortfolioScreenTestIds.POSITIONS_ERROR, {
        includeHiddenElements: true,
      }),
    ).not.toBeOnTheScreen();
  });

  it('navigates a Position to its Event when catalog identity is available', async () => {
    configurePredictNextFeeds({
      positions: [
        makePredictNextPosition({
          context: {
            eventId: 'nfl-1',
            eventTitle: 'Lakers vs Celtics',
            marketQuestion: 'Will the Lakers win?',
            outcomeLabel: 'Lakers',
          },
        }),
      ],
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    fireEvent.press(
      await view.findByTestId(PredictPortfolioScreenTestIds.POSITION_ROW),
    );

    await waitFor(() =>
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictMarketDataService:getEvent',
        'kalshi',
        'nfl-1',
      ),
    );
    expect(
      await view.findByTestId(PredictEventScreenTestIds.GAME_HEADER),
    ).toBeOnTheScreen();
  });

  it('does not navigate a degraded Position without catalog identity', async () => {
    configurePredictNextFeeds({
      positions: [makePredictNextPosition({ context: undefined })],
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    fireEvent.press(
      await view.findByTestId(PredictPortfolioScreenTestIds.POSITION_ROW),
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(messengerCall).not.toHaveBeenCalledWith(
      'PredictMarketDataService:getEvent',
      'kalshi',
      'KXNBAGAME-26MAY12-LALBOS',
    );
    expect(
      view.getByTestId(PredictPortfolioScreenTestIds.POSITIONS_CONTENT),
    ).toBeOnTheScreen();
  });

  it('masks Position and Activity amounts in privacy mode', async () => {
    configurePredictNextFeeds({
      positions: [makePredictNextPosition()],
      activity: [makePredictNextSettlement()],
    });
    const view = renderPredictPortfolioScreen(
      { venueId: KALSHI_VENUE_ID },
      true,
    );

    await view.findByTestId(PredictPortfolioScreenTestIds.POSITIONS_LIST);

    expect(view.queryByText('$45.00')).not.toBeOnTheScreen();
    expect(view.queryByText('+$3.75 (+9.09%)')).not.toBeOnTheScreen();
    expect(view.queryByText('Lakers · 75 shares')).not.toBeOnTheScreen();
    expect(view.getByText('Lakers vs Celtics')).toBeOnTheScreen();

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
    );
    await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_LIST);

    expect(view.queryByText('+$10.00')).not.toBeOnTheScreen();
    expect(view.getByText('Settled · Lakers')).toBeOnTheScreen();
  });

  describe('platform reset', () => {
    const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>();
    const composedServices: ReturnType<
      typeof composePredictNextPortfolioTrading
    >[] = [];
    const testRestores: (() => void)[] = [];

    afterEach(() => {
      testRestores.splice(0).forEach((restore) => restore());
      composedServices.splice(0).forEach((composed) => composed.destroy());
      delete (Engine.context as Record<string, unknown>).PredictOrderService;
    });

    it('shows no previous Summary on a screen that remounts after a reset', async () => {
      // Real services over the stubbed transport, as the Engine composes
      // them: both caches under test are real.
      let balance = '123.12';
      fetchMock.mockImplementation(async (url) => {
        const payload = String(url).includes('/portfolio/summary')
          ? makePredictNextSummary({
              availableBalance: balance,
              positionsValue: '0',
              totalValue: balance,
            })
          : String(url).includes('/balance')
            ? { venueId: 'kalshi', currency: 'USD', available: balance }
            : String(url).includes('/positions')
              ? { venueId: 'kalshi', positions: [] }
              : { venueId: 'kalshi', activity: [] };
        return {
          ok: true,
          status: 200,
          json: async () => payload,
        } as Response;
      });
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const trading = composePredictNextPortfolioTrading();
      composedServices.push(trading);
      (Engine.context as Record<string, unknown>).PredictOrderService =
        trading.orderService;
      testRestores.push(routePredictPortfolioServicesTo(trading.rootMessenger));

      // One shared UI query client for both mounts: it stands in for the
      // app-wide cache, which survives the reset in production.
      const queryClient = createComponentViewQueryClient();
      const view = renderPredictPortfolioScreen(
        { venueId: KALSHI_VENUE_ID },
        false,
        queryClient,
      );
      await waitFor(() =>
        expect(
          view.getByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
        ).toHaveTextContent('$123.12'),
      );

      // The reset: the portfolio purge, then the shared client clear.
      balance = '500.00';
      await act(async () => {
        await trading.portfolioService.clearAccountData();
        queryClient.clear();
      });

      // The reset lands on onboarding, so the screen remounts afterwards.
      // Neither cache may answer for the new person first.
      view.unmount();
      const remounted = renderPredictPortfolioScreen(
        { venueId: KALSHI_VENUE_ID },
        false,
        queryClient,
      );
      expect(remounted.queryByText('$123.12')).not.toBeOnTheScreen();
      await waitFor(() =>
        expect(
          remounted.getByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
        ).toHaveTextContent('$500.00'),
      );
    });
  });

  describe('deposit status line', () => {
    it('shows awaiting_transfer on the Portfolio summary card and opens DepositInProgressSheet on tap', async () => {
      configurePredictNextFeeds({
        summary: makePredictNextSummary({
          availableBalance: '120.50',
          totalValue: '153.50',
        }),
        depositStatus: awaitingTransferDeposit,
      });
      const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

      const statusLine = await view.findByTestId(
        PredictPortfolioScreenTestIds.DEPOSIT_STATUS,
      );
      expect(statusLine).toHaveTextContent('Deposit waiting for your transfer');
      expect(statusLine).toHaveProp('hitSlop', { top: 11, bottom: 11 });
      expect(
        await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
      ).toHaveTextContent('$120.50');

      // Re-query at press time: the summary card re-renders when the balance
      // read lands, which can detach the captured status line.
      fireEvent.press(
        view.getByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS),
      );

      expect(
        await view.findByTestId(PredictDepositScreenTestIds.IN_PROGRESS),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
      ).toBeOnTheScreen();
    });

    it('shows Deposit processing without adding pending funds or writing a funding row to Activity', async () => {
      configurePredictNextFeeds({
        activity: [],
        summary: makePredictNextSummary({
          availableBalance: '120.50',
          totalValue: '153.50',
        }),
        depositStatus: transferReportedDeposit,
      });
      const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

      expect(
        await view.findByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS),
      ).toHaveTextContent('Deposit processing');
      expect(
        await view.findByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
      ).toHaveTextContent('$120.50');

      fireEvent.press(
        view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
      );
      expect(
        await view.findByTestId(PredictPortfolioScreenTestIds.EMPTY_STATE),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ROW),
      ).not.toBeOnTheScreen();
    });

    it('shows Deposit under review with full supportReference, no retry button, and lets the user copy it', async () => {
      configurePredictNextFeeds({ depositStatus: needsReviewDeposit });
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

      const statusLine = await view.findByTestId(
        PredictPortfolioScreenTestIds.DEPOSIT_STATUS,
      );
      expect(statusLine).toHaveTextContent(
        `Deposit under review · Ref ${needsReviewDeposit.next.supportReference}`,
      );
      expect(view.queryByText(/retry|try again/iu)).not.toBeOnTheScreen();

      // Re-query at press time (the summary card re-renders when reads land).
      fireEvent.press(
        view.getByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS),
      );
      // Flush microtasks and the next macrotask turn so an async sheet open would surface.
      await act(async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      });
      expect(
        view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictDepositScreenTestIds.RETRY),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_RETRY),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
      ).not.toBeOnTheScreen();
      expect(view.queryByText(/retry|try again/iu)).not.toBeOnTheScreen();

      const copyButton = view.getByTestId(
        `${PredictPortfolioScreenTestIds.DEPOSIT_STATUS}-copy`,
      );
      expect(copyButton).toHaveProp('hitSlop', {
        top: 11,
        bottom: 11,
        left: 16,
        right: 16,
      });
      fireEvent.press(copyButton);
      expect(Clipboard.setString).toHaveBeenCalledWith(
        needsReviewDeposit.next.supportReference,
      );
      expect(announce).toHaveBeenCalledWith('Support reference copied');
    });

    it.each([
      ['failed', makeFailedDeposit(), 'Deposit failed'],
      ['cancelled', cancelledDeposit, 'Deposit cancelled'],
    ])(
      'shows %s deposit status once and removes it on the next visit',
      async (_label, fixture, expectedText) => {
        configurePredictNextFeeds({ depositStatus: fixture });
        const firstVisit = renderPredictPortfolioScreen({
          venueId: KALSHI_VENUE_ID,
        });

        expect(
          await firstVisit.findByTestId(
            PredictPortfolioScreenTestIds.DEPOSIT_STATUS,
          ),
        ).toHaveTextContent(expectedText);
        await waitFor(() =>
          expect(messengerCall).toHaveBeenCalledWith(
            'PredictFundingService:acknowledgeDepositNotice',
            'kalshi',
            fixture.operationId,
          ),
        );
        firstVisit.unmount();

        const secondVisit = renderPredictPortfolioScreen({
          venueId: KALSHI_VENUE_ID,
        });
        await secondVisit.findByTestId(
          PredictPortfolioScreenTestIds.BALANCE_VALUE,
        );
        expect(
          secondVisit.queryByTestId(
            PredictPortfolioScreenTestIds.DEPOSIT_STATUS,
          ),
        ).not.toBeOnTheScreen();
      },
    );

    it.each([
      ['loading', 'pending' as const],
      ['failed detail read', 'pending' as const],
      ['unavailable', new Error('catalog failed')],
      [
        'missing_environment',
        (() => {
          const { environment: _omitted, ...legacyCatalog } =
            KALSHI_STATIC_VENUE_CATALOG;
          return legacyCatalog;
        })(),
      ],
    ])(
      'disables Continue while explaining the %s state and keeping Cancel enabled on the open sheet',
      async (label, catalogState) => {
        configurePredictNextFeeds({ depositStatus: awaitingTransferDeposit });
        configurePredictNextCatalog(catalogState);
        const baseImplementation = messengerCall.getMockImplementation();
        messengerCall.mockImplementation(
          (action: string, ...args: unknown[]) => {
            if (action === 'PredictFundingService:getDeposit') {
              return label === 'failed detail read'
                ? Promise.reject(new Error('detail unavailable'))
                : Promise.resolve(awaitingTransferDeposit);
            }
            if (action === 'PredictFundingService:cancelDeposit') {
              return Promise.resolve({
                ...awaitingTransferDeposit,
                status: 'cancelled',
                next: null,
              });
            }
            return baseImplementation?.(action, ...args);
          },
        );
        const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

        await view.findByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS);
        // Re-query at press time (the summary card re-renders when reads
        // land under stress, which can detach the captured status line).
        fireEvent.press(
          view.getByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS),
        );

        // The sheet opens before the venue catalog read settles, so Continue
        // appearing does not prove the availability copy has rendered yet.
        if (label === 'loading' || label === 'failed detail read') {
          await waitFor(() =>
            expect(
              view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_LOADING),
            ).toHaveTextContent(
              strings('predict_next.deposit.in_progress.checking_availability'),
            ),
          );
          expect(
            view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_RETRY),
          ).not.toBeOnTheScreen();
        } else if (label === 'unavailable') {
          await waitFor(() =>
            expect(
              view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_ALERT),
            ).toHaveTextContent(
              strings('predict_next.deposit.unavailable_error'),
            ),
          );
          expect(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_RETRY),
          ).toBeOnTheScreen();
        } else {
          await waitFor(() =>
            expect(
              view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_ALERT),
            ).toHaveTextContent(strings('predict_next.deposit.unavailable')),
          );
          expect(
            view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_RETRY),
          ).not.toBeOnTheScreen();
        }
        expect(
          view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
        ).toBeDisabled();
        expect(
          view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
        ).toBeEnabled();

        await act(async () => {
          fireEvent.press(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
          );
        });

        if (label === 'failed detail read') {
          await view.findByText(
            strings('predict_next.deposit.in_progress.cancel_failed'),
          );
          expect(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
          ).toBeEnabled();
        } else {
          await waitForDepositSheetClosed(view);
        }

        const detailRead = [
          'PredictFundingService:getDeposit',
          'kalshi',
          awaitingTransferDeposit.operationId,
        ];
        expect(
          messengerCall.mock.calls.filter(
            ([action]) =>
              action === 'PredictFundingService:getDeposit' ||
              action === 'PredictFundingService:cancelDeposit',
          ),
        ).toEqual(
          label === 'failed detail read'
            ? [detailRead, detailRead]
            : [
                detailRead,
                [
                  'PredictFundingService:cancelDeposit',
                  'kalshi',
                  awaitingTransferDeposit.operationId,
                ],
              ],
        );
      },
    );

    it.each([
      ['catalog read error', new Error('catalog failed')],
      [
        'catalog omitting environment',
        (() => {
          const { environment: _omitted, ...legacyCatalog } =
            KALSHI_STATIC_VENUE_CATALOG;
          return legacyCatalog;
        })(),
      ],
    ])(
      'keeps Continue enabled, hides Cancel and unavailable copy, and reports a submitted transfer on %s',
      async (_label, catalogState) => {
        recordSessionDepositTransfer(
          {
            venueId: KALSHI_VENUE_ID,
            operationId: awaitingTransferDeposit.operationId,
            from: '0x0000000000000000000000000000000000000001',
            plan: {
              chainId: awaitingTransferDeposit.next.chainId,
              tokenContract: awaitingTransferDeposit.next
                .tokenContract as PredictHex,
              amount: awaitingTransferDeposit.next.amount as PredictAmount,
              depositAddress: awaitingTransferDeposit.next
                .depositAddress as PredictHex,
              planExpiresAt: awaitingTransferDeposit.next
                .planExpiresAt as PredictTimestamp,
            },
          },
          {
            txHash: DEFAULT_DEPOSIT_TX_HASH,
            chainId: awaitingTransferDeposit.chainId,
            to: awaitingTransferDeposit.next.tokenContract,
            data: encodeUsdcTransfer(
              awaitingTransferDeposit.next.depositAddress,
              awaitingTransferDeposit.next.amount as PredictAmount,
            ),
          },
        );
        configurePredictNextFeeds({ depositStatus: awaitingTransferDeposit });
        configurePredictNextCatalog(catalogState);
        // The resume path reads the submitted transfer from the wallet's
        // transactions, not only from the in-session record; seed it so the
        // enable state and the report cannot be undone by a stray clear
        // of the session record left by another test's pipeline.
        Engine.context.TransactionController.state.transactions = [
          makeDepositTransferTx(awaitingTransferDeposit, {
            id: 'tx-submitted-match',
            time: Date.parse(awaitingTransferDeposit.createdAt) - 300_000,
            txParams: {
              ...makeDepositTransferTx(awaitingTransferDeposit).txParams,
              from: '0x0000000000000000000000000000000000000001',
            },
          }),
        ];
        const addTxSpy = jest.spyOn(
          Engine.context.TransactionController,
          'addTransaction',
        );
        const baseImplementation = messengerCall.getMockImplementation();
        messengerCall.mockImplementation(
          (action: string, ...args: unknown[]) => {
            if (action === 'PredictFundingService:getDeposit') {
              return Promise.resolve(awaitingTransferDeposit);
            }
            if (action === 'PredictFundingService:reportDepositTransfer') {
              return Promise.resolve(transferReportedDeposit);
            }
            return baseImplementation?.(action, ...args);
          },
        );
        const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

        await view.findByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS);
        // Re-query at press time (the summary card re-renders when reads
        // land under stress, which can detach the captured status line).
        fireEvent.press(
          view.getByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS),
        );

        await view.findByTestId(
          PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE,
        );
        // Continue stays disabled while the Venue catalog read settles; the
        // enabled state comes from the seeded wallet transaction.
        await waitFor(() =>
          expect(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
          ).toBeEnabled(),
        );
        expect(
          view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
        ).not.toBeOnTheScreen();
        expect(
          view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_ALERT),
        ).not.toBeOnTheScreen();
        expect(
          view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_RETRY),
        ).not.toBeOnTheScreen();
        expect(
          view.getByText(
            strings('predict_next.deposit.in_progress.processing', {
              amount: '$25.50',
            }),
          ),
        ).toBeOnTheScreen();

        await act(async () => {
          fireEvent.press(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
          );
        });

        await waitFor(() =>
          expect(messengerCall).toHaveBeenCalledWith(
            'PredictFundingService:reportDepositTransfer',
            'kalshi',
            awaitingTransferDeposit.operationId,
            {
              txHash: DEFAULT_DEPOSIT_TX_HASH,
              chainId: awaitingTransferDeposit.chainId,
            },
          ),
        );
        expect(addTxSpy).not.toHaveBeenCalled();
        expect(messengerCall).not.toHaveBeenCalledWith(
          'PredictFundingService:cancelDeposit',
          expect.anything(),
          expect.anything(),
        );
        await waitForDepositSheetClosed(view);
      },
    );
  });
});
