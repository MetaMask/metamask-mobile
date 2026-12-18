import type { QueryKey } from '@metamask/base-data-service';
import { queryOptions } from '@tanstack/react-query';
import type { SocialDataService } from '../SocialDataService';
import { readPolicies, type ReadMethod } from '../serviceCachePolicy';
import { readQueryKey } from './queryKeys';

/** Messenger-backed UI options; the service is responsible for freshness and retries. */
export function readQueryOptions<Method extends ReadMethod>(
  method: Method,
  ...[viewer, ...args]: Parameters<SocialDataService[Method]>
) {
  type Result = Awaited<ReturnType<SocialDataService[Method]>>;
  return queryOptions<Result, Error, Result, QueryKey>({
    queryKey: readQueryKey(method, viewer, ...args),
    gcTime: readPolicies[method].gcTime,
    staleTime: 0,
    retry: false,
  });
}

export const writePolicy = { retry: false, networkMode: 'always' } as const;
