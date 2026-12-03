import Engine from '../../../../../core/Engine';
import { useSocialCommand, type SocialCommandResult } from './useSocialCommand';
import type {
  CollectiblesSocialApiRequest,
  CollectiblesSocialApiResult,
} from './collectiblesSocialApiQuery.types';

export function useCollectiblesSocialShareCards(): SocialCommandResult<
  CollectiblesSocialApiRequest<'shareCards'>,
  CollectiblesSocialApiResult<'shareCards'>
> {
  return useSocialCommand(
    async (scope, request: CollectiblesSocialApiRequest<'shareCards'>) =>
      Engine.context.CollectiblesSocialApiDataService.shareCards(
        scope,
        request,
      ),
  );
}
