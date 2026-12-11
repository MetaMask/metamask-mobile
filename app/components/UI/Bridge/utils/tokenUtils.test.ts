import { constants } from 'ethers';
import {
  convertApiTokenToBridgeToken,
  getNativeSourceToken,
  getDefaultDestToken,
  getDefaultTokenPairForChains,
  isNetworkSupportedForNonMarketSwapTab,
  isPairSupportedForNonMarketSwapTab,
  isSameBridgeToken,
  isTokenSupportedForNonMarketSwapTab,
  tokenMatchesQuery,
} from './tokenUtils';
import { getSecurityWarnings } from './tokenSecurityUtils';
import { BridgeToken, SecurityDataType } from '../types';
import {
  getNativeAssetForChainId,
  isNonEvmChainId,
} from '@metamask/bridge-controller';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { getSwapDestToken } from './getSwapDestToken';
import { createMockToken } from '../testUtils/fixtures';

// Mock dependencies
jest.mock('@metamask/utils', () => {
  const actual = jest.requireActual('@metamask/utils');
  return {
    ...actual,
    isCaipAssetType: jest.fn(actual.isCaipAssetType),
    parseCaipAssetType: jest.fn(actual.parseCaipAssetType),
    parseCaipChainId: jest.fn(actual.parseCaipChainId),
  };
});

jest.mock('@metamask/bridge-controller', () => {
  const actual = jest.requireActual('@metamask/bridge-controller');
  return {
    ...actual,
    getNativeAssetForChainId: jest.fn(actual.getNativeAssetForChainId),
    isNonEvmChainId: jest.fn(actual.isNonEvmChainId),
  };
});

jest.mock('../../../../util/address', () => {
  const actual = jest.requireActual('../../../../util/address');
  return {
    ...actual,
    safeToChecksumAddress: jest.fn(),
  };
});

describe('tokenUtils', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getNativeSourceToken', () => {
    it('returns formatted native token for EVM chain', () => {
      const result = getNativeSourceToken('eip155:1');

      expect(result).toEqual({
        address: constants.AddressZero,
        name: 'Ether',
        symbol: 'ETH',
        image: '',
        decimals: 18,
        chainId: '0x1',
      });
    });

    it('returns formatted native token for Solana chain using assetId', () => {
      const result = getNativeSourceToken(
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      );

      expect(result).toEqual({
        address: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
        name: 'Solana',
        symbol: 'SOL',
        image: '',
        decimals: 9,
        chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      });
    });

    it('returns native token with icon when iconUrl present', () => {
      const mockNativeAsset = {
        address: constants.AddressZero,
        name: 'Ethereum',
        symbol: 'ETH',
        decimals: 18,
        iconUrl: 'https://example.com/eth-icon.png',
      };

      (isNonEvmChainId as jest.Mock).mockReturnValue(false);
      (getNativeAssetForChainId as jest.Mock).mockReturnValue(mockNativeAsset);

      const result = getNativeSourceToken('eip155:1');

      expect(result).toEqual({
        address: constants.AddressZero,
        name: 'Ethereum',
        symbol: 'ETH',
        image: 'https://example.com/eth-icon.png',
        decimals: 18,
        chainId: '0x1',
      });
    });

    it('returns native token with empty name when name missing', () => {
      const mockNativeAsset = {
        address: constants.AddressZero,
        symbol: 'ETH',
        decimals: 18,
      };

      (getNativeAssetForChainId as jest.Mock).mockReturnValue(mockNativeAsset);

      const result = getNativeSourceToken('eip155:1');

      expect(result).toEqual({
        address: constants.AddressZero,
        name: '',
        symbol: 'ETH',
        image: '',
        decimals: 18,
        chainId: '0x1',
      });
    });
  });

  describe('convertApiTokenToBridgeToken', () => {
    it('converts an EVM slip44 asset to the zero address', () => {
      const result = convertApiTokenToBridgeToken({
        assetId: 'eip155:5042/slip44:5042',
        name: 'USDC',
        symbol: 'USDC',
        decimals: 18,
      });

      expect(result).toMatchObject({
        address: constants.AddressZero,
        chainId: '0x13b2',
      });
    });
  });

  describe('getDefaultDestToken', () => {
    it('returns token for direct hex chainId lookup', () => {
      const result = getDefaultDestToken(CHAIN_IDS.MAINNET);

      expect(result).toEqual(getSwapDestToken(CHAIN_IDS.MAINNET));
      expect(result?.chainId).toBe(CHAIN_IDS.MAINNET);
    });

    it('returns token for another valid hex chainId', () => {
      const result = getDefaultDestToken(CHAIN_IDS.OPTIMISM);

      expect(result).toEqual(getSwapDestToken(CHAIN_IDS.OPTIMISM));
      expect(result?.chainId).toBe(CHAIN_IDS.OPTIMISM);
    });

    it('returns undefined for hex chainId not in mapping', () => {
      const nonExistentChainId = '0x999999' as const;
      const result = getDefaultDestToken(nonExistentChainId);

      expect(result).toBeUndefined();
    });

    it('converts CAIP format to hex and returns matching token', () => {
      // eip155:1 should convert to 0x1 (MAINNET)
      const caipChainId = 'eip155:1';
      const result = getDefaultDestToken(caipChainId);

      expect(result).toBeDefined();
      expect(result?.symbol).toBe('mUSD');
      expect(result?.name).toBe('MetaMask USD');
      expect(result?.chainId).toBe(caipChainId); // Should return with original CAIP format
    });

    it('converts CAIP format for Optimism and returns matching token', () => {
      // eip155:10 should convert to 0xa (OPTIMISM)
      const caipChainId = 'eip155:10';
      const result = getDefaultDestToken(caipChainId);

      expect(result).toBeDefined();
      expect(result?.symbol).toBe('USDC');
      expect(result?.chainId).toBe(caipChainId); // Should return with original CAIP format
    });

    it('converts CAIP format for BSC and returns matching token', () => {
      // eip155:56 should convert to 0x38 (BSC)
      const caipChainId = 'eip155:56';
      const result = getDefaultDestToken(caipChainId);

      expect(result).toBeDefined();
      expect(result?.symbol).toBe('BSC-USD');
      expect(result?.chainId).toBe(caipChainId); // Should return with original CAIP format
    });

    it('returns undefined for CAIP format with no corresponding hex mapping', () => {
      // eip155:999999 should convert to 0xf423f but this won't exist in mapping
      const caipChainId = 'eip155:999999';
      const result = getDefaultDestToken(caipChainId);

      expect(result).toBeUndefined();
    });

    it('returns undefined for malformed CAIP format', () => {
      const malformedCaip = 'invalid:format:extra';
      const result = getDefaultDestToken(malformedCaip);

      expect(result).toBeUndefined();
    });

    it('returns undefined for CAIP format with non-numeric chain ID', () => {
      const invalidCaip = 'eip155:abc';
      const result = getDefaultDestToken(invalidCaip);

      expect(result).toBeUndefined();
    });

    it('returns undefined for empty string', () => {
      // @ts-expect-error - Testing edge case with invalid input
      const result = getDefaultDestToken('');

      expect(result).toBeUndefined();
    });

    it('returns undefined for string without colon (not CAIP format)', () => {
      const nonCaipString = 'notacaipformat';
      // @ts-expect-error - Testing edge case with invalid input
      const result = getDefaultDestToken(nonCaipString);

      expect(result).toBeUndefined();
    });

    it('handles edge case of CAIP format with zero chain ID', () => {
      // eip155:0 should convert to 0x0
      const caipChainId = 'eip155:0';
      const result = getDefaultDestToken(caipChainId);

      // This should return undefined since 0x0 is not in our mapping
      expect(result).toBeUndefined();
    });

    it('preserves token properties when converting CAIP to hex', () => {
      const caipChainId = 'eip155:1';
      const result = getDefaultDestToken(caipChainId);
      const originalToken = getSwapDestToken(CHAIN_IDS.MAINNET) as BridgeToken;

      expect(result).toBeDefined();
      expect(result?.address).toBe(originalToken.address);
      expect(result?.symbol).toBe(originalToken.symbol);
      expect(result?.name).toBe(originalToken.name);
      expect(result?.decimals).toBe(originalToken.decimals);
      expect(result?.image).toBe(originalToken.image);
      // Only chainId should be different (CAIP format instead of hex)
      expect(result?.chainId).toBe(caipChainId);
      expect(result?.chainId).not.toBe(originalToken.chainId);
    });
  });

  describe('getDefaultTokenPairForChains', () => {
    it('returns undefined when there are no enabled chains', () => {
      const result = getDefaultTokenPairForChains([]);

      expect(result).toBeUndefined();
    });

    it('anchors on Ethereum mainnet ETH/mUSD when Ethereum is enabled', () => {
      const result = getDefaultTokenPairForChains(['eip155:56', 'eip155:1']);

      expect(result?.sourceToken).toEqual(getNativeSourceToken('eip155:1'));
      expect(result?.sourceToken.chainId).toBe('0x1');
      expect(result?.destToken?.symbol).toBe('mUSD');
      expect(result?.destToken?.chainId).toBe('0x1');
    });

    it('falls back to the first enabled chain when Ethereum is not enabled', () => {
      const result = getDefaultTokenPairForChains(['eip155:56', 'eip155:8453']);

      expect(result?.sourceToken).toEqual(getNativeSourceToken('eip155:56'));
      expect(result?.sourceToken.chainId).toBe('0x38');
      expect(result?.destToken?.chainId).toBe('0x38');
    });

    it('omits destToken when the default dest would equal the source token', () => {
      // eip155:999999 has no configured dest token and no native token
      // mapping conflict scenario is hard to construct naturally, so this
      // guards against getDefaultDestToken returning undefined gracefully.
      const result = getDefaultTokenPairForChains(['eip155:999999']);

      expect(result?.sourceToken).toEqual(
        getNativeSourceToken('eip155:999999'),
      );
      expect(result?.destToken).toBeUndefined();
    });
  });

  describe('isNetworkSupportedForNonMarketSwapTab', () => {
    beforeEach(() => {
      jest
        .mocked(isNonEvmChainId)
        .mockImplementation(
          (chainId) =>
            typeof chainId === 'string' && chainId.startsWith('solana:'),
        );
    });

    it('returns true for an enabled EVM network', () => {
      expect(isNetworkSupportedForNonMarketSwapTab('0x1', ['eip155:1'])).toBe(
        true,
      );
    });

    it('returns false for a disabled network', () => {
      expect(
        isNetworkSupportedForNonMarketSwapTab('0x1', ['eip155:8453']),
      ).toBe(false);
    });

    it('returns false for a non-EVM network', () => {
      const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as const;

      expect(
        isNetworkSupportedForNonMarketSwapTab(solanaChainId, [solanaChainId]),
      ).toBe(false);
    });
  });

  describe('isTokenSupportedForNonMarketSwapTab', () => {
    it('returns true for a non-RWA token on an enabled network', () => {
      expect(
        isTokenSupportedForNonMarketSwapTab(createMockToken(), ['eip155:1']),
      ).toBe(true);
    });

    it('returns false for an RWA token on an enabled network', () => {
      expect(
        isTokenSupportedForNonMarketSwapTab(
          createMockToken({
            name: 'Ondo Tokenized Apple',
          }),
          ['eip155:1'],
        ),
      ).toBe(false);
    });

    it('returns false for a token on a disabled network', () => {
      expect(
        isTokenSupportedForNonMarketSwapTab(createMockToken(), ['eip155:8453']),
      ).toBe(false);
    });
  });

  describe('isPairSupportedForNonMarketSwapTab', () => {
    const sourceToken = createMockToken();
    const destToken = createMockToken({
      address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      symbol: 'USDC',
      name: 'USD Coin',
    });

    it('returns true for two tokens on the same enabled network', () => {
      expect(
        isPairSupportedForNonMarketSwapTab(sourceToken, destToken, [
          'eip155:1',
        ]),
      ).toBe(true);
    });

    it('returns false for a pair on a disabled network', () => {
      expect(
        isPairSupportedForNonMarketSwapTab(sourceToken, destToken, [
          'eip155:8453',
        ]),
      ).toBe(false);
    });

    it('returns false for a pair on a non-EVM network', () => {
      const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as const;

      expect(
        isPairSupportedForNonMarketSwapTab(
          createMockToken({ chainId: solanaChainId }),
          { ...destToken, chainId: solanaChainId },
          [solanaChainId],
        ),
      ).toBe(false);
    });

    it('returns false for a cross-chain pair on enabled networks', () => {
      expect(
        isPairSupportedForNonMarketSwapTab(
          sourceToken,
          { ...destToken, chainId: '0x2105' },
          ['eip155:1', 'eip155:8453'],
        ),
      ).toBe(false);
    });

    it('returns false when both sides are the same token', () => {
      expect(
        isPairSupportedForNonMarketSwapTab(sourceToken, sourceToken, [
          'eip155:1',
        ]),
      ).toBe(false);
    });

    it('returns false for an RWA destination token', () => {
      expect(
        isPairSupportedForNonMarketSwapTab(
          sourceToken,
          { ...destToken, name: 'Ondo Tokenized Apple' },
          ['eip155:1'],
        ),
      ).toBe(false);
    });

    it.each([
      ['source token', undefined, destToken],
      ['destination token', sourceToken, undefined],
    ])('returns false without a %s', (_label, source, dest) => {
      expect(
        isPairSupportedForNonMarketSwapTab(source, dest, ['eip155:1']),
      ).toBe(false);
    });
  });

  describe('tokenMatchesQuery', () => {
    const createToken = (
      overrides: Partial<BridgeToken> = {},
    ): BridgeToken => ({
      address: '0x1234567890abcdef',
      symbol: 'TEST',
      name: 'Test Token',
      decimals: 18,
      chainId: '0x1',
      ...overrides,
    });

    it('returns true when query is empty', () => {
      const token = createToken();

      expect(tokenMatchesQuery(token, '')).toBe(true);
    });

    it('matches token by name (case-insensitive)', () => {
      const token = createToken({ name: 'Ethereum' });

      expect(tokenMatchesQuery(token, 'ethereum')).toBe(true);
      expect(tokenMatchesQuery(token, 'ETHEREUM')).toBe(true);
      expect(tokenMatchesQuery(token, 'Ether')).toBe(true);
    });

    it('matches token by symbol (case-insensitive)', () => {
      const token = createToken({ symbol: 'ETH' });

      expect(tokenMatchesQuery(token, 'eth')).toBe(true);
      expect(tokenMatchesQuery(token, 'ETH')).toBe(true);
      expect(tokenMatchesQuery(token, 'Et')).toBe(true);
    });

    it('matches token by address (case-insensitive)', () => {
      const token = createToken({ address: '0xAbCdEf1234567890' });

      expect(tokenMatchesQuery(token, '0xabcdef')).toBe(true);
      expect(tokenMatchesQuery(token, '0xABCDEF')).toBe(true);
      expect(tokenMatchesQuery(token, 'abcdef1234')).toBe(true);
    });

    it('returns false when query does not match any field', () => {
      const token = createToken({
        name: 'Ethereum',
        symbol: 'ETH',
        address: '0x1234',
      });

      expect(tokenMatchesQuery(token, 'bitcoin')).toBe(false);
      expect(tokenMatchesQuery(token, 'BTC')).toBe(false);
      expect(tokenMatchesQuery(token, '0x9999')).toBe(false);
    });

    it('handles token with undefined name', () => {
      const token = createToken({ name: undefined });

      // Query that would only match name returns false
      expect(tokenMatchesQuery(token, 'token')).toBe(false);
      // Query matching symbol still works
      expect(tokenMatchesQuery(token, token.symbol)).toBe(true);
    });

    it('handles partial matches', () => {
      const token = createToken({
        name: 'Wrapped Bitcoin',
        symbol: 'WBTC',
      });

      expect(tokenMatchesQuery(token, 'wrap')).toBe(true);
      expect(tokenMatchesQuery(token, 'bit')).toBe(true);
      expect(tokenMatchesQuery(token, 'btc')).toBe(true);
    });
  });

  describe('isSameBridgeToken', () => {
    const ethToken: BridgeToken = {
      address: '0x0000000000000000000000000000000000000000',
      symbol: 'ETH',
      decimals: 18,
      chainId: '0x1',
    };
    const usdcToken: BridgeToken = {
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      symbol: 'USDC',
      decimals: 6,
      chainId: '0x1',
    };
    const usdcPolygonToken: BridgeToken = {
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      symbol: 'USDC',
      decimals: 6,
      chainId: '0x89',
    };

    it('returns false when the first token is undefined', () => {
      expect(isSameBridgeToken(undefined, usdcToken)).toBe(false);
    });

    it('returns false when the second token is undefined', () => {
      expect(isSameBridgeToken(usdcToken, undefined)).toBe(false);
    });

    it('returns true for the same address on the same chain', () => {
      expect(isSameBridgeToken(usdcToken, { ...usdcToken })).toBe(true);
    });

    it('returns false for different addresses on the same chain', () => {
      expect(isSameBridgeToken(ethToken, usdcToken)).toBe(false);
    });

    it('returns false for the same address on a different chain', () => {
      expect(isSameBridgeToken(usdcToken, usdcPolygonToken)).toBe(false);
    });

    it('returns false when only isMoneyToken differs', () => {
      const walletMusd: BridgeToken = {
        ...usdcToken,
        symbol: 'MUSD',
      };
      const moneyMusd: BridgeToken = {
        ...walletMusd,
        isMoneyToken: true,
      };

      expect(isSameBridgeToken(walletMusd, moneyMusd)).toBe(false);
      expect(isSameBridgeToken(moneyMusd, { ...walletMusd })).toBe(false);
    });
  });
});

describe('getSecurityWarnings', () => {
  it('returns descriptions from all features', () => {
    const token = createMockToken({
      securityData: {
        type: SecurityDataType.Malicious,
        metadata: {
          features: [
            {
              featureId: 'HONEYPOT',
              type: SecurityDataType.Warning,
              description: 'Honeypot risk',
            },
            {
              featureId: 'FAKE_TOKEN',
              type: SecurityDataType.Warning,
              description: 'Fake token warning',
            },
          ],
        },
      },
    });

    expect(getSecurityWarnings(token)).toEqual([
      'Honeypot risk',
      'Fake token warning',
    ]);
  });

  it('returns empty array when metadata is absent', () => {
    const token = createMockToken({
      securityData: { type: SecurityDataType.Warning },
    });
    expect(getSecurityWarnings(token)).toEqual([]);
  });

  it('returns empty array when securityData is absent', () => {
    const token = createMockToken({ securityData: undefined });
    expect(getSecurityWarnings(token)).toEqual([]);
  });

  it('returns empty array for undefined token', () => {
    expect(getSecurityWarnings(undefined)).toEqual([]);
  });

  it('returns empty array for null token', () => {
    expect(getSecurityWarnings(null)).toEqual([]);
  });
});
