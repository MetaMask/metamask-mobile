import { QueryClient } from '@tanstack/react-query';
import { predictQueries } from '../queries';
import { PredictPositionStatus, Side, type PredictPosition } from '../types';
import {
  POSITIONS_SETTLING_TIMEOUT_MS,
  hasOrderFillAmounts,
  isPositionsSettling,
  startPositionsSettling,
  stopPositionsSettling,
} from './positionsSettling';

const ADDRESS = '0x1234567890123456789012345678901234567890';
const TOKEN_ID = 'token-1';
const POSITIONS_KEY = predictQueries.positions.keys.byAddress(ADDRESS);

const createPosition = (
  overrides: Partial<PredictPosition> = {},
): PredictPosition => ({
  id: 'position-1',
  providerId: 'polymarket',
  marketId: 'market-1',
  outcomeId: 'outcome-1',
  outcome: 'Yes',
  outcomeTokenId: TOKEN_ID,
  currentValue: 10,
  title: 'Market',
  icon: 'icon',
  amount: 10,
  price: 0.5,
  status: PredictPositionStatus.OPEN,
  size: 10,
  outcomeIndex: 0,
  percentPnl: 0,
  cashPnl: 0,
  claimable: false,
  initialValue: 10,
  avgPrice: 0.5,
  endDate: '2026-12-31T00:00:00.000Z',
  ...overrides,
});

describe('positionsSettling', () => {
  let queryClient: QueryClient;
  let invalidateQueriesSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    queryClient = new QueryClient();
    invalidateQueriesSpy = jest
      .spyOn(queryClient, 'invalidateQueries')
      .mockResolvedValue();
  });

  afterEach(() => {
    stopPositionsSettling(ADDRESS);
    queryClient.clear();
    jest.useRealTimers();
  });

  const expectPositionsAndBalanceInvalidated = (): void => {
    expect(invalidateQueriesSpy).toHaveBeenCalledWith({
      queryKey: predictQueries.positions.keys.all(),
    });
    expect(invalidateQueriesSpy).toHaveBeenCalledWith({
      queryKey: predictQueries.balance.keys.all(),
    });
  };

  describe('hasOrderFillAmounts', () => {
    it.each([
      [{ spentAmount: '', receivedAmount: '' }],
      [{ spentAmount: '0', receivedAmount: '0' }],
      [{ spentAmount: '1.5', receivedAmount: '' }],
      [{}],
      [undefined],
    ])('returns false for %p', (response) => {
      expect(hasOrderFillAmounts(response)).toBe(false);
    });

    it('returns true when both amounts are positive', () => {
      expect(
        hasOrderFillAmounts({ spentAmount: '1.5', receivedAmount: '3' }),
      ).toBe(true);
    });
  });

  describe('buy', () => {
    it('settles once the API returns the new position', () => {
      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.BUY,
        outcomeTokenId: TOKEN_ID,
        positionsBeforeOrder: [],
      });

      expect(isPositionsSettling(ADDRESS, [])).toBe(true);

      queryClient.setQueryData(POSITIONS_KEY, [createPosition()]);

      expect(isPositionsSettling(ADDRESS, [])).toBe(false);
      expectPositionsAndBalanceInvalidated();
    });

    it('keeps settling while the only match is optimistic', () => {
      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.BUY,
        outcomeTokenId: TOKEN_ID,
        positionsBeforeOrder: [],
      });

      queryClient.setQueryData(POSITIONS_KEY, [
        createPosition({ optimistic: true }),
      ]);

      expect(isPositionsSettling(ADDRESS, [])).toBe(true);
      expect(invalidateQueriesSpy).not.toHaveBeenCalled();
    });

    it('settles an existing position only once its size grows', () => {
      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.BUY,
        outcomeTokenId: TOKEN_ID,
        positionsBeforeOrder: [createPosition({ size: 10 })],
      });

      queryClient.setQueryData(POSITIONS_KEY, [createPosition({ size: 10 })]);
      expect(invalidateQueriesSpy).not.toHaveBeenCalled();

      queryClient.setQueryData(POSITIONS_KEY, [createPosition({ size: 15 })]);
      expectPositionsAndBalanceInvalidated();
    });

    it('ignores updates for other addresses', () => {
      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.BUY,
        outcomeTokenId: TOKEN_ID,
        positionsBeforeOrder: [],
      });

      queryClient.setQueryData(
        predictQueries.positions.keys.byAddress('0xother'),
        [createPosition()],
      );

      expect(invalidateQueriesSpy).not.toHaveBeenCalled();
    });
  });

  describe('cash out', () => {
    it('settles once the API drops the sold position', () => {
      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.SELL,
        outcomeTokenId: TOKEN_ID,
        positionsBeforeOrder: [createPosition()],
      });

      queryClient.setQueryData(POSITIONS_KEY, [createPosition()]);
      expect(isPositionsSettling(ADDRESS, [createPosition()])).toBe(true);
      expect(invalidateQueriesSpy).not.toHaveBeenCalled();

      queryClient.setQueryData(POSITIONS_KEY, []);
      expect(isPositionsSettling(ADDRESS, [createPosition()])).toBe(false);
      expectPositionsAndBalanceInvalidated();
    });

    it('does not settle when the sold position was not loaded', () => {
      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.SELL,
        outcomeTokenId: TOKEN_ID,
        positionsBeforeOrder: undefined,
      });

      expect(isPositionsSettling(ADDRESS, [createPosition()])).toBe(false);
    });
  });

  describe('timeout', () => {
    it('stops settling and refreshes positions and balance after the timeout', () => {
      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.BUY,
        outcomeTokenId: TOKEN_ID,
        positionsBeforeOrder: [],
      });

      jest.advanceTimersByTime(POSITIONS_SETTLING_TIMEOUT_MS - 1);
      expect(isPositionsSettling(ADDRESS, [])).toBe(true);

      jest.advanceTimersByTime(1);
      expect(isPositionsSettling(ADDRESS, [])).toBe(false);
      expectPositionsAndBalanceInvalidated();
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe('cleanup', () => {
    it('clears the timer and listener on early stop', () => {
      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.BUY,
        outcomeTokenId: TOKEN_ID,
        positionsBeforeOrder: [],
      });

      queryClient.setQueryData(POSITIONS_KEY, [createPosition()]);
      invalidateQueriesSpy.mockClear();

      jest.advanceTimersByTime(POSITIONS_SETTLING_TIMEOUT_MS);
      queryClient.setQueryData(POSITIONS_KEY, [createPosition({ size: 20 })]);

      expect(invalidateQueriesSpy).not.toHaveBeenCalled();
    });

    it('replaces an earlier settle for the same address', () => {
      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.BUY,
        outcomeTokenId: 'token-old',
        positionsBeforeOrder: [],
      });
      jest.advanceTimersByTime(POSITIONS_SETTLING_TIMEOUT_MS / 2);

      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.BUY,
        outcomeTokenId: TOKEN_ID,
        positionsBeforeOrder: [],
      });

      queryClient.setQueryData(POSITIONS_KEY, [
        createPosition({ outcomeTokenId: 'token-old' }),
      ]);
      jest.advanceTimersByTime(POSITIONS_SETTLING_TIMEOUT_MS / 2);

      expect(invalidateQueriesSpy).not.toHaveBeenCalled();
      expect(isPositionsSettling(ADDRESS, [])).toBe(true);
    });

    it('stops without refreshing when stopped explicitly', () => {
      startPositionsSettling({
        queryClient,
        address: ADDRESS,
        side: Side.BUY,
        outcomeTokenId: TOKEN_ID,
        positionsBeforeOrder: [],
      });

      stopPositionsSettling(ADDRESS);
      expect(jest.getTimerCount()).toBe(0);

      jest.advanceTimersByTime(POSITIONS_SETTLING_TIMEOUT_MS);
      queryClient.setQueryData(POSITIONS_KEY, [createPosition()]);

      expect(isPositionsSettling(ADDRESS, [])).toBe(false);
      expect(invalidateQueriesSpy).not.toHaveBeenCalled();
    });
  });
});
