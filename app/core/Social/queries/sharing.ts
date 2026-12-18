import { SocialApiError } from '../errors';
import { getSocialScope } from '../session/lifecycle';
import type { SocialOgImageRequest } from '../types';

export const createSocialOgImage = async (
  body: SocialOgImageRequest,
  signal?: AbortSignal,
): Promise<string> => {
  const scope = getSocialScope();
  const { default: Engine } = await import('#app/core/Engine');
  if (signal?.aborted) throw new SocialApiError('cancellation', false);
  const url = await Engine.controllerMessenger.call(
    'SocialDataService:createSocialOgImage',
    scope,
    body,
  );
  // Only retiring the viewer aborts the service. Ignore a superseded preview.
  if (signal?.aborted) throw new SocialApiError('cancellation', true);
  return url;
};
