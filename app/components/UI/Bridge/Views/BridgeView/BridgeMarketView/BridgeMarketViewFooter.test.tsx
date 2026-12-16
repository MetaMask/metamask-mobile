import React from 'react';
import renderWithProvider, {
  DeepPartial,
} from '../../../../../../util/test/renderWithProvider';
import { waitFor, type ReactTestInstance } from '@testing-library/react-native';
import { BridgeMarketViewFooter } from './BridgeMarketViewFooter';
import { strings } from '../../../../../../../locales/i18n';
import { SolScope } from '@metamask/keyring-api';
import {
  RequestStatus,
  type QuoteResponse,
  MetaMetricsSwapsEventSource,
  BRIDGE_MM_FEE_RATE,
  DiscountType,
} from '@metamask/bridge-controller';
import { Hex } from '@metamask/utils';
import { isHardwareAccount } from '../../../../../../util/address';
import { mockUseBridgeQuoteData } from '../../../_mocks_/useBridgeQuoteData.mock';
import { useBridgeQuoteDataContext } from '../../../hooks/useBridgeQuoteData/BridgeQuoteDataContext';
import { mockQuoteWithMetadata } from '../../../_mocks_/bridgeQuoteWithMetadata';
import { createBridgeTestState } from '../../../testUtils';
import type { RootState } from '../../../../../../reducers';
import { BridgeViewSelectorsIDs } from '../BridgeView.testIds';

/**
 * Unit fallback: footer banner and confirm branches need isolated quote-context
 * overrides. CV remounts Market on tab switch and cannot hold a seeded
 * BridgeController quote through those matrices.
 */
jest.mock(
  '../../../../../../multichain-accounts/controllers/account-tree-controller',
  () => ({
    accountTreeControllerInit: jest.fn(() => ({
      controller: {
        state: { accountTree: { wallets: {} } },
      },
    })),
  }),
);

jest.mock('../../../../shared/RebateBanner', () => {
  const MockReact = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () =>
      MockReact.createElement(View, { testID: 'mock-swaps-rebate-banner' }),
  };
});

jest.mock('../../../hooks/useBridgeQuoteData/BridgeQuoteDataContext', () => ({
  useBridgeQuoteDataContext: jest
    .fn()
    .mockImplementation(() => mockUseBridgeQuoteData),
}));

jest.mock('../../../../../../util/address', () => ({
  ...jest.requireActual('../../../../../../util/address'),
  isHardwareAccount: jest.fn(),
}));

// Mock SwapsMarketOrderConfirmButton to isolate footer-specific behaviour from its own
// dependencies (Engine, useNavigation, useSubmitBridgeTx, …).
jest.mock(
  '../../../components/SwapsMarketOrderConfirmButton/index.tsx',
  () => ({
    SwapsMarketOrderConfirmButton: ({ testID }: { testID?: string }) => {
      const MockReact = jest.requireActual('react');
      const { View } = jest.requireActual('react-native');
      const { useBridgeQuoteDataContext: getBridgeQuoteData } =
        jest.requireMock(
          '../../../hooks/useBridgeQuoteData/BridgeQuoteDataContext',
        ) as {
          useBridgeQuoteDataContext: () => {
            isLoading: boolean;
            activeQuote: unknown;
            needsNewQuote: boolean;
          };
        };
      const { isLoading, activeQuote, needsNewQuote } = getBridgeQuoteData();
      const isLoadingWithoutActiveQuote =
        isLoading && !activeQuote && !needsNewQuote;
      return MockReact.createElement(View, {
        testID: testID ?? 'bridge-confirm-button',
        accessibilityState: {
          disabled: isLoadingWithoutActiveQuote,
          busy: isLoadingWithoutActiveQuote,
        },
      });
    },
  }),
);

jest.mock('../../../../shared/MembershipVipBadge/MembershipVipBadge', () => {
  const MockReact = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ hasProEntitlement }: { hasProEntitlement?: boolean }) =>
      MockReact.createElement(View, {
        testID: hasProEntitlement
          ? 'rewards-member-badge'
          : 'rewards-vip-badge',
      }),
  };
});

jest.mock(
  '../../../../Rewards/components/RewardsDiscountBadge/RewardsDiscountBadge',
  () => {
    const MockReact = jest.requireActual('react');
    const { Text, View } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ({ label }: { label: string }) =>
        MockReact.createElement(
          View,
          { testID: 'rewards-discount-badge' },
          MockReact.createElement(Text, null, label),
        ),
      RewardsDiscountBadge: ({ label }: { label: string }) =>
        MockReact.createElement(
          View,
          { testID: 'rewards-discount-badge' },
          MockReact.createElement(Text, null, label),
        ),
    };
  },
);

// ─── Helpers ─────────────────────────────────────────────────────────────────

const mockLocation = MetaMetricsSwapsEventSource.MainView;

/**
 * Builds a Redux state that satisfies all BridgeMarketViewFooter render conditions:
 * active quote, valid source amount, and a quotesLastFetched timestamp.
 */
function buildActiveQuoteState(
  overrides: {
    bridgeControllerOverrides?: Record<string, unknown>;
    bridgeReducerOverrides?: Record<string, unknown>;
  } = {},
) {
  return createBridgeTestState({
    bridgeControllerOverrides: {
      quotesLoadingStatus: RequestStatus.FETCHED,
      quotes: [mockQuoteWithMetadata],
      quotesLastFetched: Date.now(),
      ...(overrides.bridgeControllerOverrides ?? {}),
    },
    bridgeReducerOverrides: {
      sourceAmount: '1.0',
      sourceToken: {
        address: '0x0000000000000000000000000000000000000000',
        chainId: '0x1' as Hex,
        decimals: 18,
        image: '',
        name: 'Ether',
        symbol: 'ETH',
      },
      ...(overrides.bridgeReducerOverrides ?? {}),
    },
  });
}

function collectRenderedOrder(node: ReactTestInstance): string[] {
  const items: string[] = [];
  if (typeof node.props.testID === 'string') {
    items.push(node.props.testID);
  }
  node.children.forEach((child) => {
    if (typeof child === 'string') {
      items.push(child);
      return;
    }
    items.push(...collectRenderedOrder(child));
  });
  return items;
}

function renderFooter(
  state: DeepPartial<RootState>,
  props: Partial<React.ComponentProps<typeof BridgeMarketViewFooter>> = {},
) {
  return renderWithProvider(
    <BridgeMarketViewFooter
      location={mockLocation}
      onGetNewQuote={jest.fn()}
      {...props}
    />,
    { state },
  );
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('BridgeMarketViewFooter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(useBridgeQuoteDataContext)
      .mockImplementation(() => mockUseBridgeQuoteData);
  });

  describe('Rendering conditions', () => {
    it('renders a disabled loading button when loading without an active quote', () => {
      jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        isLoading: true,
        activeQuote: null,
      }));

      const { getByTestId } = renderFooter(buildActiveQuoteState());
      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);

      expect(button).toBeTruthy();
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(button.props.accessibilityState?.busy).toBe(true);
    });

    it('renders nothing when there is no active quote', () => {
      jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        isLoading: false,
        activeQuote: null,
      }));

      const { queryByTestId } = renderFooter(buildActiveQuoteState());

      expect(queryByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON)).toBeNull();
    });

    it('renders nothing when source amount is missing', () => {
      const state = buildActiveQuoteState({
        bridgeReducerOverrides: { sourceAmount: undefined },
      });

      const { queryByTestId } = renderFooter(state);

      expect(queryByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON)).toBeNull();
    });

    it('renders nothing when quotesLastFetched is null', () => {
      const state = buildActiveQuoteState({
        bridgeControllerOverrides: { quotesLastFetched: null },
      });

      const { queryByTestId } = renderFooter(state);

      expect(queryByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON)).toBeNull();
    });

    it('renders confirm button when all conditions are met', async () => {
      const { getByTestId } = renderFooter(buildActiveQuoteState());

      await waitFor(() => {
        expect(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON)).toBeTruthy();
      });
    });

    it('renders the rebate banner when a rebate percent is provided', async () => {
      const { getByTestId } = renderFooter(buildActiveQuoteState(), {
        rebatePercent: 5,
      });

      await waitFor(() => {
        expect(getByTestId('mock-swaps-rebate-banner')).toBeTruthy();
      });
    });

    it('omits the rebate banner without a rebate percent', async () => {
      const { getByTestId, queryByTestId } = renderFooter(
        buildActiveQuoteState(),
        { rebatePercent: null },
      );

      await waitFor(() => {
        expect(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON)).toBeTruthy();
      });
      expect(queryByTestId('mock-swaps-rebate-banner')).toBeNull();
    });
  });

  describe('Hardware Wallet Banner', () => {
    it('displays hardware wallet not supported banner when using hardware wallet with Solana source', async () => {
      jest.mocked(isHardwareAccount).mockReturnValue(true);

      const testState = createBridgeTestState({
        bridgeControllerOverrides: {
          quoteRequest: { insufficientBal: false },
          quotesLoadingStatus: RequestStatus.FETCHED,
          quotes: [mockQuoteWithMetadata],
          quotesLastFetched: Date.now(),
        },
        bridgeReducerOverrides: {
          sourceAmount: '1.0',
          sourceToken: {
            address: 'So11111111111111111111111111111111111111112',
            chainId: SolScope.Mainnet,
            decimals: 9,
            image: '',
            name: 'Solana',
            symbol: 'SOL',
          },
        },
      });

      const { getByText } = renderFooter(testState as DeepPartial<RootState>);

      await waitFor(() => {
        expect(
          getByText(strings('bridge.hardware_wallet_not_supported_solana')),
        ).toBeTruthy();
      });
    });

    it('does not display hardware wallet banner for regular accounts with Solana source', () => {
      jest.mocked(isHardwareAccount).mockReturnValue(false);

      const testState = createBridgeTestState({
        bridgeControllerOverrides: {
          quotesLoadingStatus: RequestStatus.FETCHED,
          quotes: [mockQuoteWithMetadata],
          quotesLastFetched: Date.now(),
        },
        bridgeReducerOverrides: {
          sourceAmount: '1.0',
          sourceToken: {
            address: 'So11111111111111111111111111111111111111112',
            chainId: SolScope.Mainnet,
            decimals: 9,
            image: '',
            name: 'Solana',
            symbol: 'SOL',
          },
        },
      });

      const { queryByText } = renderFooter(testState as DeepPartial<RootState>);

      expect(
        queryByText(strings('bridge.hardware_wallet_not_supported_solana')),
      ).toBeNull();
    });
  });

  describe('Blockaid Security Alert', () => {
    it('displays blockaid error banner when blockaid error exists', async () => {
      jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        blockaidError: 'This transaction may be a security risk',
        activeQuote: mockQuoteWithMetadata,
      }));

      const { getByText } = renderFooter(buildActiveQuoteState());

      await waitFor(() => {
        expect(getByText(strings('bridge.blockaid_error_title'))).toBeTruthy();
        expect(
          getByText('This transaction may be a security risk'),
        ).toBeTruthy();
      });
    });

    it('does not display blockaid banner when there is no blockaid error', () => {
      const { queryByText } = renderFooter(buildActiveQuoteState());

      expect(queryByText(strings('bridge.blockaid_error_title'))).toBeNull();
    });
  });

  describe('Fee Disclaimer', () => {
    it('shows fee disclaimer with fee percentage when fee is greater than zero', async () => {
      const feePercentage = 0.875; // quoteBpsFee: 87.5 / 100

      jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        activeQuote: {
          ...mockQuoteWithMetadata,
          quote: {
            feeData: { metabridge: [{ quoteBpsFee: 87.5 }] },
          } as unknown as QuoteResponse['quote'],
        },
      }));

      const { getByText } = renderFooter(buildActiveQuoteState());

      await waitFor(() => {
        expect(
          getByText(strings('bridge.fee_disclaimer', { feePercentage }), {
            exact: false,
          }),
        ).toBeTruthy();
      });
    });

    it('shows standard fee disclaimer when fee is less than base fee but discountType is absent', async () => {
      jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        activeQuote: {
          ...mockQuoteWithMetadata,
          quote: {
            feeData: { metabridge: [{ quoteBpsFee: 57.5, baseBpsFee: 90 }] },
          } as unknown as QuoteResponse['quote'],
        },
      }));

      const { getByTestId } = renderFooter(buildActiveQuoteState());

      await waitFor(() => {
        expect(
          getByTestId(BridgeViewSelectorsIDs.FEE_DISCLAIMER),
        ).toHaveTextContent('Includes 0.575% MetaMask fee');
      });
    });

    it.each([
      {
        discountType: 'vip',
        expectedBadgeTestId: 'rewards-vip-badge',
        expectedBadgeLabel: undefined,
      },
      {
        discountType: 'promo',
        expectedBadgeTestId: 'rewards-discount-badge',
        expectedBadgeLabel: 'Promo',
      },
      {
        discountType: 'dao',
        expectedBadgeTestId: 'rewards-discount-badge',
        expectedBadgeLabel: 'DAO',
      },
      {
        discountType: 'seasonal',
        expectedBadgeTestId: 'rewards-discount-badge',
        expectedBadgeLabel: 'Promo',
      },
    ])(
      'shows discounted fee disclaimer and badge for $discountType discountType',
      async ({ discountType, expectedBadgeTestId, expectedBadgeLabel }) => {
        jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockQuoteWithMetadata,
            quote: {
              feeData: {
                metabridge: [
                  {
                    quoteBpsFee: 57.5,
                    baseBpsFee: 90,
                    discountType,
                  },
                ],
              },
            } as unknown as QuoteResponse['quote'],
          },
        }));

        const { getByTestId, getByText } = renderFooter(
          buildActiveQuoteState(),
        );

        await waitFor(() => {
          expect(getByTestId(expectedBadgeTestId)).toBeTruthy();
          if (expectedBadgeLabel) {
            expect(getByText(expectedBadgeLabel)).toBeTruthy();
          }
          expect(
            getByTestId(BridgeViewSelectorsIDs.FEE_DISCLAIMER),
          ).toHaveTextContent(
            `${expectedBadgeLabel ?? ''}0.9%0.575% MetaMask fee`,
          );
        });
      },
    );

    it('shows a Free tag and struck-through base fee copy for a free discount', async () => {
      jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        activeQuote: {
          ...mockQuoteWithMetadata,
          quote: {
            feeData: {
              metabridge: [
                {
                  quoteBpsFee: 0,
                  baseBpsFee: 87.5,
                  discountType: DiscountType.FREE,
                },
              ],
            },
          } as unknown as QuoteResponse['quote'],
        },
      }));

      const { getByTestId, getByText, queryByTestId } = renderFooter(
        buildActiveQuoteState(),
      );

      await waitFor(() => {
        expect(
          getByTestId(BridgeViewSelectorsIDs.FEE_DISCLAIMER_FREE_BADGE),
        ).toHaveTextContent(strings('bridge.discount_badge_free'));
        expect(queryByTestId('rewards-discount-badge')).toBeNull();
        expect(queryByTestId('rewards-vip-badge')).toBeNull();
        expect(
          getByText(
            strings('bridge.fee_percentage_meta_mask', {
              feePercentage: 0.875,
            }),
          ),
        ).toHaveStyle({ textDecorationLine: 'line-through' });
      });
    });

    it('shows Includes and the remaining fee for a small Orange discount', async () => {
      jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        activeQuote: {
          ...mockQuoteWithMetadata,
          quote: {
            feeData: {
              metabridge: [
                {
                  quoteBpsFee: 0.004156,
                  baseBpsFee: 87.5,
                  discountType: 'subscription',
                },
              ],
            },
          } as unknown as QuoteResponse['quote'],
        },
      }));

      const { getByTestId } = renderFooter(buildActiveQuoteState());

      await waitFor(() => {
        const disclaimer = getByTestId(BridgeViewSelectorsIDs.FEE_DISCLAIMER);
        const content = collectRenderedOrder(disclaimer);
        const includesIndex = content.findIndex((item) =>
          item.includes(strings('bridge.fee_includes')),
        );
        const baseFeeIndex = content.findIndex((item) =>
          item.includes('0.875%'),
        );
        const suffixIndex = content.findIndex((item) =>
          item.includes(
            strings('bridge.partial_orange_fee_with', {
              feePercentage: 0.004156 / 100,
            }),
          ),
        );
        const badgeIndex = content.indexOf('rewards-member-badge');

        expect(getByTestId('rewards-member-badge')).toBeTruthy();
        expect(disclaimer).toHaveTextContent(
          `${strings('bridge.fee_includes')}0.875%${strings('bridge.partial_orange_fee_with', { feePercentage: 0.004156 / 100 })}`,
        );
        expect(disclaimer).not.toHaveTextContent('% MetaMask fee');
        expect(includesIndex).toBeGreaterThan(-1);
        expect(includesIndex).toBeLessThan(baseFeeIndex);
        expect(baseFeeIndex).toBeLessThan(suffixIndex);
        expect(suffixIndex).toBeLessThan(badgeIndex);
      });
    });

    it('shows Includes, a struck base fee, and the remaining fee for a partial Orange discount', async () => {
      jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        activeQuote: {
          ...mockQuoteWithMetadata,
          quote: {
            feeData: {
              metabridge: [
                {
                  quoteBpsFee: 4.5,
                  baseBpsFee: 87.5,
                  discountType: 'subscription',
                },
              ],
            },
          } as unknown as QuoteResponse['quote'],
        },
      }));

      const { getByTestId, getByText } = renderFooter(buildActiveQuoteState());

      await waitFor(() => {
        const disclaimer = getByTestId(BridgeViewSelectorsIDs.FEE_DISCLAIMER);
        const content = collectRenderedOrder(disclaimer);
        const includesIndex = content.findIndex((item) =>
          item.includes(strings('bridge.fee_includes')),
        );
        const baseFeeIndex = content.findIndex((item) =>
          item.includes('0.875%'),
        );
        const suffixIndex = content.findIndex((item) =>
          item.includes(
            strings('bridge.partial_orange_fee_with', { feePercentage: 0.045 }),
          ),
        );
        const badgeIndex = content.indexOf('rewards-member-badge');

        expect(disclaimer).toHaveTextContent(
          `${strings('bridge.fee_includes')}0.875%${strings('bridge.partial_orange_fee_with', { feePercentage: 0.045 })}`,
        );
        expect(getByText('0.875%')).toHaveStyle({
          textDecorationLine: 'line-through',
        });
        expect(includesIndex).toBeGreaterThan(-1);
        expect(includesIndex).toBeLessThan(baseFeeIndex);
        expect(baseFeeIndex).toBeLessThan(suffixIndex);
        expect(suffixIndex).toBeLessThan(badgeIndex);
      });
    });

    it('shows no MM fee disclaimer when dest token is mUSD and fee is zero', async () => {
      const musdAddress = '0xaca92e438df0b2401ff60da7e4337b687a2435da' as Hex;

      jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        isLoading: false,
        activeQuote: {
          ...mockQuoteWithMetadata,
          quote: {
            ...mockQuoteWithMetadata.quote,
            dest: {
              asset: {
                ...mockQuoteWithMetadata.quote.dest.asset,
                symbol: 'mUSD',
              },
            },
            feeData: { metabridge: [{ quoteBpsFee: 0, baseBpsFee: 87.5 }] },
          } as unknown as QuoteResponse['quote'],
        },
      }));

      const testState = createBridgeTestState({
        bridgeControllerOverrides: {
          quotesLoadingStatus: RequestStatus.FETCHED,
          quotesLastFetched: 12,
        },
        bridgeReducerOverrides: {
          sourceAmount: '1.0',
          sourceToken: {
            address: '0x0000000000000000000000000000000000000000',
            chainId: '0x1' as Hex,
            decimals: 18,
            image: '',
            name: 'Ether',
            symbol: 'ETH',
          },
          destToken: {
            address: musdAddress,
            chainId: '0x1' as Hex,
            decimals: 6,
            image: '',
            name: 'MetaMask USD',
            symbol: 'mUSD',
          },
        },
      });

      const { getByText } = renderFooter(testState as DeepPartial<RootState>);

      await waitFor(() => {
        expect(
          getByText(
            strings('bridge.no_mm_fee_disclaimer', { destTokenSymbol: 'mUSD' }),
          ),
        ).toBeTruthy();
      });
    });

    it('shows fee disclaimer when fee is undefined', async () => {
      const musdAddress = '0xaca92e438df0b2401ff60da7e4337b687a2435da' as Hex;

      jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        isLoading: false,
        activeQuote: {
          ...mockQuoteWithMetadata,
          quote: {
            ...mockQuoteWithMetadata.quote,
            dest: {
              asset: {
                ...mockQuoteWithMetadata.quote.dest.asset,
                symbol: 'mUSD',
              },
            },
            feeData: {
              metabridge: [{ quoteBpsFee: undefined, baseBpsFee: undefined }],
            },
          } as unknown as QuoteResponse['quote'],
        },
      }));

      const testState = createBridgeTestState({
        bridgeControllerOverrides: {
          quotesLoadingStatus: RequestStatus.FETCHED,
          quotes: [mockQuoteWithMetadata],
          quotesLastFetched: 12,
        },
        bridgeReducerOverrides: {
          sourceAmount: '1.0',
          sourceToken: {
            address: '0x0000000000000000000000000000000000000000',
            chainId: '0x1' as Hex,
            decimals: 18,
            image: '',
            name: 'Ether',
            symbol: 'ETH',
          },
          destToken: {
            address: musdAddress,
            chainId: '0x1' as Hex,
            decimals: 6,
            image: '',
            name: 'MetaMask USD',
            symbol: 'mUSD',
          },
        },
      });

      const { getByText } = renderFooter(testState as DeepPartial<RootState>);

      await waitFor(() => {
        expect(
          getByText(
            strings('bridge.fee_disclaimer', {
              feePercentage: BRIDGE_MM_FEE_RATE,
            }),
            {
              exact: false,
            },
          ),
        ).toBeTruthy();
      });
    });
  });

  it('does not display an approval row when quote requires approval', () => {
    const mockQuote = {
      ...mockQuoteWithMetadata,
      approval: {
        chainId: '0x1',
        to: '0xToken',
        data: '0xApprovalData',
      },
    };
    jest.mocked(useBridgeQuoteDataContext).mockImplementation(() => ({
      ...mockUseBridgeQuoteData,
      activeQuote: mockQuote as unknown as QuoteResponse,
    }));

    const testState = buildActiveQuoteState({
      bridgeControllerOverrides: {
        quotes: [mockQuote as unknown as QuoteResponse],
      },
      bridgeReducerOverrides: {
        sourceAmount: '1.5',
        sourceToken: {
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          chainId: '0x1' as Hex,
          decimals: 6,
          image: '',
          name: 'USD Coin',
          symbol: 'USDC',
        },
      },
    });

    const { queryByText } = renderFooter(testState);

    expect(
      queryByText(
        strings('bridge.approval_needed', {
          amount: '1.5',
          symbol: 'USDC',
        }),
      ),
    ).toBeNull();
  });
});
