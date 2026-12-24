import { HttpError } from '@metamask/controller-utils';
import {
  extractSocialHttpStatus,
  isSocialCancellation,
  isTraderDataUnavailable,
  SocialApiError,
  SocialHttpError,
} from './errors';

describe('Social API error predicates', () => {
  it('recognizes viewer cancellation', () => {
    const error = new SocialApiError('cancellation', false);

    expect(isSocialCancellation(error)).toBe(true);
  });

  it.each([
    new SocialApiError('transport', true),
    new SocialHttpError(503),
    new Error('cancelled'),
    undefined,
  ])('does not classify %p as viewer cancellation', (error) => {
    expect(isSocialCancellation(error)).toBe(false);
  });

  it('extracts the status from a Social HTTP response', () => {
    const error = new SocialHttpError(403);

    expect(extractSocialHttpStatus(error)).toBe(403);
  });

  it.each([new HttpError(403), new Error('forbidden'), { httpStatus: 403 }])(
    'does not extract an HTTP status from %p',
    (error) => {
      expect(extractSocialHttpStatus(error)).toBeUndefined();
    },
  );

  it.each([
    new SocialApiError('auth', false),
    ...[401, 403, 404, 410].map((status) => new SocialHttpError(status)),
  ])('treats %p as unavailable trader data', (error) => {
    expect(isTraderDataUnavailable(error)).toBe(true);
  });

  it.each([
    new SocialApiError('transport', true),
    new SocialHttpError(500),
    new SocialHttpError(503),
    new HttpError(403),
    null,
  ])('does not treat %p as unavailable trader data', (error) => {
    expect(isTraderDataUnavailable(error)).toBe(false);
  });
});
