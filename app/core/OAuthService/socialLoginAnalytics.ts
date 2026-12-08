import { Platform } from 'react-native';
import { getSocialAccountType } from '../../constants/onboarding';
import { analytics } from '../../util/analytics/analytics';
import { AnalyticsEventBuilder } from '../../util/analytics/AnalyticsEventBuilder';
import { MetaMetricsEvents } from '../Analytics/MetaMetrics.events';
import { AuthConnection } from './OAuthInterface';
import { OAuthError, OAuthErrorType } from './error';
import {
  getOAuthBackgroundAnalyticsProperties,
  getOAuthBrowserFallbackAnalyticsProperties,
  OAUTH_RESUME_OUTCOME,
} from './oauthLifecycleTracking';

export type SocialLoginFailureErrorCategory =
  | 'provider_login'
  | 'get_auth_tokens'
  | 'identifier_validation'
  | 'seedless_auth';

const ANDROID_GOOGLE_BROWSER_FALLBACK_ERROR_CODES: ReadonlySet<OAuthErrorType> =
  new Set([
    OAuthErrorType.GoogleLoginNoCredential,
    OAuthErrorType.GoogleLoginNoMatchingCredential,
    OAuthErrorType.GoogleLoginUserDisabledOneTapFeature,
    OAuthErrorType.GoogleLoginOneTapFailure,
    OAuthErrorType.GoogleLoginNoProviderDependencies,
    OAuthErrorType.UnknownError,
  ]);

/**
 * Android Google One Tap failures retry in the system browser. The identifier
 * auth provider owns that retry; this also identifies the failure of the retry
 * itself, which Onboarding reports as a failed fallback.
 */
export function shouldAttemptAndroidGoogleBrowserFallback(
  error: unknown,
  socialConnectionType: string,
): error is OAuthError {
  return (
    Platform.OS === 'android' &&
    socialConnectionType === AuthConnection.Google &&
    error instanceof OAuthError &&
    ANDROID_GOOGLE_BROWSER_FALLBACK_ERROR_CODES.has(error.code)
  );
}

/**
 * OAuth failures that occur in Onboarding before {@link OAuthService.handleOAuthLogin}
 * is invoked (e.g. invalid/disabled provider from {@link createLoginHandler}).
 */
export function isPreOAuthSocialLoginFailure(error: OAuthError): boolean {
  return (
    error.code === OAuthErrorType.InvalidProvider ||
    error.code === OAuthErrorType.UnsupportedPlatform
  );
}

const IDENTIFIER_LOGIN_GET_AUTH_TOKENS_ERROR_CODES: ReadonlySet<OAuthErrorType> =
  new Set([
    OAuthErrorType.AuthServerError,
    OAuthErrorType.InvalidGetAuthTokenParams,
  ]);

/**
 * Step labels recorded by {@link markIdentifierLoginErrorCategory}. A WeakMap
 * keeps the error object itself untouched, so callers that check
 * `instanceof OAuthError` and `error.code` keep working.
 */
const identifierLoginErrorCategories = new WeakMap<
  Error,
  SocialLoginFailureErrorCategory
>();

/**
 * Records which step of the identifier login produced `error`. The provider
 * login and the auth-token exchange both run inside
 * `MfaRecoveryController.authenticateIdentifier`, and the same error codes can
 * come from either, so the failing step has to be recorded where it is known.
 *
 * @param error - The error being thrown. Non-`Error` values are returned as is.
 * @param category - The step that failed.
 * @returns The same `error`, so it can be rethrown inline.
 */
export function markIdentifierLoginErrorCategory<ThrownValue>(
  error: ThrownValue,
  category: SocialLoginFailureErrorCategory,
): ThrownValue {
  if (error instanceof Error) {
    identifierLoginErrorCategories.set(error, category);
  }
  return error;
}

/**
 * @param error - The error being inspected.
 * @returns The step recorded by {@link markIdentifierLoginErrorCategory}, if
 * any. Unlike {@link getIdentifierLoginErrorCategory} it never guesses from the
 * error code.
 */
export function getMarkedIdentifierLoginErrorCategory(
  error: unknown,
): SocialLoginFailureErrorCategory | undefined {
  return error instanceof Error
    ? identifierLoginErrorCategories.get(error)
    : undefined;
}

/** Substring for an unexpected empty provider login result (not a user cancel). */
export const EMPTY_SOCIAL_LOGIN_RESULT_MARKER = 'login returned no result';

/**
 * WeakSet marker for unexpected empty provider login results. Callers check
 * {@link isUnexpectedEmptySocialLoginResult} instead of parsing `error.message`.
 */
const unexpectedEmptySocialLoginResults = new WeakSet<Error>();

/**
 * Tags `error` as an unexpected empty provider login result so Onboarding can
 * silence the oauth error sheet / ErrorBoundary without string-matching.
 *
 * @param error - The error being thrown. Non-`Error` values are returned as is.
 * @returns The same `error`, so it can be rethrown inline.
 */
export function markUnexpectedEmptySocialLoginResult<ThrownValue>(
  error: ThrownValue,
): ThrownValue {
  if (error instanceof Error) {
    unexpectedEmptySocialLoginResults.add(error);
  }
  return error;
}

/**
 * True when the provider login returned no result. Analytics treat this as a
 * failure; Onboarding should not show the oauth error sheet or ErrorBoundary.
 *
 * @param error - The thrown login error.
 * @returns Whether this is the empty-result failure.
 */
export function isUnexpectedEmptySocialLoginResult(error: unknown): boolean {
  return error instanceof Error && unexpectedEmptySocialLoginResults.has(error);
}

/**
 * Classifies failures from the key-bound identifier login step
 * (`authenticateIdentifier`) in {@link OAuthService.handleOAuthLogin}. Provider
 * cancel / login and the auth-token exchange happen inside that call. The
 * failing step is read from {@link markIdentifierLoginErrorCategory} first;
 * unmarked auth-server errors still map to `get_auth_tokens`, since those codes
 * only come from the token exchange. Checks on what the login returned
 * (token binding, account match) are marked `identifier_validation`. Seedless
 * authenticate is tracked separately as `seedless_auth`.
 */
export function getIdentifierLoginErrorCategory(
  error: unknown,
): SocialLoginFailureErrorCategory {
  const markedCategory = getMarkedIdentifierLoginErrorCategory(error);
  if (markedCategory) {
    return markedCategory;
  }
  if (
    error instanceof OAuthError &&
    IDENTIFIER_LOGIN_GET_AUTH_TOKENS_ERROR_CODES.has(error.code)
  ) {
    return 'get_auth_tokens';
  }
  return 'provider_login';
}

/**
 * Tracks the Social Login Failed analytics event.
 */
export function trackSocialLoginFailed({
  authConnection,
  isRehydration,
  errorCategory,
  error,
}: {
  authConnection: string;
  isRehydration?: boolean;
  errorCategory: SocialLoginFailureErrorCategory;
  error: unknown;
}): void {
  const isUserCancelled =
    error instanceof OAuthError &&
    (error.code === OAuthErrorType.UserCancelled ||
      error.code === OAuthErrorType.UserDismissed);

  let isRehydrationValue: 'true' | 'false' | 'unknown' = 'unknown';
  if (isRehydration !== undefined) {
    isRehydrationValue = isRehydration ? 'true' : 'false';
  }

  const oauthErrorCode =
    error instanceof OAuthError ? String(error.code) : undefined;

  analytics.trackEvent(
    AnalyticsEventBuilder.createEventBuilder(
      MetaMetricsEvents.SOCIAL_LOGIN_FAILED,
    )
      .addProperties({
        account_type: getSocialAccountType(
          authConnection,
          isRehydration === true,
        ),
        is_rehydration: isRehydrationValue,
        failure_type: isUserCancelled ? 'user_cancelled' : 'error',
        error_category: errorCategory,
        ...(oauthErrorCode !== undefined && {
          oauth_error_code: oauthErrorCode,
        }),
        ...getOAuthBackgroundAnalyticsProperties(
          isUserCancelled
            ? OAUTH_RESUME_OUTCOME.DISMISSED
            : OAUTH_RESUME_OUTCOME.FAILED,
        ),
        ...getOAuthBrowserFallbackAnalyticsProperties(),
      })
      .build(),
  );
}
