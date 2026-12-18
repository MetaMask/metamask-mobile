import {
  queryOptions,
  skipToken,
  type QueryClient,
} from '@tanstack/react-query';
import type { Position } from '../types';
import { cachePolicy } from '../queries/cachePolicy';
import { positionByIdOptions } from '../queries/positions';
import { scopeKey, getSocialScope } from '../session/lifecycle';
import { type SocialScope } from '../session/viewer';
import { isPosition, type SocialPositionEvent } from './normalizeFeedEvent';
import { acquireSocialRealtime } from './SocialRealtime';

interface LivePosition {
  patch?: SocialPositionEvent['data'];
  revisions: [string, number][];
}

// Revisions count edits to a card, not to the position shared by several cards.
// Retain one patch and only the most recently seen card IDs for each position.
const MAX_CARD_REVISIONS = 50;

export const livePositionOptions = (
  positionId: string,
  scope: SocialScope,
): ReturnType<typeof queryOptions<LivePosition>> =>
  queryOptions<LivePosition>({
    ...cachePolicy.position,
    queryKey: [...scopeKey(scope), 'livePosition', positionId],
    queryFn: skipToken,
  });

function applyLivePosition(
  client: QueryClient,
  scope: SocialScope,
  event: SocialPositionEvent,
  lastTradeAt?: number,
): void {
  const { feedItemId, revision, data } = event;
  const { queryKey } = livePositionOptions(data.positionId, scope);
  client.setQueryData(queryKey, (previous) => {
    const revisions = new Map(previous?.revisions);
    if (
      revision <= (revisions.get(feedItemId) ?? 0) ||
      data.lastTradeAt <
        Math.max(lastTradeAt ?? 0, previous?.patch?.lastTradeAt ?? 0)
    ) {
      return undefined;
    }
    revisions.delete(feedItemId);
    revisions.set(feedItemId, revision);
    return {
      revisions: [...revisions].slice(-MAX_CARD_REVISIONS),
      patch:
        previous?.patch && previous.patch.lastTradeAt >= (lastTradeAt ?? 0)
          ? { ...previous.patch, ...data }
          : data,
    };
  });
}

export function mergeLivePosition(
  base: Position | undefined,
  patch: LivePosition['patch'],
): Position | undefined {
  if (!patch || (base && base.lastTradeAt > patch.lastTradeAt)) {
    return base;
  }
  if (base) {
    return { ...base, ...patch };
  }
  // A partial event arriving before the initial HTTP response isn't a position.
  return isPosition(patch) ? patch : undefined;
}

/** A socket update never changes the HTTP query's freshness or ownership. */
export function acquireLivePosition({
  client,
  positionId,
  scope,
  snapshotTime,
  returning,
  liveSnapshot,
  refetch,
}: {
  client: QueryClient;
  positionId: string;
  scope: SocialScope;
  snapshotTime?: number;
  returning: boolean;
  liveSnapshot: boolean;
  refetch: (options: { cancelRefetch: false }) => Promise<{
    data?: Position | null;
    isSuccess: boolean;
  }>;
}): () => void {
  const liveKey = livePositionOptions(positionId, scope).queryKey;
  const httpKey = positionByIdOptions(positionId, scope).queryKey;
  const { dataUpdateCount, errorUpdateCount } =
    client.getQueryState(httpKey) ?? {};
  const initialVersion = client.getQueryState(liveKey)?.dataUpdateCount;
  let initial = true;
  let released = false;

  const reconcile = async (onReturn: boolean): Promise<void> => {
    const version = onReturn
      ? initialVersion
      : client.getQueryState(liveKey)?.dataUpdateCount;
    const http = client.getQueryState(httpKey);
    // Enabling a stale observer can already have completed a fetch while the
    // socket was connecting. In-flight reads are shared via cancelRefetch.
    const alreadyFetched =
      onReturn &&
      http &&
      (http.dataUpdateCount !== dataUpdateCount ||
        http.errorUpdateCount !== errorUpdateCount);
    if (!alreadyFetched && http?.fetchStatus !== 'fetching') {
      // A socket gap requires new HTTP data even inside the service's TTL.
      // The disabled snapshot observer must still be refetched explicitly.
      await client.invalidateQueries({
        queryKey: httpKey,
        exact: true,
        refetchType: 'none',
      });
      if (released || scope !== getSocialScope()) return;
    }
    const { data, isSuccess } = alreadyFetched
      ? { data: http.data, isSuccess: http.status === 'success' }
      : await refetch({ cancelRefetch: false });
    if (
      !isSuccess ||
      released ||
      scope !== getSocialScope() ||
      version !== client.getQueryState(liveKey)?.dataUpdateCount
    ) {
      return;
    }
    // A successful catch-up supersedes earlier edits at the same fill time,
    // never a newer fill. Retain the revision ledger to reject replays.
    client.setQueryData(liveKey, (current) =>
      current?.patch && (!data || data.lastTradeAt >= current.patch.lastTradeAt)
        ? { revisions: current.revisions }
        : undefined,
    );
  };

  const release = acquireSocialRealtime('all', {
    onPosition: (event) => {
      if (event.data.positionId === positionId) {
        const http = client.getQueryData(httpKey);
        applyLivePosition(
          client,
          scope,
          event,
          Math.max(http?.lastTradeAt ?? 0, snapshotTime ?? 0),
        );
      }
    },
    onStatus: (status) => {
      // The first live signal after focus doubles as the reconnect signal.
      if (
        (initial && returning) ||
        (!initial && status === 'live') ||
        (initial && liveSnapshot && status === 'unavailable')
      ) {
        reconcile(initial && returning).catch(() => undefined);
      }
      initial = false;
    },
  });
  return () => {
    released = true;
    release();
  };
}
