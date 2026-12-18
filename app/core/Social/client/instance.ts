import AppConstants from '#app/core/AppConstants';
import { reportSocialAttempt } from '../telemetry/requests';
import { createSocialApiClient } from './SocialApiClient';

export const socialApiClient = createSocialApiClient({
  baseUrl: AppConstants.SOCIAL_API_URL,
  fetch: async (input, init) => globalThis.fetch(input, init),
  getBearerToken: async () => {
    // Engine imports Social consumers during startup. Resolve it only on use.
    const { default: Engine } = await import('#app/core/Engine');
    return Engine.context.AuthenticationController.getBearerToken();
  },
  onAttempt: reportSocialAttempt,
});
