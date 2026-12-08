import { AppState } from 'react-native';
import {
  addEventListener as addNetInfoEventListener,
  type NetInfoState,
} from '@react-native-community/netinfo';
import type { TriggerHandlers } from './EndpointMapService';

let online = true;

/** False only when NetInfo has reported that the device is disconnected. */
export function isDeviceOnline(): boolean {
  return online;
}

/**
 * Generic re-check triggers. There is deliberately no VPN-specific logic: a
 * VPN toggle either shows up as a transport change here, or it makes default
 * hosts fail, which the service's request-failure trigger handles.
 *
 * - NetInfo transport change (`type`) or connectivity restored
 * - App returning to the foreground from the background
 */
export function subscribeToNetworkTriggers(
  handlers: TriggerHandlers,
): () => void {
  let previousKey: string | undefined;

  const unsubscribeNetInfo = addNetInfoEventListener((state: NetInfoState) => {
    online = state.isConnected !== false;
    // Transport identity only. Raw `isInternetReachable` stays out so a
    // `null` <-> `true` flip on the same transport does not re-check.
    const key = `${state.type}:${String(state.isConnected)}`;
    const changed = previousKey !== undefined && key !== previousKey;
    previousKey = key;
    // Offline: nothing to look up. The reconnect flips the key and triggers.
    if (changed && online) {
      handlers.onNetworkChange();
    }
  });

  const unsubscribeForeground = subscribeToForeground(handlers.onForeground);

  return () => {
    unsubscribeNetInfo();
    unsubscribeForeground();
  };
}

/** Calls `onForeground` when the app returns to the foreground from the background. */
export function subscribeToForeground(onForeground: () => void): () => void {
  let previousAppState = AppState.currentState;
  const appStateSubscription = AppState.addEventListener('change', (next) => {
    const wasBackground = previousAppState === 'background';
    previousAppState = next;
    if (next === 'active' && wasBackground) {
      onForeground();
    }
  });
  return () => appStateSubscription.remove();
}
