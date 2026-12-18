import { createTraderFeedItem, jsonResponse } from '../../testUtils';
import { buildTestService, viewer } from '../../testUtils/dataService';
import type { OpenPositionPnl } from './index';

let harness: ReturnType<typeof buildTestService>;
beforeEach(() => {
  harness = buildTestService();
});
afterEach(() => harness.service.destroy());

const assetId = 'eip155:999/perp:BTC';
const walletAddress = '0x0000000000000000000000000000000000000001';
const empty = { items: [], pagination: { hasMore: false } };

describe('position lookup', () => {
  it('represents a missing position as null', async () => {
    harness.request.mockResolvedValueOnce(jsonResponse({}, 404));

    const position = await harness.service.fetchPositionById(viewer, {
      positionId: 'missing',
    });

    expect(position).toBeNull();
  });

  it('does not treat authorization failure as a missing position', async () => {
    const statusCode = 403;
    harness.request.mockImplementation(async () =>
      jsonResponse({}, statusCode),
    );

    const result = harness.service.fetchPositionById(viewer, {
      positionId: 'private',
    });

    await expect(result).rejects.toMatchObject({ httpStatus: statusCode });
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
    harness.getBearerToken.mockResolvedValueOnce('');
    harness.request.mockResolvedValueOnce(jsonResponse(page));

    const result = await harness.service.fetchTokenHoldersPage(viewer, {
      assetId,
      page: 1,
    });

    expect(harness.request.mock.calls[0][0]).toBe(
      'https://social.example.invalid/api/v1/positions/eip155%3A999%2Fperp%3ABTC',
    );
    expect(result).toEqual(page);
  });

  it('requires authentication for a numbered page of chart markers', async () => {
    harness.request.mockResolvedValueOnce(jsonResponse(empty));

    await harness.service.fetchFollowingTokenPositions(viewer, {
      assetId,
      page: 3,
    });

    expect(harness.request.mock.calls[0][0]).toBe(
      'https://social.example.invalid/api/v1/positions/eip155%3A999%2Fperp%3ABTC/followed-by-me?page=3',
    );
    expect(harness.request.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: 'Bearer viewer-token',
    });
  });

  it.each([
    ['fetchTokenHoldersPage', 404],
    ['fetchFollowingTokenPositions', 400],
    ['fetchFollowingTokenPositions', 404],
  ] as const)(
    'returns a terminal page for %s on HTTP %i',
    async (method, status) => {
      harness.request.mockResolvedValueOnce(jsonResponse({}, status));

      const result = await harness.service[method](viewer, { assetId });

      expect(result).toEqual(empty);
    },
  );

  it.each([
    ['fetchTokenHoldersPage', 400],
    ['fetchFollowingTokenPositions', 401],
    ['fetchFollowingTokenPositions', 503],
  ] as const)('preserves the %s HTTP %i failure', async (method, status) => {
    harness.request.mockImplementation(async () => jsonResponse({}, status));

    const result = harness.service[method](viewer, { assetId });

    await expect(result).rejects.toMatchObject({ httpStatus: status });
  });

  it.each([null, { items: 'not an array' }])(
    'treats malformed ranking %j as empty',
    async (body) => {
      harness.request.mockResolvedValueOnce(jsonResponse(body));

      const result = await harness.service.fetchFollowingTokenPositions(
        viewer,
        {
          assetId,
        },
      );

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
    harness.request.mockResolvedValueOnce(jsonResponse(pending));

    const result = await harness.service.fetchOpenPositionForAsset(
      viewer,
      params,
    );

    expect(harness.request.mock.calls[0][0]).toBe(
      `https://social.example.invalid/api/v2/traders/${walletAddress}/eip155%3A999%2Fperp%3ABTC/open`,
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
    harness.request.mockResolvedValueOnce(jsonResponse(pnl));

    const result = await harness.service.fetchOpenPositionForAsset(
      viewer,
      params,
    );

    expect(result).toEqual(pnl);
  });

  it.each([403, 404])(
    'returns null for an unavailable wallet position on %i',
    async (status) => {
      harness.request.mockResolvedValueOnce(jsonResponse({}, status));

      const result = await harness.service.fetchOpenPositionForAsset(
        viewer,
        params,
      );

      expect(result).toBeNull();
      expect(harness.request).toHaveBeenCalledTimes(1);
    },
  );

  it('propagates failures unrelated to wallet ownership or a missing position', async () => {
    const statusCode = 500;
    harness.request.mockImplementation(async () =>
      jsonResponse({}, statusCode),
    );

    const result = harness.service.fetchOpenPositionForAsset(viewer, params);

    await expect(result).rejects.toMatchObject({ httpStatus: statusCode });
  });

  it.each([
    null,
    { ...pending, pnlStatus: 'unknown' },
    { ...pending, isOpen: 1 },
    { ...pending, boughtUsd: null },
    { ...pending, costBasis: Number.POSITIVE_INFINITY },
    { ...pending, pnlPercent: '0' },
  ])('rejects malformed PnL (case %#)', async (body) => {
    harness.request.mockResolvedValueOnce(jsonResponse(body));

    const result = harness.service.fetchOpenPositionForAsset(viewer, params);

    await expect(result).rejects.toThrow('Malformed Social position PnL');
  });
});
