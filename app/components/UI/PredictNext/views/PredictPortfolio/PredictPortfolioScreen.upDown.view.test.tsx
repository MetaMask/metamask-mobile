import '../../../../../../tests/component-view/mocks';
import { act, fireEvent } from '@testing-library/react-native';
import {
  configurePredictNextFeeds,
  makePredictNextPosition,
  makePredictNextSettlement,
  makePredictNextSummary,
  makePredictNextTrade,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { renderPredictPortfolioScreen } from '../../../../../../tests/component-view/renderers/predictNext';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { PredictPortfolioScreenTestIds as TestIds } from './PredictPortfolioScreen.testIds';

/** Three 15-minute windows of one Event title and one Market question. */
const WINDOWS = [
  { eventId: 'KXBTC15M-26NOV261800', label: '6:00–6:15 PM ET' },
  { eventId: 'KXBTC15M-26NOV261815', label: '6:15–6:30 PM ET' },
  { eventId: 'KXBTC15M-26NOV261830', label: '6:30–6:45 PM ET' },
] as const;

const context = (eventId: string, label: string, withLabels: boolean) => ({
  eventId,
  eventTitle: 'Bitcoin up or down',
  marketQuestion: 'BTC price up in next 15 mins?',
  outcomeLabel: 'Up',
  ...(withLabels ? { marketLabels: [label] } : {}),
});

const positions = (withLabels: boolean) =>
  WINDOWS.map(({ eventId, label }, index) =>
    makePredictNextPosition({
      marketId: `${eventId}-15`,
      side: 'yes',
      status: index === 0 ? 'settled' : 'open',
      shares: `${10 + index}.00`,
      averagePrice: '0.64',
      costBasis: '6.40',
      currentValue: index === 0 ? '0.00' : '6.50',
      unrealizedPnl: index === 0 ? '-6.40' : '0.10',
      unrealizedPnlPercent: index === 0 ? '-100.00' : '1.56',
      context: context(eventId, label, withLabels),
    }),
  );

const TRADE_TIMES = [
  '2026-11-26T23:05:00.000Z',
  '2026-11-26T23:20:00.000Z',
  '2026-11-26T23:35:00.000Z',
];

const activity = (withLabels: boolean) => {
  const [first, ...rest] = WINDOWS.map(({ eventId, label }, index) =>
    makePredictNextTrade({
      id: `0199f6a0-8c1e-7b3a-9d2e-4f1a2b3c4d5${index}`,
      marketId: `${eventId}-15`,
      action: 'buy',
      side: 'yes',
      shares: '10',
      price: '0.64',
      amount: '6.40',
      realizedPnl: undefined,
      timestamp: TRADE_TIMES[index],
      context: context(eventId, label, withLabels),
    }),
  );
  // Newest first, as the API lists them: the first window's Settlement lands
  // after its own Trade and before the next window's.
  const settlement = makePredictNextSettlement({
    id: `settlement-${WINDOWS[0].eventId}-yes`,
    marketId: `${WINDOWS[0].eventId}-15`,
    side: 'yes',
    result: 'no',
    proceeds: '0.00',
    realizedPnl: '-6.40',
    timestamp: '2026-11-26T23:16:00.000Z',
    context: context(WINDOWS[0].eventId, WINDOWS[0].label, withLabels),
  });
  return [first, settlement, ...rest];
};

const renderPortfolio = async (withLabels: boolean) => {
  configurePredictNextFeeds({
    positions: positions(withLabels),
    activity: activity(withLabels),
    summary: makePredictNextSummary(),
  });
  const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
  await view.findByTestId(TestIds.BALANCE_VALUE);
  return view;
};

describe('PredictPortfolioScreen with Up/Down windows', () => {
  it('shows the window of each Position when the entry carries marketLabels', async () => {
    const view = await renderPortfolio(true);

    const rows = await view.findAllByTestId(TestIds.POSITION_ROW);

    expect(rows).toHaveLength(3);
    WINDOWS.forEach(({ label }, index) => {
      expect(rows[index]).toHaveTextContent(
        new RegExp(`Up · ${label} · ${10 + index} shares`, 'u'),
      );
    });
  });

  it('shows the window in the title of each Activity row, joined to the Outcome with " · "', async () => {
    const view = await renderPortfolio(true);
    await view.findAllByTestId(TestIds.POSITION_ROW);
    fireEvent.press(view.getByTestId(TestIds.ACTIVITY_TAB));

    const rows = await view.findAllByTestId(TestIds.ACTIVITY_ROW);
    await act(async () => undefined);

    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent(/^Bought Up · 6:00–6:15 PM ET/u);
    expect(rows[1]).toHaveTextContent(/^Settled · Up · 6:00–6:15 PM ET/u);
    expect(rows[2]).toHaveTextContent(/^Bought Up · 6:15–6:30 PM ET/u);
    expect(rows[3]).toHaveTextContent(/^Bought Up · 6:30–6:45 PM ET/u);
  });

  it('shows the Outcome alone when the entry has no marketLabels', async () => {
    const view = await renderPortfolio(false);

    const rows = await view.findAllByTestId(TestIds.POSITION_ROW);

    expect(rows[0]).toHaveTextContent(/Up · 10 shares/u);
    expect(rows[0]).not.toHaveTextContent(/PM ET/u);
  });
});
