import React from 'react';
import { renderHook, act } from '@testing-library/react-hooks';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { toast } from '@metamask/design-system-react-native';
import Logger from '../../../../util/Logger';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../selectors/featureFlagController/moneyAccount';
import { MoneyAccountApiDataServiceQueryKeys } from '../../Money/queryKeys';
import { getGasFeesSponsoredNetworkEnabled } from '../../../../selectors/featureFlagController/gasFeesSponsored';
import { selectCardFeatureFlag } from '../../../../selectors/featureFlagController/card';
import {
  selectCardDelegationSettings,
  selectCardSelectedCountry,
  selectImmersveFundingChannelForSelectedCountry,
  selectImmersveMoneyAccountMode,
  selectCardHomeData,
  selectCardHomeDataStatus,
  selectIsCardAuthenticated,
  selectIsCardVerified,
  selectHasCard,
  selectIsMoneyAccountCardLinkInProgress,
  selectIsMoneyAccountDelegatedForCard,
  selectIsCardResidencyBlocked,
  selectMoneyAccountVedaTokenConfig,
  selectCardActiveProviderId,
  selectCardSignInLink,
} from '../../../../selectors/cardController';
import {
  selectPendingMoneyAccountCardLink,
  setPendingMoneyAccountCardLink,
} from '../../../../core/redux/slices/card';
import { selectIsMoneyAccountVisible } from '../../Money/selectors/visibility';
import { resolveMoneyAccountCardToken } from '../../../../core/Engine/controllers/card-controller/utils/moneyAccountCardToken';
import Routes from '../../../../constants/navigation/Routes';
import { BAANX_MAX_LIMIT } from '../constants';
import { FundingStatus } from '../types';
import { useCardCapabilities } from './useCardCapabilities';
import { useMoneyAccountCardLinkage } from './useMoneyAccountCardLinkage';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import {
  CardEntryPoint,
  CardFlow,
  CardLinkingFailureReason,
} from '../util/metrics';
import {
  BOTTOM_SHEET_NAMES,
  SCREEN_NAMES,
} from '../../Money/constants/moneyEventLocations';

const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
  useDispatch: () => mockDispatch,
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
  };
});

const mockLinkMoneyAccountCard = jest.fn();
const mockResolveMoneyAccountFundingSourceId = jest.fn();
const mockIsLinkageInProgress = jest.fn<boolean, []>();
const mockGetCapabilities = jest.fn();
const mockResolveCardOrangeWork = jest.fn();
const mockFetchPositions = jest.fn();
jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      CardController: {
        linkMoneyAccountCard: (...args: unknown[]) =>
          mockLinkMoneyAccountCard(...args),
        resolveMoneyAccountFundingSourceId: (...args: unknown[]) =>
          mockResolveMoneyAccountFundingSourceId(...args),
        isLinkageInProgress: () => mockIsLinkageInProgress(),
        getCapabilities: (...args: unknown[]) => mockGetCapabilities(...args),
        resolveCardOrangeWork: (...args: unknown[]): unknown =>
          mockResolveCardOrangeWork(...args),
      },
    },
    controllerMessenger: {
      call: (...args: unknown[]) => mockFetchPositions(...args),
    },
  },
}));

jest.mock('./useCardCapabilities', () => ({
  useCardCapabilities: jest.fn(() => ({
    supportsMoneyAccountLinking: true,
  })),
}));

jest.mock('./useCardDelegation', () => {
  class MockUserCancelledError extends Error {
    constructor(message = 'User cancelled') {
      super(message);
      this.name = 'UserCancelledError';
    }
  }
  return { UserCancelledError: MockUserCancelledError };
});

jest.mock(
  '../../../../core/Engine/controllers/card-controller/provider-types',
  () => {
    const actual = jest.requireActual(
      '../../../../core/Engine/controllers/card-controller/provider-types',
    );
    class MockCardLinkageInProgressError extends Error {
      constructor(
        message = 'A Money Account to Card linkage is already in progress',
      ) {
        super(message);
        this.name = 'CardLinkageInProgressError';
      }
    }
    return {
      ...actual,
      CardLinkageInProgressError: MockCardLinkageInProgressError,
    };
  },
);

jest.mock(
  '../../../../core/Engine/controllers/card-controller/utils/moneyAccountCardToken',
  () => ({
    resolveMoneyAccountCardToken: jest.fn(),
    hasMoneyAccountCardRequirements: ({
      isMoneyAccountEnabled,
      vaultConfig,
      moneyAccountAddress,
    }: {
      isMoneyAccountEnabled: boolean;
      vaultConfig: unknown;
      moneyAccountAddress?: string | null;
    }) => Boolean(isMoneyAccountEnabled && vaultConfig && moneyAccountAddress),
  }),
);

jest.mock('../../../../util/Logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

jest.mock('../../../../util/theme', () => {
  const actual = jest.requireActual('../../../../util/theme');
  return {
    ...actual,
    useTheme: jest.fn(() => actual.mockTheme),
  };
});

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

jest.mock('../../Money/selectors/visibility', () => ({
  selectIsMoneyAccountVisible: jest.fn(),
}));

const mockUseSelector = useSelector as unknown as jest.Mock;
const mockToast = jest.mocked(toast);
const mockUseCardCapabilities = jest.mocked(useCardCapabilities);
const mockResolveMoneyAccountCardToken =
  resolveMoneyAccountCardToken as jest.Mock;
const mockTrackEvent = jest.fn();
const mockBuild = jest.fn(() => ({ name: 'built-event' }));
const mockAddProperties = jest.fn(() => ({ build: mockBuild }));
const mockCreateEventBuilder = jest.fn((_eventName?: unknown) => ({
  addProperties: mockAddProperties,
  build: mockBuild,
}));

jest.mock('../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: mockCreateEventBuilder,
  }),
}));

const MONEY_ACCOUNT_ADDRESS = '0x1234567890123456789012345678901234567890';

const MOCK_TOKEN = {
  address: '0xtoken',
  symbol: 'USDC',
  name: 'USDC',
  decimals: 6,
  caipChainId: 'eip155:11297108099' as `${string}:${string}`,
  fundingStatus: FundingStatus.NotEnabled,
  spendableBalance: '0',
  delegationContract: '0xdelegation',
};

type CardHomeDataStatusMock = 'idle' | 'loading' | 'success' | 'error';

const buildSelectors = (
  overrides: {
    primaryMoneyAccount?: { address: string } | undefined;
    vaultConfig?: { chainId?: string; boringVault?: string } | undefined;
    premiumVaultConfig?: { chainId?: string; boringVault?: string } | undefined;
    isMoneyAccountVisible?: boolean;
    isCardAuthenticated?: boolean;
    isCardVerified?: boolean;
    isCardholder?: boolean;
    delegationSettings?: unknown;
    isAlreadyDelegated?: boolean;
    pendingMoneyAccountCardLink?: CardEntryPoint | null;
    cardHomeDataStatus?: CardHomeDataStatusMock;
    isMonadSponsorshipEnabled?: boolean;
    moneyAccountCardLinkInProgress?: boolean;
    cardFeatureFlag?: unknown;
    vedaConfig?: unknown;
    isResidencyBlocked?: boolean;
    signInLink?: {
      providerId: string;
      status?: 'started' | 'completed' | 'linked';
    } | null;
    activeProviderId?: string;
  } = {},
) => ({
  primaryMoneyAccount: { address: MONEY_ACCOUNT_ADDRESS },
  vaultConfig: { chainId: '0x8f' },
  premiumVaultConfig: undefined,
  isMoneyAccountVisible: true,
  isCardAuthenticated: true,
  isCardVerified: true,
  isCardholder: false,
  delegationSettings: { ok: true },
  isAlreadyDelegated: false,
  pendingMoneyAccountCardLink: null,
  cardHomeDataStatus: 'success' as CardHomeDataStatusMock,
  isMonadSponsorshipEnabled: true,
  moneyAccountCardLinkInProgress: false,
  cardFeatureFlag: {
    chains: {
      'eip155:143': {
        enabled: true,
        tokens: [
          {
            address: '0xveda',
            symbol: 'veda',
            decimals: 6,
            enabled: true,
            name: 'Veda',
          },
        ],
      },
    },
  },
  vedaConfig: {
    caipChainId: 'eip155:143',
    address: '0xveda',
    decimals: 6,
    delegationContract: '0xdelegation',
  },
  isResidencyBlocked: false,
  signInLink: null,
  activeProviderId: 'baanx',
  ...overrides,
});

const applySelectorMocks = (state: ReturnType<typeof buildSelectors>) => {
  mockUseSelector.mockImplementation((selector: (s: unknown) => unknown) => {
    if (selector === selectPrimaryMoneyAccount)
      return state.primaryMoneyAccount;
    if (selector === selectMoneyAccountVaultConfig) return state.vaultConfig;
    if (selector === selectMoneyAccountPremiumVaultConfig)
      return state.premiumVaultConfig;
    if (selector === selectIsMoneyAccountVisible)
      return state.isMoneyAccountVisible;
    if (selector === selectIsCardAuthenticated)
      return state.isCardAuthenticated;
    if (selector === selectIsCardVerified) return state.isCardVerified;
    if (selector === selectHasCard) return state.isCardholder;
    if (selector === selectCardDelegationSettings)
      return state.delegationSettings;
    if (selector === selectCardHomeDataStatus) return state.cardHomeDataStatus;
    if (selector === selectIsMoneyAccountDelegatedForCard)
      return state.isAlreadyDelegated;
    if (selector === selectIsMoneyAccountCardLinkInProgress)
      return state.moneyAccountCardLinkInProgress;
    if (selector === selectPendingMoneyAccountCardLink)
      return state.pendingMoneyAccountCardLink;
    if (selector === getGasFeesSponsoredNetworkEnabled)
      return (_chainId: string) => state.isMonadSponsorshipEnabled;
    if (selector === selectCardFeatureFlag) return state.cardFeatureFlag;
    if (selector === selectMoneyAccountVedaTokenConfig) return state.vedaConfig;
    if (selector === selectIsCardResidencyBlocked)
      return state.isResidencyBlocked;
    if (selector === selectCardActiveProviderId) return state.activeProviderId;
    if (selector === selectCardSignInLink) return state.signInLink;
    return undefined;
  });
};

describe('useMoneyAccountCardLinkage', () => {
  const expectedLinkCardSheetRoute = (
    entrypoint: CardEntryPoint | string = CardEntryPoint.MONEY_LINK_CARD_SHEET,
  ) => ({
    screen: Routes.MONEY.MODALS.LINK_CARD_SHEET,
    params: { entrypoint },
  });

  const renderLinkageHook = (
    options?: Parameters<typeof useMoneyAccountCardLinkage>[0],
  ) => renderHook(() => useMoneyAccountCardLinkage(options));

  const mockMoneyAccountChannel = (
    extras: { isCardVerified?: boolean } = {},
  ) => {
    mockResolveMoneyAccountCardToken.mockReturnValue(null);
    applySelectorMocks(
      buildSelectors({
        isCardVerified: extras.isCardVerified ?? false,
        cardFeatureFlag: { chains: {} },
      }),
    );
    const previous = mockUseSelector.getMockImplementation();
    mockUseSelector.mockImplementation((selector: (s: unknown) => unknown) => {
      if (selector === selectCardSelectedCountry) return 'NZ';
      if (selector === selectImmersveMoneyAccountMode) return true;
      if (selector === selectImmersveFundingChannelForSelectedCountry) {
        return {
          source: 'moneyAccount',
          fundingChannelId: 'd32fbc3527bc048e7de9e9fdc68c1966',
          spenderAddress: '0xBcD8FAeD3A67d72Ac7697D227582A6198B968964',
          network: 'monad-mainnet',
          caipChainId: 'eip155:143',
          tokenAddress: '0x1C8a336051D2024E318A229d01F9F6CF96efD316',
          decimals: 6,
        };
      }
      return previous?.(selector);
    });
  };

  it('uses the Money account channel token without the Baanx allowlist', () => {
    mockMoneyAccountChannel();
    mockUseCardCapabilities.mockReturnValue({
      supportsMoneyAccountLinking: true,
      reportsVerificationStatus: false,
    } as ReturnType<typeof useCardCapabilities>);

    const { result } = renderLinkageHook();

    expect(mockResolveMoneyAccountCardToken).not.toHaveBeenCalled();
    expect(result.current.moneyAccountCardToken).toMatchObject({
      address: '0x1C8a336051D2024E318A229d01F9F6CF96efD316',
      delegationContract: '0xBcD8FAeD3A67d72Ac7697D227582A6198B968964',
      caipChainId: 'eip155:143',
    });
    expect(result.current.canLink).toBe(false);
  });

  it('links an Immersve Money account once the provider reports a card', () => {
    mockMoneyAccountChannel();
    const previous = mockUseSelector.getMockImplementation();
    mockUseSelector.mockImplementation((selector: (s: unknown) => unknown) => {
      if (selector === selectCardHomeData) {
        return { card: { id: 'card-1' } };
      }
      return previous?.(selector);
    });
    mockUseCardCapabilities.mockReturnValue({
      supportsMoneyAccountLinking: true,
      reportsVerificationStatus: false,
    } as ReturnType<typeof useCardCapabilities>);

    const { result } = renderLinkageHook();

    expect(result.current.canLink).toBe(true);
  });

  it('refuses an unverified Money account link when the provider reports verification', () => {
    mockMoneyAccountChannel();
    mockUseCardCapabilities.mockReturnValue({
      supportsMoneyAccountLinking: true,
      reportsVerificationStatus: true,
    } as ReturnType<typeof useCardCapabilities>);

    const { result } = renderLinkageHook();

    expect(result.current.moneyAccountCardToken).not.toBeNull();
    expect(result.current.canLink).toBe(false);
  });

  beforeEach(() => {
    jest.clearAllMocks();

    mockResolveMoneyAccountCardToken.mockReturnValue(MOCK_TOKEN);
    mockUseCardCapabilities.mockReturnValue({
      supportsMoneyAccountLinking: true,
    } as ReturnType<typeof useCardCapabilities>);
    applySelectorMocks(buildSelectors());
    // Default: no in-flight linkage. Singleflight-specific tests override
    // this within their own `it` blocks.
    mockIsLinkageInProgress.mockReturnValue(false);
    mockResolveCardOrangeWork.mockResolvedValue(false);
    mockFetchPositions.mockReset();
  });

  describe('derived state', () => {
    it('reports canLink=true when all requirements are met', () => {
      const { result } = renderLinkageHook();

      expect(result.current.canLink).toBe(true);
      expect(result.current.hasMoneyAccountRequirements).toBe(true);
      expect(result.current.hasMoneyAccountBaseRequirements).toBe(true);
      expect(result.current.isCardAuthenticated).toBe(true);
      expect(result.current.isCardLinkedToMoneyAccount).toBe(false);
      expect(result.current.moneyAccountCardToken).toBe(MOCK_TOKEN);
      expect(result.current.status).toBe('idle');
      expect(result.current.isLinking).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it('reports isCardLinkedToMoneyAccount=true when the Money Account is already delegated for card', () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: true }));
      const { result } = renderLinkageHook();

      expect(result.current.isCardLinkedToMoneyAccount).toBe(true);
    });

    it('reports canLink=false when the card is not authenticated', () => {
      applySelectorMocks(buildSelectors({ isCardAuthenticated: false }));
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
    });

    it('reports canLink=false when the card user is not VERIFIED', () => {
      applySelectorMocks(buildSelectors({ isCardVerified: false }));
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
      expect(result.current.isCardVerified).toBe(false);
    });

    it('reports isCardVerified=true when verification status is VERIFIED', () => {
      const { result } = renderLinkageHook();
      expect(result.current.isCardVerified).toBe(true);
    });

    it('reports canLink=false when there is no Money account', () => {
      applySelectorMocks(buildSelectors({ primaryMoneyAccount: undefined }));
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
    });

    it('reports canLink=false when the Money account is not visible', () => {
      applySelectorMocks(buildSelectors({ isMoneyAccountVisible: false }));
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
    });

    it('reports canLink=false when vault config is missing', () => {
      applySelectorMocks(buildSelectors({ vaultConfig: undefined }));
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
    });

    it('reports canLink=false when VEDA is not allowlisted in the cardFeature flag', () => {
      applySelectorMocks(
        buildSelectors({
          cardFeatureFlag: {
            chains: {
              'eip155:143': {
                enabled: true,
                tokens: [
                  {
                    address: '0xusdc',
                    symbol: 'USDC',
                    decimals: 6,
                    enabled: true,
                    name: 'USD Coin',
                  },
                ],
              },
            },
          },
        }),
      );
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
      expect(result.current.hasMoneyAccountRequirements).toBe(false);
      expect(result.current.hasMoneyAccountBaseRequirements).toBe(true);
      expect(result.current.moneyAccountCardToken).toBeNull();
    });

    it('reports hasMoneyAccountBaseRequirements=true when VEDA is not allowlisted but base requirements are met', () => {
      applySelectorMocks(
        buildSelectors({
          cardFeatureFlag: {
            chains: {
              'eip155:143': {
                enabled: true,
                tokens: [
                  {
                    address: '0xusdc',
                    symbol: 'USDC',
                    decimals: 6,
                    enabled: true,
                    name: 'USD Coin',
                  },
                ],
              },
            },
          },
        }),
      );
      const { result } = renderLinkageHook();
      expect(result.current.hasMoneyAccountBaseRequirements).toBe(true);
      expect(result.current.hasMoneyAccountRequirements).toBe(false);
      expect(result.current.canLink).toBe(false);
    });

    it('reports canLink=true when VEDA is allowlisted by address under the mUSD display symbol', () => {
      applySelectorMocks(
        buildSelectors({
          cardFeatureFlag: {
            chains: {
              'eip155:143': {
                enabled: true,
                tokens: [
                  {
                    address: '0xveda',
                    symbol: 'mUSD',
                    decimals: 6,
                    enabled: true,
                    name: 'MetaMask USD',
                  },
                ],
              },
            },
          },
        }),
      );
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(true);
      expect(result.current.hasMoneyAccountRequirements).toBe(true);
      expect(result.current.hasMoneyAccountBaseRequirements).toBe(true);
      expect(result.current.moneyAccountCardToken).toBe(MOCK_TOKEN);
    });

    it('reports canLink=false when VEDA is present but disabled in the cardFeature flag', () => {
      applySelectorMocks(
        buildSelectors({
          cardFeatureFlag: {
            chains: {
              'eip155:143': {
                enabled: true,
                tokens: [
                  {
                    address: '0xveda',
                    symbol: 'veda',
                    decimals: 6,
                    enabled: false,
                    name: 'Veda',
                  },
                ],
              },
            },
          },
        }),
      );
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
      expect(result.current.hasMoneyAccountRequirements).toBe(false);
      expect(result.current.moneyAccountCardToken).toBeNull();
    });

    it('reports canLink=false when the Monad USDC token cannot be resolved', () => {
      mockResolveMoneyAccountCardToken.mockReturnValueOnce(null);
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
    });

    it('reports hasMoneyAccountRequirements=false when VEDA is allowlisted in cardFeature but missing from DelegationSettings', () => {
      mockResolveMoneyAccountCardToken.mockReturnValue(null);
      const { result } = renderLinkageHook();
      expect(result.current.moneyAccountCardToken).toBeNull();
      expect(result.current.hasMoneyAccountRequirements).toBe(false);
      expect(result.current.canLink).toBe(false);
    });

    it('reports canLink=false when the Money Account is already delegated for card (re-link suppressed)', () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: true }));
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
    });

    it('reports canLink=false when Monad gas-fee sponsorship is disabled', () => {
      applySelectorMocks(buildSelectors({ isMonadSponsorshipEnabled: false }));
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
    });

    it('reports canLink=false when card residency is blocked', () => {
      applySelectorMocks(buildSelectors({ isResidencyBlocked: true }));
      const { result } = renderLinkageHook();
      expect(result.current.canLink).toBe(false);
      expect(result.current.isResidencyBlocked).toBe(true);
    });

    it('reports isResidencyBlocked=false when residency is not blocked', () => {
      applySelectorMocks(buildSelectors({ isResidencyBlocked: false }));
      const { result } = renderLinkageHook();
      expect(result.current.isResidencyBlocked).toBe(false);
    });

    it('reports isLinking=true when controller linkage is in progress', () => {
      applySelectorMocks(
        buildSelectors({ moneyAccountCardLinkInProgress: true }),
      );
      const { result } = renderLinkageHook();
      expect(result.current.isLinking).toBe(true);
    });
  });

  describe('money account linking capability', () => {
    const ORIGIN = {
      screen: Routes.MONEY.ROOT,
      params: { screen: Routes.MONEY.HOME },
    } as const;

    const unsupportedCapabilities = {
      supportsMoneyAccountLinking: false,
    } as ReturnType<typeof useCardCapabilities>;

    it('refuses linking when the authenticated provider cannot link a Money account', () => {
      mockUseCardCapabilities.mockReturnValue(unsupportedCapabilities);
      const { result } = renderLinkageHook();

      expect(result.current.isMoneyAccountLinkingSupported).toBe(false);
      expect(result.current.isMoneyCardSectionAvailable).toBe(false);
      expect(result.current.canLink).toBe(false);
      expect(result.current.getLinkFlowRedirectTarget()).toBeUndefined();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockToast.mock.calls[0][0]).toMatchObject({
        title: 'Something went wrong linking your card',
      });
    });

    it('keeps the card section for a signed-in Baanx user with a leftover Immersve sign-in record', () => {
      applySelectorMocks(
        buildSelectors({
          isCardAuthenticated: true,
          signInLink: { providerId: 'immersve', status: 'linked' },
        }),
      );
      mockGetCapabilities.mockReturnValue({
        supportsMoneyAccountLinking: false,
      });
      const { result } = renderLinkageHook();

      expect(result.current.isMoneyAccountLinkingSupported).toBe(true);
      expect(result.current.isMoneyCardSectionAvailable).toBe(true);
      expect(mockGetCapabilities).not.toHaveBeenCalled();
    });

    it('keeps the card section and linking available for a logged-out user', () => {
      applySelectorMocks(buildSelectors({ isCardAuthenticated: false }));
      mockUseCardCapabilities.mockReturnValue(unsupportedCapabilities);
      const { result } = renderLinkageHook();

      expect(result.current.isMoneyAccountLinkingSupported).toBe(true);
      expect(result.current.isMoneyCardSectionAvailable).toBe(true);
      expect(result.current.getLinkFlowRedirectTarget()).toBe(
        SCREEN_NAMES.CARD_HOME,
      );
    });

    it('brings the card section back after logout, even if the user is still a cardholder', () => {
      applySelectorMocks(
        buildSelectors({
          isCardAuthenticated: false,
          isCardholder: true,
          signInLink: { providerId: 'immersve', status: 'linked' },
        }),
      );
      mockUseCardCapabilities.mockReturnValue(unsupportedCapabilities);
      mockGetCapabilities.mockReturnValue({
        supportsMoneyAccountLinking: false,
      });
      const { result } = renderLinkageHook();

      expect(result.current.isMoneyAccountLinkingSupported).toBe(true);
      expect(result.current.isMoneyCardSectionAvailable).toBe(true);
    });

    it('keeps the card section when the provider can link a Money account', () => {
      applySelectorMocks(buildSelectors({ isCardAuthenticated: true }));
      mockUseCardCapabilities.mockReturnValue({
        supportsMoneyAccountLinking: true,
        reportsVerificationStatus: false,
      } as ReturnType<typeof useCardCapabilities>);

      const { result } = renderLinkageHook();

      expect(result.current.reportsVerificationStatus).toBe(false);
      expect(result.current.isMoneyCardSectionAvailable).toBe(true);
    });

    it('hides the card section while an Immersve sign-in is in progress', () => {
      applySelectorMocks(
        buildSelectors({
          isCardAuthenticated: false,
          signInLink: { providerId: 'immersve', status: 'started' },
        }),
      );
      mockGetCapabilities.mockReturnValue({
        supportsMoneyAccountLinking: false,
      });
      const { result } = renderLinkageHook();

      expect(mockGetCapabilities).toHaveBeenCalledWith('immersve');
      expect(result.current.isMoneyAccountLinkingSupported).toBe(true);
      expect(result.current.isMoneyCardSectionAvailable).toBe(false);
    });

    it('refuses linking when an authenticated session has no capabilities', () => {
      mockUseCardCapabilities.mockReturnValue(null);
      const { result } = renderLinkageHook();

      expect(result.current.isMoneyAccountLinkingSupported).toBe(false);
      expect(result.current.isMoneyCardSectionAvailable).toBe(false);
      expect(result.current.canLink).toBe(false);
    });

    it('clears a pending link without opening the sheet when linking is unsupported', () => {
      mockUseCardCapabilities.mockReturnValue(unsupportedCapabilities);
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });
  });

  describe('linkage in progress guards', () => {
    const ORIGIN = {
      screen: Routes.MONEY.ROOT,
      params: { screen: Routes.MONEY.HOME },
    } as const;

    it('does not navigate from openLinkCardSheet when linkage is in progress', () => {
      applySelectorMocks(
        buildSelectors({ moneyAccountCardLinkInProgress: true }),
      );
      const { result } = renderLinkageHook();

      act(() => {
        result.current.openLinkCardSheet();
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('does not navigate from startLinkFlow when linkage is in progress', () => {
      applySelectorMocks(
        buildSelectors({ moneyAccountCardLinkInProgress: true }),
      );
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
    });
  });

  describe('openLinkCardSheet (sheet entrypoint)', () => {
    it('navigates to the Link Card sheet and does NOT call the controller when canLink is true', () => {
      const { result } = renderLinkageHook();

      act(() => {
        result.current.openLinkCardSheet();
      });

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        ...expectedLinkCardSheetRoute(),
      });
      expect(mockLinkMoneyAccountCard).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
      expect(result.current.status).toBe('idle');
    });

    it('fails closed (error toast, no nav, no controller call) when canLink is false', () => {
      applySelectorMocks(buildSelectors({ isCardAuthenticated: false }));
      const { result } = renderLinkageHook();

      act(() => {
        result.current.openLinkCardSheet();
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockLinkMoneyAccountCard).not.toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockToast.mock.calls[0][0]).toMatchObject({
        title: 'Something went wrong linking your card',
      });
    });

    it('fails closed when the Monad USDC token cannot be resolved', () => {
      mockResolveMoneyAccountCardToken.mockReturnValueOnce(null);
      const { result } = renderLinkageHook();

      act(() => {
        result.current.openLinkCardSheet();
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    it('fails closed when there is no primary Money account', () => {
      applySelectorMocks(buildSelectors({ primaryMoneyAccount: undefined }));
      const { result } = renderLinkageHook();

      act(() => {
        result.current.openLinkCardSheet();
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    it('fails closed when the Money Account is already delegated (defensive guard for direct callers)', () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: true }));
      const { result } = renderLinkageHook();

      act(() => {
        result.current.openLinkCardSheet();
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockLinkMoneyAccountCard).not.toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    it('tracks RESIDENCY_BLOCKED and fails closed when residency is blocked', () => {
      applySelectorMocks(buildSelectors({ isResidencyBlocked: true }));
      const { result } = renderLinkageHook();

      act(() => {
        result.current.openLinkCardSheet(CardEntryPoint.MONEY_LINK_CARD_SHEET);
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'built-event' }),
      );
      expect(mockAddProperties).toHaveBeenCalledWith(
        expect.objectContaining({
          flow: CardFlow.MONEY_ACCOUNT_LINKAGE,
          reason: CardLinkingFailureReason.RESIDENCY_BLOCKED,
          entrypoint: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        }),
      );
    });
  });

  describe('startLinkFlow (entrypoint branching)', () => {
    const ORIGIN = {
      screen: Routes.MONEY.ROOT,
      params: { screen: Routes.MONEY.HOME },
    } as const;

    it('opens the Link Card sheet when the user is authenticated and can link', () => {
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        ...expectedLinkCardSheetRoute(),
      });
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('no-ops when the user is authenticated but not VERIFIED', () => {
      applySelectorMocks(buildSelectors({ isCardVerified: false }));
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('does not open the Link Card sheet for a provider with no card', () => {
      mockMoneyAccountChannel();
      mockUseCardCapabilities.mockReturnValue({
        supportsMoneyAccountLinking: true,
        reportsVerificationStatus: false,
      } as ReturnType<typeof useCardCapabilities>);
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('opens the Link Card sheet when the provider reports a card and no verification status', () => {
      mockMoneyAccountChannel();
      const previous = mockUseSelector.getMockImplementation();
      mockUseSelector.mockImplementation(
        (selector: (s: unknown) => unknown) => {
          if (selector === selectCardHomeData) {
            return { card: { id: 'card-1' } };
          }
          return previous?.(selector);
        },
      );
      mockUseCardCapabilities.mockReturnValue({
        supportsMoneyAccountLinking: true,
        reportsVerificationStatus: false,
      } as ReturnType<typeof useCardCapabilities>);
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        ...expectedLinkCardSheetRoute(),
      });
    });

    it('no-ops when the user is authenticated and the Money Account is already delegated', () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: true }));
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('shows the error toast and does not navigate when Money Account requirements are missing', () => {
      applySelectorMocks(buildSelectors({ vaultConfig: undefined }));
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    it('tracks RESIDENCY_BLOCKED and fails closed when residency is blocked', () => {
      applySelectorMocks(buildSelectors({ isResidencyBlocked: true }));
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow({
          ...ORIGIN,
          entrypoint: CardEntryPoint.MONEY_HOME_METAMASK_CARD,
        });
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockAddProperties).toHaveBeenCalledWith(
        expect.objectContaining({
          flow: CardFlow.MONEY_ACCOUNT_LINKAGE,
          reason: CardLinkingFailureReason.RESIDENCY_BLOCKED,
          entrypoint: CardEntryPoint.MONEY_HOME_METAMASK_CARD,
        }),
      );
    });

    it('shows the error toast when Monad USDC cannot be resolved AND the user is authenticated', () => {
      mockResolveMoneyAccountCardToken.mockReturnValueOnce(null);
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    it('routes a not-authenticated cardholder to CardAuthentication with postAuthRedirect and sets the pending flag', () => {
      applySelectorMocks(
        buildSelectors({ isCardAuthenticated: false, isCardholder: true }),
      );
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(CardEntryPoint.MONEY_LINK_CARD_SHEET),
      );
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: {
          screen: Routes.CARD.AUTHENTICATION,
          params: { postAuthRedirect: ORIGIN, showAuthPrompt: true },
        },
      });
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('routes an unauthenticated cardholder to CardAuthentication when base requirements are met but VEDA is not allowlisted', () => {
      applySelectorMocks(
        buildSelectors({
          isCardAuthenticated: false,
          isCardholder: true,
          cardFeatureFlag: {
            chains: {
              'eip155:143': {
                enabled: true,
                tokens: [
                  {
                    address: '0xusdc',
                    symbol: 'USDC',
                    decimals: 6,
                    enabled: true,
                    name: 'USD Coin',
                  },
                ],
              },
            },
          },
        }),
      );
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(CardEntryPoint.MONEY_LINK_CARD_SHEET),
      );
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: {
          screen: Routes.CARD.AUTHENTICATION,
          params: { postAuthRedirect: ORIGIN, showAuthPrompt: true },
        },
      });
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('stores the origin entrypoint for the post-auth sheet resume', () => {
      applySelectorMocks(
        buildSelectors({ isCardAuthenticated: false, isCardholder: true }),
      );
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow({
          ...ORIGIN,
          entrypoint: CardEntryPoint.MONEY_HOME_ONBOARDING_CARD,
        });
      });

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(
          CardEntryPoint.MONEY_HOME_ONBOARDING_CARD,
        ),
      );
    });

    it('routes a not-authenticated non-cardholder to Card Onboarding without arming the sheet-resume flag', () => {
      applySelectorMocks(
        buildSelectors({ isCardAuthenticated: false, isCardholder: false }),
      );
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: {
          screen: Routes.CARD.ONBOARDING.ROOT,
          params: { postAuthRedirect: ORIGIN },
        },
      });
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('still routes a not-authenticated cardholder to CardAuthentication when the funding token is null (token resolves after login)', () => {
      mockResolveMoneyAccountCardToken.mockReturnValueOnce(null);
      applySelectorMocks(
        buildSelectors({ isCardAuthenticated: false, isCardholder: true }),
      );
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(CardEntryPoint.MONEY_LINK_CARD_SHEET),
      );
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: {
          screen: Routes.CARD.AUTHENTICATION,
          params: { postAuthRedirect: ORIGIN, showAuthPrompt: true },
        },
      });
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('still routes a not-authenticated non-cardholder to onboarding without arming the sheet-resume flag when the funding token is null (token resolves after login)', () => {
      mockResolveMoneyAccountCardToken.mockReturnValueOnce(null);
      applySelectorMocks(
        buildSelectors({ isCardAuthenticated: false, isCardholder: false }),
      );
      const { result } = renderLinkageHook();

      act(() => {
        result.current.startLinkFlow(ORIGIN);
      });

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: {
          screen: Routes.CARD.ONBOARDING.ROOT,
          params: { postAuthRedirect: ORIGIN },
        },
      });
      expect(mockToast).not.toHaveBeenCalled();
    });
  });

  describe('getLinkFlowRedirectTarget', () => {
    it('returns the link sheet for an authenticated verified card ready to link', () => {
      const { result } = renderLinkageHook();

      const redirectTarget = result.current.getLinkFlowRedirectTarget();

      expect(redirectTarget).toBe(BOTTOM_SHEET_NAMES.CARD_LINK_SHEET);
    });

    it.each([
      {
        name: 'authentication',
        selectors: { isCardAuthenticated: false, isCardholder: true },
      },
      {
        name: 'onboarding',
        selectors: { isCardAuthenticated: false, isCardholder: false },
      },
    ])('returns Card Home for the $name branch', ({ selectors }) => {
      applySelectorMocks(buildSelectors(selectors));
      const { result } = renderLinkageHook();

      const redirectTarget = result.current.getLinkFlowRedirectTarget();

      expect(redirectTarget).toBe(SCREEN_NAMES.CARD_HOME);
    });

    it('returns no target while linkage is in progress', () => {
      applySelectorMocks(
        buildSelectors({ moneyAccountCardLinkInProgress: true }),
      );
      const { result } = renderLinkageHook();

      const redirectTarget = result.current.getLinkFlowRedirectTarget();

      expect(redirectTarget).toBeUndefined();
    });

    it('returns no target for an authenticated card that is not VERIFIED', () => {
      applySelectorMocks(buildSelectors({ isCardVerified: false }));
      const { result } = renderLinkageHook();

      const redirectTarget = result.current.getLinkFlowRedirectTarget();

      expect(redirectTarget).toBeUndefined();
    });
  });

  describe('resume effect (pendingMoneyAccountCardLink)', () => {
    it('clears the pending flag without opening the sheet when authenticated but not VERIFIED', () => {
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          isCardVerified: false,
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it.each(['idle', 'loading'] as const)(
      'keeps the pending flag while card data is still %s and verification is unknown',
      (cardHomeDataStatus) => {
        applySelectorMocks(
          buildSelectors({
            pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
            isCardVerified: false,
            cardHomeDataStatus,
          }),
        );
        renderLinkageHook();

        expect(mockDispatch).not.toHaveBeenCalledWith(
          setPendingMoneyAccountCardLink(null),
        );
        expect(mockNavigate).not.toHaveBeenCalled();
      },
    );

    it('drops a pending link when the provider has no card', () => {
      mockMoneyAccountChannel();
      const previous = mockUseSelector.getMockImplementation();
      mockUseSelector.mockImplementation(
        (selector: (s: unknown) => unknown) => {
          if (selector === selectPendingMoneyAccountCardLink) {
            return CardEntryPoint.MONEY_LINK_CARD_SHEET;
          }
          return previous?.(selector);
        },
      );
      mockUseCardCapabilities.mockReturnValue({
        supportsMoneyAccountLinking: true,
        reportsVerificationStatus: false,
      } as ReturnType<typeof useCardCapabilities>);

      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('opens the Link Card sheet for a pending link when the provider reports a card', () => {
      mockMoneyAccountChannel();
      const previous = mockUseSelector.getMockImplementation();
      mockUseSelector.mockImplementation(
        (selector: (s: unknown) => unknown) => {
          if (selector === selectPendingMoneyAccountCardLink) {
            return CardEntryPoint.MONEY_LINK_CARD_SHEET;
          }
          if (selector === selectCardHomeData) {
            return { card: { id: 'card-1' } };
          }
          return previous?.(selector);
        },
      );
      mockUseCardCapabilities.mockReturnValue({
        supportsMoneyAccountLinking: true,
        reportsVerificationStatus: false,
      } as ReturnType<typeof useCardCapabilities>);

      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        ...expectedLinkCardSheetRoute(),
      });
    });

    it('does not consume a pending link when consumesPendingLink is false', () => {
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        }),
      );
      renderLinkageHook({ consumesPendingLink: false });

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('opens the Link Card sheet and clears the flag when authenticated and canLink', () => {
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        ...expectedLinkCardSheetRoute(),
      });
    });

    it('preserves the pending entrypoint when opening the sheet after auth', () => {
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink:
            CardEntryPoint.MONEY_HOME_ONBOARDING_CARD,
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.MODALS.ROOT,
        expectedLinkCardSheetRoute(CardEntryPoint.MONEY_HOME_ONBOARDING_CARD),
      );
    });

    it('clears the flag silently when authenticated but already delegated', () => {
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          isAlreadyDelegated: true,
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('tracks RESIDENCY_BLOCKED, shows error toast, and clears the flag when residency is blocked after auth', () => {
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          isResidencyBlocked: true,
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockAddProperties).toHaveBeenCalledWith(
        expect.objectContaining({
          flow: CardFlow.MONEY_ACCOUNT_LINKAGE,
          reason: CardLinkingFailureReason.RESIDENCY_BLOCKED,
          entrypoint: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        }),
      );
    });

    it('clears the flag silently when authenticated but requirements are missing', () => {
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          vaultConfig: undefined,
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('does nothing while the user is not yet authenticated', () => {
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          isCardAuthenticated: false,
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it.each(['idle', 'loading'] as const)(
      'keeps the pending flag while VEDA support is unresolved and card home data is still %s',
      (cardHomeDataStatus) => {
        applySelectorMocks(
          buildSelectors({
            pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
            vedaConfig: undefined,
            cardHomeDataStatus,
          }),
        );
        renderLinkageHook();

        expect(mockDispatch).not.toHaveBeenCalled();
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(mockToast).not.toHaveBeenCalled();
      },
    );

    it.each(['success', 'error'] as const)(
      'clears the flag silently once card home data has %s but VEDA support is unresolved',
      (cardHomeDataStatus) => {
        applySelectorMocks(
          buildSelectors({
            pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
            vedaConfig: undefined,
            cardHomeDataStatus,
          }),
        );
        renderLinkageHook();

        expect(mockDispatch).toHaveBeenCalledWith(
          setPendingMoneyAccountCardLink(null),
        );
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(mockToast).not.toHaveBeenCalled();
      },
    );

    it('opens the sheet on rerender once VEDA support resolves after card home data succeeds', () => {
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          vedaConfig: undefined,
          cardHomeDataStatus: 'loading',
        }),
      );
      const { rerender } = renderLinkageHook();

      // First render: VEDA config not yet loaded, flag must stay set.
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();

      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          cardHomeDataStatus: 'success',
        }),
      );
      rerender();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        ...expectedLinkCardSheetRoute(),
      });
    });

    it('keeps the flag set when the funding token is null but card home data is still loading', () => {
      mockResolveMoneyAccountCardToken.mockReturnValue(null);
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          cardHomeDataStatus: 'loading',
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('keeps the flag set when the funding token is null and card home data is still idle', () => {
      mockResolveMoneyAccountCardToken.mockReturnValue(null);
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          cardHomeDataStatus: 'idle',
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('clears the flag silently once card home data has loaded but the funding token is still unresolved', () => {
      mockResolveMoneyAccountCardToken.mockReturnValue(null);
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          cardHomeDataStatus: 'success',
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('clears the flag silently when card home data fetch errors and the funding token cannot be resolved', () => {
      mockResolveMoneyAccountCardToken.mockReturnValue(null);
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          cardHomeDataStatus: 'error',
        }),
      );
      renderLinkageHook();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('opens the sheet on rerender once the funding token resolves after card home data succeeds', () => {
      mockResolveMoneyAccountCardToken.mockReturnValue(null);
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          cardHomeDataStatus: 'loading',
        }),
      );
      const { rerender } = renderLinkageHook();

      // First render: data still loading, flag must stay set.
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();

      mockResolveMoneyAccountCardToken.mockReturnValue(MOCK_TOKEN);
      applySelectorMocks(
        buildSelectors({
          pendingMoneyAccountCardLink: CardEntryPoint.MONEY_LINK_CARD_SHEET,
          cardHomeDataStatus: 'success',
        }),
      );
      rerender();

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingMoneyAccountCardLink(null),
      );
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        ...expectedLinkCardSheetRoute(),
      });
    });
  });

  describe('confirmLinkInBackground - happy path', () => {
    it('transitions idle -> pending -> success and calls the controller once with BAANX_MAX_LIMIT and the MA address', async () => {
      mockLinkMoneyAccountCard.mockResolvedValueOnce(undefined);

      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground();
      });

      expect(returned).toBe(true);
      expect(result.current.status).toBe('success');
      expect(result.current.error).toBeNull();
      expect(mockLinkMoneyAccountCard).toHaveBeenCalledTimes(1);
      expect(mockLinkMoneyAccountCard).toHaveBeenCalledWith({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: BAANX_MAX_LIMIT,
      });
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.CARD_MONEY_ACCOUNT_LINKING_STARTED,
      );
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.CARD_MONEY_ACCOUNT_LINKING_COMPLETED,
      );
      expect(mockAddProperties).toHaveBeenCalledWith({
        provider: 'baanx',
        flow: CardFlow.MONEY_ACCOUNT_LINKAGE,
        entrypoint: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        is_revoke: false,
      });
    });
  });

  describe('admitted vault selection', () => {
    const STANDARD = '0x1111111111111111111111111111111111111111';
    const PREMIUM = '0x2222222222222222222222222222222222222222';
    const positionsKey = [
      MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
      MONEY_ACCOUNT_ADDRESS.toLowerCase(),
    ];

    const confirm = async (
      positions?: Record<string, unknown>[],
      activeProviderId: 'baanx' | 'immersve' = 'baanx',
    ): Promise<ReturnType<typeof useMoneyAccountCardLinkage>> => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 0 } },
      });
      if (positions) {
        queryClient.setQueryData(positionsKey, { positions });
      }
      applySelectorMocks(
        buildSelectors({
          vaultConfig: { chainId: '0x8f', boringVault: STANDARD },
          premiumVaultConfig: { chainId: '0x8f', boringVault: PREMIUM },
          activeProviderId,
        }),
      );
      mockLinkMoneyAccountCard.mockResolvedValue(undefined);
      const rendered = renderHook(() => useMoneyAccountCardLinkage(), {
        wrapper: ({
          children,
        }: {
          children: React.ReactNode;
        }): React.ReactElement => (
          <QueryClientProvider client={queryClient}>
            {children}
          </QueryClientProvider>
        ),
      });
      await act(async () => {
        await rendered.result.current.confirmLinkInBackground();
      });
      return rendered.result.current;
    };

    it.each([
      [
        'the premium position',
        [{ vault_address: PREMIUM, current_value_usd: '4' }],
        'premium',
      ],
      ['an empty account', [], 'standard'],
    ] as const)(
      'approves both vaults from %s',
      async (_label, positions, fundedVault): Promise<void> => {
        mockResolveCardOrangeWork.mockResolvedValue(true);
        await confirm([...positions]);
        expect(mockLinkMoneyAccountCard).toHaveBeenCalledWith(
          expect.objectContaining({
            approveBothVaults: true,
            fundedVault,
          }),
        );
      },
    );

    it('stays on one token when admission is closed', async () => {
      mockResolveCardOrangeWork.mockResolvedValue(false);

      await confirm([{ vault_address: PREMIUM, current_value_usd: '4' }]);

      expect(mockResolveCardOrangeWork).toHaveBeenCalled();
      expect(mockFetchPositions).not.toHaveBeenCalled();
      expect(mockLinkMoneyAccountCard).toHaveBeenCalledWith({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: BAANX_MAX_LIMIT,
      });
    });

    it('stays on one token when admission cannot be read', async () => {
      mockResolveCardOrangeWork.mockRejectedValue(new Error('admission down'));

      await confirm([{ vault_address: PREMIUM, current_value_usd: '4' }]);

      expect(mockFetchPositions).not.toHaveBeenCalled();
      expect(mockLinkMoneyAccountCard).toHaveBeenCalledWith({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: BAANX_MAX_LIMIT,
      });
    });

    it('does not link when positions are missing and cannot be fetched', async () => {
      mockResolveCardOrangeWork.mockResolvedValue(true);
      mockFetchPositions.mockRejectedValue(new Error('positions down'));
      const rendered = await confirm();
      expect(mockLinkMoneyAccountCard).not.toHaveBeenCalled();
      expect(rendered.status).toBe('error');
    });

    it('fetches missing positions before approving both vaults', async () => {
      mockResolveCardOrangeWork.mockResolvedValue(true);
      mockFetchPositions.mockResolvedValue({
        positions: [{ vault_address: PREMIUM, current_value_usd: '4' }],
      });
      await confirm();
      expect(mockFetchPositions).toHaveBeenCalledWith(
        'MoneyAccountApiDataService:fetchPositions',
        MONEY_ACCOUNT_ADDRESS,
      );
      expect(mockLinkMoneyAccountCard).toHaveBeenCalledWith(
        expect.objectContaining({
          approveBothVaults: true,
          fundedVault: 'premium',
        }),
      );
    });

    it('approves both Exodus vaults with premium first when both hold money', async () => {
      mockResolveCardOrangeWork.mockResolvedValue(true);
      await confirm([
        { vault_address: STANDARD, current_value_usd: '1' },
        { vault_address: PREMIUM, current_value_usd: '2' },
      ]);
      expect(mockResolveMoneyAccountFundingSourceId).not.toHaveBeenCalled();
      expect(mockLinkMoneyAccountCard).toHaveBeenCalledWith(
        expect.objectContaining({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          approveBothVaults: true,
          fundedVault: 'premium',
        }),
      );
    });

    it('reuses an Immersve source and does not approve both when both vaults hold money', async () => {
      mockResolveCardOrangeWork.mockResolvedValue(true);
      mockResolveMoneyAccountFundingSourceId.mockResolvedValue('fs-existing');
      await confirm(
        [
          { vault_address: STANDARD, current_value_usd: '1' },
          { vault_address: PREMIUM, current_value_usd: '2' },
        ],
        'immersve',
      );
      expect(mockResolveMoneyAccountFundingSourceId).toHaveBeenCalledWith(
        MONEY_ACCOUNT_ADDRESS,
        { reuseOnly: true },
      );
      expect(mockLinkMoneyAccountCard).toHaveBeenCalledWith({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: BAANX_MAX_LIMIT,
      });
    });

    it('does not create an Immersve source when both vaults hold money and none exists', async () => {
      mockResolveCardOrangeWork.mockResolvedValue(true);
      mockResolveMoneyAccountFundingSourceId.mockRejectedValue(
        new Error('Money account funding source is unavailable'),
      );
      const rendered = await confirm(
        [
          { vault_address: STANDARD, current_value_usd: '1' },
          { vault_address: PREMIUM, current_value_usd: '2' },
        ],
        'immersve',
      );
      expect(mockLinkMoneyAccountCard).not.toHaveBeenCalled();
      expect(rendered.status).toBe('error');
    });
  });

  describe('confirmLinkInBackground - after admission', () => {
    it('does NOT navigate to the sheet (sheet is the caller, not the callee)', async () => {
      mockLinkMoneyAccountCard.mockResolvedValueOnce(undefined);
      const { result } = renderLinkageHook();

      await act(async () => {
        await result.current.confirmLinkInBackground();
      });

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('shows the single-line pending toast with a Spinner startAccessory before the success toast', async () => {
      let resolveLink: () => void = () => undefined;
      mockLinkMoneyAccountCard.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveLink = resolve;
        }),
      );

      const { result } = renderLinkageHook();

      let linkPromise: Promise<boolean> | undefined;
      act(() => {
        linkPromise = result.current.confirmLinkInBackground();
      });

      const pendingCall = mockToast.mock.calls[0]?.[0];
      expect(pendingCall).toMatchObject({
        hasNoTimeout: true,
        title: 'Linking your card',
      });
      expect(pendingCall?.startAccessory).toBeDefined();

      await act(async () => {
        resolveLink();
        await linkPromise;
      });

      const successCall = mockToast.mock.calls[1]?.[0];
      expect(successCall).toMatchObject({
        title: 'Your card is ready to use',
        hasNoTimeout: false,
      });
    });

    it('passes the caller-supplied delegationAmountHuman through to the controller', async () => {
      mockLinkMoneyAccountCard.mockResolvedValueOnce(undefined);

      const { result } = renderLinkageHook();

      await act(async () => {
        await result.current.confirmLinkInBackground({
          delegationAmountHuman: '100',
        });
      });

      expect(mockLinkMoneyAccountCard).toHaveBeenCalledWith({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: '100',
      });
    });

    it('falls back to BAANX_MAX_LIMIT when no delegationAmountHuman is provided (sheet caller path)', async () => {
      mockLinkMoneyAccountCard.mockResolvedValueOnce(undefined);

      const { result } = renderLinkageHook();

      await act(async () => {
        await result.current.confirmLinkInBackground();
      });

      expect(mockLinkMoneyAccountCard).toHaveBeenCalledWith({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
        delegationAmountHuman: BAANX_MAX_LIMIT,
      });
    });
  });

  describe('confirmLinkInBackground - failure paths', () => {
    it('sets status=error and shows error toast on generic reject', async () => {
      mockLinkMoneyAccountCard.mockRejectedValueOnce(new Error('boom'));

      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground();
      });

      expect(returned).toBe(false);
      expect(result.current.status).toBe('error');
      expect(result.current.error?.message).toBe('boom');
      expect(Logger.error).toHaveBeenCalled();
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.CARD_MONEY_ACCOUNT_LINKING_FAILED,
      );
      expect(mockAddProperties).toHaveBeenCalledWith({
        provider: 'baanx',
        flow: CardFlow.MONEY_ACCOUNT_LINKAGE,
        entrypoint: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        reason: CardLinkingFailureReason.CONTROLLER_FAILED,
        error_name: 'Error',
        is_revoke: false,
      });

      const errorCall = mockToast.mock.calls.at(-1)?.[0];
      expect(errorCall).toMatchObject({
        title: 'Something went wrong linking your card',
        hasNoTimeout: false,
      });
    });

    it('sets status=cancelled and shows NO error toast on UserCancelledError', async () => {
      const { UserCancelledError } = jest.requireMock('./useCardDelegation');
      mockLinkMoneyAccountCard.mockRejectedValueOnce(
        new UserCancelledError('User denied'),
      );

      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground();
      });

      expect(returned).toBe(false);
      expect(result.current.status).toBe('cancelled');
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.CARD_MONEY_ACCOUNT_LINKING_FAILED,
      );
      expect(mockAddProperties).toHaveBeenCalledWith({
        provider: 'baanx',
        flow: CardFlow.MONEY_ACCOUNT_LINKAGE,
        entrypoint: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        reason: CardLinkingFailureReason.USER_CANCELLED,
        is_revoke: false,
      });

      // Only the pending toast should have fired — no error toast.
      const lastCall = mockToast.mock.calls.at(-1)?.[0];
      expect(lastCall).toMatchObject({ hasNoTimeout: true });
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('fails closed when canLink is false (defence in depth): no controller call, error toast, returns false', async () => {
      applySelectorMocks(buildSelectors({ isCardAuthenticated: false }));
      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground();
      });

      expect(returned).toBe(false);
      expect(mockLinkMoneyAccountCard).not.toHaveBeenCalled();
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.CARD_MONEY_ACCOUNT_LINKING_FAILED,
      );
      expect(mockCreateEventBuilder).not.toHaveBeenCalledWith(
        MetaMetricsEvents.CARD_MONEY_ACCOUNT_LINKING_STARTED,
      );
      expect(mockAddProperties).toHaveBeenCalledWith({
        provider: 'baanx',
        flow: CardFlow.MONEY_ACCOUNT_LINKAGE,
        entrypoint: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        reason: CardLinkingFailureReason.PRECONDITION_FAILED,
        is_revoke: false,
      });
      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockToast.mock.calls[0][0]).toMatchObject({
        title: 'Something went wrong linking your card',
      });
    });

    it('tracks RESIDENCY_BLOCKED when residency is blocked and user is not already delegated', async () => {
      applySelectorMocks(buildSelectors({ isResidencyBlocked: true }));
      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground();
      });

      expect(returned).toBe(false);
      expect(mockLinkMoneyAccountCard).not.toHaveBeenCalled();
      expect(mockAddProperties).toHaveBeenCalledWith({
        provider: 'baanx',
        flow: CardFlow.MONEY_ACCOUNT_LINKAGE,
        entrypoint: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        reason: CardLinkingFailureReason.RESIDENCY_BLOCKED,
        is_revoke: false,
      });
    });

    it('fails closed when revoking but the current primary Money Account is not delegated', async () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: false }));
      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground({
          delegationAmountHuman: '0',
        });
      });

      expect(returned).toBe(false);
      expect(mockLinkMoneyAccountCard).not.toHaveBeenCalled();
      expect(mockAddProperties).toHaveBeenCalledWith({
        provider: 'baanx',
        flow: CardFlow.MONEY_ACCOUNT_LINKAGE,
        entrypoint: CardEntryPoint.MONEY_LINK_CARD_SHEET,
        reason: CardLinkingFailureReason.PRECONDITION_FAILED,
        is_revoke: true,
      });
      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockToast.mock.calls[0][0]).toMatchObject({
        title: 'Something went wrong unlinking your card',
      });
    });

    it('still submits the delegation when already delegated (Manage Limit update / revoke path)', async () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: true }));
      const { result } = renderLinkageHook();

      // canLink is gated on !isAlreadyDelegated, but submit must work so the
      // user can change the spending cap or revoke it via Manage Limit.
      expect(result.current.canLink).toBe(false);

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground({
          delegationAmountHuman: '0',
        });
      });

      expect(returned).toBe(true);
      expect(mockLinkMoneyAccountCard).toHaveBeenCalledTimes(1);
      expect(mockLinkMoneyAccountCard).toHaveBeenCalledWith(
        expect.objectContaining({ delegationAmountHuman: '0' }),
      );
    });

    it('shows the unlink pending + success toasts when delegationAmountHuman is 0', async () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: true }));
      let resolveLink: (() => void) | undefined;
      mockLinkMoneyAccountCard.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveLink = resolve;
          }),
      );

      const { result } = renderLinkageHook();

      let linkPromise: Promise<boolean> | undefined;
      await act(async () => {
        linkPromise = result.current.confirmLinkInBackground({
          delegationAmountHuman: '0',
        });
      });

      expect(mockToast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: 'Unlinking your card',
        }),
      );

      await act(async () => {
        resolveLink?.();
        await linkPromise;
      });

      expect(mockToast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: 'Your card was unlinked',
        }),
      );
    });

    it('shows the unlink error toast when the revoke submission fails', async () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: true }));
      mockLinkMoneyAccountCard.mockRejectedValueOnce(new Error('revoke boom'));

      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground({
          delegationAmountHuman: '0',
        });
      });

      expect(returned).toBe(false);
      expect(mockToast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: 'Something went wrong unlinking your card',
        }),
      );
    });
  });

  describe('confirmLinkInBackground - update spending limit', () => {
    it('shows the update pending + success toasts for a non-zero amount on an already-linked card', async () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: true }));
      let resolveLink: (() => void) | undefined;
      mockLinkMoneyAccountCard.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveLink = resolve;
          }),
      );

      const { result } = renderLinkageHook();

      let linkPromise: Promise<boolean> | undefined;
      await act(async () => {
        linkPromise = result.current.confirmLinkInBackground({
          delegationAmountHuman: '250',
        });
      });

      expect(mockToast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: 'Updating your spending limit',
        }),
      );

      await act(async () => {
        resolveLink?.();
        await linkPromise;
      });

      expect(mockToast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: 'Your spending limit was updated',
        }),
      );
    });

    it('shows the update error toast when the update submission fails', async () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: true }));
      mockLinkMoneyAccountCard.mockRejectedValueOnce(new Error('update boom'));

      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground({
          delegationAmountHuman: '250',
        });
      });

      expect(returned).toBe(false);
      expect(mockToast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: 'Something went wrong updating your spending limit',
        }),
      );
    });

    it('still shows the link toast for a non-zero amount when the card is not yet linked', async () => {
      applySelectorMocks(buildSelectors({ isAlreadyDelegated: false }));
      mockLinkMoneyAccountCard.mockResolvedValueOnce(undefined);

      const { result } = renderLinkageHook();

      await act(async () => {
        await result.current.confirmLinkInBackground({
          delegationAmountHuman: '250',
        });
      });

      expect(mockToast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: 'Your card is ready to use',
        }),
      );
    });
  });

  describe('reset', () => {
    it('clears status and error back to idle / null', async () => {
      mockLinkMoneyAccountCard.mockRejectedValueOnce(new Error('boom'));

      const { result } = renderLinkageHook();

      await act(async () => {
        await result.current.confirmLinkInBackground();
      });
      expect(result.current.status).toBe('error');
      expect(result.current.error).not.toBeNull();

      act(() => {
        result.current.reset();
      });

      expect(result.current.status).toBe('idle');
      expect(result.current.error).toBeNull();
    });
  });

  describe('confirmLinkInBackground - held toasts', () => {
    const flushReleased = async () => {
      await act(async () => {
        await Promise.resolve();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };

    it('shows the pending toast only after the hold resolves, while the link is running', async () => {
      let resolveLink: () => void = () => undefined;
      mockLinkMoneyAccountCard.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveLink = resolve;
        }),
      );
      let release: () => void = () => undefined;
      const holdToastsUntil = new Promise<void>((resolve) => {
        release = resolve;
      });
      const { result } = renderLinkageHook();

      let linkPromise: Promise<boolean> | undefined;
      act(() => {
        linkPromise = result.current.confirmLinkInBackground({
          holdToastsUntil,
        });
      });
      await flushReleased();
      expect(mockToast).not.toHaveBeenCalled();

      release();
      await flushReleased();

      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockToast.mock.calls[0][0]).toMatchObject({
        hasNoTimeout: true,
        title: 'Linking your card',
      });

      await act(async () => {
        resolveLink();
        await linkPromise;
      });
      expect(mockToast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: 'Your card is ready to use',
        }),
      );
    });

    it('shows nothing when the link succeeds before the hold resolves', async () => {
      mockLinkMoneyAccountCard.mockResolvedValueOnce(undefined);
      let release: () => void = () => undefined;
      const holdToastsUntil = new Promise<void>((resolve) => {
        release = resolve;
      });
      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground({
          holdToastsUntil,
        });
      });

      expect(returned).toBe(true);
      expect(mockToast).not.toHaveBeenCalled();

      release();
      await flushReleased();

      expect(mockToast).not.toHaveBeenCalled();
      expect(toast.dismiss).not.toHaveBeenCalled();
    });

    it('shows the error toast when the hold resolves after a failed link', async () => {
      mockLinkMoneyAccountCard.mockRejectedValueOnce(new Error('boom'));
      let release: () => void = () => undefined;
      const holdToastsUntil = new Promise<void>((resolve) => {
        release = resolve;
      });
      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground({
          holdToastsUntil,
        });
      });

      expect(returned).toBe(false);
      expect(mockToast).not.toHaveBeenCalled();

      release();
      await flushReleased();

      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockToast.mock.calls[0][0]).toMatchObject({
        title: 'Something went wrong linking your card',
      });
    });

    it('shows the error toast after the pending toast when the link fails once released', async () => {
      let rejectLink: (error: Error) => void = () => undefined;
      mockLinkMoneyAccountCard.mockReturnValueOnce(
        new Promise<void>((_resolve, reject) => {
          rejectLink = reject;
        }),
      );
      let release: () => void = () => undefined;
      const holdToastsUntil = new Promise<void>((resolve) => {
        release = resolve;
      });
      const { result } = renderLinkageHook();

      let linkPromise: Promise<boolean> | undefined;
      act(() => {
        linkPromise = result.current.confirmLinkInBackground({
          holdToastsUntil,
        });
      });
      release();
      await flushReleased();
      expect(mockToast.mock.calls[0][0]).toMatchObject({
        title: 'Linking your card',
      });

      await act(async () => {
        rejectLink(new Error('boom'));
        await linkPromise;
      });

      expect(mockToast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: 'Something went wrong linking your card',
        }),
      );
    });

    it('holds a failed precondition until the user leaves', async () => {
      applySelectorMocks(buildSelectors({ isCardAuthenticated: false }));
      let release: () => void = () => undefined;
      const holdToastsUntil = new Promise<void>((resolve) => {
        release = resolve;
      });
      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground({
          holdToastsUntil,
        });
      });

      expect(returned).toBe(false);
      expect(mockLinkMoneyAccountCard).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();

      release();
      await flushReleased();

      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockToast.mock.calls[0][0]).toMatchObject({
        title: 'Something went wrong linking your card',
      });
    });

    it('shows nothing when the user cancels before the hold resolves', async () => {
      const { UserCancelledError } = jest.requireMock('./useCardDelegation');
      mockLinkMoneyAccountCard.mockRejectedValueOnce(
        new UserCancelledError('User denied'),
      );
      let release: () => void = () => undefined;
      const holdToastsUntil = new Promise<void>((resolve) => {
        release = resolve;
      });
      const { result } = renderLinkageHook();

      await act(async () => {
        await result.current.confirmLinkInBackground({ holdToastsUntil });
      });
      release();
      await flushReleased();

      expect(mockToast).not.toHaveBeenCalled();
      expect(result.current.status).toBe('cancelled');
    });

    it('closes the pending toast instead of announcing the card is ready', async () => {
      let resolveLink: () => void = () => undefined;
      mockLinkMoneyAccountCard.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveLink = resolve;
        }),
      );
      const { result } = renderLinkageHook();

      let linkPromise: Promise<boolean> | undefined;
      act(() => {
        linkPromise = result.current.confirmLinkInBackground({
          showSuccessToast: false,
        });
      });

      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockToast.mock.calls[0][0]).toMatchObject({
        title: 'Linking your card',
      });

      await act(async () => {
        resolveLink();
        await linkPromise;
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(toast.dismiss).toHaveBeenCalledTimes(1);
    });
  });

  describe('confirmLinkInBackground - singleflight', () => {
    it('silently no-ops when CardController.isLinkageInProgress() returns true', async () => {
      mockIsLinkageInProgress.mockReturnValue(true);

      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground();
      });

      expect(returned).toBe(false);
      expect(mockToast).not.toHaveBeenCalled();
      expect(mockLinkMoneyAccountCard).not.toHaveBeenCalled();
      expect(mockCreateEventBuilder).not.toHaveBeenCalled();
      expect(result.current.status).toBe('idle');
      expect(result.current.error).toBeNull();
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('silently handles CardLinkageInProgressError thrown by the controller (defence-in-depth)', async () => {
      const { CardLinkageInProgressError } = jest.requireMock(
        '../../../../core/Engine/controllers/card-controller/provider-types',
      );
      mockIsLinkageInProgress.mockReturnValue(false);
      mockLinkMoneyAccountCard.mockRejectedValueOnce(
        new CardLinkageInProgressError(),
      );

      const { result } = renderLinkageHook();

      let returned: boolean | undefined;
      await act(async () => {
        returned = await result.current.confirmLinkInBackground();
      });

      expect(returned).toBe(false);
      // The pending toast WAS shown — we cleared the sync gate, so the
      // UI side-effect ran. But the in-progress catch branch must NOT
      // surface a success or error toast.
      expect(mockToast).toHaveBeenCalledTimes(1);
      const onlyToast = mockToast.mock.calls[0]?.[0];
      expect(onlyToast).toMatchObject({ hasNoTimeout: true });
      // Not an error: must not be logged or transitioned to error state.
      expect(Logger.error).not.toHaveBeenCalled();
      // Critical cleanup: the catch branch must roll back the local UI
      // state so the second hook instance does NOT get stuck in a
      // `pending` / `isLinking=true` shape. The first call's eventual
      // success/error toast will replace the pending spinner toast.
      expect(result.current.status).toBe('idle');
      expect(result.current.isLinking).toBe(false);
      expect(result.current.error).toBeNull();
      // Must emit a FAILED event to balance the STARTED already emitted,
      // otherwise MetaMetrics is left with an orphan started event.
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.CARD_MONEY_ACCOUNT_LINKING_FAILED,
      );
      expect(mockAddProperties).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: CardLinkingFailureReason.CONTROLLER_FAILED,
          error_name: 'CardLinkageInProgressError',
        }),
      );
    });
  });
});
