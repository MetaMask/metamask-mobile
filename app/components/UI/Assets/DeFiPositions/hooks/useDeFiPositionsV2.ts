import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  mergePositionsForAccounts,
  type DeFiProtocolPositionGroup,
} from '@metamask/assets-controllers';
import { isEvmAccountType, SolAccountType } from '@metamask/keyring-api';
import type { InternalAccount } from '@metamask/keyring-internal-api';
import Engine from '../../../../../core/Engine';
import { getSelectedCurrency } from '../../../../../selectors/assets/assets-controller';
import { selectDeFiPositionsV2State } from '../../../../../selectors/defiPositionsControllerV2';
import { selectIsUnlocked } from '../../../../../selectors/keyringController';
import {
  selectSelectedAccountGroupId,
  selectSelectedAccountGroupInternalAccounts,
} from '../../../../../selectors/multichainAccounts/accountTreeController';

// The controller keys data by account, not currency. Serialize all Mobile
// callers and associate the request currency with the exact arrays it wrote.
const snapshotCurrencies = new WeakMap<DeFiProtocolPositionGroup[], string>();
let fetchQueue: Promise<unknown> = Promise.resolve();

const getQueryableAccountIds = (accounts: readonly InternalAccount[]) => {
  const evm = accounts.find((account) => isEvmAccountType(account.type));
  const solana = accounts.find(
    (account) => account.type === SolAccountType.DataAccount,
  );
  return [evm?.id, solana?.id].filter((id) => id !== undefined);
};

interface FetchScope {
  groupId: string | null;
  currency: string;
  accountIdsKey: string;
}

async function fetchForScope(
  scope: FetchScope,
  forceRefresh: boolean,
  isCancelled: () => boolean,
): Promise<'ready' | 'error' | 'skipped'> {
  const request = fetchQueue
    .then(async (): Promise<'ready' | 'error' | 'skipped'> => {
      const {
        AccountTreeController,
        AssetsController,
        DeFiPositionsControllerV2,
      } = Engine.context;
      if (
        isCancelled() ||
        (AccountTreeController.state.selectedAccountGroup || null) !==
          scope.groupId ||
        AssetsController.state.selectedCurrency.toLowerCase() !== scope.currency
      ) {
        return 'skipped';
      }

      const ids = getQueryableAccountIds(
        AccountTreeController.getAccountsFromSelectedAccountGroup(),
      );
      if (ids.join(',') !== scope.accountIdsKey) return 'skipped';
      if (!ids.length) return 'ready';

      const before = DeFiPositionsControllerV2.state.allDeFiPositionsV2;
      try {
        if (forceRefresh) {
          await DeFiPositionsControllerV2.fetchDeFiPositions({ forceRefresh });
        } else {
          await DeFiPositionsControllerV2.fetchDeFiPositions();
        }
      } catch {
        return 'error';
      }

      const after = DeFiPositionsControllerV2.state.allDeFiPositionsV2;
      for (const id of ids) {
        const rows = after[id];
        if (rows && rows !== before[id])
          snapshotCurrencies.set(rows, scope.currency);
      }
      return ids.every((id) => after[id] && after[id] !== before[id])
        ? 'ready'
        : 'error';
    })
    .catch(() => 'error' as const);
  fetchQueue = request;
  return request;
}

interface FetchAttempt {
  scope: FetchScope;
  status: 'fetching' | 'ready' | 'error';
  forceRefresh: boolean;
}

interface IdleCallbackGlobals {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
}

const scheduleIdleTask = (task: () => void): (() => void) => {
  const idleGlobals = globalThis as typeof globalThis & IdleCallbackGlobals;

  if (idleGlobals.requestIdleCallback) {
    const idleCallbackId = idleGlobals.requestIdleCallback(task);
    return () => {
      idleGlobals.cancelIdleCallback?.(idleCallbackId);
    };
  }

  const timeoutId = setTimeout(task, 0);
  return () => {
    clearTimeout(timeoutId);
  };
};

export interface UseDeFiPositionsV2Options {
  /** Whether V2 DeFi is enabled for this surface. */
  enabled: boolean;
  /** Whether the DeFi section is currently in the scroll viewport. */
  isVisible: boolean;
}

export interface UseDeFiPositionsV2Result {
  /** Protocol groups for the selected account group, merged across accounts. */
  positions: DeFiProtocolPositionGroup[];
  /** True while the initial fetch is in flight and no positions exist yet. */
  isLoading: boolean;
  /** True when the fetch failed. */
  isError: boolean;
  /** True when the latest attempt for this selection has finished. */
  hasFetched: boolean;
  /** Whether the displayed snapshot is verified in AssetsController's currency. */
  hasVerifiedPositions: boolean;
  /**
   * Trigger a force-refresh fetch, bypassing the visibility gate and the
   * apiClient cache (e.g. pull-to-refresh).
   */
  refresh: () => Promise<void>;
}

/**
 * Drives DeFi V2 surfaces: fetches (without forceRefresh) when the section
 * first enters the viewport for an account group, and again on account group
 * change while visible. Successful results are not auto-refetched on
 * scroll-away/back — pull-to-refresh uses {@link refresh} with
 * `forceRefresh: true`. Failed fetches still retry when the section becomes
 * visible again.
 *
 * @param options - Enablement and viewport visibility gates.
 * @returns Merged positions plus loading/error flags and a refresh helper.
 */
export function useDeFiPositionsV2({
  enabled,
  isVisible,
}: UseDeFiPositionsV2Options): UseDeFiPositionsV2Result {
  const isUnlocked = useSelector(selectIsUnlocked);
  const selectedCurrency = useSelector(getSelectedCurrency);
  const selectedAccountGroupId = useSelector(selectSelectedAccountGroupId);
  const groupAccounts = useSelector(selectSelectedAccountGroupInternalAccounts);
  const positionsByAccount = useSelector(selectDeFiPositionsV2State);

  const accountIdsKey = getQueryableAccountIds(groupAccounts).join(',');
  const scope = useMemo<FetchScope>(
    () => ({
      groupId: selectedAccountGroupId,
      currency: selectedCurrency.toLowerCase(),
      accountIdsKey,
    }),
    [accountIdsKey, selectedAccountGroupId, selectedCurrency],
  );
  const [attempt, setAttempt] = useState<FetchAttempt | null>(null);
  const currentAttempt = attempt?.scope === scope ? attempt : null;
  const accountIds = useMemo(
    () => (accountIdsKey ? accountIdsKey.split(',') : []),
    [accountIdsKey],
  );
  const positions = useMemo(
    () => mergePositionsForAccounts(positionsByAccount, accountIds),
    [positionsByAccount, accountIds],
  );
  const hasVerifiedPositions = accountIds.every(
    (id) => snapshotCurrencies.get(positionsByAccount[id]) === scope.currency,
  );
  const runFetch = useMemo(
    () => async (forceRefresh: boolean, isCancelled: () => boolean) => {
      const pending: FetchAttempt = { scope, status: 'fetching', forceRefresh };
      setAttempt(pending);
      const status = await fetchForScope(scope, forceRefresh, isCancelled);
      setAttempt((current) =>
        current !== pending
          ? current
          : status === 'skipped'
            ? null
            : { ...pending, status },
      );
    },
    [scope],
  );
  const refresh = useMemo(
    () => async () => {
      if (enabled && isUnlocked) await runFetch(true, () => false);
    },
    [enabled, isUnlocked, runFetch],
  );
  const shouldFetch = enabled && isVisible && isUnlocked;
  const isReady = useEffectEvent(
    () => hasVerifiedPositions && currentAttempt?.status !== 'error',
  );

  useEffect(() => {
    if (!shouldFetch || isReady()) return;
    let cancelled = false;
    const cancelIdle = scheduleIdleTask(() => {
      if (!cancelled) void runFetch(false, () => cancelled);
    });
    return () => {
      cancelled = true;
      cancelIdle();
    };
  }, [shouldFetch, runFetch]);

  const isLoading =
    enabled &&
    currentAttempt?.status === 'fetching' &&
    (isVisible || currentAttempt.forceRefresh) &&
    positions.length === 0;
  const isError = currentAttempt?.status === 'error';
  const hasFetched =
    hasVerifiedPositions || isError || currentAttempt?.status === 'ready';

  return useMemo(
    () => ({
      positions,
      isLoading,
      isError,
      hasFetched,
      hasVerifiedPositions,
      refresh,
    }),
    [positions, isLoading, isError, hasFetched, hasVerifiedPositions, refresh],
  );
}

export default useDeFiPositionsV2;
