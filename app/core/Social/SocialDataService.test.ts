import { HttpError } from '@metamask/controller-utils';
import { createDeferredPromise } from '@metamask/utils';
import { buildTestService, viewer } from './testUtils/dataService';
import {
  createCopyTradeIntentResponse,
  createErrorResponse,
  createPosition,
} from './testUtils';
import { SocialApiError } from './errors';

const position = createPosition();
const lookup = { positionId: position.positionId };
const comment = { positionUid: position.positionId, commentText: 'Draft' };

describe('SocialDataService HTTP', () => {
  let service: ReturnType<typeof buildTestService>['service'];
  let request: ReturnType<typeof buildTestService>['request'];
  let getBearerToken: ReturnType<typeof buildTestService>['getBearerToken'];

  beforeEach(() => {
    jest.useFakeTimers();
    ({ service, request, getBearerToken } = buildTestService());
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
    },
  );

  it('accepts bodyless 204 responses', async () => {
    request.mockResolvedValue(new Response(null, { status: 204 }));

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
      });
      expect(request).not.toHaveBeenCalled();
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

  it('skips bearer lookup for explicitly anonymous holder reads', async () => {
    request.mockResolvedValue(new Response(JSON.stringify({ items: [] })));

    await service.fetchTokenHoldersPage(viewer, {
      assetId: 'chain/asset',
      anonymous: true,
    });

    expect(getBearerToken).not.toHaveBeenCalled();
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
    });
    expect(response.bodyUsed).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('lets the position endpoint interpret 404 as an absent position', async () => {
    request.mockResolvedValue(new Response(null, { status: 404 }));

    const result = await service.fetchPositionById(viewer, lookup);

    expect(result).toBeNull();
  });

  it('distinguishes a serialization failure from an unconfirmed write', async () => {
    const body = {
      ...comment,
      toJSON: () => {
        throw new Error('private draft');
      },
    };

    const result = service.createSwapComment(viewer, body);

    await expect(result).rejects.toMatchObject({ dispatched: false });
    await expect(result).rejects.not.toThrow(/private/u);
    expect(request).not.toHaveBeenCalled();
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
      });
      await expect(result).rejects.not.toThrow(/private/u);
      expect(request).toHaveBeenCalledTimes(1);
    },
  );

  it('prevents late dispatch when a viewer retires during authentication', async () => {
    const token = createDeferredPromise<string>();
    getBearerToken.mockReturnValueOnce(token.promise);

    const result = service.createSwapComment(viewer, comment);
    await jest.advanceTimersByTimeAsync(0);
    service.clearViewer();
    token.resolve('too late');

    await expect(result).rejects.toMatchObject({
      kind: 'cancellation',
      dispatched: false,
    });
    expect(getBearerToken).toHaveBeenCalledTimes(1);
    expect(request).not.toHaveBeenCalled();
  });

  it('rejects a retired viewer before starting auth', async () => {
    const retired = { ...viewer, generation: 0 };

    const result = service.fetchPositionById(retired, lookup);

    await expect(result).rejects.toMatchObject({
      kind: 'cancellation',
      dispatched: false,
    });
    expect(getBearerToken).not.toHaveBeenCalled();
  });

  it('aborts an in-flight write on viewer retirement without replay', async () => {
    const pending = createDeferredPromise<Response>();
    request.mockReturnValueOnce(pending.promise);

    const result = service.createSwapComment(viewer, comment);
    await jest.advanceTimersByTimeAsync(0);
    service.clearViewer();
    pending.reject(new Error('aborted'));

    await expect(result).rejects.toMatchObject({
      kind: 'cancellation',
      dispatched: true,
    });
    expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('discards a write response that finishes decoding after sign-out', async () => {
    const body = createDeferredPromise<unknown>();
    const response = new Response();
    jest.spyOn(response, 'json').mockReturnValue(body.promise);
    request.mockResolvedValueOnce(response);

    const result = service.createSwapComment(viewer, comment);
    await jest.advanceTimersByTimeAsync(0);
    service.clearViewer();
    body.resolve({ uid: 'previous-viewer' });

    await expect(result).rejects.toMatchObject({
      kind: 'cancellation',
      dispatched: true,
    });
    expect(request).toHaveBeenCalledTimes(1);
  });
});
