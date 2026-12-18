/** Offline-only, deterministic examples. Each factory creates fresh data. */
export * from './comments';
export * from './copyTrade';
export * from './feed';
export * from './holders';
export * from './moderation';
export * from './positions';
export * from './profiles';
export * from './reference';
export { clearSocialTestSession, setupSocialTestSession } from './session';
export { SocialApiError, SocialHttpError } from '../errors';
export type {
  FollowingResponse,
  QuoteTokensResponse,
  SwapCommentResponse,
} from '../types';
export { cachePolicy } from '../queries/cachePolicy';
export { FEED_CAIP2_CHAINS } from '../domain/feedNetworks';
export { getSocialScope, resetSocialSession } from '../session/lifecycle';

/** Install before setupSocialTestSession binds the service's Messenger actions. */
export function spyOnCopyTradeIntent() {
  const { SocialDataService } = jest.requireActual<
    typeof import('../SocialDataService')
  >('../SocialDataService');
  return jest.spyOn(SocialDataService.prototype, 'createCopyTradeIntent');
}

/** A fresh response per request, including bodyless mutation responses. */
export const jsonResponse = (body?: unknown, status = 200): Response =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export const createErrorResponse = (
  errorMessage = 'Position not found',
): { errorMessage: string } => ({
  errorMessage,
});

export const createValidationErrorResponse = (
  message: string[] = ['page must not be less than 1'],
): { message: string[]; error: string; statusCode: number } => ({
  message,
  error: 'Bad Request',
  statusCode: 400,
});
