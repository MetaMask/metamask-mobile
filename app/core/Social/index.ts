// Engine composition.
export { SocialDataService } from './SocialDataService';
export type {
  SocialDataServiceActions,
  SocialDataServiceEvents,
  SocialDataServiceMessenger,
} from './SocialDataService';
export { getSocialScope, startSocialSession } from './session/lifecycle';

// Shared session identity.
export { resolveSocialProfileId } from './session/resolveSocialProfileId';
