import { useSyncExternalStore } from 'react';

export const fetch = jest.fn();
export const addEventListener = jest.fn(() => jest.fn());

export const NetInfoStateType = {
  none: 'none',
  wifi: 'wifi',
  cellular: 'cellular',
  unknown: 'unknown',
};

interface MockNetInfoState {
  type?: string;
  isInternetReachable?: boolean | null;
  details?: Record<string, unknown> | null;
}

const OFFLINE_NET_INFO: MockNetInfoState = { isInternetReachable: false };
let mockNetInfo = OFFLINE_NET_INFO;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const notifyListeners = (): void => {
  listeners.forEach((listener) => listener());
};

/**
 * Plain function (not `jest.fn`) so `jest.resetAllMocks()` elsewhere cannot
 * strip the default and crash `useNetworkTier`. Subscribes via
 * `useSyncExternalStore` so `__setMockNetInfo` notifies mounted components
 * just like the real `useNetInfo` hook. `__resetMockNetInfo` resets to
 * offline silently without notifying, so it is safe in `afterEach` before
 * cleanup.
 */
export const useNetInfo = (): MockNetInfoState =>
  useSyncExternalStore(subscribe, () => mockNetInfo);

/** Test helper: the state `useNetInfo` returns until `__resetMockNetInfo`. */
export const __setMockNetInfo = (state: MockNetInfoState): void => {
  mockNetInfo = state;
  notifyListeners();
};

/** Test helper: back to the offline default (teardown-safe; does not notify). */
export const __resetMockNetInfo = (): void => {
  mockNetInfo = OFFLINE_NET_INFO;
};

export default {
  fetch,
  addEventListener,
  useNetInfo,
  __setMockNetInfo,
  __resetMockNetInfo,
};
