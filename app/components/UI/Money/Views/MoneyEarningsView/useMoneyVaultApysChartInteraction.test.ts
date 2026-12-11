import { act, renderHook } from '@testing-library/react-native';
import useMoneyVaultApysChartInteraction from './useMoneyVaultApysChartInteraction';
import {
  createChartGestureEvent,
  createMoneyVaultApyChartPoints,
} from './EarningsChart.testUtils';
import type { MoneyVaultApysChartPoint } from './MoneyVaultApysChart.types';

const points = createMoneyVaultApyChartPoints();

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
      result.current.panHandlers.onResponderGrant?.(createChartGestureEvent(0));
      result.current.panHandlers.onResponderMove?.(createChartGestureEvent(90));
    });

    expect(result.current.activeIndex).toBe(2);
    expect(onActiveIndexChange).toHaveBeenCalledTimes(2);
    expect(setScrollEnabled).toHaveBeenLastCalledWith(false);

    act(() => {
      result.current.panHandlers.onResponderRelease?.(
        createChartGestureEvent(90),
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
        createChartGestureEvent(50),
      );
      result.current.panHandlers.onResponderMove?.(createChartGestureEvent(50));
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
        createChartGestureEvent(50),
      );
      result.current.panHandlers.onResponderTerminate?.(
        createChartGestureEvent(50),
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
        createChartGestureEvent(50),
      );
    });

    rerender({
      chartPoints: [...points].reverse(),
    });

    expect(result.current.activeIndex).toBeNull();
    expect(setScrollEnabled).toHaveBeenLastCalledWith(true);
  });
});
