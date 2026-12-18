import { queryOptions, type QueryClient } from '@tanstack/react-query';
import type {
  SocialAppealRequest,
  SocialAppealResponse,
} from '../client/endpoints';
import { SocialHttpError } from '../client/SocialApiError';
import type {
  BlockOptions,
  FetchBlockedListOptions,
  UnblockProfileOptions,
} from '../client/types';
import {
  socialScopeKey,
  getSocialScope,
  isSocialReady,
  onSocialSessionReset,
  type SocialScope,
} from '../session';
import { socialApiClient } from '../client/instance';
import { assertCurrent } from './assertCurrent';
import { cachePolicy } from './cachePolicy';
import { feedPrefix, sharedPostOptions } from './feed';
import {
  requestOptions,
  socialRead,
  socialRequestPolicy,
  socialWritePolicy,
} from './requestPolicy';

export const moderationPrefix = (scope = getSocialScope()) =>
  [...socialScopeKey(scope), 'moderation'] as const;

export const moderationStatusOptions = (scope = getSocialScope()) =>
  queryOptions({
    queryKey: [...moderationPrefix(scope), 'status'] as const,
    ...cachePolicy.moderation,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return socialApiClient.fetchModerationStatus(options);
    }),
  });

export async function invalidateModerationStatus(
  client: QueryClient,
  scope = getSocialScope(),
): Promise<void> {
  if (scope === getSocialScope()) {
    const { queryKey } = moderationStatusOptions(scope);
    // Invalidation alone can reuse a cold GET that predates the denial.
    client.cancelQueries({ queryKey }).catch(() => undefined);
    await client.invalidateQueries({
      queryKey,
      refetchType: isSocialReady() ? 'active' : 'none',
    });
  }
}

type BlockListKind = 'profiles' | 'comments';

interface BlockChange {
  id: string;
  blocked: boolean;
  pending: boolean;
}

// A cold optimistic change is not evidence that the viewer's list has loaded.
interface BlockList {
  serverIds?: string[];
  changes: BlockChange[];
}

export function blockedIds(list?: BlockList): ReadonlySet<string> {
  const ids = new Set(list?.serverIds);
  for (const change of list?.changes ?? []) {
    // Only the profile button flips optimistically on unblock. Don't reveal
    // previously suppressed feed or shared-post rows until the DELETE succeeds.
    if (change.blocked || change.pending) {
      ids.add(change.id);
    } else {
      ids.delete(change.id);
    }
  }
  return ids;
}

/** One aggregate read, one deadline for all pages. The server fixes the page size at 250. */
async function readBlockedIds(
  kind: BlockListKind,
  scope: SocialScope,
  signal: AbortSignal,
): Promise<string[]> {
  const options = requestOptions(signal);
  const ids: string[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page++) {
    assertCurrent(scope);
    const params: FetchBlockedListOptions | undefined = cursor
      ? { cursor }
      : undefined;
    if (kind === 'profiles') {
      const result = await socialApiClient.fetchBlockedProfiles(
        params,
        options,
      );
      ids.push(...result.items.map(({ profile }) => profile.profileId));
      cursor = result.cursor;
    } else {
      const result = await socialApiClient.fetchBlockedContent(params, options);
      for (const item of result.items) {
        if (item.type === 'comment') {
          ids.push(item.id);
        }
      }
      cursor = result.cursor;
    }
    if (!cursor) {
      break;
    }
  }
  return ids;
}

export const blockListOptions = (
  kind: BlockListKind,
  scope = getSocialScope(),
) =>
  queryOptions({
    queryKey: [...moderationPrefix(scope), 'allIds', kind] as const,
    ...cachePolicy.moderation,
    ...socialRequestPolicy,
    queryFn: async ({ signal, client, queryKey }): Promise<BlockList> => {
      const serverIds = await readBlockedIds(kind, scope, signal);
      // A lagging replica must not undo an acknowledged write. Drop each
      // override independently once a post-write read agrees with it.
      const previous = client.getQueryData<BlockList>(queryKey);
      const changes = (previous?.changes ?? []).filter(
        ({ id, pending, blocked }) =>
          pending || serverIds.includes(id) !== blocked,
      );
      return { serverIds, changes };
    },
  });

type BlockIntent = { block: BlockOptions } | { unblock: UnblockProfileOptions };

/** Reject duplicate taps across screens; isolate rollback to the one target. */
export async function changeSocialBlock(
  client: QueryClient,
  intent: BlockIntent,
  scope = getSocialScope(),
): Promise<boolean> {
  const blocking = 'block' in intent;
  const target = blocking ? intent.block : intent.unblock;
  const { profileId } = target;
  const commentId = blocking ? intent.block.commentId : undefined;
  const id =
    profileId ?? commentId ?? (blocking ? intent.block.replyId : undefined);
  if (
    !id ||
    profileId === scope.profileId ||
    scope !== getSocialScope() ||
    !isSocialReady()
  ) {
    return false;
  }
  const kind = profileId ? 'profiles' : 'comments';
  const mutationKey = [
    ...moderationPrefix(scope),
    'block',
    profileId || commentId ? kind : 'replies',
    id,
  ];
  if (client.isMutating({ mutationKey })) {
    return false;
  }

  const { queryKey } = blockListOptions(kind, scope);
  const previous = client
    .getQueryData(queryKey)
    ?.changes.find((change) => change.id === id);
  const update = (change?: BlockChange): void => {
    if (scope !== getSocialScope() || (!profileId && !commentId)) {
      return;
    }
    // TanStack cancels synchronously. Cancel before patching so a stale GET
    // (or a later cancellation reverting to its snapshot) cannot undo a write.
    client.cancelQueries({ queryKey }).catch(() => undefined);
    client.setQueryData(
      queryKey,
      (list) => {
        const changes = (list?.changes ?? []).filter((item) => item.id !== id);
        if (change) {
          changes.push(change);
        }
        return { serverIds: list?.serverIds, changes };
      },
      { updatedAt: client.getQueryState(queryKey)?.dataUpdatedAt ?? 0 },
    );
  };

  const controller = new AbortController();
  const release = onSocialSessionReset(() => controller.abort());
  const cache = client.getMutationCache();
  const mutation = cache.build(client, {
    ...socialWritePolicy,
    mutationKey,
    mutationFn: async () => {
      assertCurrent(scope);
      const options = { signal: controller.signal };
      return blocking
        ? socialApiClient.block(intent.block, options)
        : socialApiClient.unblockProfile(intent.unblock, options);
    },
  });
  update({ id, blocked: blocking, pending: true });
  try {
    await mutation.execute(undefined);
  } catch (error) {
    if (scope !== getSocialScope()) {
      return false;
    }
    update(previous);
    client
      .invalidateQueries({
        queryKey,
        refetchType: isSocialReady() ? 'active' : 'none',
      })
      .catch(() => undefined);
    if (error instanceof SocialHttpError && error.httpStatus === 403) {
      invalidateModerationStatus(client, scope).catch(() => undefined);
    }
    throw error;
  } finally {
    release();
    mutation.destroy();
    cache.remove(mutation);
  }

  if (scope !== getSocialScope()) {
    return false;
  }
  update({ id, blocked: blocking, pending: false });
  const keys = [
    [...moderationPrefix(scope), 'allIds'],
    feedPrefix(scope),
    commentId
      ? sharedPostOptions(commentId, scope).queryKey
      : [...socialScopeKey(scope), 'sharedPost'],
  ];
  for (const key of keys) {
    client
      .invalidateQueries({
        queryKey: key,
        refetchType: isSocialReady() ? 'active' : 'none',
      })
      .catch(() => undefined);
  }
  return true;
}

export const SOCIAL_APPEAL_EMAIL_MAX_LENGTH = 254;
export const SOCIAL_APPEAL_DESCRIPTION_MAX_LENGTH = 5000;

export async function submitSocialAppeal(
  client: QueryClient,
  body: SocialAppealRequest,
  signal: AbortSignal,
  scope: SocialScope = getSocialScope(),
): Promise<SocialAppealResponse> {
  const cache = client.getMutationCache();
  const mutation = cache.build(client, {
    ...socialWritePolicy,
    mutationKey: [...moderationPrefix(scope), 'appeal'],
    mutationFn: async () => {
      assertCurrent(scope);
      return socialApiClient.submitSocialAppeal(body, { signal });
    },
  });
  try {
    return await mutation.execute(undefined);
  } catch (error) {
    if (error instanceof SocialHttpError && error.httpStatus === 403) {
      invalidateModerationStatus(client, scope).catch(() => undefined);
    }
    throw error;
  } finally {
    // Support details and the ticket ID are not reusable data.
    mutation.destroy();
    cache.remove(mutation);
  }
}
