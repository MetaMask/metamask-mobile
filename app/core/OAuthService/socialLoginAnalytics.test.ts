import { Platform } from 'react-native';
import { AccountType } from '../../constants/onboarding';
import { MetaMetricsEvents } from '../Analytics/MetaMetrics.events';
import { AuthConnection } from './OAuthInterface';
import { OAuthError, OAuthErrorType } from './error';
import {
  getIdentifierLoginErrorCategory,
  isPreOAuthSocialLoginFailure,
  markIdentifierLoginErrorCategory,
  shouldAttemptAndroidGoogleBrowserFallback,
  trackSocialLoginFailed,
} from './socialLoginAnalytics';

const mockTrackEvent = jest.fn();

jest.mock('../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: (...args: unknown[]): unknown => mockTrackEvent(...args),
  },
}));

describe('socialLoginAnalytics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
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
