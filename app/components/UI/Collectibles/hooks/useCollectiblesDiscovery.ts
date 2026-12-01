import { collectiblesQueries } from '../services/data/collectiblesQueries';
import { usePackPartnerAccount } from '../providers/pack-partner/hooks/usePackPartnerAccount';
import { useInfiniteQuery, useQuery } from '@metamask/react-data-query';
import { collectiblesDataScope } from '../services/data/queryKeys';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import type {
  IndexedPack,
  CollectiblesAccount,
  CollectiblesApiClient,
} from '../services/clients/CollectiblesApiClient';
import type { CollectiblesSocialApiClient } from '../services/clients/CollectiblesSocialApiClient';
type Result<Key extends keyof CollectiblesApiClient> = Awaited<
  ReturnType<CollectiblesApiClient[Key]>
>;

const uniqueSorted = (ids: string[]) => [...new Set(ids)].sort();

/** Fetch statistics for the model currently shown on Pack Detail. */
export const usePackTypeStats = (packType: string) => {
  const online = useNetworkTier() !== 'NONE';
  const account = usePackPartnerAccount();

  return useQuery<Result<'getPackTypeStats'>>({
    queryKey: collectiblesQueries.api(
      'getPackTypeStats',
      collectiblesDataScope(account),
      { packType },
    ),
    enabled: online && Boolean(packType),
    gcTime: 5 * 60_000,
  });
};

/** Optional history is namespaced by account and environment, and cursor paginated. */
export const useCollectiblesHistory = (
  address: string | undefined,
  status?: IndexedPack['status'],
  filters: Pick<
    Parameters<CollectiblesApiClient['getWalletHistory']>[0],
    'rarity' | 'packType' | 'category' | 'since'
  > = {},
) => {
  const online = useNetworkTier() !== 'NONE';
  const account = usePackPartnerAccount();
  return useInfiniteQuery<Result<'getWalletHistory'>>({
    queryKey: collectiblesQueries.api(
      'getWalletHistory',
      collectiblesDataScope(account),
      {
        account: { namespace: 'solana', address: address ?? '' },
        ...filters,
        ...(status ? { status } : {}),
        limit: 20,
      },
    ),
    initialPageParam: null,
    maxPages: 10,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: online && Boolean(address),
    gcTime: 5 * 60_000,
  });
};

/** Pokédex unlocks and counts are supplied by the Collectibles API, never derived from owned NFTs. */
export const useCollectiblesPokedex = (
  address: string | undefined,
  generation?: number,
) => {
  const online = useNetworkTier() !== 'NONE';
  const account = usePackPartnerAccount();
  return useQuery<Result<'getPokedex'>>({
    queryKey: collectiblesQueries.api(
      'getPokedex',
      collectiblesDataScope(account),
      {
        accounts: [{ namespace: 'solana', address: address ?? '' }],
        ...(generation === undefined ? {} : { generation }),
      },
    ),
    enabled: online && Boolean(address),
    gcTime: 5 * 60_000,
  });
};

/**
 * Highest insured values among eligible indexed openings. Keep the default
 * rolling window implicit so repeated renders share the same public query.
 */
export const useCollectiblesGreatestHits = (
  request: Parameters<CollectiblesApiClient['getPacks']>[0] = {},
  enabled = true,
) => {
  const online = useNetworkTier() !== 'NONE';
  return useQuery<Result<'getPacks'>>({
    queryKey: collectiblesQueries.api(
      'getPacks',
      collectiblesDataScope(),
      request,
    ),
    enabled: enabled && online,
  });
};

/** Social context is batched and optional; no Social dependency blocks a purchase. */
export const usePackSocialContext = (packTypes: string[]) => {
  const online = useNetworkTier() !== 'NONE';
  const account = usePackPartnerAccount();
  const ids = uniqueSorted(packTypes);
  return useQuery<
    Awaited<ReturnType<CollectiblesSocialApiClient['getPackSocialContext']>>
  >({
    queryKey: collectiblesQueries.social(
      'getPackSocialContext',
      collectiblesDataScope(account),
      { packTypes: ids },
    ),
    enabled: online && ids.length > 0,
    gcTime: 5 * 60_000,
  });
};

/** Aggregate counters come from the indexed wallet summary, including linked recipient accounts. */
export function useCollectiblesWalletSummary(accounts: CollectiblesAccount[]) {
  const online = useNetworkTier() !== 'NONE';
  const viewer = usePackPartnerAccount();
  const normalized = [
    ...new Map(
      accounts.map((account) => [
        `${account.namespace}:${account.address}`,
        account,
      ]),
    ).values(),
  ].sort((a, b) => a.address.localeCompare(b.address));
  return useQuery<Result<'getWalletSummary'>>({
    queryKey: collectiblesQueries.api(
      'getWalletSummary',
      collectiblesDataScope(viewer),
      { accounts: normalized },
    ),
    enabled: online && normalized.length > 0,
    gcTime: 5 * 60_000,
  });
}
