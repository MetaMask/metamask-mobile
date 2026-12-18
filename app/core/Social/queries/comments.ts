import { queryOptions, skipToken } from '@tanstack/react-query';
import { getSocialScope, socialScopeKey } from '../session';
import { cachePolicy } from './cachePolicy';

/** Only local writes populate this cache. The feed owns the rendered card type. */
export const pendingPostsOptions = <TCard>(scope = getSocialScope()) =>
  queryOptions<TCard[]>({
    queryKey: [...socialScopeKey(scope), 'pendingPosts'],
    queryFn: skipToken,
    ...cachePolicy.pendingPosts,
  });
