import { strings } from '../../../../../locales/i18n';
import { BigNumber } from 'bignumber.js';
import { TransactionType } from '@metamask/transaction-controller';
import { encodeFunctionData, parseAbi, type Hex } from 'viem';
import {
  buildFillSizeByOrderKey,
  getProviderOrderKey,
  transformFillsToTransactions,
  transformOrdersToTransactions,
  transformFundingToTransactions,
  transformUserHistoryToTransactions,
  transformWithdrawalRequestsToTransactions,
  transformDepositRequestsToTransactions,
  transformWalletPerpsDepositsToTransactions,
  walletPerpsWithdrawalsToRequests,
  aggregateFillsByOrder,
} from './transactionTransforms';
import { getTokenTransferData } from '../../../Views/confirmations/utils/transaction-pay';
import { parseStandardTokenTransactionData } from '../../../Views/confirmations/utils/transaction';
import {
  LIGHTER_L1_USDC_ASSET_INDEX,
  LIGHTER_PERPS_ROUTE_TYPE,
} from '@metamask/perps-controller/constants/lighterConfig';
import {
  OrderFill,
  type OrdinaryOrderType,
  type TriggerOrderType,
} from '@metamask/perps-controller';
import { FillType } from '../components/PerpsTransactionItem/PerpsTransactionItem';
import {
  PerpsOrderTransactionStatus,
  PerpsOrderTransactionStatusType,
} from '../types/transactionHistory';

jest.mock('../../../Views/confirmations/utils/transaction-pay');
jest.mock('../../../Views/confirmations/utils/transaction');
jest.mock('../../../../util/transactions', () => ({
  ...jest.requireActual('../../../../util/transactions'),
  calcTokenAmount: jest.fn((value: string) => (Number(value) / 1e6).toString()),
}));

const LIGHTER_DEPOSIT_ABI = parseAbi([
  'function deposit(address _to, uint16 _assetIndex, uint8 _routeType, uint256 _amount)',
]);

const encodeLighterDepositData = (amount: bigint): Hex =>
  encodeFunctionData({
    abi: LIGHTER_DEPOSIT_ABI,
    args: [
      '0x1111111111111111111111111111111111111111',
      LIGHTER_L1_USDC_ASSET_INDEX,
      LIGHTER_PERPS_ROUTE_TYPE,
      amount,
    ],
    functionName: 'deposit',
  });

const mockGetTokenTransferData = getTokenTransferData as jest.MockedFunction<
  typeof getTokenTransferData
>;
const mockParseStandardTokenTransactionData =
  parseStandardTokenTransactionData as jest.MockedFunction<
    typeof parseStandardTokenTransactionData
  >;

describe('transactionTransforms', () => {
  describe('aggregateFillsByOrder', () => {
    // Helper to create a fill with defaults
    const createFill = (overrides: Partial<OrderFill> = {}): OrderFill => ({
      orderId: 'order-1',
      symbol: 'BTC',
      side: 'sell',
      size: '0.1',
      price: '90000',
      pnl: '100',
      direction: 'Close Long',
      fee: '5',
      feeToken: 'USDC',
      timestamp: 1700000000000,
      ...overrides,
    });

    it('keeps aggregate PnL unknown when one execution omits its amount', () => {
      const fills = [
        createFill({ pnl: '12' }),
        createFill({ pnl: undefined, timestamp: 1700000000001 }),
      ];

      const [aggregate] = aggregateFillsByOrder(fills);

      expect(aggregate.pnl).toBeUndefined();
    });

    it('keeps same-second closes of one symbol on two venues in separate rows', () => {
      const fills = [
        createFill({ orderId: 'hl-1', providerId: 'hyperliquid' }),
        createFill({
          orderId: 'lt-1',
          providerId: 'lighter',
          timestamp: 1700000000200,
        }),
        createFill({
          orderId: 'lt-2',
          providerId: 'lighter',
          timestamp: 1700000000300,
        }),
      ];

      const result = aggregateFillsByOrder(fills);

      expect(result.map(({ size }) => Number(size)).sort()).toEqual([0.1, 0.2]);
    });

    it('displays an unknown sell amount without inventing zero PnL', () => {
      const fills = [createFill({ direction: 'Sell', pnl: undefined })];

      const [transaction] = transformFillsToTransactions(fills);

      expect(transaction.fill?.pnl).toBeUndefined();
      expect(transaction.fill?.amount).toBe(
        strings('perps.transactions.unknown_pnl'),
      );
      expect(transaction.fill?.amountNumber).toBeUndefined();
      expect(transaction.fill?.isPositive).toBeUndefined();
    });

    it.each(['Close Long', 'Close Short', 'Long > Short', 'Auto-Deleveraging'])(
      'keeps missing PnL unknown for %s',
      (direction) => {
        const [transaction] = transformFillsToTransactions([
          createFill({ direction, pnl: undefined, startPosition: '1' }),
        ]);

        expect(transaction.fill).toMatchObject({
          amount: strings('perps.transactions.unknown_pnl'),
        });
        expect(transaction.fill?.pnl).toBeUndefined();
        expect(transaction.fill?.amountNumber).toBeUndefined();
        expect(transaction.fill?.isPositive).toBeUndefined();
      },
    );

    it('keeps an order fee unknown when one execution omits its fee', () => {
      const fills = [
        createFill({ fee: '5' }),
        createFill({ fee: '', timestamp: 1700000000001 }),
      ];

      const [aggregate] = aggregateFillsByOrder(fills);

      expect(aggregate.fee).toBe('');
      expect(aggregate.pnl).toBe('200');
    });

    it('shows closed PnL as unknown when the grouped order fee is unknown', () => {
      const fills = [
        createFill({ fee: '5' }),
        createFill({ fee: '', timestamp: 1700000000001 }),
      ];

      const [transaction] = transformFillsToTransactions(fills);

      // A missing fee is not read as 0, so 200 is never shown as the net PnL.
      // A missing key would make both sides the same fallback, so reject it.
      expect(transaction.fill?.amount).not.toMatch(
        /\[missing ".*" translation\]/,
      );
      expect(transaction.fill?.amount).toBe(
        strings('perps.transactions.unknown_pnl'),
      );
      expect(transaction.fill?.amountNumber).toBeUndefined();
      expect(transaction.fill?.isPositive).toBeUndefined();
    });

    it('nets the grouped fees from the grouped PnL once', () => {
      const fills = [
        createFill({ pnl: '100', fee: '5' }),
        createFill({ pnl: '50', fee: '2.5', timestamp: 1700000000001 }),
      ];

      const [transaction] = transformFillsToTransactions(fills);

      // calculateNetClosedPnl: 150 - 7.5
      expect(transaction.fill).toMatchObject({
        pnl: '150',
        fee: '7.5',
        amount: '+$142.50',
        amountNumber: 142.5,
        isPositive: true,
      });
    });

    it.each([
      ['Open Long', 'an absent', ''],
      ['Open Long', 'an invalid', 'not-a-number'],
      ['Buy', 'an absent', ''],
      ['Buy', 'an invalid', 'not-a-number'],
    ])(
      'shows the grouped %s fee as unknown when one execution has %s fee',
      (direction, _label, missingFee) => {
        const fills = [
          createFill({ direction, side: 'buy', pnl: undefined, fee: '5' }),
          createFill({
            direction,
            side: 'buy',
            pnl: undefined,
            fee: missingFee,
            timestamp: 1700000000001,
          }),
        ];

        const [transaction] = transformFillsToTransactions(fills);

        // The known $5 alone is not shown, and the unknown total is not $0.00.
        expect(transaction.fill?.amount).not.toMatch(
          /\[missing ".*" translation\]/,
        );
        expect(transaction.fill?.amount).toBe(
          strings('perps.transactions.unknown_pnl'),
        );
        expect(transaction.fill?.amountNumber).toBeUndefined();
        expect(transaction.fill?.isPositive).toBeUndefined();
      },
    );

    it.each(['Open Long', 'Buy'])(
      'shows a genuine zero grouped %s fee as $0.00',
      (direction) => {
        const fills = [
          createFill({ direction, side: 'buy', pnl: undefined, fee: '0' }),
          createFill({
            direction,
            side: 'buy',
            pnl: undefined,
            fee: '0',
            timestamp: 1700000000001,
          }),
        ];

        const [transaction] = transformFillsToTransactions(fills);

        expect(transaction.fill).toMatchObject({
          fee: '0',
          amount: '$0.00',
          amountNumber: 0,
          isPositive: false,
        });
      },
    );

    it.each([
      ['0.5', '-$0.50'],
      ['1234.5', '-$1,234.50'],
      ['0.004', '-<$0.01'],
    ])(
      'formats an opening fee of %s with the shared fiat formatter as %s',
      (fee, amount) => {
        const [transaction] = transformFillsToTransactions([
          createFill({
            direction: 'Open Long',
            side: 'buy',
            pnl: undefined,
            fee,
          }),
        ]);

        expect(transaction.fill?.amount).toBe(amount);
        expect(transaction.fill?.isPositive).toBe(false);
      },
    );

    it('preserves reported zero PnL', () => {
      const [transaction] = transformFillsToTransactions([
        createFill({ pnl: '0', fee: '0' }),
      ]);

      expect(transaction.fill).toMatchObject({
        pnl: '0',
        amount: '$0.00',
        amountNumber: 0,
        isPositive: true,
      });
    });

    it.each(['', ' ', 'NaN', 'Infinity'])(
      'displays unknown PnL for a non-numeric report (%s)',
      (pnl) => {
        const fills = [createFill({ pnl })];

        const [transaction] = transformFillsToTransactions(fills);

        expect(transaction.fill?.amount).toBe(
          strings('perps.transactions.unknown_pnl'),
        );
        expect(transaction.fill?.amountNumber).toBeUndefined();
        expect(transaction.fill?.isPositive).toBeUndefined();
      },
    );

    describe('split stop loss aggregation (bug fix)', () => {
      it('aggregates split stop loss fills into single fill with combined PnL', () => {
        // Simulating the reported bug: stop loss split into two fills
        // Fill 1: 0.08833 BTC with $261 PnL
        // Fill 2: 0.15380 BTC with $455 PnL
        // Expected: Single aggregated fill with 0.24213 BTC and $716 PnL
        const fill1 = createFill({
          orderId: 'order-1',
          symbol: 'BTC',
          size: '0.08833',
          price: '90813',
          pnl: '261',
          fee: '10',
          direction: 'Close Long',
          timestamp: 1700000000100, // Same second
          detailedOrderType: 'Stop Market',
        });

        const fill2 = createFill({
          orderId: 'order-2', // Different order ID (this is the bug scenario)
          symbol: 'BTC',
          size: '0.15380',
          price: '90813',
          pnl: '455',
          fee: '15',
          direction: 'Close Long',
          timestamp: 1700000000200, // Same second, different milliseconds
          detailedOrderType: 'Stop Market',
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBeCloseTo(0.24213, 5);
        expect(Number(result[0].pnl)).toBeCloseTo(716, 0);
        expect(parseFloat(result[0].fee)).toBeCloseTo(25, 0);
        expect(result[0].detailedOrderType).toBe('Stop Market');
        expect(result[0].direction).toBe('Close Long');
      });

      it('aggregates split take profit fills into single fill', () => {
        const fill1 = createFill({
          orderId: 'tp-order-1',
          size: '0.5',
          pnl: '500',
          fee: '10',
          timestamp: 1700000001000,
          detailedOrderType: 'Take Profit Market',
        });

        const fill2 = createFill({
          orderId: 'tp-order-2',
          size: '0.5',
          pnl: '500',
          fee: '10',
          timestamp: 1700000001500,
          detailedOrderType: 'Take Profit Market',
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBe(1.0);
        expect(Number(result[0].pnl)).toBe(1000);
        expect(parseFloat(result[0].fee)).toBe(20);
        expect(result[0].detailedOrderType).toBe('Take Profit Market');
      });
    });

    describe('aggregation criteria', () => {
      it('does not aggregate fills with different assets', () => {
        const btcFill = createFill({
          symbol: 'BTC',
          timestamp: 1700000000000,
        });

        const ethFill = createFill({
          symbol: 'ETH',
          timestamp: 1700000000000,
        });

        const result = aggregateFillsByOrder([btcFill, ethFill]);

        expect(result).toHaveLength(2);
      });

      it('does not aggregate same-symbol close fills from different venues', () => {
        const hyperliquidFill = createFill({
          orderId: 'hl-1',
          direction: 'Close Long',
          timestamp: 1700000000000,
          providerId: 'hyperliquid',
        });
        const lighterFill = createFill({
          orderId: 'lt-1',
          direction: 'Close Long',
          timestamp: 1700000000500,
          providerId: 'lighter',
        });

        const result = aggregateFillsByOrder([hyperliquidFill, lighterFill]);

        expect(result).toHaveLength(2);
      });

      it('does not aggregate fills with different close directions', () => {
        const closeLongFill = createFill({
          direction: 'Close Long',
          timestamp: 1700000000000,
        });

        const closeShortFill = createFill({
          direction: 'Close Short',
          timestamp: 1700000000000,
        });

        const result = aggregateFillsByOrder([closeLongFill, closeShortFill]);

        expect(result).toHaveLength(2);
      });

      it('does not aggregate fills in different seconds from different orders', () => {
        const fill1 = createFill({
          orderId: 'order-1',
          timestamp: 1700000000999, // End of second 1700000000
        });

        const fill2 = createFill({
          orderId: 'order-2',
          timestamp: 1700000001000, // Start of second 1700000001
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(2);
      });

      it('aggregates fills within the same second', () => {
        const fill1 = createFill({
          timestamp: 1700000000000,
          size: '0.1',
          pnl: '100',
        });

        const fill2 = createFill({
          timestamp: 1700000000999, // Same second
          size: '0.1',
          pnl: '100',
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBe(0.2);
        expect(Number(result[0].pnl)).toBe(200);
      });
    });

    describe('open and flip fills aggregate (TAT-3931)', () => {
      it('aggregates Open Long fills of one order', () => {
        // Hyperliquid testnet order 60252966679: 8.29 SOL opened in four fills
        const sizes = ['2.92', '0.4', '2.35', '2.62'];
        const fills = sizes.map((size) =>
          createFill({
            orderId: 'open-order-1',
            symbol: 'SOL',
            direction: 'Open Long',
            size,
            pnl: '0',
            fee: '0.1',
            timestamp: 1700000000000,
          }),
        );

        const result = aggregateFillsByOrder(fills);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBeCloseTo(8.29, 2);
        expect(parseFloat(result[0].fee)).toBeCloseTo(0.4, 2);
        expect(result[0].direction).toBe('Open Long');
      });

      it('aggregates Open Short fills of one order', () => {
        const fill1 = createFill({
          orderId: 'open-order-2',
          direction: 'Open Short',
          size: '0.3',
          timestamp: 1700000000000,
        });

        const fill2 = createFill({
          orderId: 'open-order-2',
          direction: 'Open Short',
          size: '0.7',
          timestamp: 1700000000000,
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBe(1);
      });

      it('aggregates Buy fills of one order (spot-perps)', () => {
        const fill1 = createFill({
          orderId: 'buy-order-1',
          direction: 'Buy',
          size: '40',
          timestamp: 1700000000000,
        });

        const fill2 = createFill({
          orderId: 'buy-order-1',
          direction: 'Buy',
          size: '60',
          timestamp: 1700000000000,
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBe(100);
      });

      it('aggregates flip fills of one order and keeps the opening position size', () => {
        const fill1 = createFill({
          orderId: 'flip-order-1',
          direction: 'Long > Short',
          size: '20',
          pnl: '-5',
          startPosition: '37.66',
          timestamp: 1700000000000,
        });

        const fill2 = createFill({
          orderId: 'flip-order-1',
          direction: 'Long > Short',
          size: '23.23',
          pnl: '-4',
          startPosition: '17.66',
          timestamp: 1700000002000, // Two seconds later
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBeCloseTo(43.23, 2);
        expect(Number(result[0].pnl)).toBeCloseTo(-9, 2);
        expect(result[0].startPosition).toBe('37.66');
        expect(result[0].direction).toBe('Long > Short');
      });

      it('takes the opening position size from the largest fill when timestamps tie', () => {
        // A book sweep fills in one millisecond, and HyperLiquid returns history newest
        // first, so the later slice arrives before the one that opened the order.
        const newestFill = createFill({
          orderId: 'flip-order-3',
          direction: 'Long > Short',
          size: '13.23',
          startPosition: '7.66',
          timestamp: 1700000000000,
        });

        const oldestFill = createFill({
          orderId: 'flip-order-3',
          direction: 'Long > Short',
          size: '30',
          startPosition: '37.66',
          timestamp: 1700000000000, // Same millisecond
        });

        const result = aggregateFillsByOrder([newestFill, oldestFill]);

        expect(result).toHaveLength(1);
        expect(result[0].startPosition).toBe('37.66');
      });

      it('ignores a flip fill that already crossed to the other side', () => {
        // Flipping a small short into a big long: the first fill crosses well past zero, so
        // the position it leaves behind is larger than the one the order opened with. Picking
        // by magnitude alone would call +5 the start and under-report the resulting long.
        const crossingFill = createFill({
          orderId: 'flip-order-5',
          direction: 'Short > Long',
          size: '6',
          startPosition: '-1',
          timestamp: 1700000000000,
        });

        const remainderFill = createFill({
          orderId: 'flip-order-5',
          direction: 'Short > Long',
          size: '5',
          startPosition: '5',
          timestamp: 1700000000000, // Same millisecond
        });

        const result = aggregateFillsByOrder([crossingFill, remainderFill]);

        expect(result).toHaveLength(1);
        expect(result[0].startPosition).toBe('-1');
      });

      it('keeps a negative opening position signed when timestamps tie', () => {
        const newestFill = createFill({
          orderId: 'adl-order-1',
          direction: 'Auto-Deleveraging',
          size: '2',
          startPosition: '-3',
          timestamp: 1700000000000,
        });

        const oldestFill = createFill({
          orderId: 'adl-order-1',
          direction: 'Auto-Deleveraging',
          size: '5',
          startPosition: '-8',
          timestamp: 1700000000000, // Same millisecond
        });

        const result = aggregateFillsByOrder([newestFill, oldestFill]);

        expect(result).toHaveLength(1);
        expect(result[0].startPosition).toBe('-8');
      });

      it('does not aggregate fills of different orders opening the same market', () => {
        const fill1 = createFill({
          orderId: 'open-order-3',
          direction: 'Open Long',
          timestamp: 1700000000000,
        });

        const fill2 = createFill({
          orderId: 'open-order-4',
          direction: 'Open Long',
          timestamp: 1700000009000, // Nine seconds later
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(2);
      });

      it('keeps two opens of different orders apart inside the same second', () => {
        const fill1 = createFill({
          orderId: 'open-order-5',
          direction: 'Open Long',
          size: '1',
          timestamp: 1700000000100,
        });

        const fill2 = createFill({
          orderId: 'open-order-6',
          direction: 'Open Long',
          size: '1',
          timestamp: 1700000000900, // Same second, different order
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(2);
        expect(result.map((fill) => fill.size)).toEqual(['1', '1']);
      });

      it('does not chain unrelated opens through an order that spans two seconds', () => {
        const orderA = createFill({
          orderId: 'open-order-a',
          direction: 'Open Long',
          size: '1',
          timestamp: 1700000000100,
        });

        const orderBFirst = createFill({
          orderId: 'open-order-b',
          direction: 'Open Long',
          size: '1',
          timestamp: 1700000000900, // Same second as order A
        });

        const orderBSecond = createFill({
          orderId: 'open-order-b',
          direction: 'Open Long',
          size: '1',
          timestamp: 1700000002100, // Order B spans into the next second
        });

        const orderC = createFill({
          orderId: 'open-order-c',
          direction: 'Open Long',
          size: '1',
          timestamp: 1700000002900, // Same second as order B's last fill
        });

        const result = aggregateFillsByOrder([
          orderA,
          orderBFirst,
          orderBSecond,
          orderC,
        ]);

        expect(result).toHaveLength(3);
        expect(result.map((fill) => fill.size).sort()).toEqual(['1', '1', '2']);
      });

      it('does not aggregate an open and a close of the same order id', () => {
        const openFill = createFill({
          orderId: 'order-1',
          direction: 'Open Long',
          timestamp: 1700000000000,
        });

        const closeFill = createFill({
          orderId: 'order-1',
          direction: 'Close Long',
          timestamp: 1700000005000,
        });

        const result = aggregateFillsByOrder([openFill, closeFill]);

        expect(result).toHaveLength(2);
      });
    });

    describe('multi-second close aggregation (TAT-3931)', () => {
      it('aggregates one close order filled across several seconds', () => {
        // Hyperliquid testnet order 37271558002: 0.4 SOL closed in six fills over 74 seconds
        const observedFills: { size: string; timestamp: number }[] = [
          { size: '0.07', timestamp: 1754639203894 },
          { size: '0.1', timestamp: 1754639204498 },
          { size: '0.07', timestamp: 1754639206468 },
          { size: '0.07', timestamp: 1754639222725 },
          { size: '0.06', timestamp: 1754639268514 },
          { size: '0.03', timestamp: 1754639277416 },
        ];
        const fills = observedFills.map(({ size, timestamp }) =>
          createFill({
            orderId: '37271558002',
            symbol: 'SOL',
            direction: 'Close Long',
            size,
            pnl: '1',
            fee: '0.01',
            timestamp,
          }),
        );

        const result = aggregateFillsByOrder(fills);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBeCloseTo(0.4, 5);
        expect(Number(result[0].pnl)).toBeCloseTo(6, 5);
        expect(parseFloat(result[0].fee)).toBeCloseTo(0.06, 5);
        expect(result[0].timestamp).toBe(1754639277416);
      });

      it('links same-second and same-order groups into one entry', () => {
        // A trigger order split into two child order ids that fill together, one of which
        // also fills a second later.
        const childA = createFill({
          orderId: 'child-a',
          size: '1',
          timestamp: 1700000000000,
        });

        const childB = createFill({
          orderId: 'child-b',
          size: '1',
          timestamp: 1700000000500,
        });

        const childBLater = createFill({
          orderId: 'child-b',
          size: '1',
          timestamp: 1700000003000,
        });

        const result = aggregateFillsByOrder([childA, childB, childBLater]);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBe(3);
      });
    });

    describe('closeable directions aggregate', () => {
      it('aggregates Sell fills (spot-perps close)', () => {
        const fill1 = createFill({
          direction: 'Sell',
          timestamp: 1700000000000,
          size: '100',
          pnl: '50',
        });

        const fill2 = createFill({
          direction: 'Sell',
          timestamp: 1700000000500,
          size: '100',
          pnl: '50',
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBe(200);
        expect(Number(result[0].pnl)).toBe(100);
      });

      it('aggregates Auto-Deleveraging fills', () => {
        const fill1 = createFill({
          direction: 'Auto-Deleveraging',
          timestamp: 1700000000000,
          size: '0.5',
          pnl: '-100',
          startPosition: '1.0',
        });

        const fill2 = createFill({
          direction: 'Auto-Deleveraging',
          timestamp: 1700000000500,
          size: '0.5',
          pnl: '-100',
          startPosition: '1.0',
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].size)).toBe(1.0);
        expect(Number(result[0].pnl)).toBe(-200);
      });
    });

    describe('VWAP calculation', () => {
      it('calculates VWAP correctly for fills at different prices', () => {
        // Fill 1: 0.4 BTC at $90,000
        // Fill 2: 0.6 BTC at $91,000
        // VWAP = (0.4 * 90000 + 0.6 * 91000) / 1.0 = (36000 + 54600) / 1.0 = 90600
        const fill1 = createFill({
          size: '0.4',
          price: '90000',
          timestamp: 1700000000000,
        });

        const fill2 = createFill({
          size: '0.6',
          price: '91000',
          timestamp: 1700000000500,
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(parseFloat(result[0].price)).toBeCloseTo(90600, 0);
      });
    });

    describe('metadata preservation', () => {
      it('preserves detailedOrderType from first fill with it', () => {
        const fill1 = createFill({
          detailedOrderType: undefined,
          timestamp: 1700000000000,
        });

        const fill2 = createFill({
          detailedOrderType: 'Stop Market',
          timestamp: 1700000000500,
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(result[0].detailedOrderType).toBe('Stop Market');
      });

      it('preserves liquidation info from any fill', () => {
        const fill1 = createFill({
          liquidation: undefined,
          timestamp: 1700000000000,
        });

        const fill2 = createFill({
          liquidation: {
            liquidatedUser: '0x123',
            markPx: '89000',
            method: 'market',
          },
          timestamp: 1700000000500,
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(result[0].liquidation).toEqual({
          liquidatedUser: '0x123',
          markPx: '89000',
          method: 'market',
        });
      });

      it('preserves startPosition from first fill with it', () => {
        const fill1 = createFill({
          startPosition: '1.0',
          timestamp: 1700000000000,
        });

        const fill2 = createFill({
          startPosition: undefined,
          timestamp: 1700000000500,
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(result[0].startPosition).toBe('1.0');
      });

      it('uses the last fill orderId and timestamp for the aggregated result', () => {
        const fill1 = createFill({
          orderId: 'first-order',
          timestamp: 1700000000000,
        });

        const fill2 = createFill({
          orderId: 'second-order',
          timestamp: 1700000000500,
        });

        const result = aggregateFillsByOrder([fill1, fill2]);

        expect(result).toHaveLength(1);
        expect(result[0].orderId).toBe('second-order');
        expect(result[0].timestamp).toBe(1700000000500);
      });
    });

    describe('edge cases', () => {
      it('returns empty array for empty input', () => {
        const result = aggregateFillsByOrder([]);

        expect(result).toEqual([]);
      });

      it('returns single fill unchanged', () => {
        const fill = createFill();

        const result = aggregateFillsByOrder([fill]);

        expect(result).toHaveLength(1);
        expect(result[0]).toEqual(fill);
      });

      it('sorts result by timestamp descending', () => {
        const oldFill = createFill({
          orderId: 'older-order',
          direction: 'Open Long',
          timestamp: 1700000000000,
        });

        const newFill = createFill({
          orderId: 'newer-order',
          direction: 'Open Long',
          timestamp: 1700001000000,
        });

        const result = aggregateFillsByOrder([oldFill, newFill]);

        expect(result[0].timestamp).toBe(1700001000000);
        expect(result[1].timestamp).toBe(1700000000000);
      });

      it('handles mixed aggregatable and non-aggregatable fills', () => {
        const openFill = createFill({
          direction: 'Open Long',
          timestamp: 1700000000000,
        });

        const closeFill1 = createFill({
          direction: 'Close Long',
          timestamp: 1700000001000,
          size: '0.5',
          pnl: '100',
        });

        const closeFill2 = createFill({
          direction: 'Close Long',
          timestamp: 1700000001500, // Same second as closeFill1
          size: '0.5',
          pnl: '100',
        });

        const result = aggregateFillsByOrder([
          openFill,
          closeFill1,
          closeFill2,
        ]);

        // Should have: 1 aggregated close fill + 1 open fill
        expect(result).toHaveLength(2);

        const aggregatedClose = result.find(
          (f) => f.direction === 'Close Long',
        );
        expect(aggregatedClose).toBeDefined();
        if (!aggregatedClose) {
          throw new Error('Aggregated close fill not found');
        }
        expect(parseFloat(aggregatedClose.size)).toBe(1.0);
        expect(Number(aggregatedClose.pnl)).toBe(200);
      });
    });
  });

  describe('transformFillsToTransactions', () => {
    const mockFill = {
      direction: 'Open Long',
      orderId: 'order1',
      symbol: 'ETH',
      side: 'buy' as const,
      size: '1',
      price: '2000',
      fee: '10',
      timestamp: 1640995200000,
      feeToken: 'USDC',
      pnl: '0',
      liquidation: undefined,
      detailedOrderType: 'Market',
    };

    it('transforms close position fill correctly', () => {
      const closeFill = {
        ...mockFill,
        direction: 'Close Long',
        pnl: '50',
        fee: '5',
      };

      const result = transformFillsToTransactions([closeFill]);

      if (!result[0]?.fill) {
        return;
      }

      expect(result[0].fill.amount).toBe('+$45.00');
      expect(result[0].fill.amountNumber).toBe(45);
      expect(result[0].fill.isPositive).toBe(true);
      expect(result[0].fill.action).toBe('Closed');
    });

    it('handles break-even PnL correctly', () => {
      const breakEvenFill = {
        ...mockFill,
        direction: 'Close Long',
        pnl: '10',
        fee: '10',
      };

      const result = transformFillsToTransactions([breakEvenFill]);

      if (!result[0]?.fill) {
        return;
      }

      expect(result[0].fill.amount).toBe('$0.00');
      expect(result[0].fill.amountNumber).toBe(0);
      expect(result[0].fill.isPositive).toBe(true);
    });

    it('should handle flipped positions correctly', () => {
      const flippedFill: OrderFill = {
        ...mockFill,
        direction: 'Short > Long',
        pnl: '50.00',
        fee: '10.00',
      };

      const result = transformFillsToTransactions([flippedFill]);

      expect(result[0]).toMatchObject({
        category: 'position_close', // Flips are treated as closes
        title: 'Flipped short > long',
        fill: {
          shortTitle: 'Flipped short > long',
          amount: '+$40.00', // PnL minus fee (50 - 10)
          amountNumber: 40.0,
          isPositive: true,
          action: 'Flipped',
        },
      });
    });

    it('reports a multi-fill flip as one row sized from the whole order (TAT-3931)', () => {
      // A 37.66 long flipped into a 5.57 short: 43.23 traded, split over two seconds.
      // Pre-fix each fill became its own row, so the size shown was derived from a partial
      // trade (|37.66 - 30| = 7.66). Post-fix the row is derived from the whole order:
      // subtitle carries the 43.23 actually traded, and fill.size carries the 5.57 position
      // the flip left open (|startPosition of the earliest fill - total traded|).
      const firstFill: OrderFill = {
        ...mockFill,
        orderId: 'flip-order-2',
        direction: 'Long > Short',
        size: '30',
        startPosition: '37.66',
        pnl: '30.00',
        fee: '4.00',
        timestamp: 1700000000000,
      };

      const secondFill: OrderFill = {
        ...firstFill,
        size: '13.23',
        startPosition: '7.66',
        pnl: '20.00',
        fee: '6.00',
        timestamp: 1700000002000,
      };

      const result = transformFillsToTransactions([firstFill, secondFill]);

      expect(result).toHaveLength(1);
      expect(result[0].subtitle).toBe('43.23 ETH');
      expect(result[0].fill?.size).toBe('5.57');
      expect(result[0].fill?.amount).toBe('+$40.00');
      expect(result[0].title).toBe('Flipped long > short');
    });

    it('sizes a short flip from the magnitude of the position it opened from', () => {
      // A 37.66 short flipped into a 5.57 long: 43.23 traded. A short opens from a negative
      // position, so subtracting the traded size straight from it would report 80.89 - the
      // two magnitudes added together - instead of the 5.57 the flip left open.
      const firstFill: OrderFill = {
        ...mockFill,
        orderId: 'flip-order-6',
        direction: 'Short > Long',
        size: '30',
        startPosition: '-37.66',
        pnl: '30.00',
        fee: '4.00',
        timestamp: 1700000000000,
      };

      const secondFill: OrderFill = {
        ...firstFill,
        size: '13.23',
        startPosition: '-7.66',
        pnl: '20.00',
        fee: '6.00',
        timestamp: 1700000002000,
      };

      const result = transformFillsToTransactions([firstFill, secondFill]);

      expect(result).toHaveLength(1);
      expect(result[0].subtitle).toBe('43.23 ETH');
      expect(result[0].fill?.size).toBe('5.57');
      expect(result[0].title).toBe('Flipped short > long');
    });

    it('sizes a tied-timestamp flip from the position the order started at', () => {
      // Same 43.23 flip as above, but both fills land in one millisecond and arrive
      // newest first. The leftover short must still read 5.57, not |7.66 - 43.23|.
      const newestFill: OrderFill = {
        ...mockFill,
        orderId: 'flip-order-4',
        direction: 'Long > Short',
        size: '13.23',
        startPosition: '7.66',
        pnl: '20.00',
        fee: '6.00',
        timestamp: 1700000000000,
      };

      const oldestFill: OrderFill = {
        ...newestFill,
        size: '30',
        startPosition: '37.66',
        pnl: '30.00',
        fee: '4.00',
        timestamp: 1700000000000,
      };

      const result = transformFillsToTransactions([newestFill, oldestFill]);

      expect(result).toHaveLength(1);
      expect(result[0].subtitle).toBe('43.23 ETH');
      expect(result[0].fill?.size).toBe('5.57');
    });

    it('lists every execution separately when aggregation is turned off', () => {
      // Hyperliquid testnet order 60252966679: 8.29 SOL opened in four fills.
      const sizes = ['2.92', '0.4', '2.35', '2.62'];
      const fills: OrderFill[] = sizes.map((size, index) => ({
        ...mockFill,
        orderId: 'open-order-agg',
        direction: 'Open Long',
        size,
        fee: '0.1',
        timestamp: 1700000000000 + index,
      }));

      const aggregated = transformFillsToTransactions(fills);
      const individual = transformFillsToTransactions(fills, {
        aggregate: false,
      });

      expect(aggregated).toHaveLength(1);
      expect(aggregated[0].subtitle).toBe('8.29 ETH');
      expect(individual).toHaveLength(4);
      expect(individual.map((tx) => tx.subtitle)).toEqual([
        '2.62 ETH',
        '2.35 ETH',
        '0.4 ETH',
        '2.92 ETH',
      ]);
    });

    it('gives individual executions ids that cannot collide with the aggregated row', () => {
      // The aggregated row carries its last fill's orderId and timestamp, so the newest fill
      // of an order would otherwise mint exactly the same id as the row combining it.
      const fills: OrderFill[] = [
        {
          ...mockFill,
          orderId: 'order-A',
          size: '2',
          timestamp: 1700000002000,
        },
        {
          ...mockFill,
          orderId: 'order-A',
          size: '3',
          timestamp: 1700000001000,
        },
      ];

      const aggregated = transformFillsToTransactions(fills);
      const individual = transformFillsToTransactions(fills, {
        aggregate: false,
      });

      const aggregatedIds = new Set(aggregated.map((tx) => tx.id));
      expect(individual.filter((tx) => aggregatedIds.has(tx.id))).toStrictEqual(
        [],
      );
    });

    it('keeps both executions when two fills of one order share timestamp, size and price', () => {
      // HyperLiquid does not guarantee those four values identify one execution, so a fill
      // must never be dropped for looking like another.
      const fills: OrderFill[] = [
        {
          ...mockFill,
          orderId: 'order-twin',
          direction: 'Open Long',
          size: '1.5',
          price: '3000',
          fee: '0.1',
          timestamp: 1700000000000,
        },
        {
          ...mockFill,
          orderId: 'order-twin',
          direction: 'Open Long',
          size: '1.5',
          price: '3000',
          fee: '0.1',
          timestamp: 1700000000000,
        },
      ];

      const individual = transformFillsToTransactions(fills, {
        aggregate: false,
      });
      const aggregated = transformFillsToTransactions(fills);

      expect(individual).toHaveLength(2);
      expect(new Set(individual.map((tx) => tx.id)).size).toBe(2);
      expect(aggregated).toHaveLength(1);
      expect(aggregated[0].subtitle).toBe('3 ETH');
    });

    it('leaves existing execution ids unchanged when a newer fill is prepended', () => {
      const existing: OrderFill[] = [
        {
          ...mockFill,
          orderId: 'order-history',
          direction: 'Open Long',
          size: '2',
          timestamp: 1700000001000,
        },
        {
          ...mockFill,
          orderId: 'order-history',
          direction: 'Open Long',
          size: '3',
          timestamp: 1700000000000,
        },
      ];
      const newerFill: OrderFill = {
        ...mockFill,
        orderId: 'order-newer',
        direction: 'Open Long',
        size: '1',
        timestamp: 1700000002000,
      };

      const before = transformFillsToTransactions(existing, {
        aggregate: false,
      });
      const after = transformFillsToTransactions([newerFill, ...existing], {
        aggregate: false,
      });

      expect(after.map((tx) => tx.id).slice(1)).toStrictEqual(
        before.map((tx) => tx.id),
      );
    });

    it('defaults to aggregating when no options are passed', () => {
      const fills: OrderFill[] = ['1', '2'].map((size, index) => ({
        ...mockFill,
        orderId: 'open-order-default',
        direction: 'Open Long',
        size,
        timestamp: 1700000000000 + index,
      }));

      const result = transformFillsToTransactions(fills);

      expect(result).toHaveLength(1);
      expect(result[0].subtitle).toBe('3 ETH');
    });

    it('should handle empty fills array', () => {
      const result = transformFillsToTransactions([]);
      expect(result).toEqual([]);
    });

    it('should handle fills with empty direction field', () => {
      const minimalFill: OrderFill = {
        orderId: '',
        symbol: 'BTC',
        side: 'buy',
        size: '0.1',
        price: '50000',
        fee: '0',
        feeToken: 'USDC',
        timestamp: 1640995200000,
        pnl: '0',
        direction: '',
      };

      const result = transformFillsToTransactions([minimalFill]);

      expect(result).toHaveLength(0);
    });

    it('should correctly identify take profit fills', () => {
      const tpFill: OrderFill = {
        orderId: '123',
        symbol: 'BTC',
        side: 'sell',
        size: '0.1',
        price: '55000',
        pnl: '500',
        direction: 'Close Long',
        fee: '5',
        feeToken: 'USDC',
        timestamp: Date.now(),
        detailedOrderType: 'Take Profit Market',
      };

      const result = transformFillsToTransactions([tpFill]);

      expect(result[0].fill?.fillType).toBe(FillType.TakeProfit);
    });

    it('classifies a fill from its Core orderType without venue prose', () => {
      const tpFill: OrderFill = {
        orderId: '123',
        symbol: 'BTC',
        side: 'sell',
        size: '0.1',
        price: '55000',
        pnl: '500',
        direction: 'Close Long',
        fee: '5',
        feeToken: 'USDC',
        timestamp: Date.now(),
        orderType: 'take_profit',
      };

      const result = transformFillsToTransactions([tpFill]);

      expect(result[0].fill?.fillType).toBe(FillType.TakeProfit);
    });

    it('should correctly identify stop loss fills', () => {
      const slFill: OrderFill = {
        orderId: '123',
        symbol: 'BTC',
        side: 'sell',
        size: '0.1',
        price: '45000',
        pnl: '-500',
        direction: 'Close Long',
        fee: '5',
        feeToken: 'USDC',
        timestamp: Date.now(),
        detailedOrderType: 'Stop Market',
      };

      const result = transformFillsToTransactions([slFill]);

      expect(result[0].fill?.fillType).toBe(FillType.StopLoss);
    });

    it('should correctly identify liquidation fills', () => {
      const liquidationFill: OrderFill = {
        orderId: '123',
        symbol: 'BTC',
        side: 'sell',
        size: '0.1',
        price: '44900',
        pnl: '-1000',
        direction: 'Close Long',
        fee: '5',
        feeToken: 'USDC',
        timestamp: Date.now(),
        liquidation: {
          liquidatedUser: '0x1234567890123456789012345678901234567890',
          markPx: '2000',
          method: 'market',
        },
        detailedOrderType: 'Liquidation',
      };

      const result = transformFillsToTransactions([liquidationFill]);

      expect(result[0].fill?.fillType).toBe(FillType.Liquidation);
      expect(result[0].fill?.liquidation).toEqual({
        liquidatedUser: '0x1234567890123456789012345678901234567890',
        markPx: '2000',
        method: 'market',
      });
    });

    it('keeps liquidation details when HyperLiquid omits liquidatedUser', () => {
      const liquidationFill: OrderFill = {
        orderId: '124',
        symbol: 'BTC',
        side: 'sell',
        size: '0.1',
        price: '44900',
        pnl: '-1000',
        direction: 'Close Long',
        fee: '5',
        feeToken: 'USDC',
        timestamp: Date.now(),
        liquidation: {
          markPx: '2000',
          method: 'backstop',
        },
        detailedOrderType: 'Liquidation',
      };

      const result = transformFillsToTransactions([liquidationFill]);

      expect(result[0].fill?.fillType).toBe(FillType.Liquidation);
      expect(result[0].fill?.liquidation).toEqual({
        markPx: '2000',
        method: 'backstop',
      });
    });

    it('correctly identifies auto-deleveraging fills with positive position', () => {
      const adlFill: OrderFill = {
        orderId: '789',
        symbol: 'SOL',
        side: 'sell',
        size: '5.0',
        price: '150',
        pnl: '-250',
        direction: 'Auto-Deleveraging',
        fee: '10',
        feeToken: 'USDC',
        timestamp: Date.now(),
        startPosition: '5.0',
      };

      const result = transformFillsToTransactions([adlFill]);

      expect(result[0]).toMatchObject({
        category: 'position_close',
        title: 'Closed long',
        asset: 'SOL',
      });
      expect(result[0].fill?.fillType).toBe(FillType.AutoDeleveraging);
      expect(result[0].fill?.amount).toBe('-$260.00');
      expect(result[0].fill?.amountNumber).toBe(-260);
      expect(result[0].fill?.isPositive).toBe(false);
    });

    it('correctly identifies auto-deleveraging fills with negative position', () => {
      const adlFill: OrderFill = {
        orderId: '456',
        symbol: 'ETH',
        side: 'buy',
        size: '2.0',
        price: '3000',
        pnl: '400',
        direction: 'Auto-Deleveraging',
        fee: '15',
        feeToken: 'USDC',
        timestamp: Date.now(),
        startPosition: '-2.0',
      };

      const result = transformFillsToTransactions([adlFill]);

      expect(result[0]).toMatchObject({
        category: 'position_close',
        title: 'Closed short',
        asset: 'ETH',
      });
      expect(result[0].fill?.fillType).toBe(FillType.AutoDeleveraging);
      expect(result[0].fill?.amount).toBe('+$385.00');
      expect(result[0].fill?.amountNumber).toBe(385);
      expect(result[0].fill?.isPositive).toBe(true);
    });

    it('filters out auto-deleveraging fills with invalid startPosition', () => {
      const adlFillInvalid: OrderFill = {
        orderId: '999',
        symbol: 'BTC',
        side: 'sell',
        size: '0.5',
        price: '45000',
        pnl: '-100',
        direction: 'Auto-Deleveraging',
        fee: '5',
        feeToken: 'USDC',
        timestamp: Date.now(),
        startPosition: 'invalid',
      };

      const result = transformFillsToTransactions([adlFillInvalid]);

      expect(result).toEqual([]);
    });

    it('filters out auto-deleveraging fills with missing startPosition', () => {
      const adlFillMissing: OrderFill = {
        orderId: '888',
        symbol: 'BTC',
        side: 'sell',
        size: '0.5',
        price: '45000',
        pnl: '-100',
        direction: 'Auto-Deleveraging',
        fee: '5',
        feeToken: 'USDC',
        timestamp: Date.now(),
      };

      const result = transformFillsToTransactions([adlFillMissing]);

      expect(result).toEqual([]);
    });

    it('handles stop loss fills', () => {
      const stopLossFill = {
        ...mockFill,
        detailedOrderType: 'Stop Loss',
      };

      const result = transformFillsToTransactions([stopLossFill]);

      expect(result[0].fill?.fillType).toBe(FillType.StopLoss);
      expect(result[0].fill?.liquidation).toBeUndefined();
    });

    it('handles missing direction gracefully', () => {
      const unknownFill = {
        ...mockFill,
        direction: '',
      };

      const result = transformFillsToTransactions([unknownFill]);

      expect(result).toHaveLength(0);
    });

    it('handles missing direction', () => {
      const noDirectionFill = {
        ...mockFill,
        direction: '',
      };

      const result = transformFillsToTransactions([noDirectionFill]);

      expect(result).toHaveLength(0);
    });

    it('silently skips Spot Dust Conversion fills without console.error', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
      const errorSpy = jest.spyOn(console, 'error').mockImplementation();

      const dustFill = {
        ...mockFill,
        direction: 'Spot Dust Conversion',
      };

      const result = transformFillsToTransactions([dustFill]);

      expect(result).toHaveLength(0);
      expect(errorSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
      errorSpy.mockRestore();
    });

    it('emits console.warn for unknown fill directions instead of console.error', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
      const errorSpy = jest.spyOn(console, 'error').mockImplementation();

      const unknownDirFill = {
        ...mockFill,
        direction: 'TBD-NEW-HL-DIRECTION',
      };

      const result = transformFillsToTransactions([unknownDirFill]);

      expect(result).toHaveLength(0);
      expect(warnSpy).toHaveBeenCalledWith(
        'Unhandled fill direction',
        'TBD-NEW-HL-DIRECTION',
      );
      expect(errorSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
      errorSpy.mockRestore();
    });

    it('emits console.warn for empty direction instead of console.error', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
      const errorSpy = jest.spyOn(console, 'error').mockImplementation();

      const noDirectionFill = {
        ...mockFill,
        direction: '',
      };

      const result = transformFillsToTransactions([noDirectionFill]);

      expect(result).toHaveLength(0);
      expect(warnSpy).toHaveBeenCalledWith(
        'Unknown fill direction',
        expect.objectContaining({ direction: '' }),
      );
      expect(errorSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
      errorSpy.mockRestore();
    });

    // Integration test for split stop loss bug fix
    it('aggregates split stop loss fills and shows combined PnL in transaction', () => {
      // Bug scenario: Stop loss split into two fills with different order IDs
      const fill1: OrderFill = {
        orderId: 'sl-order-1',
        symbol: 'BTC',
        side: 'sell',
        size: '0.08833',
        price: '90813',
        pnl: '261',
        direction: 'Close Long',
        fee: '10',
        feeToken: 'USDC',
        timestamp: 1700000000100,
        detailedOrderType: 'Stop Market',
      };

      const fill2: OrderFill = {
        orderId: 'sl-order-2', // Different order ID
        symbol: 'BTC',
        side: 'sell',
        size: '0.15380',
        price: '90813',
        pnl: '455',
        direction: 'Close Long',
        fee: '15',
        feeToken: 'USDC',
        timestamp: 1700000000200, // Same second
        detailedOrderType: 'Stop Market',
      };

      const result = transformFillsToTransactions([fill1, fill2]);

      // Should produce single aggregated transaction
      expect(result).toHaveLength(1);

      const transaction = result[0];
      expect(transaction.type).toBe('trade');
      expect(transaction.category).toBe('position_close');
      expect(transaction.fill?.fillType).toBe(FillType.StopLoss);

      // Combined size: 0.08833 + 0.15380 = 0.24213
      expect(parseFloat(transaction.fill?.size || '0')).toBeCloseTo(0.24213, 5);

      // Combined net PnL: (261 + 455) - (10 + 15) = 691
      expect(transaction.fill?.amountNumber).toBeCloseTo(691, 0);
      expect(transaction.fill?.isPositive).toBe(true);
      expect(transaction.fill?.amount).toContain('+$');
    });

    it('uses timestamp as fallback ID when orderId is missing', () => {
      // Empty rather than undefined: that is what HyperLiquidProvider emits when a fill carries no
      // `oid`, and it stays contract-valid against OrderFill.
      const noOrderIdFill = {
        ...mockFill,
        orderId: '',
      };

      const result = transformFillsToTransactions([noOrderIdFill]);

      // A group with no order id is seeded on its timestamp, so the id is too.
      expect(result[0].id).toBe(
        `trade-ETH-OpenLong-solo-${mockFill.timestamp}`,
      );
    });

    // HyperLiquid splits a triggered TP/SL into child orders that fill in the same millisecond, and
    // returns them in no guaranteed order. The market page and Activity fetch independently (one
    // merges websocket fills over REST, the other is REST only), so the same trade can arrive in
    // either order - the id has to name the group, not whichever fill happened to come last.
    it('gives an aggregated close the same ID whichever order its child fills arrive in', () => {
      const childA = {
        ...mockFill,
        orderId: 'child-order-a',
        direction: 'Close Long',
        timestamp: 1640995500000,
        pnl: '30',
      };
      const childB = {
        ...mockFill,
        orderId: 'child-order-b',
        direction: 'Close Long',
        timestamp: 1640995500000,
        pnl: '20',
      };

      const [forward] = transformFillsToTransactions([childA, childB]);
      const [reversed] = transformFillsToTransactions([childB, childA]);

      expect(forward.id).toBe(reversed.id);
    });

    it('gives a set of fills the same IDs whichever order they arrive in', () => {
      const fills = [
        { ...mockFill, orderId: 'open-1', direction: 'Open Long' },
        {
          ...mockFill,
          orderId: 'close-child-1',
          direction: 'Close Long',
          timestamp: 1640995600000,
        },
        {
          ...mockFill,
          orderId: 'close-child-2',
          direction: 'Close Long',
          timestamp: 1640995600000,
        },
        // Shares an order id with close-child-1 a second later, so the union-find merges the two
        // per-second groups - the merged group's identity must not depend on input order either.
        {
          ...mockFill,
          orderId: 'close-child-1',
          direction: 'Close Long',
          timestamp: 1640995601000,
        },
        { ...mockFill, orderId: '', symbol: 'BTC', direction: 'Open Short' },
      ];

      const ids = (input: typeof fills) =>
        transformFillsToTransactions(input)
          .map((transaction) => transaction.id)
          .sort();

      expect(ids([...fills].reverse())).toStrictEqual(ids(fills));
      expect(
        ids([fills[2], fills[0], fills[4], fills[3], fills[1]]),
      ).toStrictEqual(ids(fills));
    });

    it('keeps an aggregated row ID unchanged when a newer fill joins its group', () => {
      const firstFill = {
        ...mockFill,
        orderId: 'still-filling',
        direction: 'Open Long',
        timestamp: 1640995700000,
      };
      // Same order, filled further a second later - one trade the user placed, so one row whose
      // identity must survive the refresh that picks up the new execution.
      const laterFill = {
        ...mockFill,
        orderId: 'still-filling',
        direction: 'Open Long',
        timestamp: 1640995701000,
      };

      const [before] = transformFillsToTransactions([firstFill]);
      const [after] = transformFillsToTransactions([firstFill, laterFill]);

      expect(after.id).toBe(before.id);
    });

    // The market page transforms one market's fills, activity details all of them. A positional id
    // differed between the two, so details found nothing: "Transaction details are unavailable".
    it('gives a fill the same ID whether transformed alone or with other markets', () => {
      const btcEarlier = {
        ...mockFill,
        orderId: 'order-btc-1',
        symbol: 'BTC',
        timestamp: 1640995200000,
      };
      const ethBetween = {
        ...mockFill,
        orderId: 'order-eth-1',
        symbol: 'ETH',
        timestamp: 1640995300000,
      };
      // The row that failed: an ETH fill sits before it in full history but not in the BTC-only set.
      const btcLater = {
        ...mockFill,
        orderId: 'order-btc-2',
        symbol: 'BTC',
        timestamp: 1640995400000,
      };
      const allMarkets = [btcEarlier, ethBetween, btcLater];

      const idsFromAllMarkets = transformFillsToTransactions(allMarkets)
        .filter((transaction) => transaction.asset === 'BTC')
        .map((transaction) => transaction.id);
      const idsFromBtcOnly = transformFillsToTransactions(
        allMarkets.filter((fill) => fill.symbol === 'BTC'),
      ).map((transaction) => transaction.id);

      expect(idsFromBtcOnly).toStrictEqual(idsFromAllMarkets);
    });

    it('gives every fill in a set a unique ID', () => {
      // Covers what the positional index used to keep apart: same-second closes, and no order id.
      const fills = [
        { ...mockFill, orderId: 'order-open', direction: 'Open Long' },
        {
          ...mockFill,
          orderId: 'order-close-a',
          direction: 'Close Long',
          timestamp: 1640995500000,
          pnl: '50',
        },
        {
          ...mockFill,
          orderId: 'order-close-b',
          direction: 'Close Long',
          timestamp: 1640995500500,
          pnl: '25',
        },
        // Empty rather than undefined: that is what HyperLiquidProvider emits when a fill carries
        // no `oid`, and it stays contract-valid against OrderFill.
        { ...mockFill, orderId: '', symbol: 'BTC', direction: 'Open Short' },
      ];

      const ids = transformFillsToTransactions(fills).map(
        (transaction) => transaction.id,
      );

      expect(ids.length).toBeGreaterThan(0);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('strips hip3 prefix from symbol in subtitle', () => {
      const hip3Fill = {
        ...mockFill,
        symbol: 'hip3:BTC',
      };

      const result = transformFillsToTransactions([hip3Fill]);

      expect(result[0].subtitle).toBe('1 BTC');
    });

    it('strips DEX prefix from symbol in subtitle', () => {
      const dexFill = {
        ...mockFill,
        symbol: 'xyz:TSLA',
      };

      const result = transformFillsToTransactions([dexFill]);

      expect(result[0].subtitle).toBe('1 TSLA');
    });

    it('keeps regular symbols unchanged in subtitle', () => {
      const regularFill = {
        ...mockFill,
        symbol: 'SOL',
      };

      const result = transformFillsToTransactions([regularFill]);

      expect(result[0].subtitle).toBe('1 SOL');
    });

    // Tests for spot-perps and prelaunch markets that use "Buy"/"Sell" directions
    it('transforms Buy direction fill correctly', () => {
      const buyFill: OrderFill = {
        orderId: 'order-buy-1',
        symbol: '@215',
        side: 'buy',
        size: '5191.5',
        price: '0.005581',
        fee: '3.488686',
        feeToken: 'SLAY',
        timestamp: 1763979989653,
        pnl: '0.0',
        direction: 'Buy',
      };

      const result = transformFillsToTransactions([buyFill]);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        type: 'trade',
        category: 'position_open',
        title: 'Bought',
        asset: '@215',
        fill: {
          shortTitle: 'Bought',
          action: 'Bought',
          isPositive: false, // Fee is always a cost
          fillType: FillType.Standard,
        },
      });
    });

    it('transforms Sell direction fill correctly', () => {
      const sellFill: OrderFill = {
        orderId: 'order-sell-1',
        symbol: '@230',
        side: 'sell',
        size: '20.0',
        price: '0.99998',
        fee: '0.00268799',
        feeToken: 'USDH',
        timestamp: 1763984501474,
        pnl: '50.0',
        direction: 'Sell',
      };

      const result = transformFillsToTransactions([sellFill]);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        type: 'trade',
        category: 'position_close',
        title: 'Sold',
        asset: '@230',
        fill: {
          shortTitle: 'Sold',
          action: 'Sold',
          isPositive: true, // PnL - fee is positive
          fillType: FillType.Standard,
        },
      });
    });

    it('handles Sell direction with negative PnL correctly', () => {
      const sellFillNegative: OrderFill = {
        orderId: 'order-sell-2',
        symbol: '@215',
        side: 'sell',
        size: '100',
        price: '0.005',
        fee: '0.5',
        feeToken: 'SLAY',
        timestamp: Date.now(),
        pnl: '-10.0',
        direction: 'Sell',
      };

      const result = transformFillsToTransactions([sellFillNegative]);

      expect(result).toHaveLength(1);
      expect(result[0].fill?.isPositive).toBe(false);
      expect(result[0].fill?.amount).toBe('-$10.50'); // PnL (-10) minus fee (0.5) = -10.5
    });
  });

  describe('transformOrdersToTransactions', () => {
    const mockOrder = {
      orderId: 'order1',
      symbol: 'BTC',
      side: 'buy' as const,
      orderType: 'limit' as const,
      size: '0.5',
      originalSize: '1',
      filledSize: '0.5',
      remainingSize: '0.5',
      price: '50000',
      status: 'filled' as const,
      timestamp: 1640995200000,
    };

    it('labels a trigger order from triggerOrderType without venue prose', () => {
      const result = transformOrdersToTransactions([
        {
          ...mockOrder,
          side: 'sell',
          triggerOrderType: 'take_profit_limit',
          isTrigger: true,
          reduceOnly: true,
          triggerPrice: '55000',
        },
      ]);

      expect(result[0].title).toBe('Take limit close long');
    });

    const orderTypeCases = [
      {
        orderType: 'market',
        executionType: 'market',
        detailedOrderType: 'Market',
        price: '50000',
        triggerOrderType: undefined,
        triggerPrice: undefined,
      },
      {
        orderType: 'limit',
        executionType: 'limit',
        detailedOrderType: 'Limit',
        price: '50000',
        triggerOrderType: undefined,
        triggerPrice: undefined,
      },
      {
        orderType: 'stop_market',
        executionType: 'market',
        detailedOrderType: 'Stop Market',
        price: '50500',
        triggerOrderType: 'stop_market',
        triggerPrice: '50000',
      },
      {
        orderType: 'stop_limit',
        executionType: 'limit',
        detailedOrderType: 'Stop Limit',
        price: '49500',
        triggerOrderType: 'stop_limit',
        triggerPrice: '50000',
      },
      {
        orderType: 'take_profit_market',
        executionType: 'market',
        detailedOrderType: 'Take Profit Market',
        price: '50500',
        triggerOrderType: 'take_profit_market',
        triggerPrice: '51000',
      },
      {
        orderType: 'take_profit_limit',
        executionType: 'limit',
        detailedOrderType: 'Take Profit Limit',
        price: '51500',
        triggerOrderType: 'take_profit_limit',
        triggerPrice: '51000',
      },
    ] as const satisfies readonly {
      orderType: OrdinaryOrderType;
      executionType: 'market' | 'limit';
      detailedOrderType: string;
      price: string;
      triggerOrderType?: TriggerOrderType;
      triggerPrice?: string;
    }[];

    const legacyTriggerOrderCases = [
      {
        orderType: 'stop_market',
        executionType: 'market',
        detailedOrderType: 'Stop Market',
        price: '50500',
        triggerPrice: '50000',
        limitPrice: undefined,
      },
      {
        orderType: 'stop_limit',
        executionType: 'limit',
        detailedOrderType: 'Stop Limit',
        price: '49500',
        triggerPrice: '50000',
        limitPrice: '49500',
      },
      {
        orderType: 'take_profit_market',
        executionType: 'market',
        detailedOrderType: 'Take Profit Market',
        price: '50500',
        triggerPrice: '51000',
        limitPrice: undefined,
      },
      {
        orderType: 'take_profit_limit',
        executionType: 'limit',
        detailedOrderType: 'Take Profit Limit',
        price: '51500',
        triggerPrice: '51000',
        limitPrice: '51500',
      },
    ] as const satisfies readonly {
      orderType: TriggerOrderType;
      executionType: 'market' | 'limit';
      detailedOrderType: string;
      price: string;
      triggerPrice: string;
      limitPrice: string | undefined;
    }[];

    it.each(orderTypeCases)(
      'preserves $orderType price fields in transaction history',
      ({
        orderType,
        executionType,
        detailedOrderType,
        price,
        triggerOrderType,
        triggerPrice,
      }) => {
        const sourceOrder = {
          ...mockOrder,
          orderType: executionType,
          triggerOrderType,
          detailedOrderType,
          price,
          triggerPrice,
        };

        const result = transformOrdersToTransactions([sourceOrder]);
        const transformedOrder = result[0].order;

        expect(transformedOrder).toMatchObject({
          orderType,
          type: executionType,
          detailedOrderType,
          triggerPrice:
            orderType === 'market' || orderType === 'limit'
              ? undefined
              : triggerPrice,
          limitPrice:
            orderType === 'market' ||
            orderType === 'stop_market' ||
            orderType === 'take_profit_market'
              ? undefined
              : price,
        });
      },
    );

    it.each(legacyTriggerOrderCases)(
      'recovers $orderType from legacy order metadata',
      ({
        orderType,
        executionType,
        detailedOrderType,
        price,
        triggerPrice,
        limitPrice,
      }) => {
        const sourceOrder = {
          ...mockOrder,
          orderType: executionType,
          isTrigger: true,
          detailedOrderType,
          price,
          triggerPrice,
        };

        const result = transformOrdersToTransactions([sourceOrder]);

        expect(result[0]?.order).toEqual(
          expect.objectContaining({
            orderType,
            type: executionType,
            isTrigger: true,
            detailedOrderType,
            triggerPrice,
            limitPrice,
          }),
        );
      },
    );

    it('transforms filled order correctly (defaults to 100% without fill data)', () => {
      const result = transformOrdersToTransactions([mockOrder]);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 'order1-1640995200000',
        type: 'order',
        category: 'limit_order',
        title: 'Limit long',
        subtitle: '1 BTC',
        timestamp: 1640995200000,
        asset: 'BTC',
        order: {
          orderId: 'order1',
          text: PerpsOrderTransactionStatus.Filled,
          statusType: PerpsOrderTransactionStatusType.Filled,
          type: 'limit',
          orderType: 'limit',
          size: '50000',
          limitPrice: '50000',
          filled: '100%', // Filled status without fill data defaults to 100%
          side: 'buy',
        },
      });
    });

    it('transforms cancelled order correctly', () => {
      const cancelledOrder = {
        ...mockOrder,
        status: 'canceled' as const,
      };

      const result = transformOrdersToTransactions([cancelledOrder]);

      if (!result[0]?.order) {
        return;
      }

      expect(result[0].order.text).toBe(PerpsOrderTransactionStatus.Canceled);
      expect(result[0].order.statusType).toBe(
        PerpsOrderTransactionStatusType.Canceled,
      );
    });

    it('transforms rejected order correctly', () => {
      const rejectedOrder = {
        ...mockOrder,
        status: 'rejected' as const,
      };

      const result = transformOrdersToTransactions([rejectedOrder]);

      if (!result[0]?.order) {
        return;
      }

      expect(result[0].order.text).toBe(PerpsOrderTransactionStatus.Rejected);
      expect(result[0].order.statusType).toBe(
        PerpsOrderTransactionStatusType.Canceled,
      );
    });

    it('transforms triggered order correctly', () => {
      const triggeredOrder = {
        ...mockOrder,
        status: 'triggered' as const,
      };

      const result = transformOrdersToTransactions([triggeredOrder]);

      if (!result[0]?.order) {
        return;
      }

      expect(result[0].order.text).toBe(PerpsOrderTransactionStatus.Triggered);
      expect(result[0].order.statusType).toBe(
        PerpsOrderTransactionStatusType.Filled,
      );
    });

    it('transforms open order correctly', () => {
      const openOrder = {
        ...mockOrder,
        status: 'open' as const,
      };

      const result = transformOrdersToTransactions([openOrder]);

      if (!result[0]?.order) {
        return;
      }

      expect(result[0].order.text).toBe(PerpsOrderTransactionStatus.Open);
      expect(result[0].order.statusType).toBe(
        PerpsOrderTransactionStatusType.Pending,
      );
    });

    it('handles short orders correctly', () => {
      const shortOrder = {
        ...mockOrder,
        side: 'sell' as const,
      };

      const result = transformOrdersToTransactions([shortOrder]);

      expect(result[0].title).toBe('Limit short');
    });

    it('formats closing long position as Close Long', () => {
      const closeLongOrder = {
        ...mockOrder,
        side: 'sell' as const,
        reduceOnly: true,
      };

      const result = transformOrdersToTransactions([closeLongOrder]);

      expect(result[0].title).toBe('Limit close long');
    });

    it('formats closing short position as Close Short', () => {
      const closeShortOrder = {
        ...mockOrder,
        side: 'buy' as const,
        reduceOnly: true,
      };

      const result = transformOrdersToTransactions([closeShortOrder]);

      expect(result[0].title).toBe('Limit close short');
    });

    it('handles market orders correctly', () => {
      const marketOrder = {
        ...mockOrder,
        orderType: 'market' as const,
      };

      const result = transformOrdersToTransactions([marketOrder]);

      if (!result[0]?.order) {
        return;
      }

      expect(result[0].order.type).toBe('market');
    });

    it('calculates filled percentage from size fields for open orders', () => {
      const partiallyFilledOpenOrder = {
        ...mockOrder,
        status: 'open' as const, // Open orders use size-based calculation
        size: '0.2',
        originalSize: '1',
      };

      const result = transformOrdersToTransactions([partiallyFilledOpenOrder]);

      if (!result[0]?.order) {
        return;
      }

      expect(result[0].order.filled).toBe('80%');
    });

    it('handles zero size as 100% filled', () => {
      const fullyFilledOrder = {
        ...mockOrder,
        size: '0',
        originalSize: '1',
      };

      const result = transformOrdersToTransactions([fullyFilledOrder]);

      if (!result[0]?.order) {
        return;
      }

      expect(result[0].order.filled).toBe('100%');
    });

    it('strips hip3 prefix from symbol in subtitle', () => {
      const hip3Order = {
        ...mockOrder,
        symbol: 'hip3:ETH',
        originalSize: '2.5',
      };

      const result = transformOrdersToTransactions([hip3Order]);

      expect(result[0].subtitle).toBe('2.5 ETH');
    });

    it('strips DEX prefix from symbol in subtitle', () => {
      const dexOrder = {
        ...mockOrder,
        symbol: 'abc:AAPL',
        originalSize: '10',
      };

      const result = transformOrdersToTransactions([dexOrder]);

      expect(result[0].subtitle).toBe('10 AAPL');
    });

    it('keeps regular symbols unchanged in subtitle', () => {
      const regularOrder = {
        ...mockOrder,
        symbol: 'BTC',
        originalSize: '0.5',
      };

      const result = transformOrdersToTransactions([regularOrder]);

      expect(result[0].subtitle).toBe('0.5 BTC');
    });

    describe('fill-based percentage calculation', () => {
      it('calculates accurate percentage from fill data map', () => {
        // Arrange: Order with originalSize 1, actual fills totaling 0.3 (30%)
        const order = {
          ...mockOrder,
          orderId: 'order-with-fills',
          originalSize: '1',
          size: '0', // HyperLiquid returns 0 for historical orders
          status: 'canceled' as const,
        };

        const fillSizeByOrderId = new Map<string, BigNumber>();
        fillSizeByOrderId.set(
          getProviderOrderKey({ orderId: 'order-with-fills' }),
          BigNumber('0.3'),
        );

        // Act
        const result = transformOrdersToTransactions(
          [order],
          fillSizeByOrderId,
        );

        // Assert: Should show 30% based on actual fills, not 0% or 100%
        expect(result[0].order?.filled).toBe('30%');
      });

      it('shows 0% for canceled order without any fills', () => {
        // Arrange: Canceled order with no fills in the map
        const canceledOrder = {
          ...mockOrder,
          orderId: 'canceled-no-fills',
          originalSize: '1',
          size: '0',
          status: 'canceled' as const,
        };

        // No entry in fill map for this order
        const fillSizeByOrderId = new Map<string, BigNumber>();

        // Act
        const result = transformOrdersToTransactions(
          [canceledOrder],
          fillSizeByOrderId,
        );

        // Assert: Should show 0% since canceled without fills
        expect(result[0].order?.filled).toBe('0%');
      });

      it('shows 100% for fully filled order from fill data', () => {
        // Arrange: Order with originalSize 2, fills totaling 2 (100%)
        const filledOrder = {
          ...mockOrder,
          orderId: 'fully-filled',
          originalSize: '2',
          size: '0',
          status: 'filled' as const,
        };

        const fillSizeByOrderId = new Map<string, BigNumber>();
        fillSizeByOrderId.set(
          getProviderOrderKey({ orderId: 'fully-filled' }),
          BigNumber('2'),
        );

        // Act
        const result = transformOrdersToTransactions(
          [filledOrder],
          fillSizeByOrderId,
        );

        // Assert: Should show 100%
        expect(result[0].order?.filled).toBe('100%');
      });

      it('handles partial fill then cancel scenario correctly', () => {
        // Arrange: Order for 10 units, 7 filled then canceled (70%)
        const partialThenCanceled = {
          ...mockOrder,
          orderId: 'partial-canceled',
          originalSize: '10',
          size: '0', // HyperLiquid sets to 0 for all historical orders
          status: 'canceled' as const,
        };

        const fillSizeByOrderId = new Map<string, BigNumber>();
        fillSizeByOrderId.set(
          getProviderOrderKey({ orderId: 'partial-canceled' }),
          BigNumber('7'),
        );

        // Act
        const result = transformOrdersToTransactions(
          [partialThenCanceled],
          fillSizeByOrderId,
        );

        // Assert: Should show 70% based on actual fills
        expect(result[0].order?.filled).toBe('70%');
      });

      it('rounds percentage to whole number', () => {
        // Arrange: Order that would result in 33.333...%
        const order = {
          ...mockOrder,
          orderId: 'fractional',
          originalSize: '3',
          size: '0',
          status: 'canceled' as const,
        };

        const fillSizeByOrderId = new Map<string, BigNumber>();
        fillSizeByOrderId.set(
          getProviderOrderKey({ orderId: 'fractional' }),
          BigNumber('1'),
        );

        // Act
        const result = transformOrdersToTransactions(
          [order],
          fillSizeByOrderId,
        );

        // Assert: Should round to 33%
        expect(result[0].order?.filled).toBe('33%');
      });

      it('handles multiple fills for same order', () => {
        // Arrange: The fill map should contain the SUM of all fills
        // (this is done in usePerpsTransactionHistory, we just test that the function uses the sum)
        const order = {
          ...mockOrder,
          orderId: 'multi-fill',
          originalSize: '1',
          size: '0',
          status: 'filled' as const,
        };

        // Simulating sum of fills: 0.3 + 0.4 + 0.3 = 1.0
        const fillSizeByOrderId = new Map<string, BigNumber>();
        fillSizeByOrderId.set(
          getProviderOrderKey({ orderId: 'multi-fill' }),
          BigNumber('1'),
        );

        // Act
        const result = transformOrdersToTransactions(
          [order],
          fillSizeByOrderId,
        );

        // Assert: Should show 100%
        expect(result[0].order?.filled).toBe('100%');
      });

      it('falls back to status-based logic when fill map not provided', () => {
        // Arrange: Filled order without fill map
        const filledOrder = {
          ...mockOrder,
          status: 'filled' as const,
        };

        // Act: No fill map provided
        const result = transformOrdersToTransactions([filledOrder]);

        // Assert: Should default to 100% for filled status
        expect(result[0].order?.filled).toBe('100%');
      });

      it('falls back to 0% for rejected order without fill data', () => {
        // Arrange
        const rejectedOrder = {
          ...mockOrder,
          status: 'rejected' as const,
        };

        const fillSizeByOrderId = new Map<string, BigNumber>();

        // Act
        const result = transformOrdersToTransactions(
          [rejectedOrder],
          fillSizeByOrderId,
        );

        // Assert
        expect(result[0].order?.filled).toBe('0%');
      });

      it('returns 0% for position-bound TP/SL orders with zero size (not filled yet)', () => {
        // Arrange: Position-bound TP/SL orders have size=0 and originalSize=0
        // because they're tied to the position size, not a fixed amount
        const positionTpslOrder = {
          ...mockOrder,
          orderId: 'position-tpsl-order',
          size: '0', // No fixed size - tied to position
          originalSize: '0', // No fixed original size
          status: 'open' as const,
          isTrigger: true,
          reduceOnly: true,
          detailedOrderType: 'Take Profit Limit',
        };

        // Act: No fill map - test the fallback logic
        const result = transformOrdersToTransactions([positionTpslOrder]);

        // Assert: Should show 0% (not triggered yet), NOT 100%
        expect(result[0].order?.filled).toBe('0%');
      });

      it('returns 100% for regular order with zero remaining size (fully filled)', () => {
        // Arrange: Regular order that was fully filled
        // originalSize > 0 but size = 0 means it was filled
        const fullyFilledOrder = {
          ...mockOrder,
          orderId: 'fully-filled-regular',
          size: '0', // All filled
          originalSize: '1', // Started with 1
          status: 'open' as const, // Testing the size-based fallback
        };

        // Act: No fill map - test the fallback logic
        const result = transformOrdersToTransactions([fullyFilledOrder]);

        // Assert: Should show 100% (nothing remaining)
        expect(result[0].order?.filled).toBe('100%');
      });
    });
  });

  describe('buildFillSizeByOrderKey', () => {
    const fill: OrderFill = {
      orderId: '7',
      symbol: 'ETH',
      side: 'buy',
      size: '2',
      price: '3000',
      direction: 'Open Long',
      fee: '0.1',
      feeToken: 'USDC',
      timestamp: 1700000000000,
    };

    it('sums fills per provider-scoped order id', () => {
      const sizes = buildFillSizeByOrderKey([
        { ...fill, providerId: 'hyperliquid' },
        { ...fill, providerId: 'lighter' },
        { ...fill, providerId: 'lighter', size: '3' },
      ]);

      expect(
        sizes.get(getProviderOrderKey({ ...fill, providerId: 'hyperliquid' })),
      ).toEqual(new BigNumber(2));
      expect(
        sizes.get(getProviderOrderKey({ ...fill, providerId: 'lighter' })),
      ).toEqual(new BigNumber(5));
    });

    it('leaves an order with a fill of unknown size without a total', () => {
      const sizes = buildFillSizeByOrderKey([fill, { ...fill, size: '' }]);

      expect(sizes.has(getProviderOrderKey(fill))).toBe(false);
    });
  });

  describe('transformFundingToTransactions', () => {
    const mockFunding = {
      symbol: 'ETH',
      amountUsd: '5.25',
      rate: '0.0001',
      timestamp: 1640995200000,
    };

    it('transforms positive funding correctly', () => {
      const result = transformFundingToTransactions([mockFunding]);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 'funding-1640995200000-ETH',
        type: 'funding',
        category: 'funding_fee',
        title: 'Received funding fee',
        subtitle: 'ETH',
        timestamp: 1640995200000,
        asset: 'ETH',
        fundingAmount: {
          isPositive: true,
          fee: '+$5.25',
          feeNumber: 5.25,
          rate: '0.0100%',
        },
      });
    });

    it('transforms negative funding correctly', () => {
      const negativeFunding = {
        ...mockFunding,
        amountUsd: '-3.50',
      };

      const result = transformFundingToTransactions([negativeFunding]);

      if (!result[0]?.fundingAmount) {
        return;
      }

      expect(result[0].title).toBe('Paid funding fee');
      expect(result[0].fundingAmount.isPositive).toBe(false);
      expect(result[0].fundingAmount.fee).toBe('-$3.50');
      expect(result[0].fundingAmount.feeNumber).toBe(-3.5);
    });

    it('preserves input order (sorting is handled by the consumer)', () => {
      const funding1 = { ...mockFunding, timestamp: 1000 };
      const funding2 = { ...mockFunding, timestamp: 2000 };
      const funding3 = { ...mockFunding, timestamp: 1500 };

      const result = transformFundingToTransactions([
        funding1,
        funding2,
        funding3,
      ]);

      expect(result[0].timestamp).toBe(1000);
      expect(result[1].timestamp).toBe(2000);
      expect(result[2].timestamp).toBe(1500);
    });

    it('strips hip3 prefix from symbol in subtitle', () => {
      const hip3Funding = {
        ...mockFunding,
        symbol: 'hip3:BTC',
      };

      const result = transformFundingToTransactions([hip3Funding]);

      expect(result[0].subtitle).toBe('BTC');
    });

    it('strips DEX prefix from symbol in subtitle', () => {
      const dexFunding = {
        ...mockFunding,
        symbol: 'xyz:TSLA',
      };

      const result = transformFundingToTransactions([dexFunding]);

      expect(result[0].subtitle).toBe('TSLA');
    });

    it('keeps regular symbols unchanged in subtitle', () => {
      const regularFunding = {
        ...mockFunding,
        symbol: 'SOL',
      };

      const result = transformFundingToTransactions([regularFunding]);

      expect(result[0].subtitle).toBe('SOL');
    });
  });

  describe('transformUserHistoryToTransactions', () => {
    const mockUserHistoryItem = {
      id: 'deposit1',
      timestamp: 1640995200000,
      type: 'deposit' as const,
      amount: '1000',
      asset: 'USDC',
      status: 'completed' as const,
      txHash: '0x123',
      details: {
        source: 'ethereum',
        bridgeContract: '0x1234567890123456789012345678901234567890',
        recipient: '0x9876543210987654321098765432109876543210',
        blockNumber: '12345',
        chainId: '1',
        synthetic: false,
      },
    };

    it('transforms completed deposit correctly', () => {
      const result = transformUserHistoryToTransactions([mockUserHistoryItem]);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 'deposit-deposit1',
        type: 'deposit' as const,
        category: 'deposit',
        title: 'Deposited 1000 USDC',
        subtitle: 'Completed',
        timestamp: 1640995200000,
        asset: 'USDC',
        depositWithdrawal: {
          amount: '+$1,000.00',
          amountNumber: 1000,
          isPositive: true,
          asset: 'USDC',
          txHash: '0x123',
          status: 'completed' as const,
          type: 'deposit' as const,
        },
      });
    });

    it('transforms completed withdrawal correctly', () => {
      const withdrawalItem = {
        ...mockUserHistoryItem,
        type: 'withdrawal' as const,
        amount: '500',
      };

      const result = transformUserHistoryToTransactions([withdrawalItem]);

      if (!result[0]?.depositWithdrawal) {
        return;
      }

      expect(result[0].type).toBe('withdrawal');
      expect(result[0].category).toBe('withdrawal');
      expect(result[0].title).toBe('Withdrew 500 USDC');
      expect(result[0].depositWithdrawal.amount).toBe('-$500.00');
      expect(result[0].depositWithdrawal.amountNumber).toBe(500);
      expect(result[0].depositWithdrawal.isPositive).toBe(false);
      expect(result[0].depositWithdrawal.type).toBe('withdrawal');
    });

    it('filters out non-completed items', () => {
      const pendingItem = {
        ...mockUserHistoryItem,
        status: 'pending' as const,
      };

      const result = transformUserHistoryToTransactions([pendingItem]);

      expect(result).toHaveLength(0);
    });

    it('handles missing txHash', () => {
      const noTxHashItem = {
        ...mockUserHistoryItem,
        txHash: undefined as unknown as string,
      };

      const result = transformUserHistoryToTransactions([noTxHashItem]);

      if (!result[0]?.depositWithdrawal) {
        return;
      }

      expect(result[0].depositWithdrawal.txHash).toBe('');
    });
  });

  describe('transformWithdrawalRequestsToTransactions', () => {
    const mockWithdrawalRequest = {
      id: 'withdrawal1',
      timestamp: 1640995200000,
      amount: '500',
      asset: 'USDC',
      txHash: '0x456',
      status: 'completed' as const,
      destination: '0x123',
      withdrawalId: 'withdrawal123',
    };

    it('transforms completed withdrawal request correctly', () => {
      const result = transformWithdrawalRequestsToTransactions([
        mockWithdrawalRequest,
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 'withdrawal1',
        type: 'withdrawal' as const,
        category: 'withdrawal',
        title: 'Withdrew 500 USDC',
        subtitle: 'Completed',
        timestamp: 1640995200000,
        asset: 'USDC',
        depositWithdrawal: {
          amount: '-$500.00',
          amountNumber: -500,
          isPositive: false,
          asset: 'USDC',
          txHash: '0x456',
          status: 'completed' as const,
          type: 'withdrawal' as const,
        },
      });
    });

    it('transforms pending withdrawal with Pending subtitle', () => {
      const pendingRequest = {
        ...mockWithdrawalRequest,
        status: 'pending' as const,
      };

      const result = transformWithdrawalRequestsToTransactions([
        pendingRequest,
      ]);

      expect(result).toHaveLength(1);
      expect(result[0].subtitle).toBe('Pending');
    });

    it('transforms failed withdrawal with Failed subtitle', () => {
      const failedRequest = {
        ...mockWithdrawalRequest,
        status: 'failed' as const,
      };

      const result = transformWithdrawalRequestsToTransactions([failedRequest]);

      expect(result).toHaveLength(1);
      expect(result[0].subtitle).toBe('Failed');
    });

    it('uses Withdrawal title when amount is zero', () => {
      const zeroRequest = {
        ...mockWithdrawalRequest,
        amount: '0',
      };

      const result = transformWithdrawalRequestsToTransactions([zeroRequest]);

      expect(result[0].title).toBe('Withdrawal');
    });

    it('handles missing txHash', () => {
      const noTxHashRequest = {
        ...mockWithdrawalRequest,
        txHash: undefined as unknown as string,
      };

      const result = transformWithdrawalRequestsToTransactions([
        noTxHashRequest,
      ]);

      if (!result[0]?.depositWithdrawal) {
        return;
      }

      expect(result[0].depositWithdrawal.txHash).toBe('');
    });
  });

  describe('transformDepositRequestsToTransactions', () => {
    const mockDepositRequest = {
      id: 'deposit1',
      timestamp: 1640995200000,
      amount: '1000',
      asset: 'USDC',
      txHash: '0x789',
      status: 'completed' as const,
      source: 'arbitrum',
      depositId: 'deposit123',
    };

    it('transforms completed deposit request correctly', () => {
      const result = transformDepositRequestsToTransactions([
        mockDepositRequest,
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 'deposit-deposit1',
        type: 'deposit' as const,
        category: 'deposit',
        title: 'Deposited 1000 USDC',
        subtitle: 'Completed',
        timestamp: 1640995200000,
        asset: 'USDC',
        depositWithdrawal: {
          amount: '+$1,000.00',
          amountNumber: 1000,
          isPositive: true,
          asset: 'USDC',
          txHash: '0x789',
          status: 'completed' as const,
          type: 'deposit' as const,
        },
      });
    });

    it('handles zero amount deposits', () => {
      const zeroAmountRequest = {
        ...mockDepositRequest,
        amount: '0',
      };

      const result = transformDepositRequestsToTransactions([
        zeroAmountRequest,
      ]);

      expect(result[0].title).toBe('Deposit');
    });

    it('handles zero string amount deposits', () => {
      const zeroStringRequest = {
        ...mockDepositRequest,
        amount: '0.00',
      };

      const result = transformDepositRequestsToTransactions([
        zeroStringRequest,
      ]);

      expect(result[0].title).toBe('Deposit');
    });

    it('filters out non-completed deposit requests', () => {
      const pendingRequest = {
        ...mockDepositRequest,
        status: 'pending' as const,
      };

      const result = transformDepositRequestsToTransactions([pendingRequest]);

      expect(result).toHaveLength(0);
    });

    it('handles missing txHash', () => {
      const noTxHashRequest = {
        ...mockDepositRequest,
        txHash: undefined as unknown as string,
      };

      const result = transformDepositRequestsToTransactions([noTxHashRequest]);

      if (!result[0]?.depositWithdrawal) {
        return;
      }

      expect(result[0].depositWithdrawal.txHash).toBe('');
    });
  });

  describe('edge cases', () => {
    it('handles empty arrays', () => {
      expect(transformFillsToTransactions([])).toEqual([]);
      expect(transformOrdersToTransactions([])).toEqual([]);
      expect(transformFundingToTransactions([])).toEqual([]);
      expect(transformUserHistoryToTransactions([])).toEqual([]);
      expect(transformWithdrawalRequestsToTransactions([])).toEqual([]);
      expect(transformDepositRequestsToTransactions([])).toEqual([]);
    });

    it('handles BigNumber edge cases', () => {
      const edgeCaseFill = {
        direction: 'Close Long',
        orderId: 'order1',
        symbol: 'ETH',
        side: 'buy' as const,
        size: '0.0000001',
        price: '2000',
        fee: '0.000001',
        timestamp: 1640995200000,
        feeToken: 'USDC',
        pnl: '0.000001',
        liquidation: undefined,
        detailedOrderType: 'Market',
      };

      const result = transformFillsToTransactions([edgeCaseFill]);

      if (!result[0]?.fill) {
        return;
      }

      expect(result[0].fill.amountNumber).toBeCloseTo(0, 6);
    });
  });

  describe('transformWalletPerpsDepositsToTransactions', () => {
    const createMockTx = (overrides: Record<string, unknown> = {}) => ({
      id: 'tx-1',
      type: TransactionType.perpsDeposit,
      status: 'confirmed',
      time: 1640995200000,
      hash: '0xabc',
      txParams: { from: '0x123' },
      ...overrides,
    });

    beforeEach(() => {
      jest.clearAllMocks();
      mockGetTokenTransferData.mockReturnValue({
        data: '0xa9059cbb0000000000000000000000000000000000000000000000000000000000000001' as `0x${string}`,
        to: '0x0' as `0x${string}`,
      });
      mockParseStandardTokenTransactionData.mockReturnValue({
        name: 'transfer',
        args: { _value: { toString: () => '1000000' } },
      } as unknown as ReturnType<typeof parseStandardTokenTransactionData>);
    });

    it('transforms all provided transactions (filtering is done by the hook)', () => {
      const txs = [
        createMockTx({ type: TransactionType.perpsDeposit }),
        createMockTx({
          id: 'tx-2',
          type: TransactionType.perpsDepositAndOrder,
        }),
      ];

      const result = transformWalletPerpsDepositsToTransactions(txs as never);

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('wallet-deposit-tx-1');
      expect(result[1].id).toBe('wallet-deposit-tx-2');
    });

    it('returns deposit PerpsTransaction with amount and Completed status', () => {
      const txs = [createMockTx()];

      const result = transformWalletPerpsDepositsToTransactions(txs as never);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe('deposit');
      expect(result[0].category).toBe('deposit');
      expect(result[0].title).toBe('Deposited 1.00 USDC');
      expect(result[0].subtitle).toBe('Completed');
      expect(result[0].timestamp).toBe(1640995200000);
      expect(result[0].asset).toBe('USDC');
      expect(result[0].depositWithdrawal).toMatchObject({
        amount: '+$1.00',
        amountNumber: 1,
        isPositive: true,
        asset: 'USDC',
        txHash: '0xabc',
        status: 'completed',
        type: 'deposit',
      });
    });

    it('uses Deposit title when amount is zero or token data missing', () => {
      mockParseStandardTokenTransactionData.mockReturnValue({
        args: { _value: { toString: () => '0' } },
      } as never);
      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx(),
      ] as never);

      expect(result[0].title).toBe('Deposit');
    });

    it('maps failed status to Failed subtitle', () => {
      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({ status: 'failed' }),
      ] as never);

      expect(result[0].subtitle).toBe('Failed');
    });

    it('maps pending status to Pending subtitle', () => {
      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({ status: 'submitted' }),
      ] as never);

      expect(result[0].subtitle).toBe('Pending');
    });

    it('uses tx.time and tx.hash when present', () => {
      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({ time: 1700000000000, hash: '0xdef' }),
      ] as never);

      expect(result[0].timestamp).toBe(1700000000000);
      expect(result[0].depositWithdrawal?.txHash).toBe('0xdef');
    });

    it('uses Deposit title and zero amount when getTokenTransferData returns undefined', () => {
      mockGetTokenTransferData.mockReturnValue(undefined);

      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx(),
      ] as never);

      expect(result[0].title).toBe('Deposit');
      expect(result[0].depositWithdrawal?.amountNumber).toBe(0);
    });

    it('reads amount from requiredAssets and derives CAIP chainId when calldata has no ERC-20 transfer', () => {
      mockGetTokenTransferData.mockReturnValue(undefined);

      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({
          chainId: '0x1',
          type: TransactionType.perpsLighterDeposit,
          requiredAssets: [
            {
              address: '0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
              amount: '0x17d7840',
              standard: 'erc20',
            },
          ],
        }),
      ] as never);

      expect(result[0]).toMatchObject({
        chainId: 'eip155:1',
        title: 'Deposited 25.00 USDC',
        depositWithdrawal: {
          amount: '+$25.00',
          amountNumber: 25,
        },
      });
    });

    it('falls back to metamaskPay.targetFiat for Lighter deposits when requiredAssets and transfer calldata are missing', () => {
      mockGetTokenTransferData.mockReturnValue(undefined);

      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({
          chainId: '0x1',
          metamaskPay: { targetFiat: '25.00' },
          type: TransactionType.perpsLighterDeposit,
        }),
      ] as never);

      expect(result[0]).toMatchObject({
        chainId: 'eip155:1',
        title: 'Deposited 25.00 USDC',
        depositWithdrawal: {
          amount: '+$25.00',
          amountNumber: 25,
        },
      });
    });

    it('keeps Hyperliquid deposits unchanged when transfer calldata is missing even if requiredAssets or targetFiat are set', () => {
      mockGetTokenTransferData.mockReturnValue(undefined);

      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({
          chainId: '0xa4b1',
          metamaskPay: { targetFiat: '25.00' },
          requiredAssets: [
            {
              address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
              amount: '0x17d7840',
              standard: 'erc20',
            },
          ],
          type: TransactionType.perpsDeposit,
        }),
      ] as never);

      expect(result[0].chainId).toBeUndefined();
      expect(result[0].title).toBe('Deposit');
      expect(result[0].depositWithdrawal?.amountNumber).toBe(0);
    });

    it('ignores zero targetFiat for Lighter deposits and falls back to transfer calldata', () => {
      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({
          metamaskPay: { targetFiat: '0' },
          type: TransactionType.perpsLighterDeposit,
        }),
      ] as never);

      expect(result[0].depositWithdrawal?.amountNumber).toBe(1);
    });

    it('returns zero for Lighter deposits when targetFiat is zero and transfer calldata is missing', () => {
      mockGetTokenTransferData.mockReturnValue(undefined);

      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({
          metamaskPay: { targetFiat: '0' },
          type: TransactionType.perpsLighterDeposit,
        }),
      ] as never);

      expect(result[0].title).toBe('Deposit');
      expect(result[0].depositWithdrawal?.amountNumber).toBe(0);
    });

    it('prefers Lighter deposit calldata over stale requiredAssets when both are present', () => {
      mockGetTokenTransferData.mockReturnValue(undefined);
      const depositData = encodeLighterDepositData(50_000_000n);

      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({
          chainId: '0x1',
          nestedTransactions: [{ data: depositData }],
          requiredAssets: [
            {
              address: '0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
              amount: '0x17d7840', // stale 25 USDC
              standard: 'erc20',
            },
          ],
          type: TransactionType.perpsLighterDeposit,
        }),
      ] as never);

      expect(result[0]).toMatchObject({
        chainId: 'eip155:1',
        title: 'Deposited 50.00 USDC',
        depositWithdrawal: {
          amount: '+$50.00',
          amountNumber: 50,
        },
      });
    });

    it('extracts Lighter deposit calldata from txParams.data', () => {
      mockGetTokenTransferData.mockReturnValue(undefined);
      const depositData = encodeLighterDepositData(12_000_000n);

      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({
          chainId: '0x1',
          txParams: { data: depositData, from: '0x123' },
          type: TransactionType.perpsLighterDeposit,
        }),
      ] as never);

      expect(result[0]).toMatchObject({
        chainId: 'eip155:1',
        title: 'Deposited 12.00 USDC',
        depositWithdrawal: {
          amount: '+$12.00',
          amountNumber: 12,
        },
      });
    });

    it('ignores non-deposit calldata when resolving Lighter deposit amount', () => {
      mockGetTokenTransferData.mockReturnValue(undefined);

      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({
          chainId: '0x1',
          txParams: { data: '0xa9059cbb', from: '0x123' },
          type: TransactionType.perpsLighterDeposit,
        }),
      ] as never);

      expect(result[0].depositWithdrawal?.amountNumber).toBe(0);
    });

    it('falls back to requiredAssets when Lighter deposit calldata is malformed', () => {
      mockGetTokenTransferData.mockReturnValue(undefined);

      const result = transformWalletPerpsDepositsToTransactions([
        createMockTx({
          chainId: '0x1',
          nestedTransactions: [{ data: '0x8a857083deadbeef' }],
          requiredAssets: [
            {
              address: '0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
              amount: '0x17d7840',
              standard: 'erc20',
            },
          ],
          type: TransactionType.perpsLighterDeposit,
        }),
      ] as never);

      expect(result[0].depositWithdrawal?.amountNumber).toBe(25);
    });
  });

  describe('walletPerpsWithdrawalsToRequests', () => {
    const createMockWithdrawTx = (overrides: Record<string, unknown> = {}) => ({
      id: 'tx-1',
      type: TransactionType.perpsWithdraw,
      status: 'confirmed',
      time: 1640995200000,
      hash: '0xwithdraw1',
      txParams: { from: '0x123' },
      ...overrides,
    });

    beforeEach(() => {
      jest.clearAllMocks();
      mockGetTokenTransferData.mockReturnValue({
        data: '0xa9059cbb0000000000000000000000000000000000000000000000000000000000000001' as `0x${string}`,
        to: '0x0' as `0x${string}`,
      });
      mockParseStandardTokenTransactionData.mockReturnValue({
        name: 'transfer',
        args: { _value: { toString: () => '260000' } },
      } as unknown as ReturnType<typeof parseStandardTokenTransactionData>);
    });

    it('converts wallet TransactionMeta to WithdrawalRequest format', () => {
      const result = walletPerpsWithdrawalsToRequests([
        createMockWithdrawTx(),
      ] as never);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 'wallet-withdrawal-tx-1',
        timestamp: 1640995200000,
        amount: '0.26',
        asset: 'USDC',
        txHash: '0xwithdraw1',
        status: 'completed',
      });
    });

    it('maps wallet status to withdrawal request status', () => {
      const result = walletPerpsWithdrawalsToRequests([
        createMockWithdrawTx({ status: 'failed' }),
      ] as never);

      expect(result[0].status).toBe('failed');
    });

    it('maps submitted status to pending', () => {
      const result = walletPerpsWithdrawalsToRequests([
        createMockWithdrawTx({ status: 'submitted' }),
      ] as never);

      expect(result[0].status).toBe('pending');
    });

    it('returns zero amount when getTokenTransferData returns undefined', () => {
      mockGetTokenTransferData.mockReturnValue(undefined);

      const result = walletPerpsWithdrawalsToRequests([
        createMockWithdrawTx(),
      ] as never);

      expect(result[0].amount).toBe('0.00');
    });

    it('uses tx.time and tx.hash', () => {
      const result = walletPerpsWithdrawalsToRequests([
        createMockWithdrawTx({ time: 1700000000000, hash: '0xdef' }),
      ] as never);

      expect(result[0].timestamp).toBe(1700000000000);
      expect(result[0].txHash).toBe('0xdef');
    });

    it('prefixes id with wallet-', () => {
      const result = walletPerpsWithdrawalsToRequests([
        createMockWithdrawTx({ id: 'my-tx-id' }),
      ] as never);

      expect(result[0].id).toBe('wallet-withdrawal-my-tx-id');
    });

    it('preserves CAIP chainId from tx.chainId through withdrawal transformation', () => {
      const requests = walletPerpsWithdrawalsToRequests([
        createMockWithdrawTx({
          chainId: '0x1',
          type: TransactionType.perpsLighterWithdraw,
        }),
      ] as never);

      expect(requests[0].chainId).toBe('eip155:1');
      const transformed = transformWithdrawalRequestsToTransactions(requests);
      expect(transformed[0].chainId).toBe('eip155:1');
    });
  });
});
