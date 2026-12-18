import { Messenger } from '@metamask/messenger';
import AppConstants from '#app/core/AppConstants';
import {
  SOCIAL_DATA_SERVICE_NAME,
  SocialDataService,
} from '../SocialDataService';
import { reportSocialAttempt } from '../telemetry/requests';

// The foundation is unwired. Keep the messenger private until activation
// needs Engine lifecycle or cross-service calls.
const service = new SocialDataService(
  new Messenger({ namespace: SOCIAL_DATA_SERVICE_NAME }),
  {
    baseUrl: AppConstants.SOCIAL_API_URL,
    fetch: async (input, init) => globalThis.fetch(input, init),
    getBearerToken: async () => {
      // Engine imports Social consumers during startup. Resolve it only on use.
      const { default: Engine } = await import('#app/core/Engine');
      return Engine.context.AuthenticationController.getBearerToken();
    },
    onAttempt: reportSocialAttempt,
  },
);

/** Internal endpoint facade used by Social query options and commands. */
export const socialApiClient = service.endpoints;
