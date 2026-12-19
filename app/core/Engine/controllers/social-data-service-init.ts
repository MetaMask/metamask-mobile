import AppConstants from '#app/core/AppConstants';
import {
  getSocialScope,
  SocialDataService,
  type SocialDataServiceMessenger,
} from '#app/core/Social';
import type { MessengerClientInitFunction } from '../types';

/** Register the Mobile API alongside the legacy SocialService during migration. */
export const socialDataServiceInit: MessengerClientInitFunction<
  SocialDataService,
  SocialDataServiceMessenger
> = ({ controllerMessenger }) => ({
  controller: new SocialDataService({
    messenger: controllerMessenger,
    baseUrl: AppConstants.SOCIAL_API_URL,
    getScope: getSocialScope,
  }),
});
