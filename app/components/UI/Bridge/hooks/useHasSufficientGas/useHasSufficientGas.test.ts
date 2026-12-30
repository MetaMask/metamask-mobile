import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { useHasSufficientGas } from './index';
import { useLatestBalance } from '../useLatestBalance';
import { useBridgeQuoteData } from '../useBridgeQuoteData';
import {
  ChainId,
  formatChainIdToCaip,
  getNativeAssetForChainId,
  toBridgeAssetV2,
} from '@metamask/bridge-controller';
import type { Hex } from '@metamask/byte-utils';
import { BigNumber } from 'ethers';

// Mock dependencies
jest.mock('../useLatestBalance');

describe('useHasSufficientGas', () => {
  const mockUseLatestBalance = useLatestBalance as jest.MockedFunction<
    typeof useLatestBalance
  >;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('when gas is included in the quote', () => {
    it('returns true when gasIncluded is true', () => {
      const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] = {
        chainId: 'eip155:1',
        quote: {
          gasIncluded: true,
          gasIncluded7702: false,
          feeData: {
            network: [
              {
                normalizedAmount: '0.001',
              },
            ],
          },
        },
      } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(true);
    });

    it('returns true when gasIncluded7702 is true', () => {
      const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] = {
        chainId: 'eip155:1',
        quote: {
          gasIncluded: false,
          gasIncluded7702: true,
          feeData: {
            network: [
              {
                normalizedAmount: '0.001',
              },
            ],
          },
        },
      } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(true);
    });

    it('returns true when both gasIncluded and gasIncluded7702 are true', () => {
      const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] = {
        chainId: 'eip155:1',
        quote: {
          gasIncluded: true,
          gasIncluded7702: true,
          feeData: {
            network: [
              {
                normalizedAmount: '0.001',
              },
            ],
          },
        },
      } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(true);
    });
  });

  describe('when an additional gas fee is required', () => {
    const mockQuote = {
      chainId: 'eip155:1',
      quote: {
        gasIncluded: false,
        gasIncluded7702: false,
        feeData: {
          network: [
            {
              normalizedAmount: '0.001',
              asset: toBridgeAssetV2(getNativeAssetForChainId(ChainId.ETH)),
            },
          ],
        },
      },
    } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

    it('includes the additional fee in the required gas balance', () => {
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '0.0015',
        atomicBalance: BigNumber.from('1500000000000000'),
      });

      const { result } = renderHookWithProvider(
        () =>
          useHasSufficientGas({
            additionalGasFeeInHex: '0x38d7ea4c68000',
            quote: mockQuote,
          }),
        { state: {} },
      );

      expect(result.current).toBe(false);
    });

    it('checks the additional fee when quote gas is included', () => {
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '0.0005',
        atomicBalance: BigNumber.from('500000000000000'),
      });

      const { result } = renderHookWithProvider(
        () =>
          useHasSufficientGas({
            additionalGasFeeInHex: '0x38d7ea4c68000',
            quote: {
              ...mockQuote,
              quote: {
                ...mockQuote?.quote,
                gasIncluded: true,
              },
            } as ReturnType<typeof useBridgeQuoteData>['activeQuote'],
          }),
        { state: {} },
      );

      expect(result.current).toBe(false);
    });
  });

  describe('when gas is not included in the quote', () => {
    const createStellarNonNativeQuote = () => {
      const nativeAsset = toBridgeAssetV2(
        getNativeAssetForChainId(ChainId.STELLAR),
      );
      return {
        chainId: formatChainIdToCaip(ChainId.STELLAR),
        quote: {
          src: {
            asset: {
              assetId:
                'stellar:pubnet/credit_alphanum4:USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
            },
          },
          feeData: {
            network: [{ normalizedAmount: '0.00001', asset: nativeAsset }],
            reserve: [{ normalizedAmount: '1.5', asset: nativeAsset }],
          },
        },
      } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];
    };

    it('returns false when native balance cannot cover quote fee and reserve for a non-native source', () => {
      const mockQuote = createStellarNonNativeQuote();
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '0.4',
        atomicBalance: BigNumber.from('4000000'),
      });

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(false);
    });

    it('returns true when native balance covers quote fee and reserve for a non-native source', () => {
      const mockQuote = createStellarNonNativeQuote();
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '2',
        atomicBalance: BigNumber.from('20000000'),
      });

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(true);
    });

    describe('for EVM chains', () => {
      it('should return true when user has sufficient gas balance', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.001',
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.ETH),
                    ),
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

        // User has 0.01 ETH
        mockUseLatestBalance.mockReturnValue({
          displayBalance: '0.01',
          atomicBalance: BigNumber.from('10000000000000000'), // 0.01 ETH in wei
        });

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: mockQuote }),
          { state: {} },
        );

        expect(result.current).toBe(true);
      });

      it('should return false when user has insufficient gas balance', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.01',
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.ETH),
                    ),
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

        // User has 0.001 ETH
        mockUseLatestBalance.mockReturnValue({
          displayBalance: '0.001',
          atomicBalance: BigNumber.from('1000000000000000'), // 0.001 ETH in wei
        });

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: mockQuote }),
          { state: {} },
        );

        expect(result.current).toBe(false);
      });

      it('should handle scientific notation in total gas fee', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: '9.200359292e-8',
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.ETH),
                    ),
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

        // User has 0.001 ETH (more than enough for the tiny gas fee)
        mockUseLatestBalance.mockReturnValue({
          displayBalance: '0.001',
          atomicBalance: BigNumber.from('1000000000000000'), // 0.001 ETH in wei
        });

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: mockQuote }),
          { state: {} },
        );

        // Should return true since 0.001 ETH > 0.00000009200359292 ETH
        expect(result.current).toBe(true);
      });

      it('should return null when gas token balance is not available', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.001',
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.ETH),
                    ),
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

        mockUseLatestBalance.mockReturnValue(undefined);

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: mockQuote }),
          { state: {} },
        );

        expect(result.current).toBe(null);
      });

      it.each([undefined, ''])(
        'returns true when gas fee amount is %p, treating it as zero',
        (normalizedAmount) => {
          const mockQuote: ReturnType<
            typeof useBridgeQuoteData
          >['activeQuote'] = {
            chainId: 'eip155:1',
            quote: {
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount,
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.ETH),
                    ),
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

          mockUseLatestBalance.mockReturnValue(undefined);

          const { result } = renderHookWithProvider(
            () => useHasSufficientGas({ quote: mockQuote }),
            { state: {} },
          );

          expect(result.current).toBe(true);
        },
      );

      it('checks only the additional fee when gas fee amount is not available', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: undefined,
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.ETH),
                    ),
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

        mockUseLatestBalance.mockReturnValue({
          displayBalance: '0.0005',
          atomicBalance: BigNumber.from('500000000000000'),
        });

        const { result } = renderHookWithProvider(
          () =>
            useHasSufficientGas({
              additionalGasFeeInHex: '0x38d7ea4c68000',
              quote: mockQuote,
            }),
          { state: {} },
        );

        expect(result.current).toBe(false);
      });

      it('should return null when gas token balance atomicBalance is not available', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.001',
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.ETH),
                    ),
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

        mockUseLatestBalance.mockReturnValue({
          displayBalance: '0.01',
          atomicBalance: undefined,
        });

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: mockQuote }),
          { state: {} },
        );

        expect(result.current).toBe(null);
      });
    });

    describe('for Solana', () => {
      it('should return true when user has sufficient SOL balance', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
            quote: {
              gasIncluded: false,
              gasIncluded7702: false,
              srcChainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.001',
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.SOLANA),
                    ),
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

        // User has 0.01 SOL
        mockUseLatestBalance.mockReturnValue({
          displayBalance: '0.01',
          atomicBalance: BigNumber.from('10000000'), // 0.01 SOL in lamports
        });

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: mockQuote }),
          { state: {} },
        );

        expect(result.current).toBe(true);
      });

      it('should return false when user has insufficient SOL balance', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
            quote: {
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.01',
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.SOLANA),
                    ),
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

        // User has 0.001 SOL
        mockUseLatestBalance.mockReturnValue({
          displayBalance: '0.001',
          atomicBalance: BigNumber.from('1000000'), // 0.001 SOL in lamports
        });

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: mockQuote }),
          { state: {} },
        );

        expect(result.current).toBe(false);
      });
    });

    describe('for Bitcoin', () => {
      it('uses totalNetworkFee to validate BTC gas balance', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: formatChainIdToCaip(ChainId.BTC),
            quote: {
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.00005',
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.BTC),
                    ),
                  },
                  {
                    normalizedAmount: '0.00005',
                    asset: toBridgeAssetV2(
                      getNativeAssetForChainId(ChainId.BTC),
                    ),
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

        mockUseLatestBalance.mockReturnValue({
          displayBalance: '0.001',
          atomicBalance: BigNumber.from('100000'), // 0.001 BTC in sats
        });

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: mockQuote }),
          { state: {} },
        );

        expect(result.current).toBe(true);
      });
    });
  });

  describe('when quote is undefined', () => {
    it('should return null when quote is undefined', () => {
      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: undefined }),
        { state: {} },
      );

      expect(result.current).toBe(null);
    });
  });
});
