import { renderHook } from '@testing-library/react-native';
import {
  ChainId,
  formatChainIdToCaip,
  DeepPartial,
  toBridgeAssetV2,
  getNativeAssetForChainId,
} from '@metamask/bridge-controller';
import { mockQuoteWithMetadata } from '../../_mocks_/bridgeQuoteWithMetadata';
import { isQuoteNetworkFeeUnavailable, useIsNetworkFeeUnavailable } from '.';
import { useBridgeQuoteData } from '../useBridgeQuoteData';
import { mergeWith } from 'lodash';

type ActiveQuote = ReturnType<typeof useBridgeQuoteData>['activeQuote'];

const createQuote = (
  overrides: DeepPartial<NonNullable<ActiveQuote>> = {},
): ActiveQuote =>
  mergeWith(
    {},
    mockQuoteWithMetadata,
    {
      chainId: formatChainIdToCaip(ChainId.BTC),
      quote: {
        feeData: {
          network: [
            {
              normalizedAmount: '0.0001',
              asset: toBridgeAssetV2(getNativeAssetForChainId(ChainId.BTC)),
            },
          ],
        },
      },
    },
    overrides,
    (_, srcValue) => srcValue,
  );

describe('isQuoteNetworkFeeUnavailable', () => {
  it('returns true for a BTC quote with zero network fee', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          quote: {
            feeData: {
              network: [{ normalizedAmount: '0' }],
            },
          },
        }),
      ),
    ).toBe(true);
  });

  it('returns true for a BTC quote with negative network fee', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          quote: {
            feeData: {
              network: [{ normalizedAmount: '-0.0001' }],
            },
          },
        }),
      ),
    ).toBe(true);
  });

  it('returns true for a BTC quote with missing network fee amount', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          quote: {
            feeData: {
              network: [{ normalizedAmount: undefined }],
            },
          },
        }),
      ),
    ).toBe(true);
  });

  it('returns false for a BTC quote with positive network fee', () => {
    expect(isQuoteNetworkFeeUnavailable(createQuote())).toBe(false);
  });

  it('returns false for a non-BTC/non-Tron/non-Stellar quote with zero network fee', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          chainId: formatChainIdToCaip(1),
          quote: {
            feeData: {
              network: [{ normalizedAmount: '0' }],
            },
          },
        }),
      ),
    ).toBe(false);
  });

  it('returns true for a Tron quote with zero network fee', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          chainId: formatChainIdToCaip(ChainId.TRON),
          quote: {
            feeData: {
              network: [{ normalizedAmount: '0' }],
            },
          },
        }),
      ),
    ).toBe(true);
  });

  it('returns true for a Tron quote with negative network fee', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          chainId: formatChainIdToCaip(ChainId.TRON),
          quote: {
            feeData: {
              network: [{ normalizedAmount: '-1' }],
            },
          },
        }),
      ),
    ).toBe(true);
  });

  it('returns true for a Tron quote with missing network fee amount', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          chainId: formatChainIdToCaip(ChainId.TRON),
          quote: {
            ...mockQuoteWithMetadata.quote,
            feeData: {
              network: [{ normalizedAmount: undefined }],
            },
          },
        }),
      ),
    ).toBe(true);
  });

  it('returns false for a Tron quote with positive network fee', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          chainId: formatChainIdToCaip(ChainId.TRON),
        }),
      ),
    ).toBe(false);
  });

  it('returns true for a Stellar quote with zero network fee', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          chainId: formatChainIdToCaip(ChainId.STELLAR),
          quote: {
            ...mockQuoteWithMetadata.quote,
            feeData: {
              network: [{ normalizedAmount: '0' }],
            },
          },
        }),
      ),
    ).toBe(true);
  });

  it('returns true for a Stellar quote with negative network fee', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          chainId: formatChainIdToCaip(ChainId.STELLAR),
          quote: {
            ...mockQuoteWithMetadata.quote,
            feeData: {
              network: [{ normalizedAmount: '-1' }],
            },
          },
        }),
      ),
    ).toBe(true);
  });

  it('returns true for a Stellar quote with missing network fee amount', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          chainId: formatChainIdToCaip(ChainId.STELLAR),
          quote: {
            ...mockQuoteWithMetadata.quote,
            feeData: {
              network: [{ normalizedAmount: undefined }],
            },
          },
        }),
      ),
    ).toBe(true);
  });

  it('returns false for a Stellar quote with positive network fee', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          chainId: formatChainIdToCaip(ChainId.STELLAR),
        }),
      ),
    ).toBe(false);
  });

  it('returns false when the quote has no source chain', () => {
    expect(
      isQuoteNetworkFeeUnavailable(
        createQuote({
          chainId: null as never,
        }),
      ),
    ).toBe(false);
  });

  it('returns false when there is no quote', () => {
    const result = isQuoteNetworkFeeUnavailable(undefined);

    expect(result).toBe(false);
  });

  it('returns true when a BTC quote has no fee data', () => {
    const quote = createQuote({
      quote: {
        feeData: undefined,
      },
    });

    const result = isQuoteNetworkFeeUnavailable(quote);

    expect(result).toBe(true);
  });

  it.each(['NaN', 'Infinity'] as const)(
    'returns true for a BTC quote with a non-finite %s network fee',
    (normalizedAmount) => {
      const quote = createQuote({
        quote: {
          feeData: {
            network: [{ normalizedAmount }],
          },
        },
      });

      const result = isQuoteNetworkFeeUnavailable(quote);

      expect(result).toBe(true);
    },
  );

  it('returns false when only the relayer fee is a positive amount', () => {
    const quote = createQuote({
      quote: {
        feeData: {
          network: [],
          relayer: [
            {
              normalizedAmount: '0.0001',
              asset: toBridgeAssetV2(getNativeAssetForChainId(ChainId.BTC)),
            },
          ],
        },
      },
    });

    const result = isQuoteNetworkFeeUnavailable(quote);

    expect(result).toBe(false);
  });
});

describe('useIsNetworkFeeUnavailable', () => {
  it('returns true when the quote network fee is unavailable', () => {
    const quote = createQuote({
      quote: {
        feeData: {
          network: [{ normalizedAmount: '0' }],
        },
      },
    });

    const { result } = renderHook(() => useIsNetworkFeeUnavailable(quote));

    expect(result.current).toBe(true);
  });

  it('returns false when the quote network fee is available', () => {
    const quote = createQuote();

    const { result } = renderHook(() => useIsNetworkFeeUnavailable(quote));

    expect(result.current).toBe(false);
  });
});
