import { SocialApiError, SocialHttpError } from '#app/core/Social';
import { resolvePostFailureReason } from './resolvePostFailureReason';

describe('resolvePostFailureReason', () => {
  it.each([
    [new SocialApiError('timeout', true, 0), 'timeout'],
    [new SocialHttpError(403, 0), 'ban'],
    [new Error('Trade is below 10 USD minimum'), 'unknown'],
    [new SocialHttpError(402, 0), 'min_balance'],
    [new Error('network down'), 'unknown'],
  ])('maps %p', (error, reason) => {
    expect(resolvePostFailureReason(error)).toBe(reason);
  });
});
