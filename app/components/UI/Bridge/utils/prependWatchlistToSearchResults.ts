import type { CaipAssetType } from '@metamask/utils';

import type { BridgeToken } from '../types';
import { normalizeEvmAssetId } from './tokenUtils';

const getBridgeTokenAssetKey = (token: BridgeToken): string => {
  const assetId = (token as BridgeToken & { assetId?: CaipAssetType }).assetId;
  if (assetId) {
    return normalizeEvmAssetId(assetId);
  }

  return `${String(token.chainId)}:${token.address.toLowerCase()}`;
};

const fillMissingFields = (
  preferred: BridgeToken,
  fallback: BridgeToken,
): BridgeToken => {
  const merged: Record<string, unknown> = { ...fallback };
  for (const [key, value] of Object.entries(preferred)) {
    if (value !== undefined) {
      merged[key] = value;
    }
  }
  return merged as unknown as BridgeToken;
};

/**
 * Prepends watchlist row matches ahead of default swap search results, deduping
 * by asset id so watchlist ordering wins when the same token appears in both.
 * Fields the watchlist row leaves undefined (e.g. `rwaData`, `securityData`)
 * are filled from the matching search result.
 */
export const prependWatchlistToSearchResults = (
  watchlistMatches: readonly BridgeToken[],
  searchResults: readonly BridgeToken[],
): BridgeToken[] => {
  const mergedByAssetKey = new Map<string, BridgeToken>();
  const unmergedWatchlistKeys = new Set<string>();

  for (const token of watchlistMatches) {
    const assetKey = getBridgeTokenAssetKey(token);
    if (mergedByAssetKey.has(assetKey)) {
      continue;
    }

    mergedByAssetKey.set(assetKey, token);
    unmergedWatchlistKeys.add(assetKey);
  }

  for (const token of searchResults) {
    const assetKey = getBridgeTokenAssetKey(token);
    const existing = mergedByAssetKey.get(assetKey);

    if (!existing) {
      mergedByAssetKey.set(assetKey, token);
      continue;
    }

    if (unmergedWatchlistKeys.delete(assetKey)) {
      mergedByAssetKey.set(assetKey, fillMissingFields(existing, token));
    }
  }

  return [...mergedByAssetKey.values()];
};
