import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CaipAssetType } from '@metamask/utils';

import { syncPriceAlertsWatchlistMirror } from '../../PriceAlerts/syncWatchlistMirror';
import {
  EMPTY_BLOB,
  readFromTokenWatchList,
  type WatchlistBlob,
  writeToTokenWatchList,
} from '../storage';
import { createAsyncBatcher } from '../utils/createAsyncBatcher';
import type { WatchlistTokenMetadata } from '../utils/getTokens';
import { tokenWatchlistQueryKeys } from './watchlist-query-keys';

export type WatchlistAddEntry = CaipAssetType | WatchlistTokenMetadata;
export type WatchlistAddInput = WatchlistAddEntry | WatchlistAddEntry[];
export type WatchlistRemoveInput = CaipAssetType | CaipAssetType[];
export type WatchlistUpdateListInput = CaipAssetType[];

/**
 * Discriminated-union op fed into the shared {@link tokenWatchlistBatcher}.
 * Every mutation hook tags its interaction with one of these so the
 * batcher can reduce add/remove/replace operations against the same
 * blob snapshot in submission order.
 */
export type WatchlistOp =
  | { kind: 'add'; ids: string[] }
  | { kind: 'remove'; ids: string[] }
  | { kind: 'replace'; list: string[] };

interface WatchlistMutationContext {
  prevBlob: WatchlistBlob | undefined;
  prevHydrated: WatchlistTokenMetadata[] | undefined;
  prevHydratedUpdatedAt: number | undefined;
}

const toStrings = (input: readonly CaipAssetType[]): string[] =>
  input.map(String);

const asArray = <T>(value: T | T[]): T[] =>
  Array.isArray(value) ? value : [value];

const toAddedAssetIds = (input: WatchlistAddInput): string[] =>
  asArray<WatchlistAddEntry>(input).map((entry) =>
    typeof entry === 'string' ? entry : String(entry.assetId),
  );

const toAddedTokens = (input: WatchlistAddInput): WatchlistTokenMetadata[] =>
  asArray<WatchlistAddEntry>(input).filter(
    (entry): entry is WatchlistTokenMetadata => typeof entry !== 'string',
  );

const mergeAssets = (
  base: readonly string[],
  additions: readonly string[],
): string[] => Array.from(new Set([...base, ...additions]));

const filterAssets = (
  base: readonly string[],
  removals: readonly string[],
): string[] => {
  const removeLower = new Set(removals.map((id) => id.toLowerCase()));
  return base.filter((id) => !removeLower.has(id.toLowerCase()));
};

/**
 * Blob cache is only populated when `useTokenWatchlist` is mounted (e.g. TDP
 * star). List surfaces use the hydrated query alone, so fall back to hydrated
 * asset IDs when the blob cache has never been read.
 */
const resolveOptimisticBaseAssets = (
  prevBlob: WatchlistBlob | undefined,
  prevHydrated: WatchlistTokenMetadata[] | undefined,
): readonly string[] => {
  if (prevBlob !== undefined) {
    return prevBlob.assets;
  }
  if (prevHydrated !== undefined && prevHydrated.length > 0) {
    return prevHydrated.map((token) => String(token.assetId));
  }
  return EMPTY_BLOB.assets;
};

/**
 * Reconcile the hydrated token list against the optimistically updated blob
 * IDs. Removes dropped IDs immediately and reorders survivors to match the
 * blob. IDs not yet present in the hydrated cache (e.g. a freshly added
 * asset before `getTokens` resolves) are omitted until the settled refetch.
 */
const applyOptimisticToHydrated = (
  hydrated: readonly WatchlistTokenMetadata[],
  newAssetIds: readonly string[],
): WatchlistTokenMetadata[] => {
  const byId = new Map(
    hydrated.map((token) => [String(token.assetId).toLowerCase(), token]),
  );

  return newAssetIds
    .map((id) => byId.get(id.toLowerCase()))
    .filter((token): token is WatchlistTokenMetadata => token !== undefined);
};

const applyOp = (acc: string[], op: WatchlistOp): string[] => {
  switch (op.kind) {
    case 'add':
      return mergeAssets(acc, op.ids);
    case 'remove':
      return filterAssets(acc, op.ids);
    case 'replace':
      return [...op.list];
  }
};

/**
 * Single module-level batcher shared by every watchlist mutation hook. On a trailing-edge flush the processor reads the persisted blob once, folds every accumulated op against it in submission order, and writes the result back. This lets a burst of taps from different hooks collapse into a single read-modify-write, lets a toggle (add A then remove A) within the debounce window cancel out naturally, and lets a drag-and-drop `replace` overwrite any add/remove ops submitted before it in the same batch.
 */
export const tokenWatchlistBatcher = createAsyncBatcher<WatchlistOp>(
  async (ops) => {
    // Always ask the server: the "no watchlist" device marker may be stale if
    // the user saved a watchlist on another device since our last check.
    const current = await readFromTokenWatchList({ bypassNotFoundCache: true });
    const nextAssets = ops.reduce<string[]>(
      (acc, op) => applyOp(acc, op),
      [...current.assets],
    );
    await writeToTokenWatchList({
      ...current,
      assets: nextAssets,
    });
    // Soft-fail mirror — never rolls back a successful real-watchlist write.
    await syncPriceAlertsWatchlistMirror(current.assets, nextAssets);
  },
);

interface InvalidateOnSettledOptions {
  /** Refetch the ID blob from storage. Defaults to true. */
  blob?: boolean;
  /** Refetch enriched tokens via the Token API. Defaults to true. */
  hydrated?: boolean;
}

export interface WatchlistMutationHookOptions<TInput> {
  /**
   * Hook-level success callback wired into React Query's `useMutation`
   * options. Unlike mutate-level callbacks, this still fires if the calling
   * component unmounts before the batched write settles.
   */
  onSuccess?: (input: TInput) => void;
}

const useWatchlistMutation = <TInput>({
  applyOptimistic,
  optimisticTokens,
  toOp,
  invalidateOnSettled = { blob: true, hydrated: true },
  shouldInvalidateHydrated,
  onSuccess,
}: {
  applyOptimistic: (current: readonly string[], input: TInput) => string[];
  optimisticTokens?: (input: TInput) => readonly WatchlistTokenMetadata[];
  toOp: (input: TInput) => WatchlistOp;
  invalidateOnSettled?: InvalidateOnSettledOptions;
  shouldInvalidateHydrated?: (input: TInput) => boolean;
  onSuccess?: (input: TInput) => void;
}) => {
  const queryClient = useQueryClient();

  return useMutation<void, Error, TInput, WatchlistMutationContext>({
    mutationKey: tokenWatchlistQueryKeys.all,
    mutationFn: (input) => tokenWatchlistBatcher.submit(toOp(input)),
    onMutate: async (input) => {
      await queryClient.cancelQueries({
        queryKey: tokenWatchlistQueryKeys.blob,
      });
      await queryClient.cancelQueries({
        queryKey: tokenWatchlistQueryKeys.hydrated,
      });

      const prevBlob = queryClient.getQueryData<WatchlistBlob>(
        tokenWatchlistQueryKeys.blob,
      );
      const prevHydratedState = queryClient.getQueryState<
        WatchlistTokenMetadata[]
      >(tokenWatchlistQueryKeys.hydrated);
      const prevHydrated = prevHydratedState?.data;
      const prevHydratedUpdatedAt = prevHydratedState?.dataUpdatedAt;
      const nextAssets = applyOptimistic(
        resolveOptimisticBaseAssets(prevBlob, prevHydrated),
        input,
      );

      queryClient.setQueryData<WatchlistBlob>(
        tokenWatchlistQueryKeys.blob,
        () => ({
          assets: nextAssets,
          version: 1,
        }),
      );
      queryClient.setQueryData<WatchlistTokenMetadata[]>(
        tokenWatchlistQueryKeys.hydrated,
        (old) => {
          if (old === undefined) {
            return old;
          }
          const tokens = [...(optimisticTokens?.(input) ?? []), ...old];
          return applyOptimisticToHydrated(tokens, nextAssets);
        },
        // Keep the confirmed read time so a pending write cannot renew the
        // persisted snapshot's TTL.
        prevHydratedUpdatedAt !== undefined
          ? { updatedAt: prevHydratedUpdatedAt }
          : undefined,
      );

      return { prevBlob, prevHydrated, prevHydratedUpdatedAt };
    },
    onSuccess: (_data, input) => {
      onSuccess?.(input);
    },
    onError: (_err, _vars, ctx) => {
      // If the query cache was cleared/purged mid-write, do not resurrect the
      // previous session's data.
      if (
        queryClient.getQueryData(tokenWatchlistQueryKeys.blob) === undefined ||
        (ctx?.prevHydrated !== undefined &&
          queryClient.getQueryData(tokenWatchlistQueryKeys.hydrated) ===
            undefined)
      ) {
        return;
      }
      if (ctx?.prevBlob !== undefined) {
        queryClient.setQueryData(tokenWatchlistQueryKeys.blob, ctx.prevBlob);
      } else {
        // onMutate seeds blob when the cache was cold; drop it on rollback.
        queryClient.removeQueries({ queryKey: tokenWatchlistQueryKeys.blob });
      }
      if (ctx?.prevHydrated !== undefined) {
        queryClient.setQueryData(
          tokenWatchlistQueryKeys.hydrated,
          ctx.prevHydrated,
          ctx.prevHydratedUpdatedAt !== undefined
            ? { updatedAt: ctx.prevHydratedUpdatedAt }
            : undefined,
        );
      }
    },
    onSettled: (_data, _error, input, ctx) => {
      if (invalidateOnSettled.blob !== false || ctx?.prevBlob === undefined) {
        void queryClient.invalidateQueries({
          queryKey: tokenWatchlistQueryKeys.blob,
        });
      }
      const shouldInvalidate =
        invalidateOnSettled.hydrated !== false &&
        (shouldInvalidateHydrated?.(input) ?? true);
      if (shouldInvalidate) {
        void queryClient.invalidateQueries({
          queryKey: tokenWatchlistQueryKeys.hydrated,
        });
      }
    },
  });
};

/**
 * Append one or more {@link WatchlistAddEntry} to the watchlist. Performs
 * optimistic cache updates with rollback and enqueues an `add` op into
 * the shared {@link tokenWatchlistBatcher}.
 */
export const useTokenWatchlistAddItemMutation = <
  TInput extends WatchlistAddInput = WatchlistAddInput,
>(
  options?: WatchlistMutationHookOptions<TInput>,
) => {
  const queryClient = useQueryClient();

  return useWatchlistMutation<TInput>({
    applyOptimistic: (current, input) =>
      mergeAssets(current, toAddedAssetIds(input)),
    optimisticTokens: toAddedTokens,
    toOp: (input) => ({ kind: 'add', ids: toAddedAssetIds(input) }),
    // Blob is already correct after onMutate; hydrated needs getTokens for metadata.
    invalidateOnSettled: { blob: false, hydrated: true },
    shouldInvalidateHydrated: (input) => {
      const blob = queryClient.getQueryData<WatchlistBlob>(
        tokenWatchlistQueryKeys.blob,
      );
      // Cold blob cache: still refetch so newly added metadata can load.
      if (blob === undefined) {
        return true;
      }
      const addedIds = toAddedAssetIds(input);
      // Skip refetch if every added id was already removed (quick toggle).
      return addedIds.some((id) =>
        blob.assets.some((asset) => asset.toLowerCase() === id.toLowerCase()),
      );
    },
    onSuccess: options?.onSuccess,
  });
};

/**
 * Remove one or more `CaipAssetType` ids from the watchlist. Mirrors
 * {@link useTokenWatchlistAddItemMutation} but enqueues a `remove` op.
 */
export const useTokenWatchlistRemoveItemMutation = <
  TInput extends WatchlistRemoveInput = WatchlistRemoveInput,
>(
  options?: WatchlistMutationHookOptions<TInput>,
) =>
  useWatchlistMutation<TInput>({
    applyOptimistic: (current, input) =>
      filterAssets(current, toStrings(asArray<CaipAssetType>(input))),
    toOp: (input) => ({
      kind: 'remove',
      ids: toStrings(asArray<CaipAssetType>(input)),
    }),
    // Optimistic blob + hydrated updates are sufficient; no Token API refetch.
    invalidateOnSettled: { blob: false, hydrated: false },
    onSuccess: options?.onSuccess,
  });

/**
 * Replace the user's full watchlist ordering. Intended for drag-and-drop
 * reordering surfaces; the enqueued `replace` op overwrites any
 * add/remove ops that landed before it in the same batch.
 */
export const useTokenWatchlistUpdateListMutation = () =>
  useWatchlistMutation<WatchlistUpdateListInput>({
    applyOptimistic: (_current, input) => toStrings(input),
    toOp: (input) => ({ kind: 'replace', list: toStrings(input) }),
    // Reorder only shuffles cached metadata; no Token API refetch.
    invalidateOnSettled: { blob: false, hydrated: false },
  });
