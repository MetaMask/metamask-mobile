import { useState } from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@tanstack/react-query';
import type { AccountAggregateMetadata } from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import { usePerpsStream } from '../providers/PerpsStreamManager';
import {
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { selectPerpsSelectedAccountAddress } from '../selectors/selectedAccountAddress';
import {
  usePerpsLiveAccount,
  type UsePerpsLiveAccountReturn,
} from './stream/usePerpsLiveAccount';
import { useHasOpenedPerpsSurface } from './usePerpsSurface';

const CLOSED_STREAM_BALANCE_STALE_MS = 60_000;

/** The standalone read covers Hyperliquid only. */
const HYPERLIQUID_ONLY_AGGREGATE: AccountAggregateMetadata = {
  status: 'partial',
  availableProviders: ['hyperliquid'],
  unavailableProviders: [],
};

export interface UsePerpsBalanceAccountReturn
  extends Pick<
    UsePerpsLiveAccountReturn,
    'account' | 'aggregate' | 'isInitialLoading'
  > {
  /** False when the value comes from the one-off read, not the stream. */
  isLive: boolean;
  hasError: boolean;
}

/**
 * Perps balance for wallet surfaces that do not start the Perps streams.
 *
 * Until a Perps surface opens them, the balance comes from one REST read, so
 * the wallet total neither waits for a socket nor relies on last session's
 * cache. The live stream replaces it from its first delivery.
 */
export function usePerpsBalanceAccount({
  enabled,
  throttleMs,
}: {
  enabled: boolean;
  throttleMs: number;
}): UsePerpsBalanceAccountReturn {
  const live = usePerpsLiveAccount({ enabled, throttleMs });
  const hasLiveSnapshot = Boolean(usePerpsStream().account.getSnapshot());
  const hasOpenedSurface = useHasOpenedPerpsSurface();
  const address = useSelector(selectPerpsSelectedAccountAddress);
  const network = useSelector(selectPerpsNetwork);
  const provider = useSelector(selectPerpsProvider);

  // Once the stream has delivered, a later gap (such as a reconnect) must not
  // bring the older one-off value back.
  const [hasBeenLive, setHasBeenLive] = useState(hasLiveSnapshot);
  if (hasLiveSnapshot && !hasBeenLive) {
    setHasBeenLive(true);
  }

  const { data, isError } = useQuery({
    queryKey: ['perps', 'closedStreamAccount', address ?? null, network],
    queryFn: async () =>
      Engine.context.PerpsController.getAccountState({
        standalone: true,
        userAddress: address,
      }),
    enabled: enabled && !hasOpenedSurface && Boolean(address),
    staleTime: CLOSED_STREAM_BALANCE_STALE_MS,
  });

  if (hasBeenLive || !data) {
    return {
      account: live.account,
      aggregate: live.aggregate,
      isInitialLoading: live.isInitialLoading,
      isLive: hasBeenLive,
      hasError: !hasOpenedSurface && isError,
    };
  }

  return {
    account: data,
    aggregate: provider === 'hyperliquid' ? null : HYPERLIQUID_ONLY_AGGREGATE,
    isInitialLoading: false,
    isLive: false,
    hasError: false,
  };
}
