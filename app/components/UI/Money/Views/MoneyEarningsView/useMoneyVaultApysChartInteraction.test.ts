import { act, renderHook } from '@testing-library/react-native';
import type {
  GestureResponderEvent,
  PanResponderGestureState,
} from 'react-native';
import type { MoneyVaultApysChartPoint } from './MoneyVaultApysChart.types';
import useMoneyVaultApysChartInteraction from './useMoneyVaultApysChartInteraction';

const points: MoneyVaultApysChartPoint[] = [
  { timestamp: '2026-11-01T00:00:00.000Z', apyPercent: 5 },
  { timestamp: '2026-11-02T00:00:00.000Z', apyPercent: 6 },
  { timestamp: '2026-11-03T00:00:00.000Z', apyPercent: 7 },
];

const createGestureEvent = (locationX: number): GestureResponderEvent =>
  ({
    nativeEvent: { locationX },
    touchHistory: {
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: 1,
      numberActiveTouches: 1,
      touchBank: [
        {
          touchActive: true,
          startPageX: locationX,
          startPageY: 0,
          startTimeStamp: 1,
          currentPageX: locationX,
          currentPageY: 0,
          currentTimeStamp: 1,
          previousPageX: locationX,
          previousPageY: 0,
          previousTimeStamp: 1,
        },
      ],
    },
  }) as unknown as GestureResponderEvent;

const gestureState = {} as PanResponderGestureState;

describe('useMoneyVaultApysChartInteraction', () => {
  it('selects nearest points during scrub and clears on release', () => {
    const onActiveIndexChange = jest.fn();
    const setScrollEnabled = jest.fn();
    const { result } = renderHook(() =>
      useMoneyVaultApysChartInteraction({
        points,
        plotWidth: 100,
        onActiveIndexChange,
        setScrollEnabled,
      }),
    );
    setScrollEnabled.mockClear();

    act(() => {
      result.current.panHandlers.onResponderGrant?.(
        createGestureEvent(0),
        gestureState,
      );
      result.current.panHandlers.onResponderMove?.(
        createGestureEvent(90),
        gestureState,
      );
    });

    expect(result.current.activeIndex).toBe(2);
    expect(onActiveIndexChange).toHaveBeenCalledTimes(2);
    expect(setScrollEnabled).toHaveBeenLastCalledWith(false);

    act(() => {
      result.current.panHandlers.onResponderRelease?.(
        createGestureEvent(90),
        gestureState,
      );
    });

    expect(result.current.activeIndex).toBeNull();
    expect(setScrollEnabled).toHaveBeenLastCalledWith(true);
  });

  it('does not emit duplicate index updates', () => {
    const onActiveIndexChange = jest.fn();
    const { result } = renderHook(() =>
      useMoneyVaultApysChartInteraction({
        points,
        plotWidth: 100,
        onActiveIndexChange,
      }),
    );

    act(() => {
      result.current.panHandlers.onResponderGrant?.(
        createGestureEvent(50),
        gestureState,
      );
      result.current.panHandlers.onResponderMove?.(
        createGestureEvent(50),
        gestureState,
      );
    });

    expect(onActiveIndexChange).toHaveBeenCalledTimes(1);
    expect(onActiveIndexChange).toHaveBeenLastCalledWith(1);
  });

  it('restores parent scrolling when a gesture terminates', () => {
    const setScrollEnabled = jest.fn();
    const { result } = renderHook(() =>
      useMoneyVaultApysChartInteraction({
        points,
        plotWidth: 100,
        setScrollEnabled,
      }),
    );
    setScrollEnabled.mockClear();

    act(() => {
      result.current.panHandlers.onResponderGrant?.(
        createGestureEvent(50),
        gestureState,
      );
      result.current.panHandlers.onResponderTerminate?.(
        createGestureEvent(50),
        gestureState,
      );
    });

    expect(setScrollEnabled).toHaveBeenNthCalledWith(1, false);
    expect(setScrollEnabled).toHaveBeenNthCalledWith(2, true);
  });

  it('resets selection when chart data changes', () => {
    const setScrollEnabled = jest.fn();
    const { result, rerender } = renderHook(
      ({ chartPoints }: { chartPoints: MoneyVaultApysChartPoint[] }) =>
        useMoneyVaultApysChartInteraction({
          points: chartPoints,
          plotWidth: 100,
          setScrollEnabled,
        }),
      { initialProps: { chartPoints: points } },
    );
    setScrollEnabled.mockClear();

    act(() => {
      result.current.panHandlers.onResponderGrant?.(
        createGestureEvent(50),
        gestureState,
      );
    });

    rerender({
      chartPoints: [...points].reverse(),
    });

    expect(result.current.activeIndex).toBeNull();
    expect(setScrollEnabled).toHaveBeenLastCalledWith(true);
  });

  it('moves accessibility selection within chart bounds', () => {
    const { result } = renderHook(() =>
      useMoneyVaultApysChartInteraction({
        points,
        plotWidth: 100,
      }),
    );

    act(() => {
      result.current.selectPrevious();
    });
    expect(result.current.activeIndex).toBe(1);

    act(() => {
      result.current.selectNext();
      result.current.selectNext();
    });
    expect(result.current.activeIndex).toBe(2);

    act(() => {
      result.current.resetSelection();
    });
    expect(result.current.activeIndex).toBeNull();
  });
});
