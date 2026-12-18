import type { QueryClient } from '@tanstack/react-query';
import { selectPrimaryHdKeyringEntropySourceId } from '@metamask/keyring-controller';
import { createDeferredPromise } from '@metamask/utils';
import { SOCIAL_DATA_SERVICE_NAME } from '#app/constants/data-services';
import type { EngineContext } from '#app/core/Engine';
import { cleanupLegacySocialCaches } from './legacyCacheCleanup';
import { resolveSocialProfileId } from './resolveSocialProfileId';
import type { SocialScope } from './viewer';

const IDENTITY_TIMEOUT_MS = 15_000;
const IDENTITY_GC_TIME_MS = 10 * 60_000;

// Readiness pauses work, but does not partition a viewer's cached data.
export const scopeKey = ({ generation, profileId }: SocialScope) =>
  ['social', generation, profileId] as const;

const viewerQueries = {
  predicate: ({ queryKey }: { queryKey: readonly unknown[] }): boolean =>
    queryKey[0] === 'social' ||
    (typeof queryKey[0] === 'string' &&
      queryKey[0].startsWith(`${SOCIAL_DATA_SERVICE_NAME}:`)),
};
const listeners = new Set<() => void>();
const resetHandlers = new Set<() => void>();
let scope: SocialScope = { generation: 0, profileId: null, ready: false };
let pausedViewer: SocialScope | undefined;
let signedIn = false;
let queryClient: QueryClient | undefined;
let controllers:
  | Pick<
      EngineContext,
      'KeyringController' | 'AuthenticationController' | 'SocialDataService'
    >
  | undefined;
let unsubscribe: (() => void) | undefined;

export const getSocialScope = (): SocialScope => scope;
export const isSocialReady = (): boolean => scope.ready;

/** A captured scope is current only while its ready snapshot is active. */
export const isCurrentScope = (captured: SocialScope): boolean =>
  captured === scope && scope.ready;

export function subscribeToScope(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const identityQueryKey = (viewer: SocialScope) =>
  [...scopeKey(viewer), 'identity'] as const;

export function onSocialSessionReset(handler: () => void): () => void {
  resetHandlers.add(handler);
  return () => resetHandlers.delete(handler);
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

function cancelReads(): void {
  // TanStack aborts synchronously. Never defer removal across a new sign-in.
  controllers?.SocialDataService?.cancelReads().catch(() => undefined);
  queryClient?.cancelQueries(viewerQueries).catch(() => undefined);
}

/** Retire first: cancellation, lease disposal and removal can all run callbacks. */
export function resetSocialSession(): void {
  scope = { generation: scope.generation + 1, profileId: null, ready: false };
  pausedViewer = undefined;
  signedIn = false;
  cancelReads();
  controllers?.SocialDataService?.clearViewer();
  resetHandlers.forEach((release) => {
    try {
      release();
    } catch {
      // A broken transport must not prevent other leases or data being cleared.
    }
  });
  queryClient?.removeQueries(viewerQueries);
  notify();
}

// Lock clears keyrings. Wait for the primary identity without losing same-viewer data.
function pauseViewer(isUnlocked: boolean): void {
  if (!scope.ready && isUnlocked) {
    return;
  }
  if (scope.ready) {
    pausedViewer = scope;
    scope = { ...scope, ready: false };
  }
  cancelReads();
  notify();
}

function synchronize(): void {
  if (!controllers) {
    return;
  }
  const { KeyringController, AuthenticationController } = controllers;
  const auth = AuthenticationController.state;
  const keyring = KeyringController.state;
  if (!auth.isSignedIn) {
    if (signedIn) {
      resetSocialSession();
    } else if (!keyring.isUnlocked) {
      cancelReads();
    }
    return;
  }

  // Match getSessionProfile(): first HD keyring, never the selected account
  // or the first (possibly orphaned) entry in the persisted session map.
  const primary = keyring.isUnlocked
    ? selectPrimaryHdKeyringEntropySourceId(keyring)
    : undefined;
  const id = primary
    ? resolveSocialProfileId(auth.srpSessionData?.[primary]?.profile)
    : undefined;
  if (id && scope.profileId && id !== scope.profileId) {
    resetSocialSession();
  }
  signedIn = true;
  if (!id) {
    pauseViewer(keyring.isUnlocked);
    return;
  }
  if (id !== scope.profileId || !scope.ready) {
    scope = pausedViewer ?? {
      generation: scope.generation,
      profileId: id,
      ready: true,
    };
    pausedViewer = undefined;
    notify();
  }
}

/**
 * Called after Engine startup, before deeplink processing. Observe the two
 * controllers directly: batched Redux updates can hide a rapid sign-out/in.
 * Reading state here never initiates authentication.
 */
export async function startSocialSession(): Promise<void> {
  const [{ default: Engine }, { default: service }] = await Promise.all([
    import('#app/core/Engine'),
    import('#app/core/ReactQueryService'),
  ]);
  const { context, controllerMessenger } = Engine;
  if (
    controllers?.AuthenticationController === context.AuthenticationController
  ) {
    return;
  }
  if (unsubscribe) {
    unsubscribe();
    resetSocialSession();
  }
  queryClient = service.queryClient;
  controllers = context;
  controllerMessenger.subscribe(
    'AuthenticationController:stateChange',
    synchronize,
  );
  controllerMessenger.subscribe('KeyringController:stateChange', synchronize);
  unsubscribe = (): void => {
    controllerMessenger.unsubscribe(
      'AuthenticationController:stateChange',
      synchronize,
    );
    controllerMessenger.unsubscribe(
      'KeyringController:stateChange',
      synchronize,
    );
  };
  synchronize();
  cleanupLegacySocialCaches().catch(() => undefined);
}

/** Shared auth has no AbortSignal. Limit our wait and never cache its raw errors. */
async function resolveIdentity({
  signal,
}: {
  signal: AbortSignal;
}): Promise<string> {
  const interrupted = createDeferredPromise<never>();
  const cancel = (): void =>
    interrupted.reject(new Error('Social sign-in cancelled'));
  const timer = setTimeout(
    () => interrupted.reject(new Error('Social sign-in timed out')),
    IDENTITY_TIMEOUT_MS,
  );
  signal.addEventListener('abort', cancel);
  try {
    const profile = await Promise.race([
      controllers?.AuthenticationController.getSessionProfile().catch(
        () => undefined,
      ),
      interrupted.promise,
    ]);
    const id = resolveSocialProfileId(profile);
    if (!id || signal.aborted || !scope.ready || scope.profileId !== id) {
      throw new Error('Social identity unavailable');
    }
    return id;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

/** Only explicit Social entry may initiate a shared auth session. */
export async function ensureSocialSession(): Promise<SocialScope> {
  const startingScope = scope;
  if (!controllers) {
    await startSocialSession();
  }
  if (!controllers?.KeyringController.state.isUnlocked || !queryClient) {
    throw new Error('Social requires an unlocked wallet');
  }
  if (scope.ready && startingScope.generation === scope.generation) {
    return scope;
  }

  const [{ default: redux }, { selectBasicFunctionalityEnabled }] =
    await Promise.all([
      import('#app/core/redux'),
      import('#app/selectors/settings'),
    ]);
  if (
    !selectBasicFunctionalityEnabled(redux.store.getState()) ||
    !controllers.KeyringController.state.isUnlocked ||
    startingScope.generation !== scope.generation
  ) {
    throw new Error('Social sign-in unavailable');
  }
  if (!scope.ready) {
    await queryClient.query({
      staleTime: Infinity,
      gcTime: IDENTITY_GC_TIME_MS,
      queryKey: identityQueryKey(startingScope),
      retry: false,
      networkMode: 'always',
      queryFn: resolveIdentity,
    });
  }
  if (!scope.ready || startingScope.generation !== scope.generation) {
    throw new Error('Social session unavailable');
  }
  return scope;
}
