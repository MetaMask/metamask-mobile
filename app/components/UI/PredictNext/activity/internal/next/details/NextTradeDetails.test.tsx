import React from 'react';
import { strings } from '../../../../../../../../locales/i18n';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import {
  NextTradeDetails,
  type PredictTradeListItem,
} from './NextTradeDetails';

jest.mock('../../legacy/details/useOpenPredictHome', () => ({
  useOpenPredictHome: () => jest.fn(),
}));

const sell = {
  type: 'predictionCashedOut',
  chainId: 'kalshi:mainnet',
  status: 'success',
  timestamp: Date.parse('2026-10-22T18:04:11.532Z'),
  hash: 'trade-sell',
  data: {
    token: {
      amount: '5.93',
      symbol: 'USD',
      direction: 'in',
      amountIsHumanReadable: true,
    },
    eventTitle: 'Kansas City at Buffalo',
    marketQuestion: 'Kansas City to win?',
    outcomeLabel: 'Kansas City',
    side: 'yes',
    price: '0.61',
    shares: '10',
    realizedPnl: '0.27',
  },
} as PredictTradeListItem;

describe('NextTradeDetails', () => {
  it('renders a Cash Out from the item, including net PnL', () => {
    const { getByText, queryByText } = renderWithProvider(
      <NextTradeDetails item={sell} />,
    );

    expect(getByText('Kansas City to win?')).toBeOnTheScreen();
    expect(getByText('Kansas City')).toBeOnTheScreen();
    expect(
      getByText(strings('predict.transactions.shares_sold')),
    ).toBeOnTheScreen();
    expect(getByText('10')).toBeOnTheScreen();
    expect(getByText('$0.6100')).toBeOnTheScreen();
    expect(getByText('+$0.27')).toBeOnTheScreen();
    expect(
      queryByText(strings('predict.transactions.predicted_amount')),
    ).toBeNull();
  });

  it('renders a buy from the item and omits net PnL', () => {
    const buy = {
      ...sell,
      type: 'predictionPlaced',
      data: { ...sell.data, realizedPnl: undefined },
    } as PredictTradeListItem;

    const { getByText, queryByText } = renderWithProvider(
      <NextTradeDetails item={buy} />,
    );

    expect(
      getByText(strings('predict.transactions.predicted_amount')),
    ).toBeOnTheScreen();
    expect(getByText('$5.93')).toBeOnTheScreen();
    expect(
      getByText(strings('predict.transactions.shares_bought')),
    ).toBeOnTheScreen();
    expect(queryByText(strings('predict.transactions.net_pnl'))).toBeNull();
  });

  it('names the Outcome side when the item has no catalog label', () => {
    const buy = {
      ...sell,
      type: 'predictionPlaced',
      data: {
        ...sell.data,
        outcomeLabel: undefined,
        marketQuestion: undefined,
        realizedPnl: undefined,
      },
    } as PredictTradeListItem;

    const { getByText } = renderWithProvider(<NextTradeDetails item={buy} />);

    expect(
      getByText(strings('predict_next.portfolio.outcome_side.yes')),
    ).toBeOnTheScreen();
    expect(getByText('Kansas City at Buffalo')).toBeOnTheScreen();
  });
});
