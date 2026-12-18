import { focusManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { useSocialReady } from '../session/hooks';

export * from './SocialRealtime';
export * from './livePosition';
export type {
  SocialFeedEvent,
  SocialPositionEvent,
} from './normalizeFeedEvent';

const subscribe = (notify: () => void): (() => void) =>
  focusManager.subscribe(notify);
const isForeground = (): boolean => focusManager.isFocused();

/** ReactQueryService already forwards React Native AppState changes. */
export function useSocialRealtimeActive(): boolean {
  const foreground = useSyncExternalStore(subscribe, isForeground);
  const ready = useSocialReady();
  return ready && foreground;
}
