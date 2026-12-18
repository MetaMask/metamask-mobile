import { getSocialScope } from '../session/lifecycle';
import type { FetchOpenPositionForAssetOptions } from '../types';
import { readQueryOptions } from './queryOptions';

/** Keep the enriched wire result intact. Each observer selects its own projection. */
export const positionByIdOptions = (
  positionId: string,
  scope = getSocialScope(),
) => readQueryOptions('fetchPositionById', scope, { positionId });

export const openPositionForAssetOptions = (
  params: FetchOpenPositionForAssetOptions,
  scope = getSocialScope(),
) => readQueryOptions('fetchOpenPositionForAsset', scope, params);
