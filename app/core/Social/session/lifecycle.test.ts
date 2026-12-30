import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import { createUIQueryClient } from '@metamask/react-data-query';
import { createDeferredPromise } from '@metamask/utils';
import { createElement, type ReactNode } from 'react';
import { CancelledError, QueryClientProvider } from '@tanstack/react-query';
import { assertCurrentScope } from './assertCurrentScope';
import {
  scopeKey,
  ensureSocialSession,
  getSocialScope,
  isSocialReady,
  onSocialSessionReset,
  resetSocialSession,
  startSocialSession,
} from './lifecycle';
import {
  useSocialReady,
  useSocialScope,
  useSocialSessionPending,
} from './hooks';

// This contract is below a screen: synchronous retirement during an auth
// event, before Redux flushes, isn't observable via a rendered route.
const mockClient = createUIQueryClient(
  [],
  { call: jest.fn(), subscribe: jest.fn(), unsubscribe: jest.fn() },
  { defaultOptions: { queries: { retry: 2 } } },
);
const mockEvents = new Map<string, () => void>();
const mockSettings = { basicFunctionalityEnabled: true };
const mockKeyring = {
  isUnlocked: true,
  keyrings: [{ type: 'HD Key Tree', metadata: { id: 'primary' } }],
};
interface Profile {
  profileId: string;
  canonicalProfileId: string;
}
const session = (canonicalProfileId: string): { profile: Profile } => ({
  profile: { profileId: 'alias', canonicalProfileId },
});
const mockAuth = {
  isSignedIn: false,
  srpSessionData: {
    orphan: session('retired'),
    primary: session('viewer'),
    secondary: session('viewer'),
  },
};
const mockGetSessionProfile = jest.fn();

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      KeyringController: { state: mockKeyring },
      AuthenticationController: {
        state: mockAuth,
        getSessionProfile: mockGetSessionProfile,
      },
    },
    controllerMessenger: {
      subscribe: (event: string, listener: () => void): void => {
        mockEvents.set(event, listener);
      },
      unsubscribe: (event: string): void => {
        mockEvents.delete(event);
      },
    },
  },
}));

jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: { queryClient: mockClient },
}));

jest.mock('#app/core/redux', () => ({
  __esModule: true,
  default: {
    store: {
      getState: (): { settings: typeof mockSettings } => ({
        settings: { ...mockSettings },
      }),
    },
  },
}));

function signIn(id = 'viewer'): Profile {
  mockAuth.isSignedIn = true;
  mockAuth.srpSessionData.primary = session(id);
  mockEvents.get('AuthenticationController:stateChange')?.();
  return mockAuth.srpSessionData.primary.profile;
}

function signOut(): void {
  mockAuth.isSignedIn = false;
  mockEvents.get('AuthenticationController:stateChange')?.();
}

function changeKeyring(id?: string): void {
  mockKeyring.isUnlocked = Boolean(id);
  mockKeyring.keyrings = id ? [{ type: 'HD Key Tree', metadata: { id } }] : [];
  mockEvents.get('KeyringController:stateChange')?.();
}

describe('Social session', () => {
  beforeEach(async () => {
    mockGetSessionProfile.mockReset();
    mockSettings.basicFunctionalityEnabled = true;
    signOut();
    changeKeyring('primary');
    await startSocialSession();
  });

  afterEach(() => {
    cleanup();
    mockClient.clear();
    resetSocialSession();
    jest.useRealTimers();
  });

  it('accepts a captured scope while its viewer is ready', () => {
    signIn();
    const captured = getSocialScope();

    const check = (): void => assertCurrentScope(captured);

    expect(check).not.toThrow();
  });

  it('cancels work while the same viewer is locked', () => {
    signIn();
    const captured = getSocialScope();

    changeKeyring();

    expect(() => assertCurrentScope(captured)).toThrow(CancelledError);
    expect(() => assertCurrentScope(getSocialScope())).toThrow(CancelledError);
  });

  it('cancels a captured scope after sign-out and same-profile sign-in', () => {
    signIn();
    const captured = getSocialScope();

    signOut();
    signIn();

    expect(() => assertCurrentScope(captured)).toThrow(CancelledError);
  });

  it('keeps passive readers anonymous without signing in or reading a stale session', () => {
    const anonymous = getSocialScope();

    const { result } = renderHook(() => ({
      scope: useSocialScope(),
      ready: useSocialReady(),
    }));

    expect(result.current.scope).toBe(anonymous);
    expect(anonymous.profileId).toBeNull();
    expect(result.current.ready).toBe(false);
    expect(mockGetSessionProfile).not.toHaveBeenCalled();
  });

  it('publishes the canonical profile reactively on sign-in and replacement', () => {
    const { result } = renderHook(useSocialScope);
    const anonymous = result.current;

    act(() => {
      signIn();
    });
    const first = result.current;
    act(() => {
      signIn('second');
    });

    expect(first).toEqual({
      generation: anonymous.generation,
      profileId: 'viewer',
      ready: true,
    });
    expect(result.current).toEqual({
      generation: first.generation + 1,
      profileId: 'second',
      ready: true,
    });
    expect(result.current).toBe(getSocialScope());
    expect(mockGetSessionProfile).not.toHaveBeenCalled();
  });

  it('preserves same-profile data through lock, unlock and a wallet switch', () => {
    signIn();
    const scope = getSocialScope();
    mockClient.setQueryData([...scopeKey(scope), 'following'], ['trader']);
    const { result } = renderHook(useSocialReady);

    act(() => changeKeyring());
    const locked = result.current;
    const paused = getSocialScope();
    act(() => changeKeyring('secondary'));

    expect(locked).toBe(false);
    expect(paused).toEqual({ ...scope, ready: false });
    expect(scope.ready).toBe(true);
    expect(result.current).toBe(true);
    expect(getSocialScope()).toBe(scope);
    expect(mockClient.getQueryData([...scopeKey(scope), 'following'])).toEqual([
      'trader',
    ]);
  });

  it('retires before aborting HTTP and releasing leases, even on same-user reentry', async () => {
    // A cancelled fetch schedules GC after sign-out removes it from the cache.
    jest.useFakeTimers();
    signIn();
    const old = getSocialScope();
    const data = createDeferredPromise<string>();
    const onAbort = jest.fn(getSocialScope);
    const release = jest.fn(getSocialScope);
    const detach = onSocialSessionReset(release);
    mockClient.setQueryData(['other'], 'unrelated');
    mockClient.setQueryData([...scopeKey(old), 'following'], 'old');
    const read = mockClient
      .query({
        queryKey: [...scopeKey(old), 'feed'],
        queryFn: async ({ signal }) => {
          signal.addEventListener('abort', onAbort);
          return data.promise;
        },
      })
      .catch((error: unknown) => error);

    signOut();
    detach();
    signIn();
    data.resolve('late');
    const cancelled = await read;

    expect(cancelled).toBeInstanceOf(CancelledError);
    expect(onAbort).toHaveReturnedWith({
      generation: old.generation + 1,
      profileId: null,
      ready: false,
    });
    expect(release).toHaveReturnedWith({
      generation: old.generation + 1,
      profileId: null,
      ready: false,
    });
    expect(getSocialScope()).toEqual({
      generation: old.generation + 1,
      profileId: 'viewer',
      ready: true,
    });
    expect(mockClient.getQueriesData({ queryKey: ['social'] })).toEqual([]);
    expect(mockClient.getQueryData(['other'])).toBe('unrelated');
  });

  it('removes anonymous data without notifying a detached reader', () => {
    const release = jest.fn();
    const detach = onSocialSessionReset(release);
    detach();
    mockClient.setQueryData(
      [...scopeKey(getSocialScope()), 'holders'],
      ['holder'],
    );

    resetSocialSession();

    expect(release).not.toHaveBeenCalled();
    expect(mockClient.getQueriesData({ queryKey: ['social'] })).toEqual([]);
  });

  it('refuses explicit sign-in while locked', async () => {
    changeKeyring();

    await expect(ensureSocialSession()).rejects.toThrow('unlocked');

    expect(mockGetSessionProfile).not.toHaveBeenCalled();
  });

  it('respects the basic functionality opt-out', async () => {
    mockSettings.basicFunctionalityEnabled = false;

    await expect(ensureSocialSession()).rejects.toThrow('unavailable');

    expect(mockGetSessionProfile).not.toHaveBeenCalled();
  });

  it('shares an explicit identity lookup, then reuses the resolved scope', async () => {
    const profile = createDeferredPromise<Profile>();
    mockGetSessionProfile.mockReturnValue(profile.promise);

    const requests = [ensureSocialSession(), ensureSocialSession()];
    await waitFor(() => expect(mockGetSessionProfile).toHaveBeenCalledTimes(1));
    profile.resolve(signIn());
    const scopes = await Promise.all(requests);

    expect(scopes[0]).toBe(getSocialScope());
    expect(scopes[1]).toBe(await ensureSocialSession());
    expect(mockGetSessionProfile).toHaveBeenCalledTimes(1);
    expect(isSocialReady()).toBe(true);
  });

  it('clears pending identity state on lock without accepting the late lookup', async () => {
    const profile = createDeferredPromise<Profile>();
    mockGetSessionProfile.mockReturnValue(profile.promise);
    const { result } = renderHook(useSocialSessionPending, {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: mockClient }, children),
    });
    const read = ensureSocialSession().catch((error: unknown) => error);
    await waitFor(() => expect(result.current).toBe(true));

    act(() => changeKeyring());
    profile.resolve(session('old').profile);

    await expect(read).resolves.toBeInstanceOf(CancelledError);
    await waitFor(() => expect(result.current).toBe(false));
    expect(isSocialReady()).toBe(false);
    expect(getSocialScope().profileId).toBeNull();
  });

  it('rejects a profile result when shared auth has not established a session', async () => {
    mockGetSessionProfile.mockResolvedValue(session('old').profile);

    await expect(ensureSocialSession()).rejects.toThrow('identity unavailable');

    expect(getSocialScope().profileId).toBeNull();
    expect(isSocialReady()).toBe(false);
  });

  it('lets the viewer retry a failed sign-in', async () => {
    mockGetSessionProfile.mockRejectedValueOnce(new Error('offline'));
    mockGetSessionProfile.mockImplementationOnce(async () => signIn());

    await expect(ensureSocialSession()).rejects.toThrow();
    const scope = await ensureSocialSession();

    expect(scope.profileId).toBe('viewer');
    expect(mockGetSessionProfile).toHaveBeenCalledTimes(2);
  });

  it('rejects a stalled identity lookup without blocking subsequent entry', async () => {
    jest.useFakeTimers();
    mockGetSessionProfile.mockReturnValueOnce(new Promise(() => undefined));
    mockGetSessionProfile.mockImplementationOnce(async () => signIn());

    await Promise.all([
      expect(ensureSocialSession()).rejects.toThrow('timed out'),
      jest.advanceTimersByTimeAsync(15_000),
    ]);

    await expect(ensureSocialSession()).resolves.toEqual({
      generation: getSocialScope().generation,
      profileId: 'viewer',
      ready: true,
    });
  });

  it('ignores a late identity result after wallet reset', async () => {
    // The removed identity query also schedules GC when cancellation settles.
    jest.useFakeTimers();
    const profile = createDeferredPromise<Profile>();
    mockGetSessionProfile.mockReturnValue(profile.promise);
    const read = ensureSocialSession().catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(0);
    expect(mockGetSessionProfile).toHaveBeenCalledTimes(1);

    resetSocialSession();
    signIn('new');
    profile.resolve(session('old').profile);

    await expect(read).resolves.toBeInstanceOf(CancelledError);
    expect(getSocialScope().profileId).toBe('new');
  });
});
