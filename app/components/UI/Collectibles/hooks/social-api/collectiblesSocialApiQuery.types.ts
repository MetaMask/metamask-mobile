import type { CollectiblesSocialApiClient } from '../../services/clients/CollectiblesSocialApi.types';

export type CollectiblesSocialApiRequest<
  Key extends keyof CollectiblesSocialApiClient,
> = Parameters<CollectiblesSocialApiClient[Key]>[0];
export type CollectiblesSocialApiResult<
  Key extends keyof CollectiblesSocialApiClient,
> = Awaited<ReturnType<CollectiblesSocialApiClient[Key]>>;
