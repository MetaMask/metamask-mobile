import {
  queryOptions,
  skipToken,
  type QueryClient,
} from '@tanstack/react-query';
import { SocialApiError, SocialHttpError } from '../client/SocialApiError';
import type {
  CreateSwapCommentOptions,
  SwapCommentResponse,
} from '../client/types';
import {
  getSocialScope,
  isSocialReady,
  onSocialSessionReset,
  socialScopeKey,
} from '../session';
import { socialApiClient } from '../client/instance';
import { cachePolicy } from './cachePolicy';
import { feedPrefix } from './feed';
import { invalidateModerationStatus } from './moderation';
import { requestOptions, socialWritePolicy } from './requestPolicy';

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
  const controller = new AbortController();
  const release = onSocialSessionReset(() => controller.abort());
  const cache = client.getMutationCache();
  const mutation = cache.build(client, {
    ...socialWritePolicy,
    mutationKey: [...socialScopeKey(scope), 'createSwapComment'],
    mutationFn: async () => {
      if (!isSocialReady() || getSocialScope() !== scope) {
        throw new SocialApiError('auth', false, Date.now());
      }
      const options = requestOptions(controller.signal);
      const comment = await socialApiClient.createSwapComment(body, options);
      if (typeof comment?.uid !== 'string' || !comment.uid.trim()) {
        throw new SocialApiError(
          'decode',
          true,
          options.deadline ?? Date.now(),
        );
      }
      return comment;
    },
  });
  try {
    const comment = await mutation.execute(undefined);
    if (scope !== getSocialScope()) {
      throw new SocialApiError('cancellation', true, Date.now());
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
    release();
    mutation.destroy();
    cache.remove(mutation);
  }
}
