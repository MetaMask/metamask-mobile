import { Platform } from 'react-native';
import { AccountType } from '../../constants/onboarding';
import { MetaMetricsEvents } from '../Analytics/MetaMetrics.events';
import { AuthConnection } from './OAuthInterface';
import { OAuthError, OAuthErrorType } from './error';
import {
  recordOAuthBrowserFallback,
  resetOAuthLifecycleTrackingForTests,
  startOAuthLifecycleTracking,
} from './oauthLifecycleTracking';
import {
  getIdentifierLoginErrorCategory,
  getMarkedIdentifierLoginErrorCategory,
  isPreOAuthSocialLoginFailure,
  isUnexpectedEmptySocialLoginResult,
  markIdentifierLoginErrorCategory,
  markUnexpectedEmptySocialLoginResult,
  shouldAttemptAndroidGoogleBrowserFallback,
  trackSocialLoginFailed,
} from './socialLoginAnalytics';

const mockTrackEvent = jest.fn();

jest.mock('../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: (...args: unknown[]): unknown => mockTrackEvent(...args),
  },
}));

jest.mock('../../store/storage-wrapper', () => ({
  setItem: jest.fn(async () => undefined),
  getItem: jest.fn(async () => null),
  removeItem: jest.fn(async () => undefined),
}));

describe('socialLoginAnalytics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetOAuthLifecycleTrackingForTests();
  });

  describe('getIdentifierLoginErrorCategory', () => {
    it('classifies provider cancel and login errors as provider_login', () => {
      expect(
        getIdentifierLoginErrorCategory(
          new OAuthError('cancelled', OAuthErrorType.UserCancelled),
        ),
      ).toBe('provider_login');
      expect(
        getIdentifierLoginErrorCategory(
          new OAuthError('telegram', OAuthErrorType.TelegramLoginError),
        ),
      ).toBe('provider_login');
    });

    it('classifies auth-server token errors as get_auth_tokens', () => {
      expect(
        getIdentifierLoginErrorCategory(
          new OAuthError('auth server', OAuthErrorType.AuthServerError),
        ),
      ).toBe('get_auth_tokens');
    });

    it('classifies other failures as provider_login', () => {
      expect(getIdentifierLoginErrorCategory(new Error('login failed'))).toBe(
        'provider_login',
      );
      expect(
        getIdentifierLoginErrorCategory(
          new OAuthError('login', OAuthErrorType.LoginError),
        ),
      ).toBe('provider_login');
    });

    it('classifies an error marked as get_auth_tokens whatever its code', () => {
      expect(
        getIdentifierLoginErrorCategory(
          markIdentifierLoginErrorCategory(
            new OAuthError('no token', OAuthErrorType.LoginError),
            'get_auth_tokens',
          ),
        ),
      ).toBe('get_auth_tokens');
      expect(
        getIdentifierLoginErrorCategory(
          markIdentifierLoginErrorCategory(
            new Error('network'),
            'get_auth_tokens',
          ),
        ),
      ).toBe('get_auth_tokens');
    });

    it('prefers the marked step over the error code', () => {
      expect(
        getIdentifierLoginErrorCategory(
          markIdentifierLoginErrorCategory(
            new OAuthError('auth server', OAuthErrorType.AuthServerError),
            'provider_login',
          ),
        ),
      ).toBe('provider_login');
    });
  });

  describe('markIdentifierLoginErrorCategory', () => {
    it('returns the same error so it can be rethrown inline', () => {
      const error = new OAuthError('no token', OAuthErrorType.LoginError);

      const marked = markIdentifierLoginErrorCategory(error, 'get_auth_tokens');

      expect(marked).toBe(error);
      expect(marked).toBeInstanceOf(OAuthError);
      expect(marked.code).toBe(OAuthErrorType.LoginError);
    });

    it('passes non-Error values through without marking them', () => {
      expect(markIdentifierLoginErrorCategory('boom', 'get_auth_tokens')).toBe(
        'boom',
      );
      expect(getIdentifierLoginErrorCategory('boom')).toBe('provider_login');
    });
  });

  describe('getMarkedIdentifierLoginErrorCategory', () => {
    it('returns the step recorded on the error', () => {
      const error = markIdentifierLoginErrorCategory(
        new OAuthError('no token', OAuthErrorType.LoginError),
        'identifier_validation',
      );

      expect(getMarkedIdentifierLoginErrorCategory(error)).toBe(
        'identifier_validation',
      );
    });

    it('does not guess from the error code when the error is unmarked', () => {
      const error = new OAuthError(
        'auth server',
        OAuthErrorType.AuthServerError,
      );

      expect(getMarkedIdentifierLoginErrorCategory(error)).toBeUndefined();
      expect(getIdentifierLoginErrorCategory(error)).toBe('get_auth_tokens');
    });

    it('returns undefined for non-Error values', () => {
      expect(getMarkedIdentifierLoginErrorCategory('boom')).toBeUndefined();
      expect(getMarkedIdentifierLoginErrorCategory(undefined)).toBeUndefined();
    });
  });

  describe('markUnexpectedEmptySocialLoginResult', () => {
    it('returns the same error so it can be rethrown inline', () => {
      const error = new OAuthError(
        'MFA recovery: apple login returned no result',
        OAuthErrorType.LoginError,
      );

      const marked = markUnexpectedEmptySocialLoginResult(error);

      expect(marked).toBe(error);
      expect(isUnexpectedEmptySocialLoginResult(marked)).toBe(true);
    });

    it('passes non-Error values through without marking them', () => {
      expect(markUnexpectedEmptySocialLoginResult('boom')).toBe('boom');
      expect(isUnexpectedEmptySocialLoginResult('boom')).toBe(false);
    });
  });

  describe('isUnexpectedEmptySocialLoginResult', () => {
    it('returns true only for errors tagged with the WeakSet marker', () => {
      expect(
        isUnexpectedEmptySocialLoginResult(
          markUnexpectedEmptySocialLoginResult(
            new OAuthError(
              'MFA recovery: apple login returned no result',
              OAuthErrorType.LoginError,
            ),
          ),
        ),
      ).toBe(true);
    });

    it('does not match on message text alone', () => {
      expect(
        isUnexpectedEmptySocialLoginResult(
          new OAuthError(
            'MFA recovery: apple login returned no result',
            OAuthErrorType.LoginError,
          ),
        ),
      ).toBe(false);
    });

    it('returns false for other LoginErrors', () => {
      expect(
        isUnexpectedEmptySocialLoginResult(
          new OAuthError(
            'SeedlessOnboardingController - Authentication error',
            OAuthErrorType.LoginError,
          ),
        ),
      ).toBe(false);
    });
  });

  describe('isPreOAuthSocialLoginFailure', () => {
    it('returns true for invalid provider errors', () => {
      expect(
        isPreOAuthSocialLoginFailure(
          new OAuthError('Invalid provider', OAuthErrorType.InvalidProvider),
        ),
      ).toBe(true);
    });

    it('returns true for unsupported platform errors', () => {
      expect(
        isPreOAuthSocialLoginFailure(
          new OAuthError(
            'Unsupported platform',
            OAuthErrorType.UnsupportedPlatform,
          ),
        ),
      ).toBe(true);
    });

    it('returns false for provider login errors handled inside OAuthService', () => {
      expect(
        isPreOAuthSocialLoginFailure(
          new OAuthError('Login error', OAuthErrorType.LoginError),
        ),
      ).toBe(false);
    });
  });

  describe('trackSocialLoginFailed', () => {
    it('tracks Social Login Failed for onboarding create-wallet flow', () => {
      trackSocialLoginFailed({
        authConnection: AuthConnection.Google,
        isRehydration: false,
        errorCategory: 'provider_login',
        error: new OAuthError(
          'Invalid provider',
          OAuthErrorType.InvalidProvider,
        ),
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEvents.SOCIAL_LOGIN_FAILED.category,
          properties: expect.objectContaining({
            account_type: AccountType.MetamaskGoogle,
            is_rehydration: 'false',
            failure_type: 'error',
            error_category: 'provider_login',
            resume_outcome: 'failed',
          }),
        }),
      );
    });

    it('tracks user_cancelled failure_type for dismiss errors', () => {
      trackSocialLoginFailed({
        authConnection: AuthConnection.Apple,
        isRehydration: true,
        errorCategory: 'provider_login',
        error: new OAuthError('User dismissed', OAuthErrorType.UserDismissed),
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.objectContaining({
            account_type: AccountType.ImportedApple,
            is_rehydration: 'true',
            failure_type: 'user_cancelled',
            resume_outcome: 'dismissed',
          }),
        }),
      );
    });

    it('reports no browser fallback by default', () => {
      trackSocialLoginFailed({
        authConnection: AuthConnection.Google,
        isRehydration: false,
        errorCategory: 'provider_login',
        error: new OAuthError('Login error', OAuthErrorType.LoginError),
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.objectContaining({ used_browser_fallback: false }),
        }),
      );
    });

    it('reports the browser fallback when the attempt used it', async () => {
      await startOAuthLifecycleTracking(AuthConnection.Google);
      recordOAuthBrowserFallback();

      trackSocialLoginFailed({
        authConnection: AuthConnection.Google,
        isRehydration: false,
        errorCategory: 'provider_login',
        error: new OAuthError('Login error', OAuthErrorType.LoginError),
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.objectContaining({ used_browser_fallback: true }),
        }),
      );
    });

    it('includes oauth_error_code when error is an OAuthError', () => {
      trackSocialLoginFailed({
        authConnection: AuthConnection.Google,
        isRehydration: false,
        errorCategory: 'provider_login',
        error: new OAuthError('Login error', OAuthErrorType.LoginError),
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.objectContaining({
            oauth_error_code: String(OAuthErrorType.LoginError),
          }),
        }),
      );
    });
  });

  describe('shouldAttemptAndroidGoogleBrowserFallback', () => {
    const originalPlatform = Platform.OS;

    afterEach(() => {
      Platform.OS = originalPlatform;
    });

    it('returns true for Android Google One Tap no-credential errors', () => {
      Platform.OS = 'android';

      expect(
        shouldAttemptAndroidGoogleBrowserFallback(
          new OAuthError('', OAuthErrorType.GoogleLoginNoCredential),
          AuthConnection.Google,
        ),
      ).toBe(true);
    });

    it('returns false for iOS Google One Tap no-credential errors', () => {
      Platform.OS = 'ios';

      expect(
        shouldAttemptAndroidGoogleBrowserFallback(
          new OAuthError('', OAuthErrorType.GoogleLoginNoCredential),
          AuthConnection.Google,
        ),
      ).toBe(false);
    });
  });
});
