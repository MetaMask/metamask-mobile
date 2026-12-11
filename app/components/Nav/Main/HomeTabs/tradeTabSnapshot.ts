import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { captureScreen } from 'react-native-view-shot';

// TMCU-1969 prototype: UIKit swaps the tab's page out the instant Trade is
// selected, so the page the menu floats over is captured ahead of time, while
// the user is idle, and is ready before the tap.
const IDLE_AFTER_TOUCH_MS = 900;
const REFRESH_INTERVAL_MS = 2500;

let snapshotUri: string | undefined;
let isTradeTabFocused = false;
let lastTouchAt = 0;
let pendingCapture: ReturnType<typeof setTimeout> | undefined;
let isCapturing = false;
let isTouching = false;
const listeners = new Set<() => void>();

const capture = async () => {
  if (
    isCapturing ||
    isTouching ||
    isTradeTabFocused ||
    AppState.currentState !== 'active'
  ) {
    return;
  }
  isCapturing = true;
  try {
    const uri = await captureScreen({
      format: 'jpg',
      quality: 0.85,
      result: 'tmpfile',
    });
    if (!isTradeTabFocused) {
      snapshotUri = uri;
      listeners.forEach((listener) => listener());
    }
  } catch {
    // A missed refresh keeps the previous snapshot.
  } finally {
    isCapturing = false;
  }
};

export const scheduleTradeTabSnapshot = (delay = IDLE_AFTER_TOUCH_MS) => {
  lastTouchAt = Date.now();
  if (pendingCapture) {
    clearTimeout(pendingCapture);
  }
  pendingCapture = setTimeout(() => {
    pendingCapture = undefined;
    void capture();
  }, delay);
};

export const onTradeTabSnapshotTouchStart = () => {
  isTouching = true;
  lastTouchAt = Date.now();
};

export const onTradeTabSnapshotTouchEnd = () => {
  isTouching = false;
  scheduleTradeTabSnapshot();
};

export const setTradeTabFocused = (focused: boolean) => {
  isTradeTabFocused = focused;
  if (!focused) {
    scheduleTradeTabSnapshot();
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useTradeTabSnapshot = () =>
  useSyncExternalStore(subscribe, () => snapshotUri);

/** Keeps the snapshot fresh while no finger is down on the page. */
export const useTradeTabSnapshotRefresh = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    scheduleTradeTabSnapshot();
    const interval = setInterval(() => {
      if (Date.now() - lastTouchAt >= IDLE_AFTER_TOUCH_MS) {
        void capture();
      }
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [enabled]);
};

// TMCU-1969 prototype: the Trade menu's open state. Kept outside navigation
// params because native tabs replay a route's captured params after a tap.
export interface TradeMenuState {
  openedAt?: number;
  returnTo?: string;
  dismissRequestedAt?: number;
  isClosed?: boolean;
}

let tradeMenu: TradeMenuState = {};
const menuListeners = new Set<() => void>();

const setTradeMenu = (next: TradeMenuState) => {
  tradeMenu = { ...tradeMenu, ...next };
  menuListeners.forEach((listener) => listener());
};

export const openTradeMenu = () =>
  setTradeMenu({ openedAt: Date.now(), isClosed: false });

export const setTradeMenuReturnTo = (returnTo?: string) =>
  setTradeMenu({ returnTo });

export const markTradeMenuClosed = () => setTradeMenu({ isClosed: true });

/** A second tap on Trade reopens a closed menu or closes an open one. */
export const toggleTradeMenu = () =>
  tradeMenu.isClosed
    ? openTradeMenu()
    : setTradeMenu({ dismissRequestedAt: Date.now() });

export const useTradeMenu = () =>
  useSyncExternalStore(
    (listener) => {
      menuListeners.add(listener);
      return () => {
        menuListeners.delete(listener);
      };
    },
    () => tradeMenu,
  );
