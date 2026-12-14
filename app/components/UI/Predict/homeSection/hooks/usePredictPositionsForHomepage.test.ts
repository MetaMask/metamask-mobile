import { renderHook } from '@testing-library/react-native';
import { usePredictPositionsForHomepage } from './usePredictPositionsForHomepage';
import { PredictPositionStatus, type PredictPosition } from '../../types';

const mockRefetch = jest.fn().mockResolvedValue(undefined);
const mockUsePredictPositions = jest.fn();
let mockUsePredictPositionsReturn: {
  data: PredictPosition[] | undefined;
  isLoading: boolean;
  error: Error | null;
  refetch: jest.Mock;
} = {
  data: undefined,
  isLoading: false,
  error: null,
  refetch: mockRefetch,
};

jest.mock('../../hooks/usePredictPositions', () => ({
  usePredictPositions: (
    ...args: Parameters<typeof mockUsePredictPositions>
  ) => {
    mockUsePredictPositions(...args);
    return mockUsePredictPositionsReturn;
  },
}));

const createMockPosition = (id: string, currentValue = 12): PredictPosition =>
  ({
    outcomeId: `outcome-${id}`,
    outcomeIndex: 0,
    marketId: `market-${id}`,
    title: `Position ${id}`,
    outcome: 'Yes',
    icon: `https://example.com/icon-${id}.png`,
    initialValue: 10,
    currentValue,
    size: 15,
    percentPnl: 20,
    status: PredictPositionStatus.OPEN,
  }) as unknown as PredictPosition;

describe('usePredictPositionsForHomepage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePredictPositions.mockClear();
    mockUsePredictPositionsReturn = {
      data: [
        createMockPosition('1'),
        createMockPosition('2'),
        createMockPosition('3'),
      ],
      isLoading: false,
      error: null,
      refetch: mockRefetch,
    };
  });

  it('returns positions from usePredictPositions', () => {
    const { result } = renderHook(() => usePredictPositionsForHomepage());

    expect(result.current.positions).toHaveLength(3);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('returns empty positions when data is undefined', () => {
    mockUsePredictPositionsReturn.data = undefined;

    const { result } = renderHook(() => usePredictPositionsForHomepage());

    expect(result.current.positions).toHaveLength(0);
  });

  it('slices positions to maxPositions', () => {
    mockUsePredictPositionsReturn.data = [
      createMockPosition('1'),
      createMockPosition('2'),
      createMockPosition('3'),
      createMockPosition('4'),
      createMockPosition('5'),
    ];

    const { result } = renderHook(() =>
      usePredictPositionsForHomepage({ maxPositions: 2 }),
    );

    expect(result.current.positions).toHaveLength(2);
    expect(result.current.positions[0].outcomeId).toBe('outcome-1');
    expect(result.current.positions[1].outcomeId).toBe('outcome-2');
  });

  it('returns the unsliced list as allPositions when maxPositions is set', () => {
    const { result } = renderHook(() =>
      usePredictPositionsForHomepage({ maxPositions: 2 }),
    );

    expect(result.current.positions).toHaveLength(2);
    expect(result.current.allPositions).toHaveLength(3);
  });

  it('returns empty allPositions when data is undefined', () => {
    mockUsePredictPositionsReturn = {
      ...mockUsePredictPositionsReturn,
      data: undefined,
    };

    const { result } = renderHook(() => usePredictPositionsForHomepage());

    expect(result.current.allPositions).toEqual([]);
  });

  it('returns all positions when maxPositions is omitted', () => {
    const { result } = renderHook(() => usePredictPositionsForHomepage());

    expect(result.current.positions).toHaveLength(3);
  });

  it('maps Error to error string', () => {
    mockUsePredictPositionsReturn.error = new Error('API error');

    const { result } = renderHook(() => usePredictPositionsForHomepage());

    expect(result.current.error).toBe('API error');
  });

  it('maps non-Error to error string', () => {
    mockUsePredictPositionsReturn.error = 'string error' as unknown as Error;

    const { result } = renderHook(() => usePredictPositionsForHomepage());

    expect(result.current.error).toBe('string error');
  });

  it('returns null error when no error', () => {
    const { result } = renderHook(() => usePredictPositionsForHomepage());

    expect(result.current.error).toBeNull();
  });

  it('forwards isLoading from usePredictPositions', () => {
    mockUsePredictPositionsReturn.isLoading = true;

    const { result } = renderHook(() => usePredictPositionsForHomepage());

    expect(result.current.isLoading).toBe(true);
  });

  it('exposes refetch from usePredictPositions', async () => {
    const { result } = renderHook(() => usePredictPositionsForHomepage());

    await result.current.refetch();

    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('excludes non-open positions from positions and allPositions', () => {
    mockUsePredictPositionsReturn = {
      ...mockUsePredictPositionsReturn,
      data: [
        createMockPosition('1'),
        {
          ...createMockPosition('2'),
          status: PredictPositionStatus.REDEEMABLE,
        },
      ],
    };

    const { result } = renderHook(() => usePredictPositionsForHomepage());

    expect(result.current.positions.map((p) => p.outcomeId)).toEqual([
      'outcome-1',
    ]);
    expect(result.current.allPositions.map((p) => p.outcomeId)).toEqual([
      'outcome-1',
    ]);
  });

  it('requests active positions with live price updates', () => {
    renderHook(() => usePredictPositionsForHomepage());

    expect(mockUsePredictPositions).toHaveBeenCalledWith({
      claimable: false,
      enabled: true,
      livePriceUpdates: true,
    });
  });

  it('forwards enabled false to usePredictPositions', () => {
    renderHook(() => usePredictPositionsForHomepage({ enabled: false }));

    expect(mockUsePredictPositions).toHaveBeenCalledWith({
      claimable: false,
      enabled: false,
      livePriceUpdates: true,
    });
  });
});
