import { QueryClient } from '@tanstack/react-query';
import type { PredictPosition } from '../types';
import { predictBalanceKeys } from './balance';
import { predictPositionsOptions } from './positions';

const MOCK_ADDRESS = '0x1234567890123456789012345678901234567890';

const mockGetPositions = jest.fn<
  Promise<PredictPosition[]>,
  [{ address: string }]
>();
const mockIsPositionsSettling = jest.fn<boolean, [string]>();
const mockInvalidateBalanceCache = jest.fn<void, [string]>();
jest.mock('../../../../core/Engine', () => ({
  context: {
    PredictController: {
      getPositions: async (params: { address: string }) =>
        mockGetPositions(params),
      isPositionsSettling: (address: string) =>
        mockIsPositionsSettling(address),
      invalidateBalanceCache: (address: string) =>
        mockInvalidateBalanceCache(address),
    },
  },
}));

describe('predictPositionsOptions', () => {
  it('stops retrying a positions request after a timeout', () => {
    const options = predictPositionsOptions({
      address: MOCK_ADDRESS,
    });
    const retry = options.retry as (
      failureCount: number,
      error: Error,
    ) => boolean;

    expect(retry(0, new Error('Predict positions request timed out'))).toBe(
      false,
    );
    expect(retry(0, new Error('Network unavailable'))).toBe(true);
    expect(retry(2, new Error('Network unavailable'))).toBe(false);
  });

  describe('queryFn', () => {
    const fetchPositions = async (address: string) => {
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: Infinity } },
      });
      const invalidateQueries = jest.spyOn(client, 'invalidateQueries');
      const positions = await client.query(
        predictPositionsOptions({ address }),
      );
      return { positions, invalidateQueries };
    };

    beforeEach(() => {
      jest.clearAllMocks();
      mockGetPositions.mockResolvedValue([]);
      mockIsPositionsSettling.mockReturnValue(false);
    });

    it('clears the cached balance and refreshes it once when the read ends settling', async () => {
      let settling = true;
      mockIsPositionsSettling.mockImplementation(() => settling);
      mockGetPositions.mockImplementation(async () => {
        settling = false;
        return [];
      });

      const { invalidateQueries } = await fetchPositions(MOCK_ADDRESS);

      expect(mockGetPositions).toHaveBeenCalledWith({ address: MOCK_ADDRESS });
      expect(mockInvalidateBalanceCache).toHaveBeenCalledTimes(1);
      expect(mockInvalidateBalanceCache).toHaveBeenCalledWith(MOCK_ADDRESS);
      expect(invalidateQueries).toHaveBeenCalledTimes(1);
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: predictBalanceKeys.all(),
      });
      expect(
        mockInvalidateBalanceCache.mock.invocationCallOrder[0],
      ).toBeLessThan(invalidateQueries.mock.invocationCallOrder[0]);
    });

    it('does not refresh the balance while the order is still settling', async () => {
      mockIsPositionsSettling.mockReturnValue(true);

      const { invalidateQueries } = await fetchPositions(MOCK_ADDRESS);

      expect(mockIsPositionsSettling).toHaveBeenCalledTimes(2);
      expect(mockInvalidateBalanceCache).not.toHaveBeenCalled();
      expect(invalidateQueries).not.toHaveBeenCalled();
    });

    it('does not refresh the balance when no order was settling', async () => {
      const { invalidateQueries } = await fetchPositions(MOCK_ADDRESS);

      expect(mockIsPositionsSettling).toHaveBeenCalledWith(MOCK_ADDRESS);
      expect(mockInvalidateBalanceCache).not.toHaveBeenCalled();
      expect(invalidateQueries).not.toHaveBeenCalled();
    });

    it('skips the settling check when the address is empty', async () => {
      const { invalidateQueries } = await fetchPositions('');

      expect(mockGetPositions).toHaveBeenCalledWith({ address: '' });
      expect(mockIsPositionsSettling).not.toHaveBeenCalled();
      expect(mockInvalidateBalanceCache).not.toHaveBeenCalled();
      expect(invalidateQueries).not.toHaveBeenCalled();
    });

    it('returns the positions read from the controller', async () => {
      const position = { id: 'position-1' } as PredictPosition;
      mockGetPositions.mockResolvedValue([position]);

      const { positions } = await fetchPositions(MOCK_ADDRESS);

      expect(positions).toEqual([position]);
    });
  });
});
