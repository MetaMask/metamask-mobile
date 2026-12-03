import Engine from '../../../../../core/Engine';
import { useSocialCommand, type SocialCommandResult } from './useSocialCommand';
import type {
  CollectiblesSocialApiRequest,
  CollectiblesSocialApiResult,
} from './collectiblesSocialApiQuery.types';

export function useCollectiblesSocialSetReaction(): SocialCommandResult<
  CollectiblesSocialApiRequest<'setReaction'>,
  CollectiblesSocialApiResult<'setReaction'>
> {
  return useSocialCommand(
    async (scope, request: CollectiblesSocialApiRequest<'setReaction'>) =>
      Engine.context.CollectiblesSocialApiDataService.setReaction(
        scope,
        request,
      ),
  );
}
