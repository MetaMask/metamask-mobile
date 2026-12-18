import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import ReactQueryService from '#app/core/ReactQueryService';
import {
  getSocialScope,
  isSocialReady,
  isTraderDataUnavailable,
  quoteTokensOptions,
  useSocialReady,
  useSocialScope,
} from '#app/core/Social';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import { getHardwareTier } from '#app/util/deviceCapability';

/** Reactive eligibility for Token Details and Quick Buy. */
export const useQuoteTokensQuery = (enabled: boolean) => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const network = useNetworkTier();
  const { data, error } = useQuery({
    ...quoteTokensOptions(scope),
    enabled: enabled && ready && network !== 'NONE',
  });
  return { data: ready && !isTraderDataUnavailable(error) ? data : undefined };
};

/** Warm the same query for post-trade sharing without subscribing to its result. */
export const usePrefetchQuoteTokens = (enabled: boolean): void => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const network = useNetworkTier();
  const allowed =
    enabled &&
    ready &&
    network !== 'NONE' &&
    network !== 'SLOW_CELLULAR' &&
    getHardwareTier() !== 'LOW';
  useEffect(() => {
    if (allowed && isSocialReady() && scope === getSocialScope()) {
      ReactQueryService.queryClient
        .prefetchQuery(quoteTokensOptions(scope))
        .catch(() => undefined);
    }
  }, [allowed, scope]);
};
