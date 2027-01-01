import { useSelector } from 'react-redux';
import { useQuery } from '@tanstack/react-query';
import type { AccountAggregateMetadata } from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import { usePerpsStream } from '../providers/PerpsStreamManager';
import { PerpsConnectionManager } from '../services/PerpsConnectionManager';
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

/** Without an initialized provider, the standalone read covers Hyperliquid only. */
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
 * cache. The live stream replaces it from its first fresh delivery.
 */
export function usePerpsBalanceAccount({
  enabled,
  throttleMs,
}: {
  enabled: boolean;
  throttleMs: number;
}): UsePerpsBalanceAccountReturn {
  const hasOpenedSurface = useHasOpenedPerpsSurface();
  // Subscribing reads the disk cache and requests its own snapshot, so wait
  // until the streams are open.
  const live = usePerpsLiveAccount({
    enabled: enabled && hasOpenedSurface,
    throttleMs,
  });
  const lastFreshStreamAt = usePerpsStream().account.getLastFreshDeliveryAt();
  const address = useSelector(selectPerpsSelectedAccountAddress);
  const network = useSelector(selectPerpsNetwork);
  const provider = useSelector(selectPerpsProvider);

  const { data, isError } = useQuery({
    queryKey: [
      'perps',
      'closedStreamAccount',
      address ?? null,
      network,
      provider,
    ],
    queryFn: async () => {
      const requestedAt = Date.now();
      // A prewarm may have initialized the configured provider already.
      const isFromConfiguredProvider =
        PerpsConnectionManager.isSelectedMarketContextReady();
      const account = await Engine.context.PerpsController.getAccountState({
        standalone: true,
        userAddress: address,
      });
      // The provider mode changed around this read, so the previous provider may
      // have answered it. Fail it, and let the query read again.
      const { isInitialized } = PerpsConnectionManager.getConnectionState();
      const isStillConfigured =
        PerpsConnectionManager.isSelectedMarketContextReady();
      if (
        (isInitialized && !isStillConfigured) ||
        (isFromConfiguredProvider && !isStillConfigured) ||
        (account?.aggregate && provider !== 'aggregated')
      ) {
        throw new Error('Perps provider changed during the balance read');
      }
      return { account, requestedAt, isFromConfiguredProvider };
    },
    enabled: enabled && !hasOpenedSurface && Boolean(address),
    staleTime: CLOSED_STREAM_BALANCE_STALE_MS,
  });

  // The stream's first delivery can be last session's disk cache. Keep the read
  // until the stream has fresher data, and do not return to it in a later gap.
  // Compare with the request time, so a slow read cannot replace live data.
  const isReadSuperseded =
    hasOpenedSurface &&
    data !== undefined &&
    (lastFreshStreamAt ?? 0) >= data.requestedAt;
  if (!data?.account || isReadSuperseded) {
    return {
      account: live.account,
      aggregate: live.aggregate,
      isInitialLoading: live.isInitialLoading,
      isLive: hasOpenedSurface,
      hasError: !hasOpenedSurface && isError,
    };
  }

  // Multi-venue mode answers without coverage details when only one venue loaded.
  const isSingleVenue =
    provider === 'hyperliquid' ||
    (data.isFromConfiguredProvider && provider !== 'aggregated');
  return {
    account: data.account,
    aggregate:
      data.account.aggregate ??
      (isSingleVenue ? null : HYPERLIQUID_ONLY_AGGREGATE),
    isInitialLoading: false,
    isLive: false,
    hasError: false,
  };
}
