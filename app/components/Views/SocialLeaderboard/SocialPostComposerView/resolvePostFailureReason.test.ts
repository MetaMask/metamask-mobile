import { HttpError } from '@metamask/controller-utils';
import { SocialApiError, SocialHttpError } from '#app/core/Social/testUtils';
import { resolvePostFailureReason } from './resolvePostFailureReason';

describe('resolvePostFailureReason', () => {
  it.each([
    [new SocialApiError('timeout', true, 0), 'timeout'],
    [new SocialHttpError(403, 0), 'ban'],
    [new Error('Trade is below 10 USD minimum'), 'unknown'],
    [new SocialHttpError(402, 0), 'min_balance'],
    [new HttpError(403), 'unknown'],
    [{ httpStatus: 402 }, 'unknown'],
    [{ kind: 'timeout' }, 'unknown'],
    [new SocialApiError('auth', false, 0), 'unknown'],
    [new Error('network down'), 'unknown'],
  ])('maps %p', (error, reason) => {
    const result = resolvePostFailureReason(error);

    expect(result).toBe(reason);
  });
});
