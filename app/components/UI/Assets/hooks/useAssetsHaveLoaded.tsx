import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import {
  selectAssetsHaveLoadedForSelectedAccountGroup,
  selectInitialAssetsHaveLoadedForSelectedAccountGroup,
} from '../../../../selectors/assets/assets-controller';
import { selectSelectedAccountGroupId } from '../../../../selectors/multichainAccounts/accountTreeController';

/**
 * Safety cap on how long an unsettled asset load can pin loading UI when a
 * caller opts into a timeout. Matches `ACCOUNT_GROUP_ASSET_FETCH_TIMEOUT_MS`
 * in `accountGroupAssetLoader`.
 */
export const ASSETS_LOADING_TIMEOUT_MS = 5000;

export interface UseAssetsHaveLoadedOptions {
  /**
   * When `false`, settles once the initial (fast-lane) asset load finishes
   * instead of waiting for slow background Snap/RPC fetches.
   * Defaults to `true`.
   */
  waitForBackground?: boolean;
  /**
   * Optional safety cap (in ms) after which an unsettled load stops blocking
   * the caller's loading UI. Does not cancel the underlying fetch or latch the
   * group as settled, so real balances still commit if they arrive later.
   */
  timeoutMs?: number;
}

const createSettledAccountGroupsStore = () => {
  const settledAccountGroups = new Set<string>();
  const listeners = new Set<() => void>();

  return {
    add(accountGroupId: string) {
      if (settledAccountGroups.has(accountGroupId)) {
        return;
      }

      settledAccountGroups.add(accountGroupId);
      listeners.forEach((listener) => listener());
    },
    has(accountGroupId: string | null | undefined) {
      return Boolean(
        accountGroupId && settledAccountGroups.has(accountGroupId),
      );
    },
    clear() {
      if (settledAccountGroups.size === 0) {
        return;
      }
      settledAccountGroups.clear();
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

/**
 * Session-scoped latches shared by `useAssetsHaveLoaded` callers so later
 * background refreshes do not regress to full skeletons. Full-load and
 * initial-only callers keep separate latches so opting out of background wait
 * on one surface does not prematurely settle full-load callers.
 */
const settledFullLoadAccountGroupsStore = createSettledAccountGroupsStore();
const settledInitialLoadAccountGroupsStore = createSettledAccountGroupsStore();

/** Clears the latch between unit tests. */
export const resetAssetsHaveLoadedLatchForTests = (): void => {
  settledFullLoadAccountGroupsStore.clear();
  settledInitialLoadAccountGroupsStore.clear();
};

/**
 * Whether assets for the selected account group have finished loading.
 * Defaults to waiting for initial + background loads, latched per account group
 * for the session so later background refreshes do not regress to skeletons.
 *
 * Callers showing an initial skeleton that must not block on slow Snap/RPC
 * background fetches (e.g. homepage TokensSection) can pass
 * `{ waitForBackground: false, timeoutMs: ASSETS_LOADING_TIMEOUT_MS }`.
 */
export const useAssetsHaveLoaded = (
  options?: UseAssetsHaveLoadedOptions,
): boolean => {
  const waitForBackground = options?.waitForBackground ?? true;
  const timeoutMs = options?.timeoutMs;

  const selectedAccountGroup = useSelector(selectSelectedAccountGroupId);
  const currentLoadHasSettled = useSelector(
    waitForBackground
      ? selectAssetsHaveLoadedForSelectedAccountGroup
      : selectInitialAssetsHaveLoadedForSelectedAccountGroup,
  );
  const latchStore = waitForBackground
    ? settledFullLoadAccountGroupsStore
    : settledInitialLoadAccountGroupsStore;

  const getSnapshot = useCallback(
    () => latchStore.has(selectedAccountGroup),
    [latchStore, selectedAccountGroup],
  );
  const selectedGroupHasSettled = useSyncExternalStore(
    latchStore.subscribe,
    getSnapshot,
    getSnapshot,
  );

  useEffect(() => {
    if (!selectedAccountGroup || !currentLoadHasSettled) {
      return;
    }

    latchStore.add(selectedAccountGroup);
    if (waitForBackground) {
      settledInitialLoadAccountGroupsStore.add(selectedAccountGroup);
    }
  }, [
    currentLoadHasSettled,
    latchStore,
    selectedAccountGroup,
    waitForBackground,
  ]);

  const hasSettled = currentLoadHasSettled || selectedGroupHasSettled;
  const [timedOutAccountGroup, setTimedOutAccountGroup] = useState<
    string | null
  >(null);

  useEffect(() => {
    setTimedOutAccountGroup((prev) =>
      prev === null || prev === selectedAccountGroup ? prev : null,
    );
  }, [selectedAccountGroup]);

  useEffect(() => {
    if (!selectedAccountGroup || hasSettled || !timeoutMs || timeoutMs <= 0) {
      return undefined;
    }

    const timeoutId = setTimeout(() => {
      setTimedOutAccountGroup(selectedAccountGroup);
    }, timeoutMs);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [hasSettled, selectedAccountGroup, timeoutMs]);

  const hasTimedOut =
    Boolean(selectedAccountGroup) &&
    timedOutAccountGroup === selectedAccountGroup;

  return hasSettled || hasTimedOut;
};
