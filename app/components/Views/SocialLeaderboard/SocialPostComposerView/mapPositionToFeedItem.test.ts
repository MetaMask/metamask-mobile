import type { Position } from '@metamask/social-controllers';
import { DAY, HOUR } from '../../../../constants/time';
import {
  KLIPY_STATIC_GIF_EXAMPLE,
  KLIPY_STATIC_GIF_HOST,
} from '../../../UI/SocialFeed/utils/klipyGifComment';
import { computeLivePositionFigures } from '../../../UI/SocialFeed/live/computeLivePositionFigures';
import { mapPositionToFeedItem } from './mapPositionToFeedItem';

jest.mock('../../../UI/SocialFeed/utils/formatters', () => ({
  formatPercent: (value: number | null | undefined) =>
    value == null ? '—' : `${value}%`,
  formatSignedUsd: (value: number | null | undefined) =>
    value == null ? '—' : `$${value}`,
  formatSignedAbbreviatedUsd: (value: number | null | undefined) =>
    value == null ? '—' : `$${value}`,
  formatTradeUnitPrice: (value: number | null | undefined) =>
    value == null ? '—' : `$${value}`,
  formatAbbreviatedUsd: (value: number | null | undefined) =>
    value == null ? '—' : `$${value}`,
  formatUsd: (value: number | null | undefined) =>
    value == null ? '—' : `$${value}`,
}));

jest.mock('../../../UI/SocialFeed/utils/perp', () => ({
  isPerpPosition: (position: { perpPositionType?: string; chain?: string }) =>
    position.perpPositionType != null || position.chain === 'hyperliquid',
  isClosedPosition: () => false,
  getPerpPositionDirection: (position: {
    perpPositionType?: 'long' | 'short' | null;
  }) => position.perpPositionType ?? null,
  getSupportedXyzPerpMarketSymbol: (symbol: string) => ({
    targetSymbol: symbol,
    requiresXyzMarketCheck: false,
  }),
}));

const openSpot: Position = {
  positionId: 'eth-spot',
  tokenSymbol: 'ETH',
  tokenName: 'Ethereum',
  tokenAddress: '0xeth',
  chain: 'ethereum',
  positionAmount: 0.24,
  boughtUsd: 442,
  soldUsd: 0,
  realizedPnl: 0,
  costBasis: 442,
  trades: [
    {
      direction: 'buy',
      intent: 'enter',
      tokenAmount: 0.24,
      usdCost: 442,
      timestamp: 1_700_000_000,
      transactionHash: '0x1',
    },
  ],
  lastTradeAt: 1_700_007_200,
  currentValueUSD: 720,
  pnlValueUsd: 278,
  pnlPercent: 0.02,
};

const closedSpot: Position = {
  ...openSpot,
  positionAmount: 0,
  currentValueUSD: 0,
  realizedPnl: 100,
  pnlValueUsd: 100,
  trades: [
    {
      direction: 'buy',
      intent: 'enter',
      tokenAmount: 2,
      usdCost: 200,
      timestamp: 1_700_000_000,
      transactionHash: '0x1',
    },
    {
      direction: 'sell',
      intent: 'exit',
      tokenAmount: 2,
      usdCost: 300,
      timestamp: 1_700_003_600,
      transactionHash: '0x2',
    },
  ],
  lastTradeAt: 1_700_003_600,
};

const openPerp: Position = {
  ...openSpot,
  positionId: 'btc-perp',
  tokenSymbol: 'BTC',
  tokenName: 'Bitcoin',
  chain: 'hyperliquid',
  tokenAddress: '',
  perpPositionType: 'short',
  perpLeverage: 40,
  positionAmount: 0.01,
  positionAmountWithLeverage: 0.4,
  // As the API sends a 40x short of 0.4 BTC entered at 45,105 and marked at
  // 45,000: margin-sized cost basis, equity = margin + unrealized P&L.
  costBasis: 451.05,
  currentValueUSD: 493.05,
  pnlPercent: 9.4,
  pnlValueUsd: 42,
};

const LIVE_SPOT_TOKEN_ADDRESS = '0x6b175474e89094c44da98b954eedeac495271d0f';

const shortSpot: Position = {
  ...openSpot,
  tokenAddress: LIVE_SPOT_TOKEN_ADDRESS,
  positionAmount: -0.24,
  costBasis: 480,
};

describe('mapPositionToFeedItem', () => {
  it('maps an open spot position to a share card with copy trade', () => {
    const item = mapPositionToFeedItem(openSpot, 'this is alpha', {
      isClosed: false,
    });

    expect(item.variant).toBe('spotShare');
    if (item.variant !== 'spotShare') {
      return;
    }
    expect(item.comment).toBe('this is alpha');
    expect(item.author.username).toBe('giga-whale');
    expect(item.timestamp).toEqual(expect.any(Number));
    expect(item.side).toBe('buy');
    expect(item.showCopyTrade).toBe(true);
    expect(item.asset.symbol).toBe('ETH');
  });

  it('maps an open perp to the open perps card', () => {
    const item = mapPositionToFeedItem(openPerp, 'this is alpha', {
      isClosed: false,
    });

    expect(item.variant).toBe('perpsOpen');
    if (item.variant !== 'perpsOpen') {
      return;
    }
    expect(item.direction).toBe('short');
    expect(item.leverageLabel).toBe('40x');
  });

  it('labels an open perp with the time held since its first fill', () => {
    const openedAtSeconds = 1_700_000_000;
    const now = openedAtSeconds * 1000 + 2 * DAY + 2 * HOUR;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const position: Position = {
      ...openPerp,
      trades: [{ ...openPerp.trades[0], timestamp: openedAtSeconds }],
      lastTradeAt: openedAtSeconds,
    };

    try {
      const item = mapPositionToFeedItem(position, 'held short', {
        isClosed: false,
      });

      expect(item).toMatchObject({
        variant: 'perpsOpen',
        holdTimeLabel: '2d 2h',
      });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('counts an open perp hold from firstTradeAt when later fills are loaded', () => {
    const openedAtSeconds = 1_700_000_000;
    const now = openedAtSeconds * 1000 + 11 * DAY;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const position = {
      ...openPerp,
      firstTradeAt: openedAtSeconds,
      trades: [
        {
          ...openPerp.trades[0],
          timestamp: openedAtSeconds + (5 * DAY) / 1000,
        },
      ],
      lastTradeAt: openedAtSeconds + (5 * DAY) / 1000,
    };

    try {
      const item = mapPositionToFeedItem(position, 'held short', {
        isClosed: false,
      });

      expect(item).toMatchObject({
        variant: 'perpsOpen',
        holdTimeLabel: '11d',
      });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('derives a closed percent from realized P&L when the API omits pnlPercent', () => {
    const position: Position = {
      ...openPerp,
      pnlPercent: null,
      realizedPnl: 93.17,
      boughtUsd: 311.13,
      pnlValueUsd: 93.17,
      currentValueUSD: 0,
      positionAmount: 0,
    };

    const item = mapPositionToFeedItem(position, 'closed cl', {
      isClosed: true,
    });

    expect(item.variant).toBe('perpsClosed');
    expect(item.pnlLabel).toBe(`${(93.17 / 311.13) * 100}%`);
  });

  it('keeps a closed percent the API already sent', () => {
    const item = mapPositionToFeedItem(
      {
        ...openPerp,
        pnlPercent: 29.95,
        realizedPnl: 1,
        boughtUsd: 311.13,
        currentValueUSD: 0,
      },
      'closed cl',
      { isClosed: true },
    );

    expect(item.pnlLabel).toBe('29.95%');
  });

  it('maps a closed perp without copy trade', () => {
    const item = mapPositionToFeedItem(
      { ...openPerp, currentValueUSD: 0, realizedPnl: 100 },
      'this is alpha',
      { isClosed: true },
    );

    expect(item.variant).toBe('perpsClosed');
    if (item.variant !== 'perpsClosed') {
      return;
    }
    expect(item.holdTimeLabel).toBeTruthy();
    expect(item.isPnlPositive).toBe(true);
  });

  it('prices and dates a closed perp from its fills', () => {
    const closedPerp: Position = {
      ...openPerp,
      isOpen: false,
      positionAmount: 0,
      positionAmountWithLeverage: 0,
      currentValueUSD: 0,
      realizedPnl: 100,
      trades: [
        {
          direction: 'sell',
          intent: 'enter',
          tokenAmount: 1,
          usdCost: 43000,
          timestamp: 1_700_000_000,
          transactionHash: '0x1',
        },
        {
          direction: 'buy',
          intent: 'exit',
          tokenAmount: 1,
          usdCost: 42000,
          timestamp: 1_700_003_600,
          transactionHash: '0x2',
        },
      ],
      lastTradeAt: 1_700_003_600,
    };

    const item = mapPositionToFeedItem(closedPerp, 'closed perp', {
      isClosed: true,
    });

    expect(item.variant).toBe('perpsClosed');
    if (item.variant !== 'perpsClosed') {
      return;
    }
    expect(item.entryPriceLabel).toBe('$43000');
    expect(item.exitPriceLabel).toBe('$42000');
    expect(item.closedAtMs).toBe(1_700_003_600_000);
  });

  it('maps a closed spot position to the closed card without copy trade', () => {
    const item = mapPositionToFeedItem(
      { ...openSpot, realizedPnl: -12, currentValueUSD: 0 },
      'closed spot',
      { isClosed: true },
    );

    expect(item.variant).toBe('spotClosed');
    if (item.variant !== 'spotClosed') {
      return;
    }
    expect(item).not.toHaveProperty('showCopyTrade');
    expect(item.isPnlPositive).toBe(false);
  });

  it('derives closed spot entry and exit prices from the fills', () => {
    const item = mapPositionToFeedItem(closedSpot, 'closed spot', {
      isClosed: true,
    });

    expect(item.variant).toBe('spotClosed');
    if (item.variant !== 'spotClosed') {
      return;
    }
    expect(item.entryPriceLabel).toBe('$100');
    expect(item.exitPriceLabel).toBe('$150');
  });

  it('quotes closed spot entry and exit in market cap when the fills recorded one', () => {
    const item = mapPositionToFeedItem(
      {
        ...closedSpot,
        trades: [
          closedSpot.trades[0],
          { ...closedSpot.trades[1], marketCap: 1500 },
        ],
      },
      'closed spot',
      { isClosed: true },
    );

    expect(item.variant).toBe('spotClosed');
    if (item.variant !== 'spotClosed') {
      return;
    }
    expect(item.entryMarketCapLabel).toBe('$1000');
    expect(item.exitMarketCapLabel).toBe('$1500');
  });

  it('dates a closed spot position from its last trade', () => {
    const item = mapPositionToFeedItem(closedSpot, 'closed spot', {
      isClosed: true,
    });

    expect(item.variant).toBe('spotClosed');
    if (item.variant !== 'spotClosed') {
      return;
    }
    expect(item.closedAtMs).toBe(1_700_003_600_000);
  });

  it('maps a short spot side from a negative position amount', () => {
    const item = mapPositionToFeedItem(
      { ...openSpot, positionAmount: -1.5 },
      'short spot',
      { isClosed: false },
    );

    expect(item.variant).toBe('spotShare');
    if (item.variant !== 'spotShare') {
      return;
    }
    expect(item.side).toBe('sell');
  });

  it('prices the mark of a short spot from its absolute size', () => {
    const item = mapPositionToFeedItem(shortSpot, 'short spot', {
      isClosed: false,
    });

    expect(item.variant).toBe('spotShare');
    if (item.variant !== 'spotShare') {
      return;
    }
    expect(item.markPriceLabel).toBe('$3000');
  });

  it('derives a short spot entry from costBasis when no fill has an enter intent', () => {
    const item = mapPositionToFeedItem(
      { ...shortSpot, trades: [{ ...openSpot.trades[0], intent: 'exit' }] },
      'short spot',
      { isClosed: false },
    );

    expect(item.variant).toBe('spotShare');
    if (item.variant !== 'spotShare') {
      return;
    }
    expect(item.entryPriceLabel).toBe('$2000');
  });

  it('keeps the snapshot price of a short spot for the first live tick', () => {
    const item = mapPositionToFeedItem(shortSpot, 'short spot', {
      isClosed: false,
    });

    expect(item.variant).toBe('spotShare');
    if (item.variant !== 'spotShare' || item.live === undefined) {
      return;
    }
    expect(item.live.snapshotPrice).toBe(3000);
    expect(computeLivePositionFigures(item.live, 3000).pnlUsd).toBeCloseTo(278);
  });

  it('omits entry price when there is neither costBasis nor entry fills', () => {
    const item = mapPositionToFeedItem(
      { ...openPerp, costBasis: null, trades: [] },
      'this is alpha',
      { isClosed: false },
    );

    expect(item.variant).toBe('perpsOpen');
    if (item.variant !== 'perpsOpen') {
      return;
    }
    expect(item.entryPriceLabel).toBeUndefined();
  });

  it('omits leverage when the perp has no leverage field', () => {
    const item = mapPositionToFeedItem(
      { ...openPerp, perpLeverage: undefined },
      'this is alpha',
      { isClosed: false },
    );

    expect(item.variant).toBe('perpsOpen');
    if (item.variant !== 'perpsOpen') {
      return;
    }
    expect(item.leverageLabel).toBeUndefined();
  });

  it('uses lastTradeAt when there are no trades for hold time', () => {
    const item = mapPositionToFeedItem(
      {
        ...openSpot,
        trades: [],
        lastTradeAt: 1_700_000_000,
      },
      'no trades',
      { isClosed: true },
    );

    expect(item.variant).toBe('spotClosed');
    if (item.variant !== 'spotClosed') {
      return;
    }
    expect(item.holdTimeLabel).toBeTruthy();
  });

  it('builds a live price source for an open composer position', () => {
    const position = { ...openSpot, tokenAddress: LIVE_SPOT_TOKEN_ADDRESS };

    const item = mapPositionToFeedItem(position, 'this is alpha', {
      isClosed: false,
    });

    expect(item).toMatchObject({
      live: expect.objectContaining({
        // The live price key keeps the ERC-20 address lowercase, as the
        // gateway acknowledges OHLCV channels.
        key: 'spot:eip155:1/erc20:0x6b175474e89094c44da98b954eedeac495271d0f',
        kind: 'spot',
        positionAmount: 0.24,
        direction: 1,
        snapshotPrice: expect.closeTo(3000),
        marketCapPerPrice: null,
      }),
    });
  });

  it('builds a live perp price source for an open composer position', () => {
    const item = mapPositionToFeedItem(openPerp, 'this is alpha', {
      isClosed: false,
    });

    expect(item).toMatchObject({
      live: expect.objectContaining({
        key: 'perp:BTC',
        kind: 'perp',
        symbol: 'BTC',
        positionAmount: 0.4,
        direction: -1,
        snapshotPrice: expect.closeTo(45_000),
      }),
    });
  });

  it('prices the static mark of a leveraged perp on the feed basis', () => {
    const item = mapPositionToFeedItem(openPerp, 'this is alpha', {
      isClosed: false,
    });

    expect(item.variant).toBe('perpsOpen');
    if (item.variant !== 'perpsOpen') {
      return;
    }
    expect(item.markPriceLabel).toBe('$45000');
  });

  it('keeps the first live tick of a leveraged perp on the static P&L', () => {
    const item = mapPositionToFeedItem(openPerp, 'this is alpha', {
      isClosed: false,
    });

    expect(item.variant).toBe('perpsOpen');
    expect(item).toHaveProperty('live');
    if (item.variant !== 'perpsOpen' || item.live === undefined) {
      return;
    }
    const firstTick = computeLivePositionFigures(item.live, 45_000);
    expect(firstTick.pnlUsd).toBeCloseTo(42);
  });

  it('leaves an open composer position without a live source when live ticks are off', () => {
    const position = { ...openSpot, tokenAddress: LIVE_SPOT_TOKEN_ADDRESS };

    const item = mapPositionToFeedItem(position, 'this is alpha', {
      isClosed: false,
      liveTicks: false,
    });

    expect(item.variant).toBe('spotShare');
    expect(item).not.toHaveProperty('live');
  });

  it('leaves a closed composer position without a live price source', () => {
    const position = { ...closedSpot, tokenAddress: LIVE_SPOT_TOKEN_ADDRESS };

    const item = mapPositionToFeedItem(position, 'closed spot', {
      isClosed: true,
    });

    expect(item.variant).toBe('spotClosed');
    expect(item).not.toHaveProperty('live');
  });

  it('leaves a closed composer perp without a live price source', () => {
    const position = {
      ...openPerp,
      currentValueUSD: 0,
      positionAmount: 0,
      realizedPnl: 100,
    };

    const item = mapPositionToFeedItem(position, 'closed perp', {
      isClosed: true,
    });

    expect(item.variant).toBe('perpsClosed');
    expect(item).not.toHaveProperty('live');
  });

  it('carries the KLIPY GIF URL as commentGifUrl for a GIF-only pending post', () => {
    const item = mapPositionToFeedItem(openSpot, '', {
      isClosed: false,
      commentGifUrl: KLIPY_STATIC_GIF_EXAMPLE,
    });

    expect(item).toMatchObject({
      comment: '',
      commentGifUrl: KLIPY_STATIC_GIF_EXAMPLE,
    });
  });

  it('keeps the caption text free of the GIF URL', () => {
    const item = mapPositionToFeedItem(openPerp, 'this is alpha', {
      isClosed: false,
      commentGifUrl: KLIPY_STATIC_GIF_EXAMPLE,
    });

    expect(item.comment).toBe('this is alpha');
    expect(item.comment).not.toContain(KLIPY_STATIC_GIF_HOST);
  });

  it('ignores a commentGifUrl that is not a KLIPY static GIF', () => {
    const item = mapPositionToFeedItem(openSpot, 'this is alpha', {
      isClosed: false,
      commentGifUrl: 'https://media.test/party.gif',
    });

    expect(item).not.toHaveProperty('commentGifUrl');
  });
});
