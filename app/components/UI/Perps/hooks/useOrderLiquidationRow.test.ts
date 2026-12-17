import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useOrderLiquidationRow } from './useOrderLiquidationRow';

const mockEstimateCrossLiquidation = jest.fn();

jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      estimateCrossLiquidation: (...args: unknown[]) =>
        mockEstimateCrossLiquidation(...args),
    },
  },
}));

const baseParams: Parameters<typeof useOrderLiquidationRow>[0] = {
  isCrossOrder: true,
  symbol: 'ETH',
  direction: 'long',
  entryPrice: 2500,
  positionSize: '0.5',
  leverage: 10,
  providerId: 'lighter',
  refreshKey: 'a',
  hasValidAmount: true,
  isolatedPrice: '1900',
};

describe('useOrderLiquidationRow', () => {
  beforeEach(() => {
    mockEstimateCrossLiquidation.mockReset();
    mockEstimateCrossLiquidation.mockResolvedValue({
      status: 'price',
      price: '2183.6',
    });
  });

  it('estimates a cross order against the venue it goes to', async () => {
    const { result } = renderHook(() => useOrderLiquidationRow(baseParams));

    await waitFor(() => expect(result.current.rawPrice).toBe('2183.6'));
    expect(mockEstimateCrossLiquidation).toHaveBeenCalledWith(
      expect.objectContaining({ symbol: 'ETH', providerId: 'lighter' }),
    );
  });

  it('keeps the cross estimate unavailable when the venue is unknown', () => {
    const { result } = renderHook(() =>
      useOrderLiquidationRow({ ...baseParams, providerId: undefined }),
    );

    expect(mockEstimateCrossLiquidation).not.toHaveBeenCalled();
    expect(result.current.contentKey).toBe(
      'cross_liquidation_estimate_unavailable',
    );
    expect(result.current.rawPrice).toBe('');
    expect(result.current.isCrossEstimateLoading).toBe(false);
  });

  it('uses the isolated price for an isolated order without calling the controller', () => {
    const { result } = renderHook(() =>
      useOrderLiquidationRow({ ...baseParams, isCrossOrder: false }),
    );

    expect(mockEstimateCrossLiquidation).not.toHaveBeenCalled();
    expect(result.current.contentKey).toBe('liquidation_price');
    expect(result.current.rawPrice).toBe('1900');
  });

  it('reports a recalculation while a new leverage is pending, keeping the old price', async () => {
    const { result, rerender } = renderHook(
      (params: Parameters<typeof useOrderLiquidationRow>[0]) =>
        useOrderLiquidationRow(params),
      { initialProps: baseParams },
    );
    await waitFor(() => expect(result.current.rawPrice).toBe('2183.6'));
    expect(result.current.isCrossEstimateRecalculating).toBe(false);

    let resolveEstimate: (value: {
      status: 'price';
      price: string;
    }) => void = () => undefined;
    mockEstimateCrossLiquidation.mockReturnValue(
      new Promise((resolve) => {
        resolveEstimate = resolve;
      }),
    );
    rerender({ ...baseParams, leverage: 20 });

    await waitFor(() =>
      expect(result.current.isCrossEstimateRecalculating).toBe(true),
    );
    expect(result.current.isCrossEstimateLoading).toBe(false);
    expect(result.current.rawPrice).toBe('2183.6');

    await act(async () => {
      resolveEstimate({ status: 'price', price: '2380.2' });
    });
    await waitFor(() => expect(result.current.rawPrice).toBe('2380.2'));
    expect(result.current.isCrossEstimateRecalculating).toBe(false);
  });

  it('does not report a recalculation for an isolated order', () => {
    const { result } = renderHook(() =>
      useOrderLiquidationRow({ ...baseParams, isCrossOrder: false }),
    );

    expect(result.current.isCrossEstimateRecalculating).toBe(false);
  });
});
