import {
  TransactionPayStrategy,
  type TransactionData,
} from '@metamask/transaction-pay-controller';
import { checkDepositQuote } from './checkDepositQuote';
import {
  makePayDepositTx,
  PAY_DEPOSIT,
} from '../payDeposit/payDeposit.testUtils';

const tx = makePayDepositTx();
const request = {
  recipient: PAY_DEPOSIT.depositAddress,
  targetAmountMinimum: '25500000',
  targetChainId: tx.chainId,
  targetTokenAddress: tx.txParams.to,
  isTrueExactOutput: true,
};
const relay = {
  strategy: TransactionPayStrategy.Relay,
  request,
  original: {
    request: {
      recipient: request.recipient,
      destinationCurrency: request.targetTokenAddress,
      destinationChainId: PAY_DEPOSIT.chainId,
      amount: request.targetAmountMinimum,
      tradeType: 'EXACT_OUTPUT',
      enableTrueExactOutput: true,
    },
  },
};
const server = {
  strategy: TransactionPayStrategy.Server,
  request,
  original: {
    output: {
      asset: `eip155:${PAY_DEPOSIT.chainId}/erc20:${tx.txParams.to}`,
      raw: request.targetAmountMinimum,
    },
  },
};
const check = (...quotes: unknown[]) =>
  checkDepositQuote(tx, quotes as TransactionData['quotes']);

it.each([relay, server, { strategy: TransactionPayStrategy.None }])(
  'allows a matching $strategy route',
  (quote) => {
    expect(() => check(quote)).not.toThrow();
  },
);

it.each([
  { recipient: '0x2222222222222222222222222222222222222222' },
  { targetAmountMinimum: '25500001' },
  { targetChainId: '0x1' },
  { targetTokenAddress: '0x2222222222222222222222222222222222222222' },
  { isTrueExactOutput: false },
  { atomic: false },
])('refuses a stale or incompatible executable request: %j', (change) => {
  expect(() =>
    check({ ...server, request: { ...request, ...change } }),
  ).toThrow('plan_mismatch');
});

it('refuses a different recipient in the original Relay request', () => {
  const changed = {
    ...relay,
    original: {
      request: {
        ...relay.original.request,
        recipient: '0x2222222222222222222222222222222222222222',
      },
    },
  };

  expect(() => check(changed)).toThrow('plan_mismatch');
});

it('refuses a different amount in the original server output', () => {
  const changed = {
    ...server,
    original: { output: { ...server.original.output, raw: '25500001' } },
  };

  expect(() => check(changed)).toThrow('plan_mismatch');
});

it('refuses multiple executable quotes for one verified transfer', () => {
  expect(() => check(relay, server)).toThrow('plan_mismatch');
});
