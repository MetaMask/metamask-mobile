export {
  connectX,
  disconnectXAccount,
  fetchAndUpdateXAccount,
  getErrorMessage,
} from './XAuthService';
export { XAuthError, XAuthErrorType } from './XAuthError';
export {
  X_ALLOWED_REDIRECT_URIS,
  X_LEGACY_REDIRECT_URI,
  X_REDIRECT_URI,
} from './XAuthConfig';
export type { XProfile } from '@metamask/profile-controller';
