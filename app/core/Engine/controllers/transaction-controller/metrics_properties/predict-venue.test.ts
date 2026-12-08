import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';

import { TRANSACTION_EVENTS } from '../../../../Analytics/events/confirmations';
import { EMPTY_METRICS } from '../constants';
import type { TransactionMetricsBuilderRequest } from '../types';
import { getPredictVenueMetricsProperties } from './predict-venue';

const POLYMARKET = { venue: 'polymarket', predict_implementation: 'legacy' };
const KALSHI = { venue: 'kalshi', predict_implementation: 'next' };

const createTransaction = (
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta =>
  ({
    id: 'tx-1',
    type: TransactionType.simpleSend,
    txParams: { from: '0x1' },
    ...overrides,
  }) as TransactionMeta;

const createRequest = (
  transactionMeta: TransactionMeta,
  allTransactions: TransactionMeta[] = [],
): TransactionMetricsBuilderRequest => ({
  eventType: TRANSACTION_EVENTS.TRANSACTION_SUBMITTED,
  transactionMeta,
  allTransactions,
  getUIMetrics: () => EMPTY_METRICS,
  getState: jest.fn(
    () => ({}),
  ) as unknown as TransactionMetricsBuilderRequest['getState'],
  initMessenger: {} as never,
  smartTransactionsController: {} as never,
});

describe('getPredictVenueMetricsProperties', () => {
  it.each([
    TransactionType.predictDeposit,
    TransactionType.predictDepositAndOrder,
    TransactionType.predictWithdraw,
    TransactionType.predictClaim,
    TransactionType.predictRelayDeposit,
    TransactionType.predictAcrossDeposit,
    TransactionType.predictAcrossWithdraw,
  ])('reports polymarket and legacy for %s', (type) => {
    const request = createRequest(createTransaction({ type }));

    const result = getPredictVenueMetricsProperties(request);

    expect(result).toEqual({ properties: POLYMARKET, sensitiveProperties: {} });
  });

  it('reports kalshi and next for a Kalshi deposit', () => {
    const request = createRequest(
      createTransaction({ type: TransactionType.predictKalshiDeposit }),
    );

    const result = getPredictVenueMetricsProperties(request);

    expect(result.properties).toEqual(KALSHI);
  });

  it('reads a Predict type nested in a batch', () => {
    const request = createRequest(
      createTransaction({
        type: TransactionType.batch,
        nestedTransactions: [{ type: TransactionType.predictClaim }],
      }),
    );

    const result = getPredictVenueMetricsProperties(request);

    expect(result.properties).toEqual(POLYMARKET);
  });

  it('gives a MetaMask Pay step the venue of the Kalshi deposit it pays for', () => {
    const bridgeStep = createTransaction({
      id: 'bridge-1',
      type: TransactionType.bridge,
    });
    const kalshiDeposit = createTransaction({
      id: 'deposit-1',
      type: TransactionType.predictKalshiDeposit,
      requiredTransactionIds: ['bridge-1'],
    });
    const request = createRequest(bridgeStep, [kalshiDeposit, bridgeStep]);

    const result = getPredictVenueMetricsProperties(request);

    expect(result.properties).toEqual(KALSHI);
  });

  it('gives a MetaMask Pay step the venue of the Polymarket deposit it pays for', () => {
    const swapStep = createTransaction({
      id: 'swap-1',
      type: TransactionType.swap,
    });
    const deposit = createTransaction({
      id: 'deposit-1',
      type: TransactionType.predictDeposit,
      requiredTransactionIds: ['swap-1'],
    });
    const request = createRequest(swapStep, [deposit, swapStep]);

    const result = getPredictVenueMetricsProperties(request);

    expect(result.properties).toEqual(POLYMARKET);
  });

  it('reports nothing for a Kalshi deposit sent as a plain token transfer', () => {
    const request = createRequest(
      createTransaction({ type: TransactionType.tokenMethodTransfer }),
    );

    const result = getPredictVenueMetricsProperties(request);

    expect(result).toEqual({ properties: {}, sensitiveProperties: {} });
  });

  it('reports nothing for a transaction outside Predict', () => {
    const parent = createTransaction({
      id: 'perps-1',
      type: TransactionType.perpsDeposit,
      requiredTransactionIds: ['tx-1'],
    });
    const request = createRequest(createTransaction(), [parent]);

    const result = getPredictVenueMetricsProperties(request);

    expect(result.properties).toEqual({});
  });
});
