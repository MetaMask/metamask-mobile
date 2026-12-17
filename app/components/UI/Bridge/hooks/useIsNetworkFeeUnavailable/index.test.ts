import {
  ChainId,
  formatChainIdToCaip,
  DeepPartial,
  toBridgeAssetV2,
  getNativeAssetForChainId,
  RequestStatus,
} from '@metamask/bridge-controller';
import { mockQuoteWithMetadata } from '../../_mocks_/bridgeQuoteWithMetadata';
import { renderHook } from '@testing-library/react-native';
import { isQuoteNetworkFeeUnavailable, useIsNetworkFeePending } from '.';
import { useBridgeQuoteData } from '../useBridgeQuoteData';
import { mergeWith } from 'lodash';

let mockQuotesLoadingStatus: RequestStatus | null = null;
let mockQuoteFirstVariant = 'control';
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: (state: unknown) => unknown) => selector({}),
}));
jest.mock('../../../../../core/redux/slices/bridge', () => ({
  selectBridgeControllerState: () => ({
    quotesLoadingStatus: mockQuotesLoadingStatus,
  }),
}));
jest.mock('../../utils/firstQuoteFlushAbTestConfig', () => ({
  ...jest.requireActual('../../utils/firstQuoteFlushAbTestConfig'),
  selectFirstQuoteAbTestVariant: () => mockQuoteFirstVariant,
}));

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
});

describe('useIsNetworkFeePending', () => {
  const quoteWithoutFee = createQuote({
    quote: { feeData: { network: [{ normalizedAmount: undefined }] } },
  });

  it.each([
    ['treatment', RequestStatus.LOADING, quoteWithoutFee, true],
    ['control', RequestStatus.LOADING, quoteWithoutFee, false],
    ['treatment', RequestStatus.FETCHED, quoteWithoutFee, false],
    ['treatment', RequestStatus.LOADING, createQuote(), false],
  ])(
    'handles variant %s with loading status %s',
    (variant, loadingStatus, quote, expected) => {
      mockQuoteFirstVariant = variant;
      mockQuotesLoadingStatus = loadingStatus;

      const { result } = renderHook(() => useIsNetworkFeePending(quote));

      expect(result.current).toBe(expected);
    },
  );
});
