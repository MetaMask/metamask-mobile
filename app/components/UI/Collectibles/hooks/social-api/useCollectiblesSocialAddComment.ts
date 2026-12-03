import Engine from '../../../../../core/Engine';
import { useSocialCommand, type SocialCommandResult } from './useSocialCommand';
import type {
  CollectiblesSocialApiRequest,
  CollectiblesSocialApiResult,
} from './collectiblesSocialApiQuery.types';

export function useCollectiblesSocialAddComment(): SocialCommandResult<
  CollectiblesSocialApiRequest<'addComment'>,
  CollectiblesSocialApiResult<'addComment'>
> {
  return useSocialCommand(
    async (scope, request: CollectiblesSocialApiRequest<'addComment'>) =>
      Engine.context.CollectiblesSocialApiDataService.addComment(
        scope,
        request,
      ),
  );
}
