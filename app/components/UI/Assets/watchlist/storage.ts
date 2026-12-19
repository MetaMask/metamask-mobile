import {
  array,
  create,
  defaulted,
  type Infer,
  literal,
  object,
  string,
} from '@metamask/superstruct';

import Engine from '../../../../core/Engine';
import StorageWrapper from '../../../../store/storage-wrapper';
import { getSessionProfileId } from '../../../../util/notifications/utils/get-session-profile-id';

const WatchlistBlobSchema = object({
  assets: defaulted(array(string()), () => []),
  version: defaulted(literal(1), () => 1 as const),
});

export type WatchlistBlob = Infer<typeof WatchlistBlobSchema>;

export const EMPTY_BLOB: WatchlistBlob = { assets: [], version: 1 };

const GET_ASSETS_WATCHLIST_ACTION =
  'AuthenticatedUserStorageService:getAssetsWatchlist' as const;
const SET_ASSETS_WATCHLIST_ACTION =
  'AuthenticatedUserStorageService:setAssetsWatchlist' as const;
const CLIENT_TYPE = 'mobile' as const;

/**
 * User storage answers 404 (`null` from the SDK) when the user has never saved
 * a watchlist. We remember that on the device so we don't ask again on every
 * launch, and only re-check on this slow schedule to pick up a watchlist saved
 * on another device.
 */
export const WATCHLIST_NOT_FOUND_RECHECK_MS = 24 * 60 * 60 * 1000;
export const WATCHLIST_NOT_FOUND_STORAGE_PREFIX =
  '@MetaMask:tokenWatchlistNotFound:';

const getNotFoundStorageKey = (profileId: string): string =>
  `${WATCHLIST_NOT_FOUND_STORAGE_PREFIX}${profileId}`;

const readNotFoundAt = async (profileId: string): Promise<number | null> => {
  try {
    const raw = await StorageWrapper.getItem(getNotFoundStorageKey(profileId));
    const value = raw == null ? NaN : Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
};

const markNotFound = async (profileId: string): Promise<void> => {
  try {
    await StorageWrapper.setItem(
      getNotFoundStorageKey(profileId),
      String(Date.now()),
      { emitEvent: false },
    );
  } catch {
    // Soft-fail: worst case we ask the server again next launch.
  }
};

const clearNotFound = async (profileId: string | undefined): Promise<void> => {
  if (!profileId) return;
  try {
    await StorageWrapper.removeItem(getNotFoundStorageKey(profileId));
  } catch {
    // Soft-fail.
  }
};

/**
 * Bumped after every successful write. A read captures it before its GET and
 * only records the "not found" marker if no write landed while the GET was in
 * flight, so a stale 404 can't re-mark a watchlist that now exists.
 */
let writeGeneration = 0;

export interface ReadFromTokenWatchListOptions {
  /**
   * Skip the on-device "no watchlist" marker and always ask user storage.
   * Required for read-modify-write so we never overwrite a watchlist that was
   * saved on another device since the last check.
   */
  bypassNotFoundCache?: boolean;
}

export async function readFromTokenWatchList({
  bypassNotFoundCache = false,
}: ReadFromTokenWatchListOptions = {}): Promise<WatchlistBlob> {
  const profileId = await getSessionProfileId();
  const notFoundAt = profileId ? await readNotFoundAt(profileId) : null;

  if (
    !bypassNotFoundCache &&
    notFoundAt !== null &&
    Date.now() - notFoundAt < WATCHLIST_NOT_FOUND_RECHECK_MS
  ) {
    return EMPTY_BLOB;
  }

  const generationAtStart = writeGeneration;
  const value = (await (Engine.controllerMessenger.call as CallableFunction)(
    GET_ASSETS_WATCHLIST_ACTION,
  )) as unknown;

  if (value === null || value === undefined) {
    // Mutation reads are followed by a write that creates the key, so only
    // normal reads record the marker. Skip it too if a write finished while
    // this GET was in flight: the 404 is already out of date.
    if (
      profileId &&
      !bypassNotFoundCache &&
      writeGeneration === generationAtStart
    ) {
      await markNotFound(profileId);
    }
    return EMPTY_BLOB;
  }

  if (notFoundAt !== null) {
    await clearNotFound(profileId);
  }
  return create(value, WatchlistBlobSchema);
}

export async function writeToTokenWatchList(
  blob: WatchlistBlob,
): Promise<void> {
  const validated = create(blob, WatchlistBlobSchema);
  await (Engine.controllerMessenger.call as CallableFunction)(
    SET_ASSETS_WATCHLIST_ACTION,
    validated,
    CLIENT_TYPE,
  );
  writeGeneration += 1;
  // The key now exists server-side, so future reads will be 200, not 404.
  await clearNotFound(await getSessionProfileId());
}
