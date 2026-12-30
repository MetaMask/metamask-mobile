import type { ReactElement } from 'react';
import { Dimensions } from 'react-native';

/**
 * Module-level store behind the persistent Perps chart.
 *
 * One chart lives in `PerpsChartPortalContainer`. A market screen
 * registers the chart it wants rendered and claims the chart by naming its
 * own `PortalHost`; the native WebView is then moved into that screen without
 * being remounted.
 */
export interface PerpsChartPortalState {
  /** Chart registered by the focused market screen. */
  chart: ReactElement | null;
  /** Name of the `PortalHost` showing the chart, or null while it is parked. */
  hostName: string | null;
  /** Size of the slot, so the parked chart is laid out like the visible one. */
  width: number;
  height: number;
  /** Height of what the chart renders under itself (the indicator bar). */
  extraHeight: number;
  /**
   * What the chart last resolved, so a screen that takes it over can report
   * it. `chartKey` is the identity of the chart that resolved it.
   */
  resolved: {
    chartKey: string;
    seriesKey: string;
    state: 'content' | 'empty';
  } | null;
  /** Set once the chart crashed; from then on every market gets its own chart. */
  hasCrashed: boolean;
  /** Bumped when a screen asks for a fresh chart (fullscreen close, refresh). */
  resetEpoch: number;
}

const getInitialState = (): PerpsChartPortalState => ({
  chart: null,
  hostName: null,
  width: Dimensions.get('window').width,
  height: 0,
  extraHeight: 0,
  resolved: null,
  hasCrashed: false,
  resetEpoch: 0,
});

let state = getInitialState();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

export const perpsChartPortalStore = {
  get: (): PerpsChartPortalState => state,
  set: (partial: Partial<PerpsChartPortalState>): void => {
    state = { ...state, ...partial };
    notify();
  },
  /** Drops the chart and everything tied to it, e.g. when leaving Perps. */
  reset: (): void => {
    state = getInitialState();
    notify();
  },
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
