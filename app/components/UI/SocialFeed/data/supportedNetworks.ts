import { useQuery } from '@tanstack/react-query';
import type { CaipChainId } from '@metamask/utils';
import {
  FEED_CAIP2_CHAINS,
  isTraderDataUnavailable,
  supportedNetworksOptions,
  useSocialReady,
  useSocialScope,
  type SupportedNetworksResponse,
} from '#app/core/Social';
import { useNetworkTier } from '#app/hooks/useNetworkTier';

/**
 * The chains social-api serves: the networks it reports as fully supported, or
 * {@link FEED_CAIP2_CHAINS} while that list is not loaded, failed to load, or
 * came back empty. The fallback keeps callers from ever seeing an empty list.
 *
 * @param supportedNetworks - The cached `fetchSupportedNetworks` response.
 * @returns CAIP-2 chain ids, in the order social-api lists them.
 */
export const resolveFeedChains = (
  supportedNetworks?: SupportedNetworksResponse,
): readonly CaipChainId[] =>
  supportedNetworks && supportedNetworks.fullSupport.length > 0
    ? supportedNetworks.fullSupport
    : FEED_CAIP2_CHAINS;

/**
 * Reuse this viewer's supported networks while offline or between screens.
 *
 * @param enabled - Whether to fetch. The request needs the user's token.
 * @returns The chains social-api serves, from {@link resolveFeedChains}.
 */
export const useFeedChains = (enabled = true): readonly CaipChainId[] => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const network = useNetworkTier();
  const { data, error } = useQuery({
    ...supportedNetworksOptions(scope),
    enabled: enabled && ready && network !== 'NONE',
  });
  return resolveFeedChains(isTraderDataUnavailable(error) ? undefined : data);
};
