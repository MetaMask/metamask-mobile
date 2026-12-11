import type { TokenAmount } from '../../../util/activity-adapters';
import { getTokenIconUrl, getTokenImageSource } from './tokenIcon';

jest.mock('../../../images/image-icons', () => ({
  __esModule: true,
  default: {
    ETH: 123,
    // Mirrors the module's real shape: a few entries are strings/functions and
    // must not be handed back as image sources.
    STRING_ICON: 'not-an-image-source',
    FUNCTION_ICON: () => null,
  },
}));

const makeToken = (overrides: Partial<TokenAmount>): TokenAmount => ({
  direction: 'in',
  amount: '1',
  symbol: 'UNKNOWN',
  ...overrides,
});

describe('getTokenIconUrl', () => {
  it('builds the CDN url and lowercases EVM asset ids', () => {
    expect(getTokenIconUrl('eip155:1/erc20:0xABC')).toBe(
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0xabc.png',
    );
  });

  it('leaves non-EVM asset ids untouched', () => {
    expect(getTokenIconUrl('solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp')).toBe(
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp.png',
    );
  });

  it('returns undefined without an asset id', () => {
    expect(getTokenIconUrl(undefined)).toBeUndefined();
  });
});

describe('getTokenImageSource', () => {
  it('returns the bundled icon when the symbol is known', () => {
    expect(getTokenImageSource(makeToken({ symbol: 'ETH' }))).toBe(123);
  });

  it('falls back to the CDN url when the bundled entry is not a source', () => {
    expect(
      getTokenImageSource(
        makeToken({
          symbol: 'STRING_ICON',
          assetId: 'eip155:1/erc20:0xABC',
        }),
      ),
    ).toEqual({
      uri: 'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0xabc.png',
    });
  });

  it('ignores inherited object properties instead of matching them by name', () => {
    // `Object.keys` only ever returned own keys; a symbol colliding with an
    // `Object.prototype` member must not resolve to a bundled icon.
    const result = getTokenImageSource(
      makeToken({
        symbol: 'toString',
        assetId: 'eip155:1/erc20:0xdef',
      }),
    );

    expect(result).toEqual({
      uri: 'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0xdef.png',
    });
  });

  it('returns the CDN url for an unknown symbol', () => {
    expect(
      getTokenImageSource(
        makeToken({
          symbol: 'UNKNOWN_TOKEN',
          assetId: 'eip155:1/erc20:0xABC',
        }),
      ),
    ).toEqual({
      uri: 'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0xabc.png',
    });
  });

  it('returns undefined when neither a bundled icon nor an asset id exists', () => {
    expect(
      getTokenImageSource(makeToken({ symbol: 'UNKNOWN_TOKEN' })),
    ).toBeUndefined();
    expect(getTokenImageSource(undefined)).toBeUndefined();
  });
});
