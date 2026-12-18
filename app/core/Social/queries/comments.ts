import {
  queryOptions,
  skipToken,
  type QueryClient,
} from '@tanstack/react-query';
import { SocialApiError, SocialHttpError } from '../errors';
import type { CreateSwapCommentOptions, SwapCommentResponse } from '../types';
import { getSocialScope, isSocialReady, socialScopeKey } from '../session';
import { cachePolicy } from './cachePolicy';
import { feedPrefix } from './feed';
import { invalidateModerationStatus } from './moderation';
import { socialWritePolicy } from './socialQuery';

/** Only local writes populate this cache. The feed owns the rendered card type. */
export const pendingPostsOptions = <TCard>(scope = getSocialScope()) =>
  queryOptions<TCard[]>({
    queryKey: [...socialScopeKey(scope), 'pendingPosts'],
    queryFn: skipToken,
    ...cachePolicy.pendingPosts,
  });

/** A missing acknowledgement isn't a rejection. A conflict doesn't identify
 * the original comment, either. Only a confirmed UID can create a pin. */
export const isCommentSubmissionUnconfirmed = (error: unknown): boolean =>
  (error instanceof SocialApiError && error.dispatched) ||
  (error instanceof SocialHttpError &&
    (error.httpStatus === 409 || error.httpStatus >= 500));

export async function createSwapComment(
  client: QueryClient,
  body: CreateSwapCommentOptions,
  scope = getSocialScope(),
): Promise<SwapCommentResponse> {
  const cache = client.getMutationCache();
  const mutation = cache.build(client, {
    ...socialWritePolicy,
    mutationKey: [...socialScopeKey(scope), 'createSwapComment'],
    mutationFn: async () => {
      const { default: Engine } = await import('#app/core/Engine');
      if (!isSocialReady() || getSocialScope() !== scope) {
        throw new SocialApiError('auth', false);
      }
      const comment = await Engine.controllerMessenger.call(
        'SocialDataService:createSwapComment',
        scope,
        body,
      );
      if (typeof comment?.uid !== 'string' || !comment.uid.trim()) {
        throw new SocialApiError('decode', true);
      }
      return comment;
    },
  });
  try {
    const comment = await mutation.execute(undefined);
    if (scope !== getSocialScope()) {
      throw new SocialApiError('cancellation', true);
    }
    // All global, wallet/profile and token variants (including aliases).
    // A cold GET already in flight can otherwise settle after the write.
    const queryKey = feedPrefix(scope);
    client.cancelQueries({ queryKey }).catch(() => undefined);
    client
      .invalidateQueries({
        queryKey,
        refetchType: isSocialReady() ? 'active' : 'none',
      })
      .catch(() => undefined);
    return comment;
  } catch (error) {
    if (error instanceof SocialHttpError && error.httpStatus === 403) {
      invalidateModerationStatus(client, scope).catch(() => undefined);
    }
    throw error;
  } finally {
    mutation.destroy();
    cache.remove(mutation);
  }
}
