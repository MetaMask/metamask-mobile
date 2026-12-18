import type { SocialOgImageRequest } from '../client/endpoints';
import { socialApiClient } from '../client/instance';
import { writeForViewer } from './requestPolicy';

export const createSocialOgImage = async (
  body: SocialOgImageRequest,
  signal?: AbortSignal,
): Promise<string> =>
  writeForViewer(
    async (options) => socialApiClient.createSocialOgImage(body, options),
    signal,
  );
