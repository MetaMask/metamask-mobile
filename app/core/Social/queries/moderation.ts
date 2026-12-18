import {
  CancelledError,
  queryOptions,
  type QueryClient,
} from '@tanstack/react-query';
import { SocialHttpError } from '../errors';
import type {
  BlockOptions,
  FetchBlockedListOptions,
  SocialAppealRequest,
  SocialAppealResponse,
  UnblockProfileOptions,
} from '../types';
import { scopeKey, getSocialScope, isSocialReady } from '../session/lifecycle';
import { type SocialScope } from '../session/viewer';
import { assertCurrentScope } from '../session/assertCurrentScope';
import { cachePolicy } from './cachePolicy';
import { feedPrefix, sharedPostOptions } from './feed';
import { readQueryOptions, writePolicy } from './queryOptions';

export const moderationPrefix = (scope = getSocialScope()) =>
  [...scopeKey(scope), 'moderation'] as const;

export const moderationStatusOptions = (scope = getSocialScope()) =>
  readQueryOptions('fetchModerationStatus', scope);

export async function invalidateModerationStatus(
  client: QueryClient,
  scope = getSocialScope(),
): Promise<void> {
  if (scope !== getSocialScope()) return;
  const { queryKey } = moderationStatusOptions(scope);
  const status = client.getQueryCache().find({ queryKey });
  if (status?.state.fetchStatus === 'fetching') {
    // Cancelling the UI query leaves the service GET alive. Let it settle so
    // the post-denial refresh cannot deduplicate against that older request.
    await status.promise?.catch(() => undefined);
    if (scope !== getSocialScope()) return;
  }
  await client.invalidateQueries({
    queryKey,
    refetchType: isSocialReady() ? 'active' : 'none',
  });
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

/** The server fixes the page size at 250. Stop following cursors on cancellation. */
async function readBlockedIds(
  kind: BlockListKind,
  scope: SocialScope,
  signal: AbortSignal,
): Promise<string[]> {
  const { default: Engine } = await import('#app/core/Engine');
  const ids: string[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page++) {
    if (signal.aborted) throw new CancelledError();
    assertCurrentScope(scope);
    const params: FetchBlockedListOptions = cursor ? { cursor } : {};
    if (kind === 'profiles') {
      const result = await Engine.controllerMessenger.call(
        'SocialDataService:fetchBlockedProfiles',
        scope,
        params,
      );
      ids.push(...result.items.map(({ profile }) => profile.profileId));
      cursor = result.cursor;
    } else {
      const result = await Engine.controllerMessenger.call(
        'SocialDataService:fetchBlockedContent',
        scope,
        params,
      );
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
    retry: false,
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

  const cache = client.getMutationCache();
  const mutation = cache.build(client, {
    ...writePolicy,
    mutationKey,
    mutationFn: async () => {
      const { default: Engine } = await import('#app/core/Engine');
      assertCurrentScope(scope);
      return blocking
        ? Engine.controllerMessenger.call(
            'SocialDataService:block',
            scope,
            intent.block,
          )
        : Engine.controllerMessenger.call(
            'SocialDataService:unblockProfile',
            scope,
            intent.unblock,
          );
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
      : [...scopeKey(scope), 'sharedPost'],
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
  scope: SocialScope = getSocialScope(),
): Promise<SocialAppealResponse> {
  const cache = client.getMutationCache();
  const mutation = cache.build(client, {
    ...writePolicy,
    mutationKey: [...moderationPrefix(scope), 'appeal'],
    mutationFn: async () => {
      const { default: Engine } = await import('#app/core/Engine');
      assertCurrentScope(scope);
      return Engine.controllerMessenger.call(
        'SocialDataService:submitSocialAppeal',
        scope,
        body,
      );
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
