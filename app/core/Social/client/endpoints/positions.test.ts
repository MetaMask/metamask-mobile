import { HttpError } from '@metamask/controller-utils';
import { createTraderFeedItem } from '../../testUtils';
import { createEndpoints, type OpenPositionPnl } from './index';

const assetId = 'eip155:999/perp:BTC';
const walletAddress = '0x0000000000000000000000000000000000000001';
const options = {
  signal: new AbortController().signal,
  deadline: 1700000015000,
};
const empty = { items: [], pagination: { hasMore: false } };

describe('position lookup', () => {
  it('represents a missing position as null', async () => {
    const api = createEndpoints(
      jest.fn().mockRejectedValue(new HttpError(404)),
    );

    const position = await api.fetchPositionById({ positionId: 'missing' });

    expect(position).toBeNull();
  });

  it('does not treat authorization failure as a missing position', async () => {
    const error = new HttpError(403);
    const api = createEndpoints(jest.fn().mockRejectedValue(error));

    const result = api.fetchPositionById({ positionId: 'private' });

    await expect(result).rejects.toBe(error);
  });
});

describe('token rankings', () => {
  it('allows holders to load anonymously and omits the default page', async () => {
    const page = {
      items: [
        createTraderFeedItem({
          chain: 'hyperliquid',
          tokenAddress: 'BTC',
          tokenSymbol: 'BTC',
        }),
      ],
      pagination: { hasMore: true, nextPage: 2 },
    };
    const request = jest.fn().mockResolvedValue(page);

    const result = await createEndpoints(request).fetchTokenHoldersPage(
      { assetId, page: 1 },
      options,
    );

    expect(request).toHaveBeenCalledWith(
      'fetchTokenHoldersPage',
      '/api/v1/positions/eip155%3A999%2Fperp%3ABTC',
      { ...options, auth: 'optional' },
    );
    expect(result).toEqual(page);
  });

  it('requires authentication for a numbered page of chart markers', async () => {
    const request = jest.fn().mockResolvedValue(empty);

    await createEndpoints(request).fetchFollowingTokenPositions(
      { assetId, page: 3 },
      options,
    );

    expect(request).toHaveBeenCalledWith(
      'fetchFollowingTokenPositions',
      '/api/v1/positions/eip155%3A999%2Fperp%3ABTC/followed-by-me?page=3',
      { ...options, auth: 'required' },
    );
  });

  it.each([
    ['fetchTokenHoldersPage', 404],
    ['fetchFollowingTokenPositions', 400],
    ['fetchFollowingTokenPositions', 404],
  ] as const)(
    'returns a terminal page for %s on HTTP %i',
    async (method, status) => {
      const api = createEndpoints(
        jest.fn().mockRejectedValue(new HttpError(status)),
      );

      const result = await api[method]({ assetId });

      expect(result).toEqual(empty);
    },
  );

  it.each([
    ['fetchTokenHoldersPage', 400],
    ['fetchFollowingTokenPositions', 401],
    ['fetchFollowingTokenPositions', 503],
  ] as const)('preserves the %s HTTP %i failure', async (method, status) => {
    const error = new HttpError(status);
    const api = createEndpoints(jest.fn().mockRejectedValue(error));

    const result = api[method]({ assetId });

    await expect(result).rejects.toBe(error);
  });

  it.each([null, { items: 'not an array' }])(
    'treats malformed ranking %j as empty',
    async (body) => {
      const api = createEndpoints(jest.fn().mockResolvedValue(body));

      const result = await api.fetchFollowingTokenPositions({ assetId });

      expect(result).toEqual(empty);
    },
  );
});

describe('wallet open PnL', () => {
  const pending: OpenPositionPnl = {
    pnlStatus: 'in-progress',
    isOpen: false,
    positionAmount: 0,
    boughtUsd: 0,
    soldUsd: 0,
    realizedPnl: 0,
    costBasis: 0,
  };
  const params = { walletAddress, assetId };

  it('retains in-progress PnL without market data for the requested wallet', async () => {
    const request = jest.fn().mockResolvedValue(pending);

    const result = await createEndpoints(request).fetchOpenPositionForAsset(
      params,
      options,
    );

    expect(request).toHaveBeenCalledWith(
      'fetchOpenPositionForAsset',
      `/api/v2/traders/${walletAddress}/eip155%3A999%2Fperp%3ABTC/open`,
      options,
    );
    expect(result).toEqual(pending);
  });

  it('keeps available amounts without inventing missing prices', async () => {
    const pnl = {
      ...pending,
      pnlStatus: 'ready',
      isOpen: true,
      positionAmount: 1,
      currentValueUSD: null,
    };
    const api = createEndpoints(jest.fn().mockResolvedValue(pnl));

    const result = await api.fetchOpenPositionForAsset(params);

    expect(result).toEqual(pnl);
  });

  it.each([403, 404])(
    'returns null for an unavailable wallet position on %i',
    async (status) => {
      const request = jest.fn().mockRejectedValue(new HttpError(status));

      const result =
        await createEndpoints(request).fetchOpenPositionForAsset(params);

      expect(result).toBeNull();
      expect(request).toHaveBeenCalledTimes(1);
    },
  );

  it('propagates failures unrelated to wallet ownership or a missing position', async () => {
    const error = new HttpError(500);
    const api = createEndpoints(jest.fn().mockRejectedValue(error));

    const result = api.fetchOpenPositionForAsset(params);

    await expect(result).rejects.toBe(error);
  });

  it.each([
    null,
    { ...pending, pnlStatus: 'unknown' },
    { ...pending, isOpen: 1 },
    { ...pending, boughtUsd: null },
    { ...pending, costBasis: Number.POSITIVE_INFINITY },
    { ...pending, pnlPercent: '0' },
  ])('rejects malformed PnL (case %#)', async (body) => {
    const api = createEndpoints(jest.fn().mockResolvedValue(body));

    const result = api.fetchOpenPositionForAsset(params);

    await expect(result).rejects.toThrow('Malformed Social position PnL');
  });
});
