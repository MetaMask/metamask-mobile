import { OrderOrderTypeEnum } from '@metamask/money-mvmt-sdk';
import { RampsOrderStatus, type RampsOrder } from '@metamask/ramps-controller';
import {
  orderStatusToFiatOrderState,
  processUnifiedOrder,
  POLLING_FREQUENCY,
  POLLING_FREQUENCY_IN_SECONDS,
  MAX_ERROR_COUNT,
} from './unifiedOrderProcessor';
import {
  FIAT_ORDER_STATES,
  FIAT_ORDER_PROVIDERS,
} from '../../../../constants/on-ramp';
import { FiatOrder } from '../../../../reducers/fiatOrders';

const mockGetOrder = jest.fn();

jest.mock('../../../../core/Engine', () => ({
  context: {
    RampsController: {
      getOrder: (...args: unknown[]) => mockGetOrder(...args),
    },
  },
}));

jest.mock('../../../../util/Logger', () => ({
  error: jest.fn(),
}));

const mockRampsOrder: RampsOrder = {
  id: '/providers/transak/orders/abc-123',
  isOnlyLink: false,
  status: RampsOrderStatus.Pending,
  provider: {
    id: 'transak',
    name: 'Transak',
    environmentType: 'PRODUCTION' as const,
    description: 'Test provider',
    hqAddress: '123 Test St',
    links: [],
    logos: { light: '', dark: '', height: 24, width: 90 },
  },
  fiatCurrency: { symbol: 'USD', decimals: 2, denomSymbol: '$' },
  cryptoCurrency: { symbol: 'ETH', decimals: 18, chainId: 'eip155:1' },
  fiatAmount: 100,
  totalFeesFiat: 5,
  cryptoAmount: 0.05,
  walletAddress: '0xabc',
  network: { chainId: '1', name: 'Ethereum Mainnet' },
  createdAt: 1000000,
  txHash: '',
  excludeFromPurchases: false,
  orderType: 'BUY',
  providerOrderId: 'abc-123',
  providerOrderLink: 'https://transak.com/order/abc-123',
  paymentMethod: { id: '/payments/card', name: 'Card' },
  exchangeRate: 2000,
  success: true,
  canBeUpdated: false,
  idHasExpired: false,
  timeDescriptionPending: '',
  statusDescription: '',
};

// V2-style order — ID uses /providers/{code}/orders/{id} format
const mockOrder: FiatOrder = {
  id: '/providers/transak/orders/abc-123',
  provider: FIAT_ORDER_PROVIDERS.RAMPS_V2,
  createdAt: 1000000,
  amount: 100,
  fee: 5,
  cryptoAmount: 0.05,
  cryptoFee: 5,
  currency: 'USD',
  currencySymbol: '$',
  cryptocurrency: 'ETH',
  state: FIAT_ORDER_STATES.PENDING,
  account: '0xabc',
  network: 'eip155:1',
  excludeFromPurchases: false,
  orderType: OrderOrderTypeEnum.Buy,
  errorCount: 0,
  lastTimeFetched: 0,
  data: mockRampsOrder,
};

describe('orderStatusToFiatOrderState', () => {
  it.each([
    ['COMPLETED', FIAT_ORDER_STATES.COMPLETED],
    ['FAILED', FIAT_ORDER_STATES.FAILED],
    ['CANCELLED', FIAT_ORDER_STATES.CANCELLED],
    ['CREATED', FIAT_ORDER_STATES.CREATED],
    ['PENDING', FIAT_ORDER_STATES.PENDING],
    ['UNKNOWN', FIAT_ORDER_STATES.PENDING],
    ['SOME_FUTURE_STATUS', FIAT_ORDER_STATES.PENDING],
  ])('maps %s to %s', (status, expected) => {
    expect(orderStatusToFiatOrderState(status)).toBe(expected);
  });
});

describe('processUnifiedOrder', () => {
  const now = 1673886669608;

  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(now);
    mockGetOrder.mockResolvedValue({ ...mockRampsOrder });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    mockGetOrder.mockClear();
    (
      jest.requireMock('../../../../util/Logger').error as jest.Mock
    ).mockClear();
  });

  describe('successful poll', () => {
    it('calls Engine.getOrder with provider code and order code from data', async () => {
      await processUnifiedOrder(mockOrder);
      expect(mockGetOrder).toHaveBeenCalledWith('transak', 'abc-123', '0xabc');
    });

    it('returns order with updated state and reset errorCount on success', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Completed,
      });

      const result = await processUnifiedOrder({ ...mockOrder, errorCount: 2 });

      expect(result.state).toBe(FIAT_ORDER_STATES.COMPLETED);
      expect(result.errorCount).toBe(0);
      expect(result.lastTimeFetched).toBe(now);
    });

    it('maps all non-terminal statuses through the full pipeline', async () => {
      for (const [apiStatus, expectedState] of [
        ['COMPLETED', FIAT_ORDER_STATES.COMPLETED],
        ['FAILED', FIAT_ORDER_STATES.FAILED],
        ['CANCELLED', FIAT_ORDER_STATES.CANCELLED],
        ['CREATED', FIAT_ORDER_STATES.CREATED],
        ['PENDING', FIAT_ORDER_STATES.PENDING],
      ] as const) {
        mockGetOrder.mockResolvedValue({
          ...mockRampsOrder,
          status: apiStatus,
        });
        const result = await processUnifiedOrder(mockOrder);
        expect(result.state).toBe(expectedState);
      }
    });

    it('preserves original network when API returns empty chainIds', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        cryptoCurrency: { symbol: 'ETH', decimals: 18 },
        network: { chainId: '', name: '' },
      });

      const result = await processUnifiedOrder({
        ...mockOrder,
        network: 'eip155:137',
      });

      expect(result.network).toBe('eip155:137');
    });

    it('preserves original account when API returns empty walletAddress', async () => {
      mockGetOrder.mockResolvedValue({ ...mockRampsOrder, walletAddress: '' });

      const result = await processUnifiedOrder({
        ...mockOrder,
        account: '0xoriginal',
      });

      expect(result.account).toBe('0xoriginal');
    });

    it('uses cryptoCurrency.chainId as primary network source', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        cryptoCurrency: {
          symbol: 'MATIC',
          decimals: 18,
          chainId: 'eip155:137',
        },
        network: { chainId: '137', name: 'Polygon' },
      });

      const result = await processUnifiedOrder({ ...mockOrder, network: '' });

      expect(result.network).toBe('eip155:137');
    });

    it('falls back to network.chainId when cryptoCurrency.chainId is missing', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        cryptoCurrency: { symbol: 'MATIC', decimals: 18 },
        network: { chainId: '137', name: 'Polygon' },
      });

      const result = await processUnifiedOrder({ ...mockOrder, network: '' });

      expect(result.network).toBe('137');
    });

    it('preserves the original order ID (does not overwrite with transformed ID)', async () => {
      const result = await processUnifiedOrder(mockOrder);
      expect(result.id).toBe(mockOrder.id);
    });

    it('clears forceUpdate for terminal states (COMPLETED)', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Completed,
      });

      const result = await processUnifiedOrder({
        ...mockOrder,
        forceUpdate: true,
      });

      expect(result.forceUpdate).toBe(false);
    });

    it('clears forceUpdate for terminal states (FAILED)', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Failed,
      });

      const result = await processUnifiedOrder({
        ...mockOrder,
        forceUpdate: true,
      });

      expect(result.forceUpdate).toBe(false);
    });

    it('clears forceUpdate for terminal states (CANCELLED)', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Cancelled,
      });

      const result = await processUnifiedOrder({
        ...mockOrder,
        forceUpdate: true,
      });

      expect(result.forceUpdate).toBe(false);
    });

    it('preserves forceUpdate for non-terminal states (PENDING)', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Pending,
      });

      const result = await processUnifiedOrder({
        ...mockOrder,
        forceUpdate: true,
      });

      expect(result.forceUpdate).toBe(true);
    });

    it('preserves forceUpdate for non-terminal states (CREATED)', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Created,
      });

      const result = await processUnifiedOrder({
        ...mockOrder,
        forceUpdate: true,
      });

      expect(result.forceUpdate).toBe(true);
    });

    it('preserves forceUpdate when undefined for non-terminal states', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Pending,
      });

      const orderWithoutForceUpdate = { ...mockOrder };
      delete orderWithoutForceUpdate.forceUpdate;

      const result = await processUnifiedOrder(orderWithoutForceUpdate);

      expect(result.forceUpdate).toBeUndefined();
    });
  });

  describe('error handling', () => {
    it('increments errorCount and logs when the API returns null', async () => {
      const Logger = jest.requireMock<{ error: jest.Mock }>(
        '../../../../util/Logger',
      );
      mockGetOrder.mockResolvedValue(null);

      const result = await processUnifiedOrder(mockOrder);

      expect(result).toEqual({
        ...mockOrder,
        errorCount: 1,
        lastTimeFetched: now,
        fetchErrorCount: 1,
      });
      expect(Logger.error).toHaveBeenCalled();
    });

    it('increments errorCount and logs when the API throws', async () => {
      const Logger = jest.requireMock<{ error: jest.Mock }>(
        '../../../../util/Logger',
      );
      mockGetOrder.mockRejectedValue(new Error('network error'));

      const result = await processUnifiedOrder(mockOrder);

      expect(result).toEqual({
        ...mockOrder,
        errorCount: 1,
        lastTimeFetched: now,
        fetchErrorCount: 1,
      });
      expect(Logger.error).toHaveBeenCalled();
    });

    it('increments errorCount and logs when the provider or order code is missing', async () => {
      const Logger = jest.requireMock<{ error: jest.Mock }>(
        '../../../../util/Logger',
      );
      const badOrder: FiatOrder = {
        ...mockOrder,
        data: {
          providerOrderId: '',
          provider: { id: '' },
        } as FiatOrder['data'],
      };

      const result = await processUnifiedOrder(badOrder);

      expect(result).toEqual({
        ...badOrder,
        errorCount: 1,
        lastTimeFetched: now,
        fetchErrorCount: 1,
      });
      expect(Logger.error).toHaveBeenCalled();
    });
  });

  describe('exponential backoff', () => {
    it('skips poll and returns same order reference when within backoff window', async () => {
      const lastTimeFetched = 1000;
      const errorCount = 3;
      const withinBackoff =
        lastTimeFetched +
        Math.pow(POLLING_FREQUENCY_IN_SECONDS, errorCount + 1) * 1000 -
        1;
      jest.spyOn(Date, 'now').mockReturnValue(withinBackoff);

      const orderWithErrors = { ...mockOrder, lastTimeFetched, errorCount };
      const result = await processUnifiedOrder(orderWithErrors);

      expect(mockGetOrder).not.toHaveBeenCalled();
      expect(result).toBe(orderWithErrors);
    });

    it('polls when backoff window has passed', async () => {
      const lastTimeFetched = 1000;
      const errorCount = 3;
      const pastBackoff =
        lastTimeFetched +
        Math.pow(POLLING_FREQUENCY_IN_SECONDS, errorCount + 1) * 1000 +
        1;
      jest.spyOn(Date, 'now').mockReturnValue(pastBackoff);

      const result = await processUnifiedOrder({
        ...mockOrder,
        lastTimeFetched,
        errorCount,
      });

      expect(mockGetOrder).toHaveBeenCalled();
      expect(result.errorCount).toBe(0);
    });

    it('bypasses backoff window when forced', async () => {
      const lastTimeFetched = 1000;
      const errorCount = 3;
      const withinBackoff =
        lastTimeFetched +
        Math.pow(POLLING_FREQUENCY_IN_SECONDS, errorCount + 1) * 1000 -
        1;
      jest.spyOn(Date, 'now').mockReturnValue(withinBackoff);

      const result = await processUnifiedOrder(
        { ...mockOrder, lastTimeFetched, errorCount },
        { forced: true },
      );

      expect(mockGetOrder).toHaveBeenCalled();
      expect(result.errorCount).toBe(0);
    });
  });

  describe('pollingSecondsMinimum', () => {
    const orderWithPolling = (
      pollingSecondsMinimum: number,
      lastTimeFetched: number,
    ): FiatOrder => ({
      ...mockOrder,
      lastTimeFetched,
      data: {
        ...(mockOrder.data as object),
        pollingSecondsMinimum,
      } as FiatOrder['data'],
    });

    it('skips poll when pollingSecondsMinimum has not elapsed', async () => {
      const lastTimeFetched = 1000;
      const pollingSecondsMinimum = 30;
      jest
        .spyOn(Date, 'now')
        .mockReturnValue(lastTimeFetched + pollingSecondsMinimum * 1000 - 1);

      const order = orderWithPolling(pollingSecondsMinimum, lastTimeFetched);
      const result = await processUnifiedOrder(order);

      expect(mockGetOrder).not.toHaveBeenCalled();
      expect(result).toBe(order);
    });

    it('polls when pollingSecondsMinimum has elapsed', async () => {
      const lastTimeFetched = 1000;
      const pollingSecondsMinimum = 30;
      jest
        .spyOn(Date, 'now')
        .mockReturnValue(lastTimeFetched + pollingSecondsMinimum * 1000 + 1);

      const result = await processUnifiedOrder(
        orderWithPolling(pollingSecondsMinimum, lastTimeFetched),
      );

      expect(mockGetOrder).toHaveBeenCalled();
      expect(result.errorCount).toBe(0);
    });

    it('bypasses pollingSecondsMinimum window when forced', async () => {
      const lastTimeFetched = 1000;
      const pollingSecondsMinimum = 30;
      jest
        .spyOn(Date, 'now')
        .mockReturnValue(lastTimeFetched + pollingSecondsMinimum * 1000 - 1);

      await processUnifiedOrder(
        orderWithPolling(pollingSecondsMinimum, lastTimeFetched),
        { forced: true },
      );

      expect(mockGetOrder).toHaveBeenCalled();
    });
  });

  describe('UNKNOWN status handling', () => {
    it('increments errorCount and returns same order on UNKNOWN status', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Unknown,
      });

      const result = await processUnifiedOrder({ ...mockOrder, errorCount: 2 });

      expect(result.errorCount).toBe(3);
      expect(result.lastTimeFetched).toBe(now);
    });

    it('caps errorCount at MAX_ERROR_COUNT on repeated UNKNOWN status', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Unknown,
      });

      const result = await processUnifiedOrder({
        ...mockOrder,
        errorCount: MAX_ERROR_COUNT,
      });

      expect(result.errorCount).toBe(MAX_ERROR_COUNT);
    });

    it('processes UNKNOWN status normally when forced (no early-return)', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Unknown,
      });

      const result = await processUnifiedOrder(
        { ...mockOrder, errorCount: 0 },
        { forced: true },
      );

      // forced skips the UNKNOWN early-return, so the order is transformed and errorCount resets
      expect(result.errorCount).toBe(0);
      expect(result.state).toBe(FIAT_ORDER_STATES.PENDING);
    });
  });

  describe('fetch error backoff', () => {
    it('increments errorCount and sets lastTimeFetched when the order fetch fails', async () => {
      mockGetOrder.mockRejectedValue(new Error('provider removed'));

      const result = await processUnifiedOrder({
        ...mockOrder,
        errorCount: 0,
        lastTimeFetched: 0,
      });

      expect(result.errorCount).toBe(1);
      expect(result.fetchErrorCount).toBe(1);
      expect(result.lastTimeFetched).toBe(now);
    });

    it('stops errorCount at MAX_ERROR_COUNT after repeated fetch errors', async () => {
      mockGetOrder.mockRejectedValue(new Error('provider removed'));
      let order: FiatOrder = {
        ...mockOrder,
        errorCount: 0,
        lastTimeFetched: 0,
      };

      for (let attempt = 0; attempt < MAX_ERROR_COUNT + 1; attempt++) {
        const nextNow =
          (order.lastTimeFetched ?? 0) +
          Math.pow(POLLING_FREQUENCY_IN_SECONDS, (order.errorCount ?? 0) + 1) *
            1000 +
          1;
        jest.spyOn(Date, 'now').mockReturnValue(nextNow);

        order = await processUnifiedOrder(order);
      }

      expect(order.errorCount).toBe(MAX_ERROR_COUNT);
      expect(order.fetchErrorCount).toBe(MAX_ERROR_COUNT);
    });
  });

  describe('stop at MAX_ERROR_COUNT', () => {
    it('does not fetch once fetchErrorCount reaches MAX_ERROR_COUNT', async () => {
      const order = { ...mockOrder, fetchErrorCount: MAX_ERROR_COUNT };

      const result = await processUnifiedOrder(order);

      expect(mockGetOrder).not.toHaveBeenCalled();
      expect(result).toBe(order);
    });

    it('fetches at MAX_ERROR_COUNT when forced', async () => {
      await processUnifiedOrder(
        { ...mockOrder, fetchErrorCount: MAX_ERROR_COUNT },
        { forced: true },
      );

      expect(mockGetOrder).toHaveBeenCalledWith('transak', 'abc-123', '0xabc');
    });

    it('keeps polling a plain UNKNOWN order at errorCount MAX_ERROR_COUNT', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Unknown,
      });

      const result = await processUnifiedOrder({
        ...mockOrder,
        errorCount: MAX_ERROR_COUNT,
        fetchErrorCount: 0,
      });

      expect(mockGetOrder).toHaveBeenCalledWith('transak', 'abc-123', '0xabc');
      expect(result.errorCount).toBe(MAX_ERROR_COUNT);
    });

    it('resets fetchErrorCount on a successful reply', async () => {
      const result = await processUnifiedOrder({
        ...mockOrder,
        fetchErrorCount: MAX_ERROR_COUNT - 1,
      });

      expect(result.fetchErrorCount).toBe(0);
    });
  });

  describe('provider removed', () => {
    const description = 'This provider is no longer available in MetaMask.';

    it('marks an UNKNOWN order final when statusReason is PROVIDER_REMOVED and keeps its stored data', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Unknown,
        statusReason: 'PROVIDER_REMOVED',
        statusDescription: description,
        fiatAmount: 1,
        cryptoCurrency: { symbol: 'XYZ', decimals: 6, chainId: 'eip155:10' },
      });

      const result = await processUnifiedOrder(mockOrder);

      expect(result).toEqual({
        ...mockOrder,
        lastTimeFetched: now,
        fetchErrorCount: 0,
        providerRemoved: true,
        statusDescription: description,
        forceUpdate: false,
      });
    });

    it('marks the order final on a forced fetch that returns PROVIDER_REMOVED', async () => {
      mockGetOrder.mockResolvedValue({
        id: 'blockchaindotcom/orders/o-2',
        status: RampsOrderStatus.Unknown,
        statusReason: 'PROVIDER_REMOVED',
        statusDescription: description,
      });

      const result = await processUnifiedOrder(mockOrder, { forced: true });

      expect(result).toMatchObject({
        providerRemoved: true,
        state: mockOrder.state,
        amount: mockOrder.amount,
        cryptocurrency: mockOrder.cryptocurrency,
        data: mockOrder.data,
      });
    });

    it('clears forceUpdate when the order is flagged providerRemoved', async () => {
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Unknown,
        statusReason: 'PROVIDER_REMOVED',
        statusDescription: description,
      });

      const result = await processUnifiedOrder({
        ...mockOrder,
        forceUpdate: true,
      });

      expect(result.providerRemoved).toBe(true);
      expect(result.forceUpdate).toBe(false);
    });

    it('does not mark a PENDING order that also carries PROVIDER_REMOVED as final', async () => {
      jest.spyOn(Date, 'now').mockReturnValue(2_000_000);
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Pending,
        statusReason: 'PROVIDER_REMOVED',
        statusDescription: description,
      });

      const result = await processUnifiedOrder(mockOrder);

      expect(mockGetOrder).toHaveBeenCalledTimes(1);
      expect(result.providerRemoved).toBeUndefined();
      expect(result.statusDescription).toBeUndefined();
      expect(result.state).toBe(FIAT_ORDER_STATES.PENDING);
    });

    it('fetches a PENDING order that carries PROVIDER_REMOVED again on the next poll', async () => {
      const fetchedAt = 2_000_000;
      jest.spyOn(Date, 'now').mockReturnValue(fetchedAt + POLLING_FREQUENCY);
      mockGetOrder.mockResolvedValue({
        ...mockRampsOrder,
        status: RampsOrderStatus.Pending,
        statusReason: 'PROVIDER_REMOVED',
        statusDescription: description,
      });

      const result = await processUnifiedOrder({
        ...mockOrder,
        errorCount: 0,
        lastTimeFetched: fetchedAt,
      });

      expect(mockGetOrder).toHaveBeenCalledTimes(1);
      expect(result.providerRemoved).toBeUndefined();
      expect(result.state).toBe(FIAT_ORDER_STATES.PENDING);
    });

    it('does not fetch a provider-removed order, even when forced', async () => {
      const finalOrder = {
        ...mockOrder,
        providerRemoved: true,
        statusDescription: description,
      };

      const result = await processUnifiedOrder(finalOrder, { forced: true });

      expect(mockGetOrder).not.toHaveBeenCalled();
      expect(result).toBe(finalOrder);
    });
  });
});
