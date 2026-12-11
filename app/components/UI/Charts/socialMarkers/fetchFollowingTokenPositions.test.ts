import AppConstants from '../../../../core/AppConstants';
import Engine from '../../../../core/Engine';
import {
  fetchFollowingTokenPositions,
  followingTokenPositionsUrl,
} from './fetchFollowingTokenPositions';
import { EMPTY_FOLLOWING_TOKEN_POSITIONS } from './constants';
import type { FollowingTokenPositionsResponse } from './types';

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: { controllerMessenger: { call: jest.fn() } },
}));

const mockMessengerCall = jest.mocked(Engine.controllerMessenger.call);

const assetId = 'eip155:1/erc20:0x6982508145454ce325ddbe47a25d4ec3d2311933';
const encodedAssetId = encodeURIComponent(assetId);
const host = AppConstants.SOCIAL_API_URL.replace(/\/$/, '');

const RESPONSE = {
  items: [
    {
      positionId: 'pos-1',
      actor: { profileId: 'p1', address: '0xabc', name: 'alice' },
      trades: [],
    },
  ],
  pagination: { hasMore: true, nextPage: 2 },
} as unknown as FollowingTokenPositionsResponse;

const mockResponse = (status: number, body: unknown = {}): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(body),
  }) as unknown as Response;

describe('followingTokenPositionsUrl', () => {
  it('builds the followed-by-me route on the social API with an encoded asset id', () => {
    expect(followingTokenPositionsUrl(assetId)).toBe(
      `${host}/api/v1/positions/${encodedAssetId}/followed-by-me`,
    );
  });

  it('appends the page only after the first page', () => {
    expect(followingTokenPositionsUrl(assetId, 1)).not.toContain('?page');
    expect(followingTokenPositionsUrl(assetId, 3)).toBe(
      `${host}/api/v1/positions/${encodedAssetId}/followed-by-me?page=3`,
    );
  });
});

describe('fetchFollowingTokenPositions', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockMessengerCall.mockResolvedValue('jwt-token');
    fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(mockResponse(200, RESPONSE));
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('sends the bearer token from AuthenticationController and returns the response', async () => {
    const controller = new AbortController();

    const result = await fetchFollowingTokenPositions(
      assetId,
      controller.signal,
    );

    expect(mockMessengerCall).toHaveBeenCalledWith(
      'AuthenticationController:getBearerToken',
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      `${host}/api/v1/positions/${encodedAssetId}/followed-by-me`,
      {
        headers: { Authorization: 'Bearer jwt-token' },
        signal: controller.signal,
      },
    );
    expect(result).toEqual(RESPONSE);
  });

  it('requests later pages with ?page and forwards the abort signal', async () => {
    const controller = new AbortController();

    await fetchFollowingTokenPositions(assetId, controller.signal, 2);

    expect(fetchSpy).toHaveBeenCalledWith(
      `${host}/api/v1/positions/${encodedAssetId}/followed-by-me?page=2`,
      {
        headers: { Authorization: 'Bearer jwt-token' },
        signal: controller.signal,
      },
    );
  });

  it('rejects when the signal aborts the request', async () => {
    const controller = new AbortController();
    fetchSpy.mockImplementation(
      async (_url: string, init: { signal: AbortSignal }): Promise<Response> =>
        new Promise<Response>((_resolve, reject) => {
          if (init.signal.aborted) reject(new Error('Aborted'));
          init.signal.addEventListener('abort', () =>
            reject(new Error('Aborted')),
          );
        }),
    );

    const pending = fetchFollowingTokenPositions(assetId, controller.signal, 3);
    controller.abort();

    await expect(pending).rejects.toThrow('Aborted');
  });

  it('returns empty without a request when no bearer token is available', async () => {
    mockMessengerCall.mockRejectedValue(new Error('signed out'));

    const result = await fetchFollowingTokenPositions(assetId);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result).toEqual(EMPTY_FOLLOWING_TOKEN_POSITIONS);
  });

  it.each([
    ['the route is not served', 404],
    ['the asset chain is not supported', 400],
  ])('returns empty when %s (%i)', async (_label, status) => {
    fetchSpy.mockResolvedValue(mockResponse(status));

    const result = await fetchFollowingTokenPositions(assetId);

    expect(result).toEqual(EMPTY_FOLLOWING_TOKEN_POSITIONS);
  });

  it('throws with the status only on other failures', async () => {
    fetchSpy.mockResolvedValue(mockResponse(500));

    await expect(fetchFollowingTokenPositions(assetId)).rejects.toThrow(
      'Following token positions request failed with status 500',
    );
  });

  it('normalises a malformed body to an empty list', async () => {
    fetchSpy.mockResolvedValue(mockResponse(200, { items: 'nope' }));

    const result = await fetchFollowingTokenPositions(assetId);

    expect(result).toEqual(EMPTY_FOLLOWING_TOKEN_POSITIONS);
  });
});
