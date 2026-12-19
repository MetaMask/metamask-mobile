import { useSyncExternalStore } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import {
  getSocialScope,
  isSocialReady,
  identityQueryKey,
  subscribeToScope,
} from './lifecycle';
import type { SocialScope } from './viewer';

/** Observe viewer state without initiating sign-in. */
export function useSocialScope(): SocialScope {
  return useSyncExternalStore(subscribeToScope, getSocialScope);
}

/** Observe whether protected Social work can run. */
export function useSocialReady(): boolean {
  return useSyncExternalStore(subscribeToScope, isSocialReady);
}

/** Observe an explicit sign-in for the current viewer. */
export function useSocialSessionPending(): boolean {
  const queryKey = identityQueryKey(useSocialScope());
  return useIsFetching({ queryKey }) > 0;
}
