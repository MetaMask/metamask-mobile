import type { CollectiblesSocialApiResult } from './collectiblesSocialApiQuery.types';
import Engine from '../../../../../core/Engine';
import { useSocialCommand, type SocialCommandResult } from './useSocialCommand';

export function useCollectiblesSocialSetFollow(
  profileId: string,
): SocialCommandResult<boolean, CollectiblesSocialApiResult<'setFollow'>> {
  return useSocialCommand(
    async (scope, following: boolean) =>
      Engine.context.CollectiblesSocialApiDataService.setFollow(scope, {
        profileId,
        following,
      }),
    profileId,
  );
}
