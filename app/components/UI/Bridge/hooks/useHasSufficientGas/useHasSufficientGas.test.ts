import { cloneDeep } from 'lodash';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { useHasSufficientGas } from './index';
import { useLatestBalance } from '../useLatestBalance';
import { useBridgeQuoteData } from '../useBridgeQuoteData';
import { useBridgeSession } from '../useBridgeSession';
import {
  ChainId,
  formatChainIdToCaip,
  getNativeAssetForChainId,
  toBridgeAssetV2,
} from '@metamask/bridge-controller';
import type { Hex } from '@metamask/byte-utils';
import { BigNumber } from 'ethers';
import {
  evmAccountId,
  initialState as mockBridgeState,
  trxAccountId,
  trxNativeTokenAddress,
} from '../../_mocks_/initialState';
import { useIsHardwareWalletForBridge } from '../useIsHardwareWalletForBridge';

// Mock dependencies
jest.mock('../useLatestBalance');
jest.mock('../useBridgeSession', () => ({
  useBridgeSession: jest.fn(() => ({ latestSourceBalance: undefined })),
}));
jest.mock('../useIsHardwareWalletForBridge', () => ({
  useIsHardwareWalletForBridge: jest.fn(() => false),
}));

describe('useHasSufficientGas', () => {
  const mockUseLatestBalance = useLatestBalance as jest.MockedFunction<
    typeof useLatestBalance
  >;
  const mockUseBridgeSession = useBridgeSession as jest.MockedFunction<
    typeof useBridgeSession
  >;
  const mockUseIsHardwareWalletForBridge =
    useIsHardwareWalletForBridge as jest.MockedFunction<
      typeof useIsHardwareWalletForBridge
    >;

  const NATIVE_ETH_ASSET = toBridgeAssetV2(
    getNativeAssetForChainId(ChainId.ETH),
  );
  const NATIVE_SOL_ASSET = toBridgeAssetV2(
    getNativeAssetForChainId(ChainId.SOLANA),
  );
  const NATIVE_BTC_ASSET = toBridgeAssetV2(
    getNativeAssetForChainId(ChainId.BTC),
  );
  const NATIVE_TRON_ASSET = getNativeAssetForChainId(ChainId.TRON);
  const USDC_ASSET_ID =
    'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseBridgeSession.mockReturnValue({
      latestSourceBalance: undefined,
    } as unknown as ReturnType<typeof useBridgeSession>);
    mockUseIsHardwareWalletForBridge.mockReturnValue(false);
  });

  describe('when gas is included in the quote', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '0.000000001',
        atomicBalance: BigNumber.from('1000000000'),
      });
    });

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
                amount: '1000000000000000000',
                asset: NATIVE_ETH_ASSET,
              },
            ],
          },
          src: { asset: NATIVE_ETH_ASSET },
        },
      } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(true);
      expect(mockUseLatestBalance).toHaveBeenCalledTimes(1);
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
          src: { asset: NATIVE_ETH_ASSET },
        },
      } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(true);
    });

    it('returns true when gasSponsored is true', () => {
      const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] = {
        chainId: 'eip155:1',
        quote: {
          gasSponsored: true,
          feeData: {
            network: [{ normalizedAmount: '0.001' }],
          },
          src: { asset: NATIVE_ETH_ASSET },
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
          src: { asset: NATIVE_ETH_ASSET },
        },
      } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(true);
    });

    it('returns true when gasIncluded is true and native balance is missing', () => {
      mockUseLatestBalance.mockReturnValue(undefined);

      const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] = {
        chainId: 'eip155:1',
        quote: {
          src: { asset: NATIVE_ETH_ASSET },
          gasIncluded: true,
          feeData: {
            network: [
              {
                normalizedAmount: '0.001',
                asset: NATIVE_ETH_ASSET,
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
      expect(mockUseLatestBalance).toHaveBeenCalledWith({
        address: undefined,
        chainId: undefined,
        decimals: undefined,
      });
    });
  });

  describe('when an additional gas fee is required', () => {
    const mockQuote = {
      chainId: 'eip155:1',
      quote: {
        src: { asset: NATIVE_ETH_ASSET },
        gasIncluded: false,
        gasIncluded7702: false,
        feeData: {
          network: [
            {
              normalizedAmount: '0.0012',
              asset: NATIVE_ETH_ASSET,
            },
          ],
        },
      },
    } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

    it('includes the additional fee in the required gas balance', () => {
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '0.0019',
        atomicBalance: BigNumber.from('1900000000000000'),
      });

      const { result } = renderHookWithProvider(
        () =>
          useHasSufficientGas({
            additionalGasFeeInHex: '0x38d7ea4c68000', // .001
            quote: mockQuote,
          }),
        { state: {} },
      );

      expect(result.current).toBe(false);
      expect(mockUseLatestBalance).toHaveBeenCalledTimes(1);
    });

    it('returns true when native balance covers quote fee and additional fee', () => {
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '0.0022',
        atomicBalance: BigNumber.from('2200000000000000'),
      });

      const { result } = renderHookWithProvider(
        () =>
          useHasSufficientGas({
            additionalGasFeeInHex: '0x38d7ea4c68000',
            quote: mockQuote,
          }),
        { state: {} },
      );

      expect(result.current).toBe(true);
      expect(mockUseLatestBalance).toHaveBeenCalledTimes(1);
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

    it('returns true when quote gas is included and native covers the additional fee', () => {
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '0.002',
        atomicBalance: BigNumber.from('2000000000000000'),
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

      expect(result.current).toBe(true);
    });

    it('returns null when quote gas is included and native balance is missing', () => {
      mockUseLatestBalance.mockReturnValue(undefined);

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

      expect(result.current).toBe(null);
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
                'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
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
      it('returns true when user has sufficient gas balance', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              src: { asset: NATIVE_ETH_ASSET },
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.001',
                    asset: NATIVE_ETH_ASSET,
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

      it('returns false when user has insufficient gas balance', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              src: { asset: NATIVE_ETH_ASSET },
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.01',
                    asset: NATIVE_ETH_ASSET,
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

      it('returns true for scientific notation in total gas fee', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              src: { asset: NATIVE_ETH_ASSET },
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: '9.200359292e-8',
                    asset: NATIVE_ETH_ASSET,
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

      it('returns null when gas token balance is not available', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              src: { asset: NATIVE_ETH_ASSET },
              gasIncluded: false,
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

        mockUseLatestBalance.mockReturnValue(undefined);

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: mockQuote }),
          { state: {} },
        );

        expect(result.current).toBe(null);
      });

      it('returns true when gas fee amount is not available', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              src: { asset: NATIVE_ETH_ASSET },
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: undefined,
                    asset: NATIVE_ETH_ASSET,
                  },
                ],
              },
            },
          } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

        mockUseLatestBalance.mockReturnValue({
          displayBalance: '0.01',
          atomicBalance: BigNumber.from('10000000000000000'),
        });

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: mockQuote }),
          { state: {} },
        );

        expect(result.current).toBe(true);
      });

      it('returns null when gas token balance atomicBalance is not available', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'eip155:1',
            quote: {
              src: { asset: NATIVE_ETH_ASSET },
              gasIncluded: false,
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
      it('returns true when user has sufficient SOL balance', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
            quote: {
              src: { asset: NATIVE_SOL_ASSET },
              gasIncluded: false,
              gasIncluded7702: false,
              srcChainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.001',
                    asset: NATIVE_SOL_ASSET,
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

      it('returns false when user has insufficient SOL balance', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
            quote: {
              src: { asset: NATIVE_SOL_ASSET },
              gasIncluded: false,
              gasIncluded7702: false,
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.01',
                    asset: NATIVE_SOL_ASSET,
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

    describe('for Tron native and bandwidth fees', () => {
      const getTronBandwidthAsset = () => {
        const chainId = NATIVE_TRON_ASSET.assetId.slice(
          0,
          NATIVE_TRON_ASSET.assetId.lastIndexOf('/'),
        );
        return {
          assetId: `${chainId}/slip44:bandwidth`,
          decimals: 0,
          symbol: 'BANDWIDTH',
          name: 'Bandwidth',
        };
      };

      const createTronNativeAndBandwidthQuote = (): ReturnType<
        typeof useBridgeQuoteData
      >['activeQuote'] =>
        ({
          chainId: formatChainIdToCaip(ChainId.TRON),
          quote: {
            src: { asset: NATIVE_TRON_ASSET },
            feeData: {
              network: [
                {
                  amount: '100',
                  normalizedAmount: '100',
                  asset: getTronBandwidthAsset(),
                },
                {
                  amount: '100',
                  normalizedAmount: '100',
                  asset: NATIVE_TRON_ASSET,
                },
              ],
            },
          },
        }) as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const createTronStateWithBalances = ({
        nativeAmount,
        bandwidthAvailable,
      }: {
        nativeAmount: string;
        bandwidthAvailable: string;
      }): typeof mockBridgeState => {
        const state = cloneDeep(mockBridgeState);
        const assetsController = state.engine.backgroundState.AssetsController;
        assetsController.assetsBalance[trxAccountId] = {
          [trxNativeTokenAddress]: {
            amount: nativeAmount,
            metadata: {
              bandwidth: {
                available: bandwidthAvailable,
                limit: bandwidthAvailable,
              },
            },
          },
        };
        return state;
      };

      it.each([
        {
          name: 'bandwidth is less than the fee',
          nativeAmount: '500',
          bandwidthAvailable: '50',
          expected: false,
        },
        {
          name: 'native is less than the fee',
          nativeAmount: '50',
          bandwidthAvailable: '100',
          expected: false,
        },
        {
          name: 'both are less than their fees',
          nativeAmount: '50',
          bandwidthAvailable: '50',
          expected: false,
        },
        {
          name: 'both cover their fees',
          nativeAmount: '500',
          bandwidthAvailable: '100',
          expected: true,
        },
      ])(
        'returns $expected when $name',
        ({ nativeAmount, bandwidthAvailable, expected }) => {
          mockUseLatestBalance.mockReturnValue({
            displayBalance: nativeAmount,
            atomicBalance: BigNumber.from(`${nativeAmount}000000`),
          });

          const { result } = renderHookWithProvider(
            () =>
              useHasSufficientGas({
                quote: createTronNativeAndBandwidthQuote(),
              }),
            {
              state: createTronStateWithBalances({
                nativeAmount,
                bandwidthAvailable,
              }),
            },
          );

          expect(result.current).toBe(expected);
        },
      );
    });

    describe('for Bitcoin', () => {
      it('uses totalNetworkFee to validate BTC gas balance', () => {
        const mockQuote: ReturnType<typeof useBridgeQuoteData>['activeQuote'] =
          {
            chainId: formatChainIdToCaip(ChainId.BTC),
            quote: {
              src: { asset: NATIVE_BTC_ASSET },
              feeData: {
                network: [
                  {
                    normalizedAmount: '0.00005',
                    asset: NATIVE_BTC_ASSET,
                  },
                  {
                    normalizedAmount: '0.00005',
                    asset: NATIVE_BTC_ASSET,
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

    describe('for ERC-20 network fees', () => {
      const usdcAsset = {
        assetId: USDC_ASSET_ID,
        decimals: 6,
        symbol: 'USDC',
        name: 'USD Coin',
      };

      const createUsdcFeeQuote = () =>
        ({
          chainId: 'eip155:1',
          quote: {
            src: { asset: NATIVE_ETH_ASSET },
            feeData: {
              network: [
                {
                  normalizedAmount: '5',
                  asset: usdcAsset,
                },
              ],
            },
          },
        }) as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const createStateWithUsdc = (amount: string) => {
        const state = cloneDeep(mockBridgeState);
        state.engine.backgroundState.AssetsController.assetsBalance[
          evmAccountId
        ] = {
          ...state.engine.backgroundState.AssetsController.assetsBalance[
            evmAccountId
          ],
          [USDC_ASSET_ID]: { amount },
        };
        return state;
      };

      it('returns false when the ERC-20 fee asset balance is short', () => {
        mockUseLatestBalance.mockReturnValue({
          displayBalance: '1',
          atomicBalance: BigNumber.from('1000000000000000000'),
        });

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: createUsdcFeeQuote() }),
          { state: createStateWithUsdc('1') },
        );

        expect(result.current).toBe(false);
      });

      it('returns true when the ERC-20 fee asset balance covers the fee', () => {
        mockUseLatestBalance.mockReturnValue({
          displayBalance: '1',
          atomicBalance: BigNumber.from('1000000000000000000'),
        });

        const { result } = renderHookWithProvider(
          () => useHasSufficientGas({ quote: createUsdcFeeQuote() }),
          { state: createStateWithUsdc('10') },
        );

        expect(result.current).toBe(true);
      });
    });

    describe('for source token overlay', () => {
      it('uses latest source balance when the network fee is the src token', () => {
        mockUseLatestBalance.mockReturnValue({
          displayBalance: '1',
          atomicBalance: BigNumber.from('1000000000000000000'),
        });
        mockUseBridgeSession.mockReturnValue({
          latestSourceBalance: { displayBalance: '10' },
        } as unknown as ReturnType<typeof useBridgeSession>);

        const mockQuote = {
          chainId: 'eip155:1',
          quote: {
            src: { asset: { assetId: USDC_ASSET_ID } },
            feeData: {
              network: [
                {
                  normalizedAmount: '5',
                  asset: { assetId: USDC_ASSET_ID },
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
  });

  describe('when the source account is a hardware wallet', () => {
    it('still checks native balance when the quote is not gasless', () => {
      mockUseIsHardwareWalletForBridge.mockReturnValue(true);
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '0.001',
        atomicBalance: BigNumber.from('1000000000000000'),
      });

      const mockQuote = {
        chainId: 'eip155:1',
        quote: {
          src: { asset: NATIVE_ETH_ASSET },
          gasIncluded: false,
          feeData: {
            network: [
              {
                normalizedAmount: '0.01',
                asset: NATIVE_ETH_ASSET,
              },
            ],
          },
        },
      } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(false);
    });

    it('returns null for a gasSponsored quote while native balance is loading', () => {
      mockUseIsHardwareWalletForBridge.mockReturnValue(true);
      mockUseLatestBalance.mockReturnValue(undefined);

      const mockQuote = {
        chainId: 'eip155:1',
        quote: {
          src: { asset: NATIVE_ETH_ASSET },
          gasSponsored: true,
          feeData: {
            network: [
              {
                normalizedAmount: '0.01',
                asset: NATIVE_ETH_ASSET,
              },
            ],
          },
        },
      } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(null);
    });

    it('returns false for a gasSponsored quote when native is short', () => {
      mockUseIsHardwareWalletForBridge.mockReturnValue(true);
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '0.001',
        atomicBalance: BigNumber.from('1000000000000000'),
      });

      const mockQuote = {
        chainId: 'eip155:1',
        quote: {
          src: { asset: NATIVE_ETH_ASSET },
          gasSponsored: true,
          feeData: {
            network: [
              {
                normalizedAmount: '0.01',
                asset: NATIVE_ETH_ASSET,
              },
            ],
          },
        },
      } as unknown as ReturnType<typeof useBridgeQuoteData>['activeQuote'];

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: mockQuote }),
        { state: {} },
      );

      expect(result.current).toBe(false);
    });
  });

  describe('when quote is undefined', () => {
    it('returns null when quote is undefined', () => {
      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: undefined }),
        { state: {} },
      );

      expect(result.current).toBe(null);
    });

    it('returns null when quote is null', () => {
      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: null }),
        { state: {} },
      );

      expect(result.current).toBe(null);
    });

    it('returns null when quote is missing after a gas balance is available', () => {
      mockUseLatestBalance.mockReturnValue({
        displayBalance: '0.01',
        atomicBalance: BigNumber.from('10000000000000000'),
      });

      const { result } = renderHookWithProvider(
        () => useHasSufficientGas({ quote: undefined }),
        { state: {} },
      );

      expect(result.current).toBe(null);
    });
  });
});
