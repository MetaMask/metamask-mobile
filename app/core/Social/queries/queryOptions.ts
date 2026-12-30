import type { QueryKey } from '@metamask/base-data-service';
import type { SocialDataService } from '../SocialDataService';
import { readPolicies, type ReadMethod } from '../serviceCachePolicy';
import { readQueryKey } from './queryKeys';

/** Messenger-backed UI options; the service is responsible for freshness and retries. */
export function readQueryOptions<Method extends ReadMethod>(
  method: Method,
  ...[viewer, ...args]: Parameters<SocialDataService[Method]>
): { queryKey: QueryKey; gcTime: number; staleTime: 0; retry: false } {
  return {
    queryKey: readQueryKey(method, viewer, ...args),
    gcTime: readPolicies[method].gcTime,
    staleTime: 0,
    retry: false,
  };
}
