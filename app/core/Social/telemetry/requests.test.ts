import { HttpError } from '@metamask/controller-utils';
import { addBreadcrumb } from '@sentry/react-native';
import Logger from '#app/util/Logger';
import {
  extractHttpStatus,
  reportSocialFailure,
  type SocialFailureContext,
} from './requests';

jest.mock('@sentry/react-native', () => ({
  addBreadcrumb: jest.fn(),
}));

jest.mock('#app/util/Logger', () => ({
  error: jest.fn(),
}));

const context = {
  operation: 'fetch_profile_accounts',
  endpoint: 'profile_accounts',
} satisfies SocialFailureContext;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('extractHttpStatus', () => {
  it.each([new HttpError(404), { httpStatus: 404 }])(
    'reads a structured status from %p',
    (error) => {
      const status = extractHttpStatus(error);

      expect(status).toBe(404);
    },
  );

  it.each([
    null,
    '503',
    new Error('HTTP 503'),
    { httpStatus: '503' },
    { httpStatus: 99 },
    { httpStatus: 600 },
    { httpStatus: 401.5 },
    { httpStatus: NaN },
  ])('omits an absent or out-of-range status from %p', (error) => {
    const status = extractHttpStatus(error);

    expect(status).toBeUndefined();
  });
});

describe('reportSocialFailure', () => {
  it.each([
    'invalid response',
    'unauthorized bearer token',
    'network request timed out',
    'aborted',
  ])('ignores the message "%s"', (message) => {
    const error = new Error(message);

    reportSocialFailure(error, { operation: 'fetch_quotes' });

    expect(Logger.error).toHaveBeenCalledWith(
      new Error('Social operation failed'),
      {
        tags: { feature: 'social', operation: 'fetch_quotes', kind: 'unknown' },
      },
    );
  });

  it.each(['auth', 'cancellation', 'timeout', 'transport', 'http', 'decode'])(
    'retains the typed %s outcome without a service endpoint',
    (kind) => {
      const error = { kind, message: 'private message' };

      reportSocialFailure(error, {
        operation: 'fetch_quotes',
        durationMs: 0,
      });

      expect(jest.mocked(Logger.error).mock.calls[0][1]).toStrictEqual({
        tags: {
          feature: 'social',
          operation: 'fetch_quotes',
          kind,
          durationMs: 0,
        },
      });
    },
  );

  it('retains the decode outcome alongside the response status', () => {
    const error = { kind: 'decode', httpStatus: 200 };

    reportSocialFailure(error, context);

    expect(jest.mocked(Logger.error).mock.calls[0][1]).toStrictEqual({
      tags: {
        feature: 'social',
        operation: 'fetch_profile_accounts',
        kind: 'decode',
        httpStatus: 200,
      },
    });
  });

  it.each([-1, Infinity, NaN])(
    'drops duration %p and rejects arbitrary operation and kind strings',
    (durationMs) => {
      const error = { kind: 'private-identifier' };

      reportSocialFailure(error, {
        ...context,
        operation: 'private_identifier',
        durationMs,
      });

      expect(jest.mocked(Logger.error).mock.calls[0][1]).toStrictEqual({
        tags: { feature: 'social', operation: 'unknown', kind: 'unknown' },
      });
      expect(addBreadcrumb).toHaveBeenCalledWith({
        category: 'social_service',
        level: 'error',
        data: { operation: 'unknown', kind: 'unknown' },
      });
    },
  );

  it('reports a fresh exception and only allowlisted metadata to both sinks', () => {
    const error = Object.assign(new HttpError(429, 'private response'), {
      cause: new Error('private cause'),
      url: 'https://example.invalid/?id=private',
    });
    const metadata = {
      ...context,
      profileId: 'private-profile',
      surface: 'profile_onboarding',
      source: 'private source',
      extraMessage: 'private description',
      queryParams: { cursor: 'private cursor', limit: 10 },
      extraTags: { operation: 'private operation', chainId: 1 },
      durationMs: 250,
    };
    const fields = {
      operation: 'fetch_profile_accounts',
      kind: 'http',
      httpStatus: 429,
      durationMs: 250,
    };

    reportSocialFailure(error, metadata);

    const [[reported, options]] = jest.mocked(Logger.error).mock.calls;
    expect(reported).not.toBe(error);
    expect(reported.message).toBe('Social operation failed');
    expect(reported).not.toHaveProperty('cause');
    expect(reported.stack).not.toContain('private');
    expect(Object.keys(reported)).toEqual([]);
    expect(options).toStrictEqual({ tags: { feature: 'social', ...fields } });
    expect(addBreadcrumb).toHaveBeenCalledWith({
      category: 'social_service',
      level: 'error',
      data: fields,
    });
  });

  it('never reads the original message or stringifies thrown values', () => {
    const error = {
      get message(): never {
        throw new Error('message accessed');
      },
      toString(): never {
        throw new Error('stringified');
      },
    };

    reportSocialFailure(error, context);

    expect(Logger.error).toHaveBeenCalledWith(
      new Error('Social operation failed'),
      {
        tags: {
          feature: 'social',
          operation: 'fetch_profile_accounts',
          kind: 'unknown',
        },
      },
    );
  });

  it.each([
    { socialAttempt: true, kind: 'transport' },
    Object.assign(new HttpError(503), { socialAttempt: true }),
  ])('skips a client-reported attempt %p', (error) => {
    reportSocialFailure(error, context);

    expect(Logger.error).not.toHaveBeenCalled();
    expect(addBreadcrumb).not.toHaveBeenCalled();
  });

  it.each([
    { endpoint: context.endpoint, breadcrumb: false },
    { endpoint: undefined, breadcrumb: true },
  ])('omits breadcrumbs for %p', ({ endpoint, breadcrumb }) => {
    const error = new Error('private');

    reportSocialFailure(error, { ...context, endpoint }, { breadcrumb });

    expect(Logger.error).toHaveBeenCalledTimes(1);
    expect(addBreadcrumb).not.toHaveBeenCalled();
  });
});
