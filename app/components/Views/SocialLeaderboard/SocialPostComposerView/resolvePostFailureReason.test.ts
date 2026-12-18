import { HttpError } from '@metamask/controller-utils';
import { POSITION_CLOSED_CUTOFF_ERROR_CODE } from '#app/core/Social';
import { SocialApiError, SocialHttpError } from '#app/core/Social/testUtils';
import { resolvePostFailureReason } from './resolvePostFailureReason';

describe('resolvePostFailureReason', () => {
  it.each([
    [new SocialApiError('transport', true), 'unknown'],
    [new SocialHttpError(403), 'ban'],
    [new Error('Trade is below 10 USD minimum'), 'unknown'],
    [new SocialHttpError(402), 'min_balance'],
    [
      new SocialHttpError(400, POSITION_CLOSED_CUTOFF_ERROR_CODE),
      'closed_cutoff',
    ],
    [new HttpError(403), 'unknown'],
    [{ httpStatus: 402 }, 'unknown'],
    [{ kind: 'timeout' }, 'unknown'],
    [new SocialApiError('auth', false), 'unknown'],
    [new Error('network down'), 'unknown'],
  ])('maps %p', (error, reason) => {
    const result = resolvePostFailureReason(error);

    expect(result).toBe(reason);
  });
});
