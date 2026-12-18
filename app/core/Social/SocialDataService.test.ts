import { HttpError } from '@metamask/controller-utils';
import { createDeferredPromise } from '@metamask/utils';
import { buildTestService, viewer } from './testUtils/dataService';
import {
  createCopyTradeIntentResponse,
  createErrorResponse,
  createPosition,
} from './testUtils';
import { SocialApiError } from './client/SocialApiError';

const position = createPosition();
const lookup = { positionId: position.positionId };
const comment = { positionUid: position.positionId, commentText: 'Draft' };

describe('SocialDataService HTTP', () => {
  let service: ReturnType<typeof buildTestService>['service'];
  let request: ReturnType<typeof buildTestService>['request'];
  let getBearerToken: ReturnType<typeof buildTestService>['getBearerToken'];
  let onAttempt: ReturnType<typeof buildTestService>['onAttempt'];
  beforeEach(() => {
    jest.useFakeTimers();
    ({ service, request, getBearerToken, onAttempt } = buildTestService());
  });
  afterEach(() => {
    service.destroy();
    jest.restoreAllMocks();
    jest.useRealTimers();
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

      const result = await service.createCopyTradeIntent(viewer, body);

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

    const result = service.refreshNotificationPreferencesCache(viewer);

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

      const result = service.createSwapComment(viewer, comment);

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

    const result = await service.fetchTokenHoldersPage(viewer, {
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
      { status: 409 },
    );
    request.mockResolvedValue(response);

    const result = service.fetchFeed(viewer, { olderThan: 'private-cursor' });

    await expect(result).rejects.toBeInstanceOf(HttpError);
    await expect(result).rejects.toMatchObject({
      httpStatus: 409,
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
          httpStatus: 409,
        },
      ],
    ]);
  });

  it('lets the position endpoint interpret 404 as an absent position', async () => {
    request.mockResolvedValue(new Response(null, { status: 404 }));

    const result = await service.fetchPositionById(viewer, lookup);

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

      const result = service.createSwapComment(viewer, comment);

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

      const result = service.createSwapComment(viewer, comment);
      await jest.advanceTimersByTimeAsync(0);
      if (kind === 'timeout') {
        jest.advanceTimersByTime(15000);
      } else {
        service.clearViewer();
      }
      await expect(result).rejects.toMatchObject({ kind, dispatched: false });
      token.resolve('too late');
      await jest.advanceTimersByTimeAsync(0);
      expect(request).not.toHaveBeenCalled();
      expect(onAttempt).toHaveBeenCalledTimes(1);
      expect(onAttempt.mock.calls[0][0].outcome).toBe(kind);
    },
  );

  it('rejects a retired viewer before starting auth', async () => {
    const retired = { ...viewer, generation: 0 };

    const result = service.fetchPositionById(retired, lookup);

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

      const result = service.createSwapComment(viewer, comment);
      await jest.advanceTimersByTimeAsync(0);
      jest.advanceTimersByTime(15000);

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
            durationMs: 15000,
            ...(stage === 'json' && { httpStatus: 200 }),
          },
        ],
      ]);
    },
  );
});
