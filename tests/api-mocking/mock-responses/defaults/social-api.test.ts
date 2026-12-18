import { FEED_CAIP2_CHAINS } from '#app/core/Social/testUtils';
import { SOCIAL_API_MOCKS } from './social-api';

describe('SOCIAL_API_MOCKS', () => {
  it('mocks the supported networks list', () => {
    const supportedNetworksMock = SOCIAL_API_MOCKS.GET?.find(
      (mock) =>
        mock.urlEndpoint instanceof RegExp &&
        mock.urlEndpoint.test(
          'https://social.api.cx.metamask.io/api/v1/supportedNetworks',
        ),
    );

    expect(supportedNetworksMock).toEqual(
      expect.objectContaining({
        responseCode: 200,
        response: {
          fullSupport: [...FEED_CAIP2_CHAINS],
          partialSupport: [],
        },
      }),
    );
  });

  it('mocks empty open-position PnL for a wallet asset', () => {
    const openPositionMock = SOCIAL_API_MOCKS.GET?.find(
      (mock) =>
        mock.urlEndpoint instanceof RegExp &&
        mock.urlEndpoint.test(
          'https://social.api.cx.metamask.io/api/v2/traders/0xabc/eip155%3A1%2Ferc20%3A0xdef/open',
        ),
    );

    expect(openPositionMock).toEqual(
      expect.objectContaining({
        responseCode: 200,
        response: {
          positionAmount: 0,
          isOpen: false,
          boughtUsd: 0,
          soldUsd: 0,
          realizedPnl: 0,
          costBasis: 0,
          currentValueUSD: null,
          pnlValueUsd: null,
          pnlPercent: null,
          pnlStatus: 'in-progress',
        },
      }),
    );
  });

  it('keeps the list open-position route separate from the asset route', () => {
    const listOpenPositionMocks = (SOCIAL_API_MOCKS.GET ?? []).filter(
      (mock) =>
        mock.urlEndpoint instanceof RegExp &&
        mock.urlEndpoint.test(
          'https://social.api.cx.metamask.io/api/v2/traders/0xabc/positions/open',
        ),
    );

    expect(listOpenPositionMocks).toHaveLength(1);
    expect(listOpenPositionMocks[0]?.response).toEqual({
      positions: [],
      pagination: { hasMore: false },
      computedAt: expect.any(String),
    });
  });

  it.each([
    [
      'https://social.dev-api.cx.metamask.io/api/v1/traders/test-viewer/positions/closed?page=1',
      { positions: [], pagination: { hasMore: false } },
    ],
    [
      'https://social.dev-api.cx.metamask.io/api/v1/users/me/following',
      { following: [], count: 0, cursor: null },
    ],
    [
      'https://social.api.cx.metamask.io/api/v1/moderation/status',
      { banned: false, bannedAt: null, reason: null },
    ],
    [
      'https://social.api.cx.metamask.io/api/v1/feed?scope=all&chains=eip155%3A1&limit=30',
      { items: [], pagination: { olderCursor: null, newerCursor: null } },
    ],
    [
      'https://social.api.cx.metamask.io/api/v1/tokens/quote-tokens',
      { natives: [], stablecoins: [] },
    ],
    [
      'https://social.api.cx.metamask.io/api/v1/positions/eip155%3A999%2Fperp%3AETH',
      { items: [], pagination: { hasMore: false } },
    ],
    [
      'https://social.api.cx.metamask.io/api/v1/positions/eip155%3A999%2Fperp%3ABTC?page=2',
      { items: [], pagination: { hasMore: false } },
    ],
    [
      'https://social.api.cx.metamask.io/api/v1/positions/eip155%3A1%2Ferc20%3A0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48/followed-by-me',
      { items: [], pagination: { hasMore: false } },
    ],
  ])('mocks %s', (url, response) => {
    const matches = (SOCIAL_API_MOCKS.GET ?? []).filter(
      (mock) =>
        mock.urlEndpoint instanceof RegExp && mock.urlEndpoint.test(url),
    );

    expect(matches).toHaveLength(1);
    expect(matches[0]).toEqual(
      expect.objectContaining({ responseCode: 200, response }),
    );
  });
});
