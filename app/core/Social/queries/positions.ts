import { getSocialScope } from '../session';
import type { FetchOpenPositionForAssetOptions } from '../types';
import { socialQuery } from './socialQuery';

/** Keep the enriched wire result intact. Each observer selects its own projection. */
export const positionByIdOptions = (
  positionId: string,
  scope = getSocialScope(),
) => socialQuery('fetchPositionById', scope, { positionId });

export const openPositionForAssetOptions = (
  params: FetchOpenPositionForAssetOptions,
  scope = getSocialScope(),
) => socialQuery('fetchOpenPositionForAsset', scope, params);
