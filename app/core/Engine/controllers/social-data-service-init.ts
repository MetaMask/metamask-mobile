import AppConstants from '#app/core/AppConstants';
import {
  SocialDataService,
  type SocialDataServiceMessenger,
} from '#app/core/Social/SocialDataService';
import { getSocialScope } from '#app/core/Social/session';
import { reportSocialAttempt } from '#app/core/Social/telemetry/requests';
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
    onAttempt: reportSocialAttempt,
  }),
});
