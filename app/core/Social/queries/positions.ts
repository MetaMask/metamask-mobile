import { queryOptions } from '@tanstack/react-query';
import type { FetchOpenPositionForAssetOptions } from '../client/endpoints';
import { socialScopeKey, getSocialScope } from '../session';
import { socialApiClient } from '../client/instance';
import { assertCurrent } from './assertCurrent';
import { cachePolicy } from './cachePolicy';
import { socialRead } from './requestPolicy';

/** Keep the enriched wire result intact. Each observer selects its own projection. */
export const positionByIdOptions = (
  positionId: string,
  scope = getSocialScope(),
) =>
  queryOptions({
    queryKey: [...socialScopeKey(scope), 'position', positionId] as const,
    ...cachePolicy.position,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return socialApiClient.fetchPositionById({ positionId }, options);
    }),
  });

export const openPositionForAssetOptions = (
  params: FetchOpenPositionForAssetOptions,
  scope = getSocialScope(),
) =>
  queryOptions({
    queryKey: [
      ...socialScopeKey(scope),
      'openPositionForAsset',
      params,
    ] as const,
    ...cachePolicy.position,
    ...socialRead(async (options) => {
      assertCurrent(scope);
      return socialApiClient.fetchOpenPositionForAsset(params, options);
    }),
  });
