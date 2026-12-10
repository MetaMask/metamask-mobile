import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  mergePositionsForAccounts,
  type DeFiProtocolPositionGroup,
} from '@metamask/assets-controllers';
import Engine from '../../../../../core/Engine';
import { getSelectedCurrency } from '../../../../../selectors/assets/assets-controller';
import { selectDeFiPositionsV2State } from '../../../../../selectors/defiPositionsControllerV2';
import { selectIsUnlocked } from '../../../../../selectors/keyringController';
import {
  selectSelectedAccountGroupId,
  selectSelectedAccountGroupInternalAccounts,
} from '../../../../../selectors/multichainAccounts/accountTreeController';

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
  /**
   * True after at least one fetch attempt has settled for the current account
   * group and fiat currency (success or error). Used to distinguish idle (never
   * fetched) from loaded-empty, and to avoid crediting values fetched under a
   * different group or currency.
   */
  hasFetched: boolean;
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

  const accountIds = useMemo(
    () => groupAccounts.map((account) => account.id),
    [groupAccounts],
  );

  const hasPositions = useMemo(
    () => accountIds.some((id) => positionsByAccount[id] !== undefined),
    [accountIds, positionsByAccount],
  );

  const [isFetching, setIsFetching] = useState(false);
  const [isError, setIsError] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const [fetchedFor, setFetchedFor] = useState<{
    groupId: string | null;
    currency: string;
  } | null>(null);

  // Re-arm idle/placeholder state when the selected account group or the fiat
  // currency changes: persisted positions are priced in the currency they were
  // fetched with, so switching currency must not credit stale values.
  const hasFetchedForCurrentGroup =
    hasFetched &&
    fetchedFor?.groupId === selectedAccountGroupId &&
    fetchedFor?.currency === selectedCurrency;

  const shouldFetch = enabled && isVisible && isUnlocked;

  const refresh = useMemo(
    () => async () => {
      if (!enabled || !isUnlocked) {
        return;
      }

      setIsFetching(true);
      setIsError(false);

      try {
        await Engine.context.DeFiPositionsControllerV2.fetchDeFiPositions({
          forceRefresh: true,
        });
      } catch {
        setIsError(true);
      }

      setIsFetching(false);
      setHasFetched(true);
      setFetchedFor({
        groupId: selectedAccountGroupId,
        currency: selectedCurrency,
      });
    },
    [enabled, isUnlocked, selectedAccountGroupId, selectedCurrency],
  );

  // Latest gate, read only when shouldFetch or the account group changes.
  // Listing these flags as effect deps would refetch as soon as an error settles.
  const readFetchGate = useEffectEvent(() => ({
    hasFetchedForCurrentGroup,
    isError,
  }));

  useEffect(() => {
    if (!shouldFetch) {
      // Clear loading if the section left the viewport (or unlock/enable
      // flipped off) while a fetch was in flight — the cancelled finally
      // path intentionally skips setIsFetching(false) so an older request
      // cannot clear loading for a newer account-group fetch.
      setIsFetching(false);
      return;
    }

    const fetchGate = readFetchGate();
    if (fetchGate.hasFetchedForCurrentGroup && !fetchGate.isError) {
      return;
    }

    let cancelled = false;

    const cancelIdleTask = scheduleIdleTask(() => {
      setIsFetching(true);
      setIsError(false);

      Engine.context.DeFiPositionsControllerV2.fetchDeFiPositions()
        .catch(() => {
          if (!cancelled) {
            setIsError(true);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsFetching(false);
            setHasFetched(true);
            setFetchedFor({
              groupId: selectedAccountGroupId,
              currency: selectedCurrency,
            });
          }
        });
    });

    return () => {
      cancelled = true;
      cancelIdleTask();
    };
  }, [shouldFetch, selectedAccountGroupId, selectedCurrency]);

  const positions = useMemo(
    () => mergePositionsForAccounts(positionsByAccount, accountIds),
    [positionsByAccount, accountIds],
  );

  return {
    positions,
    isLoading: isFetching && !hasPositions,
    isError,
    hasFetched: hasFetchedForCurrentGroup,
    refresh,
  };
}

export default useDeFiPositionsV2;
