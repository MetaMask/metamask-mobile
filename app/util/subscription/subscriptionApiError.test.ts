import {
  getSubscriptionApiErrorCode,
  SUBSCRIPTION_API_ERROR_CODES,
} from './subscriptionApiError';

describe('getSubscriptionApiErrorCode', () => {
  it('reads the code from the error message', () => {
    const error = new Error(
      'error: The refund amount changed, statusCode: 409, errorCode: E706',
    );

    expect(getSubscriptionApiErrorCode(error)).toBe(
      SUBSCRIPTION_API_ERROR_CODES.REFUND_AMOUNT_CHANGED,
    );
  });

  it('reads the code from a nested cause', () => {
    const inner = new Error('error: x, statusCode: 400, errorCode: E114');
    const outer = new Error('Failed to make request', { cause: inner });
    const wrapper = new Error('wrapper', { cause: outer });

    expect(getSubscriptionApiErrorCode(wrapper)).toBe('E114');
  });

  it('returns undefined when there is no code', () => {
    expect(getSubscriptionApiErrorCode(new Error('network down'))).toBe(
      undefined,
    );
  });

  it('returns undefined for a value that is not an error', () => {
    expect(getSubscriptionApiErrorCode('errorCode: E706')).toBe(undefined);
    expect(getSubscriptionApiErrorCode(undefined)).toBe(undefined);
  });

  it('stops on a cause loop', () => {
    const a = new Error('a');
    const b = new Error('b', { cause: a });
    (a as Error & { cause?: unknown }).cause = b;

    expect(getSubscriptionApiErrorCode(a)).toBe(undefined);
  });
});
