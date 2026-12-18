import type { CollectiblesApiClient } from '../../services/clients/CollectiblesApi.types';

type Method = Exclude<keyof CollectiblesApiClient, 'signingEnabled'>;
export type CollectiblesApiRequest<Key extends Method> = Parameters<
  CollectiblesApiClient[Key]
>[0];
export type CollectiblesApiResult<Key extends Method> = Awaited<
  ReturnType<CollectiblesApiClient[Key]>
>;
export interface CollectiblesQueryOptions {
  enabled?: boolean;
  subscribed?: boolean;
}
