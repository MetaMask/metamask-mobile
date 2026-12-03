import { act, renderHook } from '@testing-library/react-native';
import { useCollectiblesBuybackTimeLeft } from './useCollectiblesBuybackTimeLeft';

const HOUR = 60 * 60_000;
const MINUTE = 60_000;

describe('useCollectiblesBuybackTimeLeft', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: Date.parse('2026-12-01T10:00:00.000Z') });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('reports nothing when the end of the window is unknown', () => {
    const { result } = renderHook(() =>
      useCollectiblesBuybackTimeLeft(undefined),
    );

    expect(result.current).toEqual({ timeLeft: null, isExpired: false });
  });

  it('switches to minutes and then closes while the screen stays open', () => {
    const expiresAt = Date.now() + HOUR + MINUTE;
    const { result } = renderHook(() =>
      useCollectiblesBuybackTimeLeft(expiresAt),
    );

    expect(result.current.timeLeft).toEqual({ unit: 'hours', value: 2 });

    act(() => {
      jest.advanceTimersByTime(2 * MINUTE);
    });
    expect(result.current.timeLeft).toEqual({ unit: 'minutes', value: 59 });

    act(() => {
      jest.advanceTimersByTime(HOUR);
    });
    expect(result.current).toEqual({ timeLeft: null, isExpired: true });
  });
});
