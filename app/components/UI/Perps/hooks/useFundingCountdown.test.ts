import { act, renderHook } from '@testing-library/react-native';
import { calculateFundingCountdown } from '@metamask/perps-controller';
import { useFundingCountdown } from './useFundingCountdown';

jest.mock('@metamask/perps-controller', () => ({
  ...jest.requireActual('@metamask/perps-controller'),
  calculateFundingCountdown: jest.fn(),
}));

const mockCalculate = jest.mocked(calculateFundingCountdown);

describe('useFundingCountdown', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockCalculate.mockReset();
    mockCalculate.mockReturnValue('01:00:00');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns the current countdown', () => {
    const { result } = renderHook(() =>
      useFundingCountdown({ nextFundingTime: 1000, fundingIntervalHours: 8 }),
    );

    expect(result.current).toBe('01:00:00');
    expect(mockCalculate).toHaveBeenCalledWith({
      nextFundingTime: 1000,
      fundingIntervalHours: 8,
    });
  });

  it('updates every second', () => {
    const { result } = renderHook(() => useFundingCountdown({}));
    mockCalculate.mockReturnValue('00:59:59');

    act(() => {
      jest.advanceTimersByTime(1000);
    });

    expect(result.current).toBe('00:59:59');
  });

  it('recalculates when the funding inputs change', () => {
    const { result, rerender } = renderHook(
      (props: { nextFundingTime: number }) => useFundingCountdown(props),
      { initialProps: { nextFundingTime: 1000 } },
    );
    mockCalculate.mockReturnValue('02:00:00');

    rerender({ nextFundingTime: 2000 });

    expect(result.current).toBe('02:00:00');
  });

  it('stops the timer on unmount', () => {
    const { unmount } = renderHook(() => useFundingCountdown({}));
    unmount();
    mockCalculate.mockClear();

    act(() => {
      jest.advanceTimersByTime(3000);
    });

    expect(mockCalculate).not.toHaveBeenCalled();
  });
});
