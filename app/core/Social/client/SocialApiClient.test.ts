import { HttpError } from '@metamask/controller-utils';
import { createDeferredPromise } from '@metamask/utils';
import { addBreadcrumb } from '@sentry/react-native';
import { socialApiClient } from './instance';
import {
  createCopyTradeIntentResponse,
  createErrorResponse,
  createPosition,
} from '../testUtils';
import { createSocialApiClient } from './SocialApiClient';
import { SocialApiError } from './SocialApiError';

const mockGetBearerToken = jest.fn<Promise<string>, []>();
jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      AuthenticationController: { getBearerToken: mockGetBearerToken },
    },
  },
}));
jest.mock('#app/core/AppConstants', () => ({
  SOCIAL_API_URL: 'https://social.example.invalid',
}));
jest.mock('@sentry/react-native', () => ({ addBreadcrumb: jest.fn() }));

const position = createPosition();
const lookup = { positionId: position.positionId };
const comment = { positionUid: position.positionId, commentText: 'Draft' };

describe('SocialApiClient', () => {
  const request = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
  const getBearerToken = jest.fn<Promise<string>, []>();
  const onAttempt = jest.fn();
  const client = createSocialApiClient({
    baseUrl: 'https://social.example.invalid/',
    fetch: request,
    getBearerToken,
    onAttempt,
  });

  beforeEach(() => {
    jest.useFakeTimers();
    request.mockReset();
    getBearerToken.mockReset().mockResolvedValue('viewer-token');
    onAttempt.mockReset();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('loads production auth at request time and records only allowlisted breadcrumb data', async () => {
    mockGetBearerToken.mockResolvedValue('current-token');
    const network = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response('private error details', { status: 409 }),
      );

    const result = socialApiClient.createSwapComment(comment);

    await expect(result).rejects.toMatchObject({ httpStatus: 409 });
    expect(network).toHaveBeenCalledWith(
      'https://social.example.invalid/api/v1/swap-comments',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer current-token',
        }),
      }),
    );
    expect(jest.mocked(addBreadcrumb).mock.calls).toEqual([
      [
        {
          category: 'social_service',
          data: {
            operation: 'createSwapComment',
            durationMs: 0,
            outcome: 'http',
            httpStatus: 409,
          },
        },
      ],
    ]);
  });

  it('resolves auth independently for concurrent calls without caching either response', async () => {
    getBearerToken
      .mockResolvedValueOnce('first')
      .mockResolvedValueOnce('second');
    request.mockImplementation(
      async () => new Response(JSON.stringify(position)),
    );

    const result = await Promise.all([
      client.fetchPositionById(lookup),
      client.fetchPositionById(lookup),
    ]);

    expect(result).toEqual([position, position]);
    expect(request).toHaveBeenCalledTimes(2);
    for (const [index, token] of ['first', 'second'].entries()) {
      expect(request).toHaveBeenNthCalledWith(
        index + 1,
        `https://social.example.invalid/api/v1/traders/position/${position.positionId}`,
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            Authorization: `Bearer ${token}`,
          }),
        }),
      );
    }
    expect(onAttempt).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  it.each([200, 201])(
    'encodes and decodes a copy intent with HTTP %i',
    async (status) => {
      const response = createCopyTradeIntentResponse();
      const body = {
        origin: response.origin,
        execution: response.execution,
        copierAccount: { caip10: response.copierAccount.caip10 },
      };
      request.mockResolvedValue(
        new Response(JSON.stringify(response), { status }),
      );

      const result = await client.createCopyTradeIntent(body);

      expect(result).toEqual(response);
      expect(request).toHaveBeenCalledWith(
        'https://social.example.invalid/api/v1/copy-trade-intents',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify(body),
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
          }),
        }),
      );
      expect(onAttempt.mock.calls).toEqual([
        [
          {
            operation: 'createCopyTradeIntent',
            outcome: 'success',
            durationMs: 0,
            httpStatus: status,
          },
        ],
      ]);
    },
  );

  it('accepts bodyless 204 responses even if reporting fails', async () => {
    request.mockResolvedValue(new Response(null, { status: 204 }));
    onAttempt.mockImplementation(() => {
      throw new Error('Reporting unavailable');
    });

    const result = client.refreshNotificationPreferencesCache();

    await expect(result).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each(['rejected', 'empty'])(
    'stops before dispatch on %s required auth',
    async (mode) => {
      if (mode === 'rejected') {
        getBearerToken.mockRejectedValue(new Error('private auth details'));
      } else {
        getBearerToken.mockResolvedValue(' ');
      }

      const result = client.createSwapComment(comment);

      await expect(result).rejects.toMatchObject({
        kind: 'auth',
        dispatched: false,
        socialAttempt: true,
      });
      expect(request).not.toHaveBeenCalled();
      expect(onAttempt.mock.calls).toEqual([
        [{ operation: 'createSwapComment', outcome: 'auth', durationMs: 0 }],
      ]);
    },
  );

  it('loads optional-auth holders anonymously after a token rejection', async () => {
    getBearerToken.mockRejectedValue(new Error('signed out'));
    const holders = { items: [], pagination: { hasMore: false } };
    request.mockResolvedValue(new Response(JSON.stringify(holders)));

    const result = await client.fetchTokenHoldersPage({
      assetId: 'chain/asset',
    });

    expect(result).toEqual(holders);
    expect(request.mock.calls[0][1]?.headers).toEqual({
      Accept: 'application/json',
    });
  });

  it('retains HTTP status without reading or exposing the error response', async () => {
    const response = new Response(
      JSON.stringify(createErrorResponse('private details')),
      { status: 503 },
    );
    request.mockResolvedValue(response);

    const result = client.fetchFeed({ olderThan: 'private-cursor' });

    await expect(result).rejects.toBeInstanceOf(HttpError);
    await expect(result).rejects.toMatchObject({
      httpStatus: 503,
      socialAttempt: true,
    });
    expect(response.bodyUsed).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
    expect(onAttempt.mock.calls).toEqual([
      [
        {
          operation: 'fetchFeed',
          outcome: 'http',
          durationMs: 0,
          httpStatus: 503,
        },
      ],
    ]);
  });

  it('lets the position endpoint interpret 404 as an absent position', async () => {
    request.mockResolvedValue(new Response(null, { status: 404 }));

    const result = await client.fetchPositionById(lookup);

    expect(result).toBeNull();
  });

  it.each(['transport', 'decode'])(
    'sanitizes a %s failure without retrying',
    async (kind) => {
      if (kind === 'transport') {
        request.mockRejectedValue(new Error('private URL'));
      } else {
        request.mockResolvedValue(new Response('private malformed response'));
      }

      const result = client.createSwapComment(comment);

      await expect(result).rejects.toBeInstanceOf(SocialApiError);
      await expect(result).rejects.toMatchObject({
        kind,
        dispatched: true,
        socialAttempt: true,
      });
      await expect(result).rejects.not.toThrow(/private/u);
      expect(request).toHaveBeenCalledTimes(1);
      expect(onAttempt.mock.calls).toEqual([
        [
          {
            operation: 'createSwapComment',
            outcome: kind,
            durationMs: 0,
            ...(kind === 'decode' && { httpStatus: 200 }),
          },
        ],
      ]);
    },
  );

  it.each(['timeout', 'cancellation'])(
    'prevents late dispatch after %s during auth',
    async (kind) => {
      const token = createDeferredPromise<string>();
      getBearerToken.mockReturnValue(token.promise);
      const controller = new AbortController();

      const result = client.createSwapComment(comment, {
        signal: controller.signal,
      });
      if (kind === 'timeout') {
        jest.advanceTimersByTime(15_000);
      } else {
        controller.abort();
      }

      await expect(result).rejects.toMatchObject({ kind, dispatched: false });
      token.resolve('too late');
      await jest.advanceTimersByTimeAsync(0);
      expect(request).not.toHaveBeenCalled();
      expect(onAttempt).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    },
  );

  it('rejects an already cancelled request before starting auth', async () => {
    const controller = new AbortController();
    controller.abort();

    const result = client.fetchPositionById(lookup, {
      signal: controller.signal,
    });

    await expect(result).rejects.toMatchObject({
      kind: 'cancellation',
      dispatched: false,
    });
    expect(getBearerToken).not.toHaveBeenCalled();
  });

  it.each(['fetch', 'json'])(
    'marks a comment as dispatched when %s stalls past the deadline',
    async (stage) => {
      if (stage === 'fetch') {
        request.mockReturnValue(createDeferredPromise<Response>().promise);
      } else {
        const response = new Response();
        jest
          .spyOn(response, 'json')
          .mockReturnValue(createDeferredPromise().promise);
        request.mockResolvedValue(response);
      }

      const result = client.createSwapComment(comment, {
        deadline: Date.now() + 250,
      });
      await jest.advanceTimersByTimeAsync(0);
      jest.advanceTimersByTime(250);

      await expect(result).rejects.toMatchObject({
        kind: 'timeout',
        dispatched: true,
      });
      expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
      expect(onAttempt.mock.calls).toEqual([
        [
          {
            operation: 'createSwapComment',
            outcome: 'timeout',
            durationMs: 250,
            ...(stage === 'json' && { httpStatus: 200 }),
          },
        ],
      ]);
    },
  );
});
