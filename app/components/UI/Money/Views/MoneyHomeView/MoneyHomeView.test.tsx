import React from 'react';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import {
  Linking,
  Text as MockText,
  TouchableOpacity as MockTouchableOpacity,
} from 'react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import BigNumber from 'bignumber.js';
import type { MoneyAccount } from '@metamask/money-account-controller';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { FLOATING_HEADER_FADE_TEST_ID } from '../../../../../component-library/components-temp/HeaderGlass';
import { TabSelectionContext } from '../../../../../contexts/TabSelectionContext';
import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import MoneyHomeView from './MoneyHomeView';
import { MoneyHomeViewTestIds } from './MoneyHomeView.testIds';
import { MoneyHeaderTestIds } from '../../components/MoneyHeader/MoneyHeader.testIds';
import { MoneyBalanceSummaryTestIds } from '../../components/MoneyBalanceSummary/MoneyBalanceSummary.testIds';
import { MoneyActionButtonRowTestIds } from '../../components/MoneyActionButtonRow/MoneyActionButtonRow.testIds';
import { MoneyEarningsTestIds } from '../../components/MoneyEarnings/MoneyEarnings.testIds';
import { MoneyOnboardingCardTestIds } from '../../components/MoneyOnboardingCard/MoneyOnboardingCard.testIds';
import { MoneySrpBackupBannerTestIds } from '../../components/MoneySrpBackupBanner/MoneySrpBackupBanner.testIds';
import { MONEY_VBA_HOME_CARD_TEST_IDS } from '../../components/MoneyVbaHomeCard/MoneyVbaHomeCard.testIds';
import { MoneyHowItWorksTestIds } from '../../components/MoneyHowItWorks/MoneyHowItWorks.testIds';
import { MoneyPotentialEarningsTestIds } from '../../components/MoneyPotentialEarnings/MoneyPotentialEarnings.testIds';
import { MoneyMetaMaskCardTestIds } from '../../components/MoneyMetaMaskCard/MoneyMetaMaskCard.testIds';
import { MoneyWhatYouGetTestIds } from '../../components/MoneyWhatYouGet/MoneyWhatYouGet.testIds';
import { MoneyActivityListTestIds } from '../../components/MoneyActivityList/MoneyActivityList.testIds';
import { MoneyActivityLoadingTestIds } from '../../components/MoneyActivityLoading/MoneyActivityLoading.testIds';
import { MoneyCondensedInfoCardsTestIds } from '../../components/MoneyCondensedInfoCards/MoneyCondensedInfoCards.testIds';
import { MoneySectionHeaderTestIds } from '../../components/MoneySectionHeader/MoneySectionHeader.testIds';
import Routes from '../../../../../constants/navigation/Routes';
import { MoneyMfaTestIds } from '../../components/MoneyMfa/MoneyMfa.testIds';
import { useMoneyMfa, type MoneyMfaStatus } from '../../hooks/useMoneyMfa';
import { createMockUseMoneyMfa } from '../../__fixtures__/useMoneyMfa';
import { ConfirmationLaunchSource } from '../../../../Views/confirmations/components/confirm/confirm-component';
import AppConstants from '../../../../../core/AppConstants';
import { useMoneyAccountTransactions } from '../../hooks/useMoneyAccountTransactions';
import { useMoneyAccountApiActivity } from '../../hooks/useMoneyAccountApiActivity';
import { AUTO_FILL_MAX_PAGES } from '../../hooks/useMoneyActivityItems';
import { strings } from '../../../../../../locales/i18n';
import { TOKEN_BALANCE_LOADING } from '../../../Tokens/constants';
import MONEY_ACTIVITY_TRANSACTIONS from '../../__fixtures__/moneyActivityTransactions';
import type { AccountsApiActivity } from '../../types/moneyActivity';
import useMoneyAccountBalance from '../../hooks/useMoneyAccountBalance';
import useMoneyVaultApy from '../../hooks/useMoneyVaultApy';
import useMoneyVaultState from '../../hooks/useMoneyVaultState';
import useMoneyAccountInterest from '../../hooks/useMoneyAccountInterest';
import useMoneyAccountInfo from '../../hooks/useMoneyAccountInfo';
import useMoneySrpBackupBannerEligibility from '../../hooks/useMoneySrpBackupBannerEligibility';
import { useVbaTransactionRefresh } from '../../hooks/useVbaTransactionRefresh';
import { useMoneyDepositNavigation } from '../../hooks/useMoneyDepositNavigation';
import { useActiveGroupCryptoPresence } from '../../hooks/useActiveGroupCryptoPresence';
import { useVbaDetailsNewDot } from '../../hooks/useVbaDetailsNewDot';
import {
  getMoneyHomeCardDevOverrideById,
  setMoneyHomeCardDevOverride,
} from '../../hooks/moneyHomeCardDevOverride';
import {
  type MoneyHomeSegment,
  useMoneyHomePerformance,
} from '../../hooks/useMoneyHomePerformance';
import { TraceName } from '../../../../../util/trace';
import {
  selectCardHomeDataStatus,
  selectHasMetalCard,
  selectHasCard,
  selectIsCardStateResolved,
  selectIsCardHomeDataResolved,
} from '../../../../../selectors/cardController';
import { useMoneyAccountCardLinkage } from '../../../Card/hooks/useMoneyAccountCardLinkage';
import { MONEY_HOME_CARD_ORIGIN } from '../../../Card/hooks/useCardPostAuthRedirect';
import { moneyFormatUsd } from '../../utils/moneyFormatFiat';
import {
  BOTTOM_SHEET_NAMES,
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  MONEY_TOOLTIP_NAMES,
  MONEY_TOOLTIP_TYPES,
  MONEY_URLS,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import {
  CardActions,
  CardEntryPoint,
  CardScreens,
} from '../../../Card/util/metrics';
import {
  FundingStatus,
  type CardFundingToken,
  type CardFundingTokenWithBalance,
} from '../../../Card/types';
import {
  selectIsMoneyEarningsHistoryEnabledFlag,
  selectMoneyEarningSectionEnabledFlag,
  selectMoneyEnableHistoricalVaultShareValuationsFlag,
} from '../../selectors/featureFlags';
import { selectIsMoneyAccountVisible } from '../../selectors/visibility';
import { useCardHomeData } from '../../../Card/hooks/useCardHomeData';
import { useCardEnableCard } from '../../../Card/Views/CardHome/hooks/useCardEnableCard';
import {
  useVbaAccountDiscovery,
  useVbaHomeCard,
  useVbaHomeCardRefresh,
} from '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaHomeCard';
import {
  navigateToVbaOnboardingDestination,
  openVbaEntry,
  resolveVbaOnboarding,
} from '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaOnboardingRouting';
import { EMPTY_VBA_ONBOARDING_SNAPSHOT } from '../../../Ramp/Views/VirtualBankAccount/vbaOnboardingSnapshot';
import { startVbaCufJourney } from '../../../Ramp/Views/VirtualBankAccount/vbaCufTrace';
import { VBA_CUF_ENTRY_SURFACE } from '../../../Ramp/Views/VirtualBankAccount/vbaCufTags';
import {
  useVbaEligibility,
  type VbaEligibility,
} from '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaEligibility';
import { useVbaMusdAvailability } from '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaMusdAvailability';
import { GLASS_SURFACE_SHEEN_TEST_ID } from '../../../../../component-library/components-temp/BoxGlass';
let mockIsMoneyGlass = false;
jest.mock('../../../../hooks/useIsGlassSurfaceEnabled', () => ({
  useIsGlassSurfaceEnabled: () => mockIsMoneyGlass,
}));
// Glass surfaces also need the OS to draw glass, which Jest can't.
jest.mock('../../../../../component-library/hooks/useLiquidGlass', () => {
  const actual = jest.requireActual(
    '../../../../../component-library/hooks/useLiquidGlass',
  );
  return {
    ...actual,
    useLiquidGlass: () => ({
      ...actual.useLiquidGlass(),
      isGlassEnabled: mockIsMoneyGlass,
    }),
  };
});

let mockIsMoneyBrandRefresh = false;
jest.mock(
  '../../../../../selectors/featureFlagController/moneyBrandRefresh',
  () => ({
    selectMoneyBrandRefreshEnabled: () => mockIsMoneyBrandRefresh,
  }),
);

let mockIsMoneyNativeHeader = false;
jest.mock('../../components/MoneyHeader/useMoneyNativeHeader', () => ({
  useMoneyNativeHeader: () => mockIsMoneyNativeHeader,
}));

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockNavigateToMoneyDeposit = jest.fn();
const mockRefetchBalance = jest.fn();
const mockRefetchInterest = jest.fn();
const mockTrackEvent = jest.fn();
const mockGetLinkFlowRedirectTarget = jest.fn<
  ReturnType<
    ReturnType<typeof useMoneyAccountCardLinkage>['getLinkFlowRedirectTarget']
  >,
  []
>();
const mockBuild = jest.fn(() => ({ name: 'built-event' }));
const mockAddProperties = jest.fn(() => ({ build: mockBuild }));
const mockCreateEventBuilder = jest.fn((_eventName?: unknown) => ({
  addProperties: mockAddProperties,
  build: mockBuild,
}));
const mockMoneyFormatUsd = moneyFormatUsd as jest.MockedFunction<
  typeof moneyFormatUsd
>;

let mockRouteParams: object | undefined;
const mockBlurListeners = new Set<() => void>();
let mockFocusedTab = 'MoneyScreens';
const mockNavigation = {
  goBack: mockGoBack,
  navigate: mockNavigate,
  setParams: jest.fn(),
  isFocused: () => true,
  getParent: () => ({
    addListener: (_event: 'blur', listener: () => void) => {
      mockBlurListeners.add(listener);
      return () => mockBlurListeners.delete(listener);
    },
    getState: () => ({
      type: 'tab',
      index: 0,
      routes: [{ name: mockFocusedTab }],
    }),
  }),
};

jest.mock('@react-navigation/native', () => ({
  NavigationContext: jest.requireActual('@react-navigation/native')
    .NavigationContext,
  NavigationContainer: (props: { children: unknown }) => props.children,
  useNavigation: () => mockNavigation,
  // Runs like a focus effect on an always-focused screen: on mount and when the callback changes.
  useFocusEffect: (callback: () => void | (() => void)) =>
    jest.requireActual('react').useEffect(callback, [callback]),
  useIsFocused: () => true,
  useRoute: () => ({ params: mockRouteParams }),
}));

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: jest.fn(),
}));

const mockDepositTokens = [
  {
    name: 'USD Coin',
    symbol: 'USDC',
    address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    chainId: '0x1',
    decimals: 6,
    balance: '5000',
    balanceInSelectedCurrency: '$5,000.00',
    fiat: { balance: 5000 },
  },
];

const defaultMoneyDepositTokens = () => ({
  tokens: mockDepositTokens as ReturnType<typeof Array.from>,
  isNoFeeToken: jest.fn(() => false),
});
const mockUseMoneyDepositTokens = jest.fn(defaultMoneyDepositTokens);

jest.mock('../../hooks/useMoneyDepositTokens', () => ({
  useMoneyDepositTokens: () => mockUseMoneyDepositTokens(),
}));

// Animated Rive graphic pulls in device sensors; not exercised by these tests.
jest.mock('../../components/MoneyNextBestActionParallax', () => ({
  __esModule: true,
  default: () => null,
  PARALLAX_ARTBOARD_FUND: 'Parallax Block 1',
}));

// Animated Rive card thumbnail pulls in device sensors; not exercised here.
jest.mock('../../components/MoneyCardTiltAnimation', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      isMetalCard,
      testID,
    }: {
      isMetalCard?: boolean;
      testID?: string;
    }) =>
      ReactActual.createElement(View, {
        testID: `${testID ?? 'money-card-tilt'}-${
          isMetalCard ? 'metal' : 'virtual'
        }`,
      }),
  };
});

const mockCardTransactionIndex = {
  bySettlementHash: new Map(),
  declined: [],
  oldestFetchedTime: Number.NEGATIVE_INFINITY,
  isFetching: false,
  isSettling: false,
  isError: false,
};

jest.mock('../../../Card/hooks/useCardTransactionIndex', () => ({
  useCardTransactionIndex: () => mockCardTransactionIndex,
}));

jest.mock('../../../Card/hooks/useCardCapabilities', () => ({
  useCardCapabilities: () => null,
}));

jest.mock('../../hooks/useMoneyAccountTransactions', () => ({
  useMoneyAccountTransactions: jest.fn(),
}));

const mockEmptyMicrodeposits: never[] = [];
const mockEmptyAutorampActivity: never[] = [];

jest.mock('../../hooks/useMoneyMicrodeposits', () => ({
  useMoneyMicrodeposits: jest.fn(() => ({
    microdeposits: mockEmptyMicrodeposits,
    isLoading: false,
    refetch: jest.fn(),
  })),
}));

jest.mock('../../hooks/useMoneyAccountApiActivity', () => ({
  useMoneyAccountApiActivity: jest.fn(),
}));
jest.mock('../../hooks/useMoneyVbaTransfers', () => ({
  useMoneyVbaTransfers: jest.fn(() => ({
    data: undefined,
    isLoading: false,
    refetch: jest.fn(),
  })),
}));

jest.mock('../../hooks/useNeobankAutorampActivity', () => ({
  useNeobankAutorampActivity: jest.fn(() => ({
    activity: mockEmptyAutorampActivity,
    refetch: jest.fn(),
  })),
}));

jest.mock(
  '../../components/AccountsApiActivityItem/AccountsApiActivityItem',
  () => ({
    __esModule: true,
    default: ({ activity }: { activity: { hash: string } }) => (
      <MockTouchableOpacity testID={`money-activity-api-${activity.hash}`}>
        <MockText>{activity.hash}</MockText>
      </MockTouchableOpacity>
    ),
  }),
);

jest.mock('../../hooks/useMoneyAccountBalance', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../hooks/useMoneyVaultState', () => ({
  __esModule: true,
  default: jest.fn(),
}));
// Child surfaces (onboarding card, how-it-works, etc.) still read the base APY
// hook; Money home itself uses useMoneyVaultState.
jest.mock('../../hooks/useMoneyVaultApy', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../hooks/useMoneyAccountInterest', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../hooks/useRefreshMusdFiatRate', () => ({
  __esModule: true,
  default: jest.fn(() => jest.fn().mockResolvedValue(undefined)),
}));

jest.mock('../../hooks/useMoneyAccountInfo', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../hooks/useMoneyHomePerformance', () => ({
  useMoneyHomePerformance: jest.fn(),
}));

jest.mock('../../../Earn/hooks/useMusdBalance', () => ({
  useMusdBalance: jest.fn(),
}));

jest.mock('../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: mockCreateEventBuilder,
  }),
}));

jest.mock('../../hooks/useMoneyMfa', () => ({
  useMoneyMfa: jest.fn(),
}));

jest.mock('../../hooks/useMoneySrpBackupBannerEligibility');

let mockIsOnboardingRedirectNeeded = false;
jest.mock('../../selectors/entry', () => ({
  ...jest.requireActual('../../selectors/entry'),
  selectIsMoneySplashRedirectNeeded: () => mockIsOnboardingRedirectNeeded,
}));

const mockMfaRetry = jest.fn();
const mockMfaRefreshCredentials = jest.fn();
const mockShowEnabledConfirmation = jest.fn(() => false);
const mockMfaSignIn = jest.fn().mockResolvedValue(undefined);

const mockMfaStatus = (
  status: MoneyMfaStatus,
  { hasUnseenEnabledConfirmation = false } = {},
) =>
  jest.mocked(useMoneyMfa).mockReturnValue(
    createMockUseMoneyMfa({
      status,
      retry: mockMfaRetry,
      signIn: mockMfaSignIn,
      refreshCredentials: mockMfaRefreshCredentials,
      hasUnseenEnabledConfirmation,
      showEnabledConfirmation: mockShowEnabledConfirmation,
    }),
  );

jest.mock('../../../../../core/NavigationService', () => ({
  __esModule: true,
  default: {
    navigation: {
      navigate: jest.fn(),
    },
  },
}));

const mockFetchCardHomeData = jest.fn().mockResolvedValue(undefined);

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      PreferencesController: {
        setPrivacyMode: jest.fn(),
      },
      CardController: {
        fetchCardHomeData: (...args: unknown[]) =>
          mockFetchCardHomeData(...args),
        state: { isAuthenticated: true },
      },
    },
  },
}));

jest.mock('../../utils/moneyFormatFiat', () => ({
  DUST_THRESHOLD: 0.01,
  moneySafeTokenFiatCurrency: jest.fn(
    (token: { fiat?: { currency?: string } } | null | undefined) =>
      token?.fiat?.currency ?? 'usd',
  ),
  moneyFormatFiat: jest.fn(() => '$0.12'),
  moneyFormatUsd: jest.fn(() => '$0.12'),
}));

jest.mock('../../../../../selectors/cardController', () => ({
  ...jest.createMockFromModule<
    typeof import('../../../../../selectors/cardController')
  >('../../../../../selectors/cardController'),
  selectHasCard: jest.fn(),
  selectHasMetalCard: jest.fn(),
  selectCardHomeDataStatus: jest.fn(() => 'idle'),
  selectIsCardStateResolved: jest.fn(() => true),
  selectIsCardHomeDataResolved: jest.fn(() => true),
  selectCardActiveProviderId: jest.fn(() => null),
  selectIsMoneyAccountDelegatedForCard: jest.fn(() => false),
}));

jest.mock('../../selectors/featureFlags', () => ({
  ...jest.createMockFromModule<typeof import('../../selectors/featureFlags')>(
    '../../selectors/featureFlags',
  ),
  selectIsMoneyEarningsHistoryEnabledFlag: jest.fn(() => true),
  selectMoneyEarningSectionEnabledFlag: jest.fn(() => true),
}));

jest.mock('../../selectors/visibility', () => ({
  selectIsMoneyAccountVisible: jest.fn(() => true),
  selectMoneyAccountAccessBlockReason: jest.fn(() => undefined),
}));

const mockUseProSubscriptionEnabled = jest.fn(() => ({
  isProSubscriptionEnabled: false,
}));
jest.mock('../../../../../hooks/useProSubscriptionEnabled', () => ({
  useProSubscriptionEnabled: () => mockUseProSubscriptionEnabled(),
}));

const mockUsePlusAccess = jest.fn(() => ({
  isPlusSubscriber: false,
  isPlusAccessUnknown: false,
}));
jest.mock('../../../../../hooks/usePlusAccess', () => ({
  usePlusAccess: () => mockUsePlusAccess(),
  useIsPlusSubscriber: () => mockUsePlusAccess().isPlusSubscriber,
}));

jest.mock('../../../../../selectors/preferencesController', () => ({
  ...jest.createMockFromModule<
    typeof import('../../../../../selectors/preferencesController')
  >('../../../../../selectors/preferencesController'),
  selectPrivacyMode: jest.fn(() => false),
}));

const mockSelectUsableVbaAutoramp = jest.fn(
  (): { id: string } | undefined => undefined,
);
jest.mock('../../../../../selectors/rampsController', () => ({
  ...jest.createMockFromModule<
    typeof import('../../../../../selectors/rampsController')
  >('../../../../../selectors/rampsController'),
  selectUsableVbaAutoramp: () => mockSelectUsableVbaAutoramp(),
}));

jest.mock('../../../Card/hooks/useMoneyAccountCardLinkage', () => ({
  __esModule: true,
  useMoneyAccountCardLinkage: jest.fn(() => ({
    hasMoneyAccountRequirements: false,
    hasMoneyAccountBaseRequirements: false,
    isCardAuthenticated: false,
    isCardVerified: false,
    isCardLinkedToMoneyAccount: false,
    primaryMoneyAccount: undefined,
    moneyAccountCardToken: null,
    canLink: false,
    isMoneyAccountLinkingSupported: true,
    isMoneyCardSectionAvailable: true,
    status: 'idle' as const,
    isLinking: false,
    error: null,
    getLinkFlowRedirectTarget: mockGetLinkFlowRedirectTarget,
    startLinkFlow: jest.fn(),
    openLinkCardSheet: jest.fn(),
    confirmLinkInBackground: jest.fn().mockResolvedValue(false),
    reset: jest.fn(),
  })),
}));

jest.mock('../../../Card/hooks/useCardHomeData', () => ({
  __esModule: true,
  useCardHomeData: jest.fn(() => ({
    data: null,
    isLoading: false,
    isRefreshing: false,
    isError: false,
    refetch: jest.fn(),
    primaryToken: null,
    availableTokens: [],
    fundingTokens: [],
    balanceMap: new Map(),
  })),
}));

jest.mock('../../../Card/Views/CardHome/hooks/useCardEnableCard', () => ({
  useCardEnableCard: jest.fn(() => ({
    canEnableCard: false,
    enableCard: null,
    provisioningView: 'provisioning',
    setupStep: null,
    isEnableCardPending: false,
    isProvisioningPollActive: false,
    recheck: jest.fn(),
    markCardFlowOpened: jest.fn(),
  })),
}));

const mockTrackButtonClicked = jest.fn();
const mockTrackSurfaceClicked = jest.fn();
const mockTrackTooltipClicked = jest.fn();
const mockTrackTokenButtonClicked = jest.fn();
const mockTrackTokenSurfaceClicked = jest.fn();
const mockTrackScreenViewed = jest.fn();
jest.mock('../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(() => ({
    trackButtonClicked: mockTrackButtonClicked,
    trackTooltipClicked: mockTrackTooltipClicked,
    trackSurfaceClicked: mockTrackSurfaceClicked,
    trackTokenButtonClicked: mockTrackTokenButtonClicked,
    trackTokenSurfaceClicked: mockTrackTokenSurfaceClicked,
    trackActivitySurfaceClicked: jest.fn(),
    trackScreenViewed: mockTrackScreenViewed,
    trackComponentViewed: jest.fn(),
  })),
}));

jest.mock('../../hooks/useMoneyAccount', () => ({
  useMoneyAccountWithdrawal: jest.fn(() => ({
    initiateWithdrawal: jest.fn().mockResolvedValue(undefined),
  })),
}));

jest.mock('../../hooks/useMoneyDepositNavigation', () => ({
  useMoneyDepositNavigation: jest.fn(),
}));

jest.mock('../../hooks/useOnboardingStep', () => ({
  useOnboardingStep: jest.fn(() => ({
    currentStep: 0,
    incrementStep: jest.fn(),
    isVisible: true,
  })),
  STEPPER_IDS: { MONEY: 'money-home-onboarding-stepper' },
}));

jest.mock(
  '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaOnboardingRouting',
  () => ({
    canOpenPersistedVbaDetails: jest.fn(() => false),
    navigateToVbaOnboardingDestination: jest.fn(),
    openVbaAccountSetup: jest.fn(),
    openVbaEntry: jest.fn(),
    resolveVbaOnboarding: jest.fn(),
  }),
);
jest.mock('../../../Ramp/Views/VirtualBankAccount/vbaCufTrace', () => ({
  endVbaCufJourney: jest.fn(),
  startVbaCufJourney: jest.fn(),
}));

const mockOpenVbaEntry = jest.mocked(openVbaEntry);
const mockResolveVbaOnboarding = jest.mocked(resolveVbaOnboarding);
const mockNavigateToVbaOnboardingDestination = jest.mocked(
  navigateToVbaOnboardingDestination,
);
const mockStartVbaCufJourney = jest.mocked(startVbaCufJourney);

const mockUseVbaHomeCard = jest.mocked(useVbaHomeCard);
const mockUseVbaHomeCardRefresh = jest.mocked(useVbaHomeCardRefresh);
const mockUseVbaAccountDiscovery = jest.mocked(useVbaAccountDiscovery);
const mockUseVbaTransactionRefresh = jest.mocked(useVbaTransactionRefresh);
const mockUseMoneyDepositNavigation = jest.mocked(useMoneyDepositNavigation);
const mockUseActiveGroupCryptoPresence = jest.mocked(
  useActiveGroupCryptoPresence,
);
jest.mock(
  '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaHomeCard',
  () => ({
    useVbaAccountDiscovery: jest.fn(),
    useVbaHomeCard: jest.fn(),
    useVbaHomeCardRefresh: jest.fn(),
  }),
);

jest.mock('../../hooks/useVbaTransactionRefresh', () => ({
  useVbaTransactionRefresh: jest.fn(),
}));

jest.mock('../../hooks/useVbaDetailsNewDot', () => ({
  useVbaDetailsNewDot: jest.fn(),
}));

const mockUseVbaDetailsNewDot = jest.mocked(useVbaDetailsNewDot);
const mockMarkVbaDetailsNewDotSeen = jest.fn();

jest.mock('../../hooks/useActiveGroupCryptoPresence', () => ({
  useActiveGroupCryptoPresence: jest.fn(),
}));

jest.mock('../../hooks/useActiveGroupCryptoPresence', () => ({
  useActiveGroupCryptoPresence: jest.fn(),
}));

const mockUseVbaEligibility = jest.mocked(useVbaEligibility);
jest.mock(
  '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaEligibility',
  () => ({
    useVbaEligibility: jest.fn(),
  }),
);

const mockUseVbaMusdAvailability = jest.mocked(useVbaMusdAvailability);
jest.mock(
  '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaMusdAvailability',
  () => ({
    useVbaMusdAvailability: jest.fn(),
  }),
);

const VBA_ELIGIBILITY_NOT_ELIGIBLE: VbaEligibility = {
  isEligible: false,
  isLoading: false,
  isFlagEnabled: false,
  isRegionEligible: false,
  isDevBypassEnabled: false,
  location: undefined,
  market: undefined,
};

const VBA_ELIGIBILITY_ELIGIBLE: VbaEligibility = {
  isEligible: true,
  isLoading: false,
  isFlagEnabled: true,
  isRegionEligible: true,
  isDevBypassEnabled: false,
  location: 'BR',
  market: { currency: 'BRL', regions: ['BR'] },
};

const mockSelectHasCard = jest.mocked(selectHasCard);
const mockSelectHasMetalCard = jest.mocked(selectHasMetalCard);
const mockSelectCardHomeDataStatus = jest.mocked(selectCardHomeDataStatus);
const mockSelectIsCardStateResolved = jest.mocked(selectIsCardStateResolved);
const mockSelectIsCardHomeDataResolved = jest.mocked(
  selectIsCardHomeDataResolved,
);
const mockSelectIsMoneyAccountVisible = jest.mocked(
  selectIsMoneyAccountVisible,
);
const mockSelectMoneyEarningSectionEnabledFlag = jest.mocked(
  selectMoneyEarningSectionEnabledFlag,
);
const mockSelectIsMoneyEarningsHistoryEnabledFlag = jest.mocked(
  selectIsMoneyEarningsHistoryEnabledFlag,
);
const mockSelectHistoricalValuationsEnabled = jest.mocked(
  selectMoneyEnableHistoricalVaultShareValuationsFlag,
);
const mockSelectPrivacyMode = jest.mocked(selectPrivacyMode);
const mockUseMoneyAccountCardLinkage = jest.mocked(useMoneyAccountCardLinkage);
const mockOpenLinkCardSheet = jest.fn();
const mockStartLinkFlow = jest.fn();
const mockConfirmLinkInBackground = jest.fn().mockResolvedValue(false);
const mockResetLinkage = jest.fn();

const MOCK_MONEY_ACCOUNT: MoneyAccount = {
  id: 'money-account-1',
  address: '0x0000000000000000000000000000000000000abc',
  type: 'eip155:eoa',
  scopes: [],
  methods: [],
  options: {
    entropy: {
      type: 'mnemonic',
      id: '01JKAF3DSGM3AB87EM9N0K41AJ',
      derivationPath: "m/44'/60'/0'/0/0",
      groupIndex: 0,
    },
    exportable: false,
  },
};

const MOCK_CARD_FUNDING_TOKEN: CardFundingToken = {
  address: '0x0000000000000000000000000000000000000def',
  symbol: 'mUSD',
  name: 'MetaMask USD',
  decimals: 6,
  caipChainId: 'eip155:143',
  fundingStatus: FundingStatus.NotEnabled,
  spendableBalance: '0',
  stagingTokenAddress: null,
};

const createLinkageMock = (
  overrides: Partial<ReturnType<typeof useMoneyAccountCardLinkage>> = {},
): ReturnType<typeof useMoneyAccountCardLinkage> => ({
  hasMoneyAccountRequirements: false,
  hasMoneyAccountBaseRequirements: false,
  isCardAuthenticated: false,
  isCardVerified: false,
  isCardLinkedToMoneyAccount: false,
  isResidencyBlocked: false,
  primaryMoneyAccount: undefined,
  moneyAccountCardToken: null,
  canLink: false,
  isMoneyAccountLinkingSupported: true,
  isMoneyCardSectionAvailable: true,
  reportsVerificationStatus: true,
  status: 'idle',
  isLinking: false,
  error: null,
  getLinkFlowRedirectTarget: mockGetLinkFlowRedirectTarget,
  startLinkFlow: mockStartLinkFlow,
  openLinkCardSheet: mockOpenLinkCardSheet,
  confirmLinkInBackground: mockConfirmLinkInBackground,
  reset: mockResetLinkage,
  ...overrides,
});

const mockUseMoneyAccountTransactions = jest.mocked(
  useMoneyAccountTransactions,
);
const mockUseMoneyAccountApiActivity = jest.mocked(useMoneyAccountApiActivity);
const mockUseCardHomeData = jest.mocked(useCardHomeData);
const mockUseCardEnableCard = jest.mocked(useCardEnableCard);

const apiActivityResult = (
  overrides: Partial<ReturnType<typeof useMoneyAccountApiActivity>> = {},
): ReturnType<typeof useMoneyAccountApiActivity> => ({
  activity: [],
  watermark: Number.NEGATIVE_INFINITY,
  isComplete: true,
  pageCount: 1,
  hasMore: false,
  loadMore: jest.fn(),
  isLoadingMore: false,
  isLoading: false,
  isValuationSettling: false,
  error: false,
  refetch: jest.fn(),
  ...overrides,
});

const CARD_TX: AccountsApiActivity = {
  kind: 'card',
  hash: '0xcard1',
  time: 1780574031000,
  chainId: '0x8f',
  token: {
    address: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
    symbol: 'mUSD',
    decimals: 6,
  },
  amount: '5381986',
  paidTo: '0x8dFE562Cbb4E93D5029f39DA26BB6B501a8d1D3e',
};

const mockUseMoneyAccountBalance = jest.mocked(useMoneyAccountBalance);
const mockUseMoneyVaultState = jest.mocked(useMoneyVaultState);
const mockUseMoneyVaultApy = jest.mocked(useMoneyVaultApy);
const mockUseMoneyAccountInterest = jest.mocked(useMoneyAccountInterest);
const mockUseMoneyAccountInfo = jest.mocked(useMoneyAccountInfo);
const mockUseMoneyHomePerformance = jest.mocked(useMoneyHomePerformance);

const getLastMoneyHomeSegment = (name: TraceName): MoneyHomeSegment => {
  const calls = mockUseMoneyHomePerformance.mock.calls;
  const segment = calls[calls.length - 1]?.[0].segments.find(
    (candidate) => candidate.name === name,
  );
  expect(segment).toEqual(expect.objectContaining({ name }));
  return segment as MoneyHomeSegment;
};

jest.mock(
  '../../../../UI/Assets/components/AssetLogo/AssetLogo',
  () => 'AssetLogo',
);
jest.mock(
  '../../../../../component-library/components/Badges/BadgeWrapper',
  () => ({
    __esModule: true,
    default: 'BadgeWrapper',
    BadgePosition: { BottomRight: 'BottomRight' },
  }),
);
jest.mock('../../../../../component-library/components/Badges/Badge', () => ({
  __esModule: true,
  default: 'Badge',
  BadgeVariant: { Network: 'Network' },
}));

jest.mock('../../components/MoneyActivityItem/MoneyActivityItem', () => ({
  __esModule: true,
  default: ({ tx, onPress }: { tx: { id: string }; onPress?: () => void }) => (
    <MockTouchableOpacity
      testID={`money-activity-item-${tx.id}`}
      onPress={onPress}
    >
      <MockText>{tx.id}</MockText>
    </MockTouchableOpacity>
  ),
}));
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('@react-native-masked-view/masked-view', () => 'MaskedView');
jest.mock('../../../../UI/AssetOverview/Balance/Balance', () => ({
  NetworkBadgeSource: jest.fn(() => null),
}));
jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));
const mockLoggerError = jest.mocked(Logger.error);

const collectTestIdsInTreeOrder = (
  node: ReactTestInstance,
  testIds: string[] = [],
): string[] => {
  if (typeof node.props?.testID === 'string') {
    testIds.push(node.props.testID);
  }

  node.children.forEach((child) => {
    if (typeof child === 'object' && child !== null && 'props' in child) {
      collectTestIdsInTreeOrder(child, testIds);
    }
  });

  return testIds;
};

const expectTestIdBefore = (
  root: ReactTestInstance,
  earlierTestId: string,
  laterTestId: string,
) => {
  const order = collectTestIdsInTreeOrder(root);
  expect(order.indexOf(earlierTestId)).toBeGreaterThanOrEqual(0);
  expect(order.indexOf(laterTestId)).toBeGreaterThanOrEqual(0);
  expect(order.indexOf(earlierTestId)).toBeLessThan(order.indexOf(laterTestId));
};

describe('MoneyHomeView', () => {
  describe('brand refresh', () => {
    afterEach(() => {
      mockIsMoneyBrandRefresh = false;
      mockIsMoneyGlass = false;
      mockIsMoneyNativeHeader = false;
    });

    it('keeps the JS header and opaque surfaces by default', () => {
      const { getByTestId, queryAllByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(getByTestId(MoneyHeaderTestIds.CONTAINER)).toBeOnTheScreen();
      expect(queryAllByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).toHaveLength(0);
    });

    it('hands the header to the native bar and lets content scroll under it', () => {
      mockIsMoneyNativeHeader = true;

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(queryByTestId(MoneyHeaderTestIds.CONTAINER)).not.toBeOnTheScreen();
      expect(
        getByTestId(MoneyHomeViewTestIds.SCROLL_VIEW).props
          .contentInsetAdjustmentBehavior,
      ).toBe('automatic');
    });

    it('puts the header backdrop under the native bar', () => {
      mockIsMoneyBrandRefresh = true;
      mockIsMoneyNativeHeader = true;

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyHomeViewTestIds.NATIVE_HEADER_BACKDROP),
      ).toBeOnTheScreen();
    });

    it('floats the JS header on its backdrop where the native bar is off', () => {
      mockIsMoneyBrandRefresh = true;

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(getByTestId(MoneyHeaderTestIds.CONTAINER)).toBeOnTheScreen();
      expect(getByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyHomeViewTestIds.NATIVE_HEADER_BACKDROP),
      ).not.toBeOnTheScreen();
    });

    it('keeps the header in place without a backdrop when brand refresh is off', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(queryByTestId(FLOATING_HEADER_FADE_TEST_ID)).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyHomeViewTestIds.NATIVE_HEADER_BACKDROP),
      ).not.toBeOnTheScreen();
    });

    it('draws the action tiles on glass when brand refresh glass is on', () => {
      mockIsMoneyGlass = true;

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        within(
          getByTestId(MoneyActionButtonRowTestIds.CONTAINER),
        ).getAllByTestId(GLASS_SURFACE_SHEEN_TEST_ID),
      ).toHaveLength(3);
    });

    it('draws the SRP backup card on glass and keeps the primary CTA opaque', () => {
      mockIsMoneyGlass = true;
      jest.mocked(useMoneySrpBackupBannerEligibility).mockReturnValue(true);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        within(getByTestId(MoneySrpBackupBannerTestIds.CONTAINER)).getByTestId(
          GLASS_SURFACE_SHEEN_TEST_ID,
        ),
      ).toBeOnTheScreen();
    });
  });

  let defaultMoneyAccountBalance: ReturnType<typeof useMoneyAccountBalance>;
  let defaultMoneyVaultState: ReturnType<typeof useMoneyVaultState>;
  let defaultMoneyVaultApy: ReturnType<typeof useMoneyVaultApy>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMoneyDepositTokens.mockImplementation(defaultMoneyDepositTokens);
    global.alert = jest.fn();
    mockRouteParams = undefined;
    mockMfaStatus('unavailable');
    jest.mocked(useMoneySrpBackupBannerEligibility).mockReturnValue(false);

    // clearAllMocks() resets call history but not a previously-set
    // mockReturnValue, so explicitly restore the default (visible) state.
    mockSelectPrivacyMode.mockReturnValue(false);
    mockUseCardEnableCard.mockReturnValue({
      canEnableCard: false,
      enableCard: null,
      provisioningView: 'provisioning',
      setupStep: null,
      needsKycReverify: false,
      continueVerification: null,
      isEnableCardPending: false,
      isProvisioningPollActive: false,
      recheck: jest.fn(),
      markCardFlowOpened: jest.fn(),
    });
    mockUseCardHomeData.mockReturnValue({
      data: null,
      isLoading: false,
      isRefreshing: false,
      isError: false,
      refetch: jest.fn(),
      primaryToken: null,
      availableTokens: [],
      fundingTokens: [],
      balanceMap: new Map(),
    });
    mockUseProSubscriptionEnabled.mockReturnValue({
      isProSubscriptionEnabled: false,
    });
    mockUsePlusAccess.mockReturnValue({
      isPlusSubscriber: false,
      isPlusAccessUnknown: false,
    });

    mockUseMoneyAccountApiActivity.mockReturnValue(apiActivityResult());

    mockNavigateToMoneyDeposit.mockImplementation(async ({ track }) => {
      track?.({
        redirect_target: SCREEN_NAMES.MONEY_DEPOSIT,
        button_intent: MONEY_BUTTON_INTENTS.ADD_MONEY,
      });
    });
    mockUseMoneyDepositNavigation.mockReturnValue({
      navigateToMoneyDeposit: mockNavigateToMoneyDeposit,
    });
    mockRefetchInterest.mockResolvedValue(undefined);
    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: {
        data: {
          interest_earned_usd: '11.37',
        },
        isLoading: false,
        isError: false,
      },
      sinceInceptionQuery: {
        data: {
          interest_earned_usd: '139.02',
        },
        isLoading: false,
        isError: false,
      },
      refetchInterest: mockRefetchInterest,
    } as unknown as ReturnType<typeof useMoneyAccountInterest>);

    mockSelectHasCard.mockReturnValue(false);
    mockSelectHasMetalCard.mockReturnValue(false);
    mockSelectCardHomeDataStatus.mockReturnValue('idle');
    mockSelectIsCardStateResolved.mockReturnValue(true);
    mockSelectIsCardHomeDataResolved.mockReturnValue(true);
    mockSelectIsMoneyAccountVisible.mockReturnValue(true);
    mockSelectMoneyEarningSectionEnabledFlag.mockReturnValue(true);
    mockSelectIsMoneyEarningsHistoryEnabledFlag.mockReturnValue(true);
    mockSelectHistoricalValuationsEnabled.mockReturnValue(false);

    mockOpenLinkCardSheet.mockReset();
    mockStartLinkFlow.mockReset();
    mockConfirmLinkInBackground.mockReset();
    mockConfirmLinkInBackground.mockResolvedValue(false);
    mockResetLinkage.mockReset();
    mockGetLinkFlowRedirectTarget.mockReset();
    mockGetLinkFlowRedirectTarget.mockReturnValue(undefined);
    mockUseMoneyAccountCardLinkage.mockReturnValue(createLinkageMock());

    // Default to no VBA card so variant tests cannot leak into others.
    setMoneyHomeCardDevOverride(null);
    mockUseVbaHomeCard.mockReturnValue({ type: 'none' });
    mockUseActiveGroupCryptoPresence.mockReturnValue({
      hasCrypto: false,
      isLoading: false,
    });
    mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_NOT_ELIGIBLE);
    mockUseVbaMusdAvailability.mockReturnValue({
      isLoading: false,
      isUnavailable: false,
    });
    mockSelectUsableVbaAutoramp.mockReturnValue(undefined);
    mockOpenVbaEntry.mockClear();
    mockUseVbaDetailsNewDot.mockReturnValue({
      showNewDot: false,
      markSeen: mockMarkVbaDetailsNewDotSeen,
    });

    mockUseMoneyAccountInfo.mockReturnValue({
      hasMoneyAccount: true,
      primaryMoneyAccount: {
        address: '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B',
      },
    } as ReturnType<typeof useMoneyAccountInfo>);

    defaultMoneyAccountBalance = {
      totalFiatFormatted: '$3.00',
      totalFiatRaw: '3',
      tokenTotal: new BigNumber('3'),
      withdrawableMusd: undefined,
      isBalanceLoading: false,
      isBalanceFetchError: false,
      isBalanceUnavailable: false,
      lastKnownTotalFiatFormatted: undefined,
      refetchBalance: mockRefetchBalance,
      moneyBalanceQuery: {
        data: {
          musdBalance: '1000000',
          vmusdValueInMusd: '2000000',
          totalBalance: '3000000',
          source: 'api',
          usedFallback: false,
        },
        isLoading: false,
      },
    } as unknown as ReturnType<typeof useMoneyAccountBalance>;
    defaultMoneyVaultState = {
      status: 'base',
      currentVault: 'base',
      apyDecimal: 0.05,
      apyPercent: 5,
      isLoading: false,
      positionsQuery: {
        data: undefined,
        isLoading: false,
        isError: false,
      },
    } as unknown as ReturnType<typeof useMoneyVaultState>;
    defaultMoneyVaultApy = {
      apyDecimal: 0.05,
      apyPercent: 5,
      apyPercentFormatted: '5%',
      baseApyDecimal: 0.05,
      baseApyPercent: 5,
      vaultApyQuery: {
        data: { apy: 0.05, timestamp: '2026-01-01T00:00:00Z' },
        isLoading: false,
      },
    } as unknown as ReturnType<typeof useMoneyVaultApy>;
    mockUseMoneyAccountBalance.mockReturnValue(defaultMoneyAccountBalance);
    mockUseMoneyVaultState.mockReturnValue(defaultMoneyVaultState);
    mockUseMoneyVaultApy.mockReturnValue(defaultMoneyVaultApy);

    // Activity list renders when there are at least 10 transactions; pad the
    // Six rows keep the Activity section header interactive.
    const paddedTransactions = Array.from({ length: 10 }, (_, index) => ({
      ...MONEY_ACTIVITY_TRANSACTIONS[
        index % MONEY_ACTIVITY_TRANSACTIONS.length
      ],
      id: `padded-${index}`,
    }));
    mockUseMoneyAccountTransactions.mockReturnValue({
      allTransactions: paddedTransactions,
      deposits: [],
      transfers: [],
      submittedTransactions: [],
      moneyAddress: '0x0000000000000000000000000000000000000001',
    });

    mockRefetchBalance.mockReset();
    mockRefetchBalance.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the main container', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(getByTestId(MoneyHomeViewTestIds.CONTAINER)).toBeOnTheScreen();
  });

  it('renders the scroll view', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(getByTestId(MoneyHomeViewTestIds.SCROLL_VIEW)).toBeOnTheScreen();
  });

  it('renders the header section', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(getByTestId(MoneyHeaderTestIds.CONTAINER)).toBeOnTheScreen();
  });

  it('renders the balance summary section', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(getByTestId(MoneyBalanceSummaryTestIds.CONTAINER)).toBeOnTheScreen();
  });

  it('renders the action button row', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(
      getByTestId(MoneyActionButtonRowTestIds.CONTAINER),
    ).toBeOnTheScreen();
  });

  it('renders the onboarding card', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(getByTestId(MoneyOnboardingCardTestIds.CONTAINER)).toBeOnTheScreen();
  });

  it('renders the earnings section when its feature flag is enabled', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(getByTestId(MoneyEarningsTestIds.CONTAINER)).toBeOnTheScreen();
  });

  it('does not render the earnings section when its feature flag is disabled', () => {
    mockSelectMoneyEarningSectionEnabledFlag.mockReturnValue(false);

    const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(queryByTestId(MoneyEarningsTestIds.CONTAINER)).not.toBeOnTheScreen();
  });

  describe('VBA identity-status card', () => {
    const VBA_CARD_CONTAINERS = Object.values(MONEY_VBA_HOME_CARD_TEST_IDS).map(
      (testIds) => testIds.CONTAINER,
    );

    const expectOnlyVbaCard = (
      rendered: ReturnType<typeof renderWithProvider>,
      containerTestId: string,
    ) => {
      expect(rendered.getByTestId(containerTestId)).toBeOnTheScreen();
      VBA_CARD_CONTAINERS.filter(
        (testId) => testId !== containerTestId,
      ).forEach((testId) => {
        expect(rendered.queryByTestId(testId)).not.toBeOnTheScreen();
      });
      expect(
        rendered.queryByTestId(MoneyOnboardingCardTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    };

    it('renders the get_started card', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        ...defaultMoneyAccountBalance,
        totalFiatFormatted: '$0.00',
        totalFiatRaw: '0',
        tokenTotal: new BigNumber(0),
      });
      mockUseVbaHomeCard.mockReturnValue({
        type: 'get_started',
      });
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_ELIGIBLE);

      const rendered = renderWithProvider(<MoneyHomeView />);

      expectOnlyVbaCard(
        rendered,
        MONEY_VBA_HOME_CARD_TEST_IDS.get_started.CONTAINER,
      );
      expect(
        rendered.getByText(
          strings('money.vba_home_card.get_started.description_with_currency', {
            currency: 'BRL',
          }),
        ),
      ).toBeOnTheScreen();
    });

    it('renders the identity_verified card', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        ...defaultMoneyAccountBalance,
        totalFiatFormatted: '$0.00',
        totalFiatRaw: '0',
        tokenTotal: new BigNumber(0),
      });
      mockUseVbaHomeCard.mockReturnValue({
        type: 'identity_verified',
      });

      expectOnlyVbaCard(
        renderWithProvider(<MoneyHomeView />),
        MONEY_VBA_HOME_CARD_TEST_IDS.identity_verified.CONTAINER,
      );
    });

    it('keeps the tapped card on screen while its CTA resolves, even when the picked card changes', async () => {
      let resolveOnboarding!: (
        result: Awaited<ReturnType<typeof resolveVbaOnboarding>>,
      ) => void;
      mockResolveVbaOnboarding.mockReturnValue(
        new Promise((resolve) => {
          resolveOnboarding = resolve;
        }),
      );
      mockUseVbaHomeCard.mockReturnValue({ type: 'finish_verification' });
      const rendered = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(
        rendered.getByTestId(
          MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CTA_BUTTON,
        ),
      );
      // Resolving approves KYC and learns mUSD is not offered, which on its
      // own would hide the card.
      mockUseVbaHomeCard.mockReturnValue({ type: 'identity_verified' });
      mockUseVbaMusdAvailability.mockReturnValue({
        isLoading: false,
        isUnavailable: true,
      });
      rendered.rerender(<MoneyHomeView />);

      expect(
        rendered.getByTestId(
          MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CONTAINER,
        ),
      ).toBeOnTheScreen();

      const snapshot = { ...EMPTY_VBA_ONBOARDING_SNAPSHOT };
      await act(async () => {
        resolveOnboarding({
          status: 'ready',
          destinationId: 'accountCreateUnavailable',
          snapshot,
        });
      });

      expect(mockNavigateToVbaOnboardingDestination).toHaveBeenCalledWith(
        expect.anything(),
        'accountCreateUnavailable',
        snapshot,
      );
      expect(
        rendered.queryByTestId(
          MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CONTAINER,
        ),
      ).not.toBeOnTheScreen();
    });

    it('renders the kyc_pending card', () => {
      mockUseVbaHomeCard.mockReturnValue({
        type: 'kyc_pending',
      });

      expectOnlyVbaCard(
        renderWithProvider(<MoneyHomeView />),
        MONEY_VBA_HOME_CARD_TEST_IDS.kyc_pending.CONTAINER,
      );
    });

    it('renders the finish_verification card', () => {
      mockUseVbaHomeCard.mockReturnValue({
        type: 'finish_verification',
      });

      expectOnlyVbaCard(
        renderWithProvider(<MoneyHomeView />),
        MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CONTAINER,
      );
    });

    it('renders the kyc_decision card', () => {
      mockUseVbaHomeCard.mockReturnValue({
        type: 'kyc_decision',
      });

      expectOnlyVbaCard(
        renderWithProvider(<MoneyHomeView />),
        MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision.CONTAINER,
      );
    });

    it('renders the kyc_retry card', () => {
      mockUseVbaHomeCard.mockReturnValue({
        type: 'kyc_retry',
      });

      expectOnlyVbaCard(
        renderWithProvider(<MoneyHomeView />),
        MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.CONTAINER,
      );
    });

    it('renders the forced VBA card from the developer override', () => {
      const devGlobal = global as unknown as { __DEV__: boolean };
      const originalDev = devGlobal.__DEV__;
      devGlobal.__DEV__ = true;
      setMoneyHomeCardDevOverride(
        getMoneyHomeCardDevOverrideById('get_started'),
      );
      mockUseVbaHomeCard.mockReturnValue({ type: 'none' });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.get_started.CONTAINER),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyOnboardingCardTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
      act(() => {
        setMoneyHomeCardDevOverride(null);
      });
      devGlobal.__DEV__ = originalDev;
    });

    it('renders Add funds when the developer override forces that step on a funded account', () => {
      const devGlobal = global as unknown as { __DEV__: boolean };
      const originalDev = devGlobal.__DEV__;
      devGlobal.__DEV__ = true;
      setMoneyHomeCardDevOverride(getMoneyHomeCardDevOverrideById('add_funds'));

      const { getByTestId, getByText } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyOnboardingCardTestIds.CONTAINER),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('money.onboarding.step_1.cta')),
      ).toBeOnTheScreen();
      act(() => {
        setMoneyHomeCardDevOverride(null);
      });
      devGlobal.__DEV__ = originalDev;
    });

    it('shows the onboarding card instead of Get started when the wallet has crypto', () => {
      mockUseActiveGroupCryptoPresence.mockReturnValue({
        hasCrypto: true,
        isLoading: false,
      });
      mockUseVbaHomeCard.mockReturnValue({
        type: 'get_started',
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        queryByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.get_started.CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        getByTestId(MoneyOnboardingCardTestIds.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('wires the one-shot KYC session refresh on mount', () => {
      mockUseVbaHomeCard.mockReturnValue({
        type: 'none',
      });

      renderWithProvider(<MoneyHomeView />);

      expect(mockUseVbaHomeCardRefresh).toHaveBeenCalled();
    });

    it('wires VBA account discovery on mount', () => {
      mockUseVbaHomeCard.mockReturnValue({
        type: 'none',
      });

      renderWithProvider(<MoneyHomeView />);

      expect(mockUseVbaAccountDiscovery).toHaveBeenCalled();
    });

    it('wires the VBA autoramp transaction refresh on mount', () => {
      mockUseVbaHomeCard.mockReturnValue({
        type: 'none',
      });

      renderWithProvider(<MoneyHomeView />);

      expect(mockUseVbaTransactionRefresh).toHaveBeenCalled();
    });

    it('remounts the card with fresh dismiss state when the variant changes', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        ...defaultMoneyAccountBalance,
        totalFiatFormatted: '$0.00',
        totalFiatRaw: '0',
        tokenTotal: new BigNumber(0),
      });
      mockUseVbaHomeCard.mockReturnValue({
        type: 'kyc_decision',
      });
      const { getByTestId, queryByTestId, rerender } = renderWithProvider(
        <MoneyHomeView />,
      );

      fireEvent.press(
        getByTestId(
          MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision.DISMISS_BUTTON as string,
        ),
      );
      expect(
        queryByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision.CONTAINER),
      ).toBeNull();
      expect(
        getByTestId(MoneyOnboardingCardTestIds.CONTAINER),
      ).toBeOnTheScreen();

      mockUseVbaHomeCard.mockReturnValue({
        type: 'get_started',
      });
      rerender(<MoneyHomeView />);

      expect(
        getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.get_started.CONTAINER),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision.CONTAINER),
      ).toBeNull();
    });

    it('renders no VBA card for the none variant', () => {
      mockUseVbaHomeCard.mockReturnValue({ type: 'none' });

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      VBA_CARD_CONTAINERS.forEach((testId) => {
        expect(queryByTestId(testId)).not.toBeOnTheScreen();
      });
    });
  });

  describe('VBA bank details action button', () => {
    it('renders the Details button for every eligible user, card or not', () => {
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_ELIGIBLE);
      mockUseVbaHomeCard.mockReturnValue({ type: 'none' });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyActionButtonRowTestIds.DETAILS_BUTTON),
      ).toBeOnTheScreen();
    });

    it('shows the discovery dot on the Details button for a first-time user', () => {
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_ELIGIBLE);
      mockUseVbaDetailsNewDot.mockReturnValue({
        showNewDot: true,
        markSeen: mockMarkVbaDetailsNewDotSeen,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyActionButtonRowTestIds.DETAILS_NEW_DOT),
      ).toBeOnTheScreen();
    });

    it('marks the discovery dot seen on the first Details press', () => {
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_ELIGIBLE);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.DETAILS_BUTTON));

      expect(mockMarkVbaDetailsNewDotSeen).toHaveBeenCalledTimes(1);
    });

    it('renders no Details button when the user is not VBA eligible', () => {
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_NOT_ELIGIBLE);
      mockUseVbaHomeCard.mockReturnValue({
        type: 'account_is_ready',
      });

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyActionButtonRowTestIds.DETAILS_BUTTON),
      ).toBeNull();
    });

    it('renders the Details button for a usable autoramp even when not VBA eligible', () => {
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_NOT_ELIGIBLE);
      mockSelectUsableVbaAutoramp.mockReturnValue({ id: 'ar-1' });
      mockUseVbaHomeCard.mockReturnValue({
        type: 'account_is_ready',
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyActionButtonRowTestIds.DETAILS_BUTTON),
      ).toBeOnTheScreen();
    });

    it('tracks and routes straight to the loading screen on press', () => {
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_ELIGIBLE);
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      jest.clearAllMocks();

      fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.DETAILS_BUTTON));

      expect(mockTrackButtonClicked).toHaveBeenCalledTimes(1);
      expect(mockTrackButtonClicked).toHaveBeenCalledWith({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.BANK_DETAILS,
        label_key: 'money.action.details',
        component_name: COMPONENT_NAMES.MONEY_ACTION_BUTTON_ROW,
        redirect_target: SCREEN_NAMES.VBA_ONBOARDING,
        button_position: 4,
        button_row_button_count: 4,
      });
      expect(mockOpenVbaEntry).toHaveBeenCalledWith(
        expect.objectContaining({ goBack: mockGoBack }),
        { source: 'vba-action-row-details' },
      );
      expect(mockStartVbaCufJourney).toHaveBeenCalledWith(
        VBA_CUF_ENTRY_SURFACE.MONEY_ACTION_ROW,
      );
    });

    it('ignores a repeat Details tap while the first is still presenting', () => {
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_ELIGIBLE);
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      jest.clearAllMocks();

      const details = getByTestId(MoneyActionButtonRowTestIds.DETAILS_BUTTON);
      fireEvent.press(details);
      fireEvent.press(details);

      expect(mockOpenVbaEntry).toHaveBeenCalledTimes(1);
      expect(mockTrackButtonClicked).toHaveBeenCalledTimes(1);
    });

    it('does not put the Details button into a busy state', () => {
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_ELIGIBLE);
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const details = getByTestId(MoneyActionButtonRowTestIds.DETAILS_BUTTON);

      fireEvent.press(details);

      expect(details.props.accessibilityState?.busy).toBeFalsy();
      expect(details.props.accessibilityState?.disabled).toBeFalsy();
    });

    it('counts four buttons in the Add tracking payload when Details is shown', () => {
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_ELIGIBLE);
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      jest.clearAllMocks();

      fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.ADD_BUTTON));

      expect(mockTrackButtonClicked).toHaveBeenCalledWith(
        expect.objectContaining({
          button_position: 1,
          button_row_button_count: 4,
        }),
      );
    });
  });

  describe('historical activity fetch cap', () => {
    beforeEach(() => {
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
    });

    it('does not auto-fill page two when historical valuations are enabled', () => {
      const loadMore = jest.fn();
      mockSelectHistoricalValuationsEnabled.mockReturnValue(true);
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({
          activity: [CARD_TX],
          hasMore: true,
          isComplete: false,
          pageCount: 1,
          loadMore,
        }),
      );

      renderWithProvider(<MoneyHomeView />);

      expect(loadMore).not.toHaveBeenCalled();
    });

    it('keeps auto-filling while the preview is empty with historical valuations enabled', () => {
      const loadMore = jest.fn();
      mockSelectHistoricalValuationsEnabled.mockReturnValue(true);
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({
          activity: [],
          hasMore: true,
          isComplete: false,
          pageCount: 1,
          loadMore,
        }),
      );

      renderWithProvider(<MoneyHomeView />);

      expect(loadMore).toHaveBeenCalled();
    });

    it('keeps the existing auto-fill when historical valuations are disabled', () => {
      const loadMore = jest.fn();
      mockSelectHistoricalValuationsEnabled.mockReturnValue(false);
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({
          activity: [],
          hasMore: true,
          isComplete: false,
          pageCount: 1,
          loadMore,
        }),
      );

      renderWithProvider(<MoneyHomeView />);

      expect(loadMore).toHaveBeenCalled();
    });
  });

  describe('time to content telemetry', () => {
    it('marks historical activity ready when the preview has resolved amounts', () => {
      mockSelectHistoricalValuationsEnabled.mockReturnValue(true);
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({
          activity: [
            {
              ...CARD_TX,
              displayAmount: {
                type: 'historical',
                value: '968399999',
                decimals: 6,
              },
            },
          ],
        }),
      );

      renderWithProvider(<MoneyHomeView />);

      expect(
        getLastMoneyHomeSegment(
          TraceName.MoneyHomeHistoricalActivityTimeToContent,
        ),
      ).toEqual(
        expect.objectContaining({
          enabled: true,
          ready: true,
          failed: false,
          contentState: 'filled',
        }),
      );
    });

    it('marks historical activity failed when only approximate values remain', () => {
      mockSelectHistoricalValuationsEnabled.mockReturnValue(true);
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({
          activity: [
            {
              ...CARD_TX,
              displayAmount: {
                type: 'approximate',
                value: '5381986',
                decimals: 6,
              },
            },
          ],
          isValuationSettling: false,
        }),
      );

      renderWithProvider(<MoneyHomeView />);

      expect(
        getLastMoneyHomeSegment(
          TraceName.MoneyHomeHistoricalActivityTimeToContent,
        ),
      ).toEqual(
        expect.objectContaining({
          enabled: true,
          ready: false,
          failed: true,
          contentState: 'empty',
        }),
      );
    });

    it('leaves historical activity telemetry disabled with the flag off', () => {
      mockSelectHistoricalValuationsEnabled.mockReturnValue(false);
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({
          activity: [
            {
              ...CARD_TX,
              displayAmount: {
                type: 'historical',
                value: '968399999',
                decimals: 6,
              },
            },
          ],
        }),
      );

      renderWithProvider(<MoneyHomeView />);

      expect(
        getLastMoneyHomeSegment(
          TraceName.MoneyHomeHistoricalActivityTimeToContent,
        ),
      ).toEqual(expect.objectContaining({ enabled: false }));
    });

    it('marks APY and earnings ready when cached content is visible during refetch', () => {
      mockUseMoneyVaultState.mockReturnValue({
        ...defaultMoneyVaultState,
        isLoading: true,
      });
      mockUseMoneyAccountInterest.mockReturnValue({
        last30DaysQuery: {
          data: { interest_earned_usd: '11.37' },
          isLoading: false,
          isFetching: true,
          isError: false,
        },
        sinceInceptionQuery: {
          data: { interest_earned_usd: '139.02' },
          isLoading: false,
          isFetching: true,
          isError: false,
        },
        refetchInterest: mockRefetchInterest,
      } as unknown as ReturnType<typeof useMoneyAccountInterest>);

      renderWithProvider(<MoneyHomeView />);

      expect(
        getLastMoneyHomeSegment(TraceName.MoneyHomeApyTimeToContent),
      ).toEqual(expect.objectContaining({ enabled: true, ready: true }));
      expect(
        getLastMoneyHomeSegment(TraceName.MoneyHomeEarningsTimeToContent),
      ).toEqual(
        expect.objectContaining({
          enabled: true,
          ready: true,
          contentState: 'filled',
        }),
      );
    });

    it('keeps cold-cache APY pending and earnings inapplicable while balance loads', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        ...defaultMoneyAccountBalance,
        totalFiatFormatted: undefined,
        totalFiatRaw: undefined,
        isBalanceLoading: true,
      });
      mockUseMoneyVaultState.mockReturnValue({
        status: 'base',
        currentVault: 'base',
        apyDecimal: undefined,
        apyPercent: undefined,
        isLoading: true,
        positionsQuery: {
          data: undefined,
          isLoading: true,
          isError: false,
        },
      } as unknown as ReturnType<typeof useMoneyVaultState>);
      mockUseMoneyAccountInterest.mockReturnValue({
        last30DaysQuery: {
          data: undefined,
          isLoading: true,
          isError: false,
        },
        sinceInceptionQuery: {
          data: undefined,
          isLoading: true,
          isError: false,
        },
        refetchInterest: mockRefetchInterest,
      } as unknown as ReturnType<typeof useMoneyAccountInterest>);

      renderWithProvider(<MoneyHomeView />);

      expect(
        getLastMoneyHomeSegment(TraceName.MoneyHomeApyTimeToContent),
      ).toEqual(expect.objectContaining({ enabled: true, ready: false }));
      expect(
        getLastMoneyHomeSegment(TraceName.MoneyHomeEarningsTimeToContent),
      ).toEqual(expect.objectContaining({ enabled: false, ready: false }));
    });

    it('treats displayed APY and earnings fallbacks as successful content', () => {
      mockUseMoneyVaultState.mockReturnValue({
        ...defaultMoneyVaultState,
        isLoading: false,
        positionsQuery: {
          data: undefined,
          isLoading: false,
          isError: true,
        },
      } as unknown as ReturnType<typeof useMoneyVaultState>);
      mockUseMoneyAccountInterest.mockReturnValue({
        last30DaysQuery: {
          data: undefined,
          isLoading: false,
          isError: true,
        },
        sinceInceptionQuery: {
          data: undefined,
          isLoading: false,
          isError: true,
        },
        refetchInterest: mockRefetchInterest,
      } as unknown as ReturnType<typeof useMoneyAccountInterest>);

      renderWithProvider(<MoneyHomeView />);

      expect(
        getLastMoneyHomeSegment(TraceName.MoneyHomeApyTimeToContent),
      ).toEqual(expect.objectContaining({ ready: true, failed: false }));
      expect(
        getLastMoneyHomeSegment(TraceName.MoneyHomeEarningsTimeToContent),
      ).toEqual(expect.objectContaining({ ready: true, failed: false }));
    });

    it('does not enable earnings telemetry when the section flag is disabled', () => {
      mockSelectMoneyEarningSectionEnabledFlag.mockReturnValue(false);

      renderWithProvider(<MoneyHomeView />);

      expect(
        getLastMoneyHomeSegment(TraceName.MoneyHomeEarningsTimeToContent),
      ).toEqual(expect.objectContaining({ enabled: false }));
    });

    it('does not enable earnings telemetry when the section is hidden for an unfunded account', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        ...defaultMoneyAccountBalance,
        totalFiatFormatted: '$0.00',
        totalFiatRaw: '0',
      });
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });

      renderWithProvider(<MoneyHomeView />);

      expect(
        getLastMoneyHomeSegment(TraceName.MoneyHomeEarningsTimeToContent),
      ).toEqual(expect.objectContaining({ enabled: false }));
    });

    it('does not enable APY telemetry without a Money account', () => {
      mockUseMoneyAccountInfo.mockReturnValue({
        hasMoneyAccount: false,
        primaryMoneyAccount: undefined,
      } as ReturnType<typeof useMoneyAccountInfo>);

      renderWithProvider(<MoneyHomeView />);

      expect(
        getLastMoneyHomeSegment(TraceName.MoneyHomeApyTimeToContent),
      ).toEqual(expect.objectContaining({ enabled: false }));
    });
  });

  describe('pull to refresh', () => {
    const triggerNativeRefresh = async (scrollView: ReactTestInstance) => {
      const { refreshControl } = scrollView.props;
      expect(refreshControl && refreshControl.props.enabled !== false).toBe(
        true,
      );
      await act(async () => {
        refreshControl.props.onRefresh();
      });
    };

    it('refreshes balance, interest, and card home data when refresh control onRefresh runs', async () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const scrollView = getByTestId(MoneyHomeViewTestIds.SCROLL_VIEW);

      await triggerNativeRefresh(scrollView);

      expect(mockRefetchBalance).toHaveBeenCalledTimes(1);
      expect(mockRefetchInterest).toHaveBeenCalledTimes(1);
      expect(mockFetchCardHomeData).toHaveBeenCalledWith({ force: true });
    });

    it('allows pull-to-refresh only while the Money tab is selected', async () => {
      const { getByTestId, rerender } = renderWithProvider(
        <TabSelectionContext.Provider value={false}>
          <MoneyHomeView />
        </TabSelectionContext.Provider>,
      );

      expect(
        getByTestId(MoneyHomeViewTestIds.SCROLL_VIEW).props.refreshControl.props
          .enabled,
      ).toBe(false);

      rerender(
        <TabSelectionContext.Provider value>
          <MoneyHomeView />
        </TabSelectionContext.Provider>,
      );
      await triggerNativeRefresh(getByTestId(MoneyHomeViewTestIds.SCROLL_VIEW));

      expect(mockRefetchBalance).toHaveBeenCalledTimes(1);
    });

    it('skips card home data when a logged-out cardholder pulls to refresh', async () => {
      Engine.context.CardController.state.isAuthenticated = false;
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const scrollView = getByTestId(MoneyHomeViewTestIds.SCROLL_VIEW);

      await triggerNativeRefresh(scrollView);

      expect(mockRefetchBalance).toHaveBeenCalledTimes(1);
      expect(mockFetchCardHomeData).not.toHaveBeenCalled();
      Engine.context.CardController.state.isAuthenticated = true;
    });

    it('logs refresh failure when refetchBalance rejects', async () => {
      mockRefetchBalance.mockRejectedValueOnce(new Error('refresh failed'));
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const scrollView = getByTestId(MoneyHomeViewTestIds.SCROLL_VIEW);

      await triggerNativeRefresh(scrollView);

      await waitFor(() =>
        expect(mockLoggerError).toHaveBeenCalledWith(
          expect.any(Error),
          '[MoneyHomeView] Pull-to-refresh failed',
        ),
      );
    });
  });

  describe('balance fetch error state', () => {
    beforeEach(() => {
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: undefined,
        totalFiatRaw: undefined,
        tokenTotal: undefined,
        withdrawableMusd: undefined,
        isBalanceLoading: false,
        isBalanceFetchError: true,
        isBalanceUnavailable: true,
        lastKnownTotalFiatFormatted: undefined,
        refetchBalance: jest.fn(),
        apyDecimal: 0.05,
        apyPercent: 5,
        apyPercentFormatted: '5%',
        vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
        moneyBalanceQuery: { data: undefined, isLoading: false },
      } as unknown as ReturnType<typeof useMoneyAccountBalance>);
    });

    it('hides MoneyEarnings on balance fetch error', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyEarningsTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('still renders the balance summary container', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.CONTAINER),
      ).toBeOnTheScreen();
    });
  });

  describe('privacy mode', () => {
    const mockSetPrivacyMode = Engine.context.PreferencesController
      .setPrivacyMode as jest.MockedFunction<
      typeof Engine.context.PreferencesController.setPrivacyMode
    >;

    beforeEach(() => {
      mockSelectPrivacyMode.mockReturnValue(false);
      mockSetPrivacyMode.mockClear();
    });

    it('calls setPrivacyMode(true) when the balance is pressed and privacy mode was off', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      );

      expect(mockSetPrivacyMode).toHaveBeenCalledWith(true);
    });

    it('calls setPrivacyMode(false) when the balance is pressed and privacy mode was on', () => {
      mockSelectPrivacyMode.mockReturnValue(true);
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      );

      expect(mockSetPrivacyMode).toHaveBeenCalledWith(false);
    });

    it('masks the balance when privacy mode is on', () => {
      mockSelectPrivacyMode.mockReturnValue(true);
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toHaveTextContent(
        '•'.repeat(12),
      );
    });

    it('shows the real balance when privacy mode is off', () => {
      mockSelectPrivacyMode.mockReturnValue(false);
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE),
      ).not.toHaveTextContent('•'.repeat(12));
    });

    it('masks the earnings values when privacy mode is on', () => {
      mockSelectPrivacyMode.mockReturnValue(true);
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyEarningsTestIds.LAST_30_DAYS_VALUE),
      ).toHaveTextContent('•'.repeat(9));
      expect(
        getByTestId(MoneyEarningsTestIds.SINCE_INCEPTION_VALUE),
      ).toHaveTextContent('•'.repeat(9));
    });

    it('shows the real earnings values when privacy mode is off', () => {
      mockSelectPrivacyMode.mockReturnValue(false);
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyEarningsTestIds.LAST_30_DAYS_VALUE),
      ).not.toHaveTextContent('•'.repeat(9));
      expect(
        getByTestId(MoneyEarningsTestIds.SINCE_INCEPTION_VALUE),
      ).not.toHaveTextContent('•'.repeat(9));
    });
  });

  describe('displayState precedence matrix', () => {
    it('noAccount — renders no-account message, hides MoneyEarnings', () => {
      mockUseMoneyAccountInfo.mockReturnValue({
        hasMoneyAccount: false,
        primaryMoneyAccount: undefined,
        isMoneyAccountFeatureEnabled: true,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_NO_ACCOUNT),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('renders the unavailable slot when the balance fetch fails', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: undefined,
        totalFiatRaw: undefined,
        isBalanceLoading: false,
        isBalanceFetchError: true,
        lastKnownTotalFiatFormatted: undefined,
        refetchBalance: jest.fn(),
        apyPercent: 5,
        vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
        moneyBalanceQuery: { data: undefined, isLoading: false },
      } as unknown as ReturnType<typeof useMoneyAccountBalance>);

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.BALANCE),
      ).not.toBeOnTheScreen();
    });

    it('balance — renders balance value and MoneyEarnings', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toBeOnTheScreen();
      expect(getByTestId(MoneyEarningsTestIds.CONTAINER)).toBeOnTheScreen();
    });

    describe('unavailable — totalFiatFormatted is undefined in non-error, non-loading state', () => {
      beforeEach(() => {
        // Balance queries succeeded (no error, not loading) but
        // totalFiatFormatted is undefined — e.g. musdFiatRate missing.
        mockUseMoneyAccountBalance.mockReturnValue({
          totalFiatFormatted: undefined,
          totalFiatRaw: undefined,
          isBalanceLoading: false,
          isBalanceFetchError: false,
          refetchBalance: jest.fn(),
          apyPercent: 5,
          vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
          moneyBalanceQuery: { data: undefined, isLoading: false },
        } as unknown as ReturnType<typeof useMoneyAccountBalance>);
      });

      it('renders the balance-unavailable message', () => {
        const { getByTestId } = renderWithProvider(<MoneyHomeView />);

        expect(
          getByTestId(MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE),
        ).toBeOnTheScreen();
      });

      it('hides MoneyEarnings', () => {
        const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

        expect(
          queryByTestId(MoneyEarningsTestIds.CONTAINER),
        ).not.toBeOnTheScreen();
      });

      it('does not render the balance value', () => {
        const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

        expect(
          queryByTestId(MoneyBalanceSummaryTestIds.BALANCE),
        ).not.toBeOnTheScreen();
      });
    });

    describe('dust threshold gating', () => {
      const dustMock = {
        totalFiatFormatted: '$0.00',
        // 0.0001 < DUST_THRESHOLD (0.01) — displays as $0.00 but is above zero
        totalFiatRaw: '0.0001',
        withdrawableMusd: undefined,
        isBalanceLoading: false,
        isBalanceFetchError: false,
        refetchBalance: jest.fn(),
        apyDecimal: 0.05,
        apyPercent: 5,
        apyPercentFormatted: '5%',
        vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
        moneyBalanceQuery: { data: undefined, isLoading: false },
      } as unknown as ReturnType<typeof useMoneyAccountBalance>;

      beforeEach(() => {
        mockUseMoneyAccountBalance.mockReturnValue(dustMock);
        mockUseMoneyAccountTransactions.mockReturnValue({
          allTransactions: [],
          deposits: [],
          transfers: [],
          submittedTransactions: [],
          moneyAddress: '0x0000000000000000000000000000000000000001',
        });
      });

      it('enables Transfer button for sub-cent (dust) balance', () => {
        const { getByTestId } = renderWithProvider(<MoneyHomeView />);
        const transferButton = getByTestId(
          MoneyActionButtonRowTestIds.TRANSFER_BUTTON,
        );
        expect(transferButton.props.accessibilityState?.disabled).toBeFalsy();
      });

      it('hides MoneyEarnings for dust balance', () => {
        const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
        expect(
          queryByTestId(MoneyEarningsTestIds.CONTAINER),
        ).not.toBeOnTheScreen();
      });

      it('shows unfunded onboarding sections for dust balance', () => {
        const { getByTestId } = renderWithProvider(<MoneyHomeView />);
        expect(getByTestId(MoneyHowItWorksTestIds.CONTAINER)).toBeOnTheScreen();
        expect(getByTestId(MoneyWhatYouGetTestIds.CONTAINER)).toBeOnTheScreen();
      });
    });

    describe('missing-rate (unavailable) state', () => {
      beforeEach(() => {
        mockUseMoneyAccountBalance.mockReturnValue({
          totalFiatFormatted: undefined,
          totalFiatRaw: undefined,
          isBalanceLoading: false,
          isBalanceFetchError: false,
          isBalanceUnavailable: true,
          lastKnownTotalFiatFormatted: undefined,
          refetchBalance: jest.fn(),
          apyPercent: 5,
          vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
          moneyBalanceQuery: { data: undefined, isLoading: false },
        } as unknown as ReturnType<typeof useMoneyAccountBalance>);
        mockUseMoneyAccountTransactions.mockReturnValue({
          allTransactions: [],
          deposits: [],
          transfers: [],
          submittedTransactions: [],
          moneyAddress: '0x0000000000000000000000000000000000000001',
        });
      });

      it('disables Transfer button', () => {
        const { getByTestId } = renderWithProvider(<MoneyHomeView />);
        const transferButton = getByTestId(
          MoneyActionButtonRowTestIds.TRANSFER_BUTTON,
        );
        expect(transferButton.props.accessibilityState?.disabled).toBe(true);
      });

      it('hides MoneyEarnings', () => {
        const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
        expect(
          queryByTestId(MoneyEarningsTestIds.CONTAINER),
        ).not.toBeOnTheScreen();
      });

      it('hides unfunded onboarding sections — does not fake an empty account', () => {
        const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
        expect(
          queryByTestId(MoneyHowItWorksTestIds.CONTAINER),
        ).not.toBeOnTheScreen();
        expect(
          queryByTestId(MoneyWhatYouGetTestIds.CONTAINER),
        ).not.toBeOnTheScreen();
      });
    });

    describe('spendable balance regression guard', () => {
      it('enables Transfer button for a balance above the dust threshold', () => {
        const { getByTestId } = renderWithProvider(<MoneyHomeView />);
        const transferButton = getByTestId(
          MoneyActionButtonRowTestIds.TRANSFER_BUTTON,
        );
        expect(transferButton.props.accessibilityState?.disabled).toBeFalsy();
      });

      it('shows MoneyEarnings for a balance above the dust threshold', () => {
        const { getByTestId } = renderWithProvider(<MoneyHomeView />);
        expect(getByTestId(MoneyEarningsTestIds.CONTAINER)).toBeOnTheScreen();
      });
    });

    it('hides MoneyHowItWorks in noAccount state (displayState is noAccount, not balance)', () => {
      mockUseMoneyAccountInfo.mockReturnValue({
        hasMoneyAccount: false,
        primaryMoneyAccount: undefined,
        isMoneyAccountFeatureEnabled: true,
      });
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: '$0.00',
        totalFiatRaw: '0',
        isBalanceLoading: false,
        isBalanceFetchError: false,
        refetchBalance: mockRefetchBalance,
        apyPercent: 5,
        vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
        moneyBalanceQuery: { data: undefined, isLoading: false },
      } as unknown as ReturnType<typeof useMoneyAccountBalance>);
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      // hasBalanceValue is false in noAccount state, so unfunded sections are hidden.
      expect(
        queryByTestId(MoneyHowItWorksTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });
  });

  describe('balance unavailable banner', () => {
    const unavailableMock = (lastKnownTotalFiatFormatted?: string) =>
      ({
        totalFiatFormatted: undefined,
        totalFiatRaw: undefined,
        isAggregatedBalanceLoading: false,
        isBalanceFetchError: true,
        isBalanceUnavailable: true,
        lastKnownTotalFiatFormatted,
        refetchBalance: jest.fn(),
        apyPercent: 5,
        vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
        musdBalanceQuery: { data: undefined, isLoading: false },
        musdEquivalentBalanceQuery: { data: undefined, isLoading: false },
      }) as unknown as ReturnType<typeof useMoneyAccountBalance>;

    it('shows the banner with a dash when no last known balance exists', () => {
      mockUseMoneyAccountBalance.mockReturnValue(unavailableMock());

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyHomeViewTestIds.BALANCE_UNAVAILABLE_BANNER),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE),
      ).toHaveTextContent(strings('money.balance_unavailable_value'));
    });

    it('shows the banner alongside the last known balance when cached', () => {
      mockUseMoneyAccountBalance.mockReturnValue(unavailableMock('$2,384.34'));

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyHomeViewTestIds.BALANCE_UNAVAILABLE_BANNER),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE),
      ).toHaveTextContent('$2,384.34');
    });

    it('measures the banner as part of the collapsing title section', () => {
      mockRouteParams = { showBackButton: true };
      mockUseMoneyAccountBalance.mockReturnValue(unavailableMock('$2,384.34'));

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      const titleSection = within(
        getByTestId(MoneyHomeViewTestIds.TITLE_SECTION),
      );
      expect(
        titleSection.getByTestId(
          MoneyHomeViewTestIds.BALANCE_UNAVAILABLE_BANNER,
        ),
      ).toBeOnTheScreen();
      expect(
        titleSection.getByTestId(MoneyBalanceSummaryTestIds.TITLE),
      ).toBeOnTheScreen();
    });

    it('hides the banner when the balance loads successfully', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyHomeViewTestIds.BALANCE_UNAVAILABLE_BANNER),
      ).not.toBeOnTheScreen();
    });
  });

  it('hides the how it works section in funded state', () => {
    const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
    expect(
      queryByTestId(MoneyHowItWorksTestIds.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it('renders the potential earnings section when tokens exist', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(
      getByTestId(MoneyPotentialEarningsTestIds.CONTAINER),
    ).toBeOnTheScreen();
  });

  it('renders the MetaMask Card section', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(getByTestId(MoneyMetaMaskCardTestIds.CONTAINER)).toBeOnTheScreen();
  });

  it('renders no section header arrow when potential earnings has no hidden rows', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    const section = getByTestId(MoneyPotentialEarningsTestIds.CONTAINER);

    expect(
      within(section).queryByTestId(MoneySectionHeaderTestIds.CHEVRON),
    ).not.toBeOnTheScreen();
  });

  it('hides the what you get section in funded state', () => {
    const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
    expect(
      queryByTestId(MoneyWhatYouGetTestIds.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it('navigates to Money Earnings when its section header is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyEarningsTestIds.HEADER));

    expect(mockTrackSurfaceClicked).toHaveBeenCalledTimes(1);
    expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
      component_name: COMPONENT_NAMES.MONEY_EARNINGS_SECTION_HEADER,
      redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.EARNINGS, {
      activeTab: 'earnings',
    });
  });

  it('does not navigate to Money Earnings when history is disabled', () => {
    mockSelectIsMoneyEarningsHistoryEnabledFlag.mockReturnValue(false);
    const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

    expect(queryByTestId(MoneyEarningsTestIds.HEADER)).not.toBeOnTheScreen();
    expect(mockTrackSurfaceClicked).not.toHaveBeenCalledWith(
      expect.objectContaining({
        component_name: COMPONENT_NAMES.MONEY_EARNINGS_SECTION_HEADER,
      }),
    );
    expect(mockNavigate).not.toHaveBeenCalledWith(Routes.MONEY.EARNINGS, {
      activeTab: 'earnings',
    });
  });

  it('navigates to Money Activity when its section header is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyActivityListTestIds.HEADER));

    expect(mockTrackSurfaceClicked).toHaveBeenCalledTimes(1);
    expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
      component_name: COMPONENT_NAMES.MONEY_ACTIVITY_SECTION_HEADER,
      redirect_target: SCREEN_NAMES.MONEY_ACTIVITY,
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.ACTIVITY);
  });

  it('opens the Add money sheet from the action row Add button', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.ADD_BUTTON));

    expect(mockTrackButtonClicked).toHaveBeenCalledTimes(1);
    expect(mockTrackButtonClicked).toHaveBeenCalledWith({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.ADD_MONEY,
      label_key: 'money.action.add',
      component_name: COMPONENT_NAMES.MONEY_ACTION_BUTTON_ROW,
      redirect_target: BOTTOM_SHEET_NAMES.MONEY_ADD_MONEY_SHEET,
      button_position: 1,
      button_row_button_count: 3,
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.ADD_MONEY_SHEET,
    });
  });

  it('carries the Rewards launch source into Add money when this home was opened from a Rewards deposit', () => {
    mockRouteParams = {
      showBackButton: true,
      launchedFrom: ConfirmationLaunchSource.Rewards,
    };

    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.ADD_BUTTON));

    // Without this the next confirmation defaults to a HOME_TABS switch and
    // drops the Rewards campaign the user came from.
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.ADD_MONEY_SHEET,
      params: { launchedFrom: ConfirmationLaunchSource.RewardsMoneyHome },
    });
  });

  describe('back button', () => {
    it('is not rendered as the Money tab, which has nothing to go back to', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyHeaderTestIds.BACK_BUTTON),
      ).not.toBeOnTheScreen();
    });

    it('is rendered when the stack was pushed with showBackButton', () => {
      mockRouteParams = { showBackButton: true };

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(getByTestId(MoneyHeaderTestIds.BACK_BUTTON)).toBeOnTheScreen();
    });

    it('pops back to the screen that pushed this stack when pressed', () => {
      mockRouteParams = { showBackButton: true };

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyHeaderTestIds.BACK_BUTTON));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  describe('collapsing title', () => {
    it('moves the title into the content when the stack was pushed', () => {
      mockRouteParams = { showBackButton: true };

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(getByTestId(MoneyBalanceSummaryTestIds.TITLE)).toBeOnTheScreen();
    });

    it('leaves the title to the native bar when it is on', () => {
      mockRouteParams = { showBackButton: true };
      mockIsMoneyNativeHeader = true;

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.TITLE),
      ).not.toBeOnTheScreen();
      mockIsMoneyNativeHeader = false;
    });

    it('keeps the title in the header as the Money tab', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.TITLE),
      ).not.toBeOnTheScreen();
    });

    it('measures the title section only when the stack was pushed', () => {
      mockRouteParams = { showBackButton: true };
      const pushed = renderWithProvider(<MoneyHomeView />);

      expect(
        pushed.getByTestId(MoneyHomeViewTestIds.TITLE_SECTION).props.onLayout,
      ).toEqual(expect.any(Function));

      mockRouteParams = undefined;
      const tab = renderWithProvider(<MoneyHomeView />);

      expect(
        tab.getByTestId(MoneyHomeViewTestIds.TITLE_SECTION).props.onLayout,
      ).toBeUndefined();
    });
  });

  it('opens the More sheet when menu button is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyHeaderTestIds.MENU_BUTTON));

    expect(mockTrackButtonClicked).toHaveBeenCalledTimes(1);
    expect(mockTrackButtonClicked).toHaveBeenCalledWith({
      button_type: MONEY_BUTTON_TYPES.ICON,
      button_intent: MONEY_BUTTON_INTENTS.OPEN_MORE_MENU,
      component_name: COMPONENT_NAMES.MONEY_MORE,
      redirect_target: BOTTOM_SHEET_NAMES.MONEY_MORE_SHEET,
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.MORE_SHEET,
    });
  });

  it('opens the Transfer sheet when Transfer button is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.TRANSFER_BUTTON));

    expect(mockTrackButtonClicked).toHaveBeenCalledTimes(1);
    expect(mockTrackButtonClicked).toHaveBeenCalledWith({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.TRANSFER_MONEY,
      label_key: 'money.action.move',
      redirect_target: BOTTOM_SHEET_NAMES.MONEY_TRANSFER_MONEY_SHEET,
      component_name: COMPONENT_NAMES.MONEY_ACTION_BUTTON_ROW,
      button_position: 2,
      button_row_button_count: 3,
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.TRANSFER_MONEY_SHEET,
    });
  });

  describe('layout while data reloads', () => {
    const settledEmptyBalance = {
      ...defaultMoneyAccountBalance,
      totalFiatFormatted: '$0.00',
      totalFiatRaw: '0',
      tokenTotal: new BigNumber(0),
      isBalanceLoading: false,
    } as ReturnType<typeof useMoneyAccountBalance>;
    const reloadingBalance = {
      ...defaultMoneyAccountBalance,
      totalFiatFormatted: undefined,
      totalFiatRaw: undefined,
      tokenTotal: undefined,
      lastKnownTotalFiatFormatted: undefined,
      isBalanceLoading: true,
      isBalanceFetchError: false,
    } as unknown as ReturnType<typeof useMoneyAccountBalance>;

    beforeEach(() => {
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
    });

    it('keeps the empty-state sections while the balance reloads', () => {
      mockUseMoneyAccountBalance.mockReturnValue(settledEmptyBalance);
      const { getByTestId, queryByTestId, rerender } = renderWithProvider(
        <MoneyHomeView />,
      );
      expect(getByTestId(MoneyHowItWorksTestIds.CONTAINER)).toBeOnTheScreen();

      mockUseMoneyAccountBalance.mockReturnValue(reloadingBalance);
      rerender(<MoneyHomeView />);

      expect(getByTestId(MoneyHowItWorksTestIds.CONTAINER)).toBeOnTheScreen();
      expect(getByTestId(MoneyWhatYouGetTestIds.CONTAINER)).toBeOnTheScreen();
      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_LOADING),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyHomeViewTestIds.BALANCE_UNAVAILABLE_BANNER),
      ).not.toBeOnTheScreen();
    });

    it('shows the live sections on the first load before anything settled', () => {
      mockUseMoneyAccountBalance.mockReturnValue(reloadingBalance);

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyHowItWorksTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('switches to the new sections once the reload finishes', () => {
      mockUseMoneyAccountBalance.mockReturnValue(settledEmptyBalance);
      const { queryByTestId, rerender } = renderWithProvider(<MoneyHomeView />);
      mockUseMoneyAccountBalance.mockReturnValue(reloadingBalance);
      rerender(<MoneyHomeView />);

      mockUseMoneyAccountBalance.mockReturnValue(defaultMoneyAccountBalance);
      rerender(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyHowItWorksTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('keeps the VBA card while VBA eligibility reloads', () => {
      mockUseMoneyAccountBalance.mockReturnValue(settledEmptyBalance);
      mockUseVbaEligibility.mockReturnValue(VBA_ELIGIBILITY_ELIGIBLE);
      mockUseVbaHomeCard.mockReturnValue({
        type: 'get_started',
      });
      const { getByTestId, rerender } = renderWithProvider(<MoneyHomeView />);
      expect(
        getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.get_started.CONTAINER),
      ).toBeOnTheScreen();

      mockUseVbaEligibility.mockReturnValue({
        ...VBA_ELIGIBILITY_ELIGIBLE,
        isLoading: true,
      });
      rerender(<MoneyHomeView />);

      expect(
        getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.get_started.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('keeps the MetaMask Card section while the card state reloads', () => {
      const { getByTestId, rerender } = renderWithProvider(<MoneyHomeView />);
      expect(getByTestId(MoneyMetaMaskCardTestIds.CONTAINER)).toBeOnTheScreen();

      mockSelectIsCardStateResolved.mockReturnValue(false);
      rerender(<MoneyHomeView />);

      expect(getByTestId(MoneyMetaMaskCardTestIds.CONTAINER)).toBeOnTheScreen();
    });

    it('keeps the activity list instead of the loading rows while activity settles', () => {
      const { queryByTestId, rerender } = renderWithProvider(<MoneyHomeView />);
      const hadActivityLoading = queryByTestId(
        MoneyActivityLoadingTestIds.CONTAINER,
      );

      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({ isLoading: true, isComplete: false }),
      );
      rerender(<MoneyHomeView />);

      expect(hadActivityLoading).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyActivityLoadingTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });
  });

  // Screen flows are in the view test; this keeps analytics and the failed and off states.
  describe('2-step verification', () => {
    it('refreshes the enrolled credentials on focus', () => {
      renderWithProvider(<MoneyHomeView />);

      expect(mockMfaRefreshCredentials).toHaveBeenCalled();
    });

    it.each<MoneyMfaStatus>([
      'unavailable',
      'setting_up',
      'failed',
      'enabled',
      'off',
      'sign_in_required',
      'signing_in',
      'sign_in_failed',
    ])('omits the setup card when the status is %s', (status) => {
      mockMfaStatus(status);

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(queryByTestId(MoneyMfaTestIds.SETUP_CARD)).not.toBeOnTheScreen();
    });

    it('renders the setup card above the VBA card', () => {
      mockMfaStatus('not_set_up');
      mockUseMoneyAccountBalance.mockReturnValue({
        ...defaultMoneyAccountBalance,
        totalFiatFormatted: '$0.00',
        totalFiatRaw: '0',
        tokenTotal: new BigNumber(0),
      });
      mockUseVbaHomeCard.mockReturnValue({
        type: 'get_started',
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expectTestIdBefore(
        getByTestId(MoneyHomeViewTestIds.SCROLL_VIEW),
        MoneyMfaTestIds.SETUP_CARD,
        MONEY_VBA_HOME_CARD_TEST_IDS.get_started.CONTAINER,
      );
    });

    it('shows no confirmation without a new setup', () => {
      mockMfaStatus('enabled');

      renderWithProvider(<MoneyHomeView />);

      expect(mockShowEnabledConfirmation).not.toHaveBeenCalled();
    });

    it('tracks the setup card press', () => {
      mockMfaStatus('not_set_up');
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMfaTestIds.SETUP_CARD_BUTTON));

      expect(mockTrackButtonClicked).toHaveBeenCalledWith({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.ENABLE_MFA,
        label_key: 'money.mfa.card_cta',
        component_name: COMPONENT_NAMES.MONEY_MFA_SETUP_CARD,
      });
    });

    it('retries the setup from the failed banner', () => {
      mockMfaStatus('failed');
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMfaTestIds.FAILED_BANNER_RETRY));

      expect(mockMfaRetry).toHaveBeenCalledTimes(1);
      expect(mockTrackButtonClicked).toHaveBeenCalledWith({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.RETRY_MFA_SETUP,
        label_key: 'money.mfa.failed_retry',
        component_name: COMPONENT_NAMES.MONEY_MFA_STATUS_BANNER,
      });
    });

    it('tracks Transfer as redirecting to the setting up sheet while the Money account is set up', () => {
      mockMfaStatus('setting_up');
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.TRANSFER_BUTTON));

      expect(mockTrackButtonClicked).toHaveBeenCalledWith(
        expect.objectContaining({
          button_intent: MONEY_BUTTON_INTENTS.TRANSFER_MONEY,
          redirect_target: BOTTOM_SHEET_NAMES.MONEY_MFA_SETTING_UP_SHEET,
        }),
      );
    });

    it('opens the setting up sheet instead of Transfer while the Money account is restored', () => {
      mockMfaStatus('signing_in');
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.TRANSFER_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.MFA_SETTING_UP_SHEET,
      });
    });

    it.each<[string, string, MoneyMfaStatus]>([
      ['Add', MoneyActionButtonRowTestIds.ADD_BUTTON, 'setting_up'],
      ['Add', MoneyActionButtonRowTestIds.ADD_BUTTON, 'signing_in'],
      ['Card', MoneyActionButtonRowTestIds.CARD_BUTTON, 'setting_up'],
      ['Card', MoneyActionButtonRowTestIds.CARD_BUTTON, 'signing_in'],
    ])(
      'opens the setting up sheet instead of %s when the status is %s',
      (_label, testId, status) => {
        mockMfaStatus(status);
        const { getByTestId } = renderWithProvider(<MoneyHomeView />);

        fireEvent.press(getByTestId(testId));

        expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
          screen: Routes.MONEY.MODALS.MFA_SETTING_UP_SHEET,
        });
        expect(mockNavigate).not.toHaveBeenCalledWith(
          Routes.MONEY.MODALS.ROOT,
          expect.objectContaining({
            screen: Routes.MONEY.MODALS.ADD_MONEY_SHEET,
          }),
        );
        expect(mockTrackButtonClicked).toHaveBeenCalledWith(
          expect.objectContaining({
            redirect_target: BOTTOM_SHEET_NAMES.MONEY_MFA_SETTING_UP_SHEET,
          }),
        );
      },
    );

    it.each<MoneyMfaStatus>(['sign_in_required', 'sign_in_failed'])(
      'starts sign-in instead of Transfer when the status is %s',
      (status) => {
        mockMfaStatus(status);
        const { getByTestId } = renderWithProvider(<MoneyHomeView />);
        mockMfaSignIn.mockClear();

        fireEvent.press(
          getByTestId(MoneyActionButtonRowTestIds.TRANSFER_BUTTON),
        );

        expect(mockMfaSignIn).toHaveBeenCalledTimes(1);
        expect(mockNavigate).not.toHaveBeenCalledWith(
          Routes.MONEY.MODALS.ROOT,
          {
            screen: Routes.MONEY.MODALS.TRANSFER_MONEY_SHEET,
          },
        );
      },
    );

    it('starts sign-in from the sign-in failed banner', () => {
      mockMfaStatus('sign_in_failed');
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMfaTestIds.SIGN_IN_FAILED_BANNER_RETRY));

      expect(mockMfaSignIn).toHaveBeenCalledTimes(1);
    });

    it.each<MoneyMfaStatus>(['sign_in_required', 'sign_in_failed'])(
      'starts sign-in instead of Card when the status is %s',
      (status) => {
        mockMfaStatus(status);
        const { getByTestId } = renderWithProvider(<MoneyHomeView />);
        mockMfaSignIn.mockClear();
        mockTrackEvent.mockClear();

        fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.CARD_BUTTON));

        expect(mockMfaSignIn).toHaveBeenCalledTimes(1);
        expect(mockTrackEvent).not.toHaveBeenCalled();
      },
    );

    it('shows no sign-in card when sign-in is required', () => {
      mockMfaStatus('sign_in_required');

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(queryByTestId(MoneyMfaTestIds.SETUP_CARD)).toBeNull();
    });

    describe('sign-in prompt', () => {
      const ONBOARDING_CLOSE_FADE_MS = 800;
      const expectSignInStarted = (opened: boolean) =>
        opened
          ? expect(mockMfaSignIn).toHaveBeenCalled()
          : expect(mockMfaSignIn).not.toHaveBeenCalled();

      beforeEach(() => {
        mockMfaSignIn.mockClear();
        jest.useFakeTimers();
        mockIsOnboardingRedirectNeeded = false;
      });

      afterEach(() => {
        jest.useRealTimers();
        mockIsOnboardingRedirectNeeded = false;
      });

      it('starts sign-in right away when the carousel is not needed', () => {
        mockMfaStatus('sign_in_required');

        renderWithProvider(<MoneyHomeView />);
        act(() => {
          jest.advanceTimersByTime(0);
        });

        expectSignInStarted(true);
      });

      it('starts sign-in after the close fade once the carousel is no longer needed', () => {
        mockMfaStatus('sign_in_required');
        mockIsOnboardingRedirectNeeded = true;
        const { store } = renderWithProvider(<MoneyHomeView />);
        act(() => {
          jest.advanceTimersByTime(ONBOARDING_CLOSE_FADE_MS);
        });
        expectSignInStarted(false);

        mockIsOnboardingRedirectNeeded = false;
        act(() => {
          store.dispatch({ type: 'SET_SHOW_HEX_DATA', showHexData: true });
        });
        act(() => {
          jest.advanceTimersByTime(ONBOARDING_CLOSE_FADE_MS - 1);
        });
        expectSignInStarted(false);
        act(() => {
          jest.advanceTimersByTime(1);
        });

        expectSignInStarted(true);
      });

      it('does not start sign-in when sign-in is not required', () => {
        mockMfaStatus('enabled');

        renderWithProvider(<MoneyHomeView />);
        act(() => {
          jest.advanceTimersByTime(ONBOARDING_CLOSE_FADE_MS);
        });

        expectSignInStarted(false);
      });

      const blurTo = (tab: string) => {
        mockFocusedTab = tab;
        act(() => mockBlurListeners.forEach((listener) => listener()));
        mockFocusedTab = 'MoneyScreens';
      };

      const refocus = (store: { dispatch: (action: object) => void }) => {
        mockIsOnboardingRedirectNeeded = true;
        act(() => {
          store.dispatch({ type: 'SET_SHOW_HEX_DATA', showHexData: true });
        });
        mockIsOnboardingRedirectNeeded = false;
        act(() => {
          store.dispatch({ type: 'SET_SHOW_HEX_DATA', showHexData: false });
        });
      };

      it('does not start a second sign-in while the prompt is open', async () => {
        mockMfaStatus('sign_in_required');
        mockMfaSignIn.mockReturnValueOnce(new Promise(() => undefined));
        const { store } = renderWithProvider(<MoneyHomeView />);
        act(() => {
          jest.advanceTimersByTime(0);
        });
        mockMfaSignIn.mockClear();

        refocus(store);
        act(() => {
          jest.advanceTimersByTime(ONBOARDING_CLOSE_FADE_MS);
        });

        expectSignInStarted(false);
      });

      it('starts sign-in again when the user comes back from another tab', async () => {
        mockMfaStatus('sign_in_required');
        const { store } = renderWithProvider(<MoneyHomeView />);
        await act(async () => {
          jest.advanceTimersByTime(0);
        });
        mockMfaSignIn.mockClear();

        blurTo('WalletView');
        refocus(store);
        act(() => {
          jest.advanceTimersByTime(ONBOARDING_CLOSE_FADE_MS);
        });

        expectSignInStarted(true);
      });

      it('does not start sign-in again when the 2-step verification methods refresh', async () => {
        mockMfaStatus('sign_in_required');
        const { rerender } = renderWithProvider(<MoneyHomeView />);
        await act(async () => {
          jest.advanceTimersByTime(0);
        });
        mockMfaSignIn.mockClear();
        act(() => {
          jest.advanceTimersByTime(1000);
        });

        const refreshedSignIn = jest.fn().mockResolvedValue(undefined);
        jest.mocked(useMoneyMfa).mockReturnValue(
          createMockUseMoneyMfa({
            status: 'sign_in_required',
            signIn: refreshedSignIn,
          }),
        );
        rerender(<MoneyHomeView />);
        act(() => {
          jest.advanceTimersByTime(ONBOARDING_CLOSE_FADE_MS);
        });

        expect(refreshedSignIn).not.toHaveBeenCalled();
        expectSignInStarted(false);
      });

      it('does not start sign-in again when a Money sheet closes', async () => {
        mockMfaStatus('sign_in_required');
        const { store } = renderWithProvider(<MoneyHomeView />);
        await act(async () => {
          jest.advanceTimersByTime(0);
        });
        mockMfaSignIn.mockClear();

        blurTo('MoneyScreens');
        refocus(store);
        act(() => {
          jest.advanceTimersByTime(ONBOARDING_CLOSE_FADE_MS);
        });

        expectSignInStarted(false);
      });

      it('does not start sign-in on the focus that closing the prompt causes', async () => {
        mockMfaStatus('sign_in_required');
        const { store } = renderWithProvider(<MoneyHomeView />);
        await act(async () => {
          jest.advanceTimersByTime(0);
        });
        mockMfaSignIn.mockClear();

        refocus(store);
        act(() => {
          jest.advanceTimersByTime(ONBOARDING_CLOSE_FADE_MS);
        });

        expectSignInStarted(false);
      });
    });

    it('opens the Transfer sheet when 2-step verification is enabled', () => {
      mockMfaStatus('enabled');
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.TRANSFER_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.TRANSFER_MONEY_SHEET,
      });
    });

    it('tracks the header badge press', () => {
      mockMfaStatus('enabled');
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMfaTestIds.HEADER_BADGE));

      expect(mockTrackButtonClicked).toHaveBeenCalledWith({
        button_type: MONEY_BUTTON_TYPES.ICON,
        button_intent: MONEY_BUTTON_INTENTS.VIEW_MFA_STATUS,
        component_name: COMPONENT_NAMES.MONEY_MFA_HEADER_BADGE,
        redirect_target: BOTTOM_SHEET_NAMES.MONEY_MFA_ENABLED_SHEET,
      });
    });

    it('opens the 2-step verification sheet from the badge on the pushed header', () => {
      mockRouteParams = { showBackButton: true };
      mockMfaStatus('enabled');
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMfaTestIds.HEADER_BADGE));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.MFA_ENABLED_SHEET,
      });
    });

    it('omits the header badge when 2-step verification is off', () => {
      mockMfaStatus('off');

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(queryByTestId(MoneyMfaTestIds.HEADER_BADGE)).not.toBeOnTheScreen();
    });
  });

  describe('transfer button disabled state', () => {
    beforeEach(() => {
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
    });

    it('disables Transfer button when initial balance is loading', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        ...defaultMoneyAccountBalance,
        totalFiatFormatted: undefined,
        totalFiatRaw: undefined,
        tokenTotal: undefined,
        isBalanceLoading: true,
        isBalanceFetchError: false,
        isBalanceUnavailable: false,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const transferButton = getByTestId(
        MoneyActionButtonRowTestIds.TRANSFER_BUTTON,
      );

      expect(transferButton.props.accessibilityState?.disabled).toBe(true);
    });

    it('enables Transfer button when account has zero balance', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        ...defaultMoneyAccountBalance,
        totalFiatFormatted: '$0.00',
        totalFiatRaw: '0',
        isBalanceLoading: false,
        isBalanceFetchError: false,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const transferButton = getByTestId(
        MoneyActionButtonRowTestIds.TRANSFER_BUTTON,
      );

      expect(transferButton.props.accessibilityState?.disabled).toBeFalsy();
    });

    it('navigates to Transfer sheet when Transfer button is pressed with zero balance', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        ...defaultMoneyAccountBalance,
        totalFiatFormatted: '$0.00',
        totalFiatRaw: '0',
        isBalanceLoading: false,
        isBalanceFetchError: false,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.TRANSFER_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.TRANSFER_MONEY_SHEET,
      });
    });
  });

  it('navigates to Card root when Card button is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);
    jest.clearAllMocks();

    fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.CARD_BUTTON));

    expect(mockTrackButtonClicked).toHaveBeenCalledTimes(1);
    expect(mockTrackButtonClicked).toHaveBeenCalledWith({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.CARD_HOME,
      label_key: 'money.action.card',
      component_name: COMPONENT_NAMES.MONEY_ACTION_BUTTON_ROW,
      redirect_target: SCREEN_NAMES.CARD_HOME,
      button_position: 3,
      button_row_button_count: 3,
    });
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.CARD_BUTTON_CLICKED,
    );
    expect(mockCreateEventBuilder).toHaveBeenCalledTimes(1);
    expect(mockAddProperties).toHaveBeenCalledWith({
      provider: null,
      screen: CardScreens.MONEY_HOME,
      entrypoint: CardEntryPoint.MONEY_HOME_ACTION_ROW,
      action: CardActions.MONEY_ACCOUNT_CARD_ACTION_ROW_BUTTON,
    });
    expect(mockAddProperties).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
      screen: Routes.CARD.HOME,
      params: { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
      animation: 'slide_from_bottom',
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('tracks Card Viewed for the Card action row on render', () => {
    renderWithProvider(<MoneyHomeView />);

    expect(mockTrackEvent).toHaveBeenCalledTimes(2);
    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.CARD_VIEWED,
    );
    expect(mockCreateEventBuilder).toHaveBeenCalledTimes(2);
    expect(mockAddProperties).toHaveBeenCalledWith({
      provider: null,
      screen: CardScreens.MONEY_HOME,
      entrypoint: CardEntryPoint.MONEY_HOME_ACTION_ROW,
    });
    expect(mockAddProperties).toHaveBeenCalledTimes(2);
  });

  it('does not track the MetaMask Card impression while the card state is unsettled', () => {
    mockSelectCardHomeDataStatus.mockReturnValue('idle');
    mockSelectIsCardStateResolved.mockReturnValue(false);

    renderWithProvider(<MoneyHomeView />);

    expect(mockAddProperties).not.toHaveBeenCalledWith(
      expect.objectContaining({
        entrypoint: CardEntryPoint.MONEY_HOME_METAMASK_CARD,
      }),
    );
  });

  it('tracks the MetaMask Card impression for a user with no card, whose data is never fetched', () => {
    mockSelectCardHomeDataStatus.mockReturnValue('idle');
    mockSelectIsCardStateResolved.mockReturnValue(true);

    renderWithProvider(<MoneyHomeView />);

    expect(mockAddProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        entrypoint: CardEntryPoint.MONEY_HOME_METAMASK_CARD,
        mode: 'upsell',
        card_state: 'non_cardholder',
      }),
    );
  });

  it('tracks the MetaMask Card impression once the card home data fetch has settled', () => {
    mockSelectCardHomeDataStatus.mockReturnValue('success');

    renderWithProvider(<MoneyHomeView />);

    expect(mockAddProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        screen: CardScreens.MONEY_HOME,
        entrypoint: CardEntryPoint.MONEY_HOME_METAMASK_CARD,
        mode: 'upsell',
        card_state: 'non_cardholder',
      }),
    );
  });

  describe('MetaMask Card header analytics', () => {
    it('tracks Card Home before upsell navigation', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.HEADER));

      expect(mockTrackSurfaceClicked).toHaveBeenCalledTimes(1);
      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        redirect_target: SCREEN_NAMES.CARD_HOME,
        component_name: COMPONENT_NAMES.MONEY_METAMASK_CARD_SECTION_HEADER,
      });
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockTrackSurfaceClicked.mock.invocationCallOrder[0]).toBeLessThan(
        mockNavigate.mock.invocationCallOrder[0],
      );
    });

    it('tracks Card Home before manage navigation', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          isCardAuthenticated: true,
          isCardVerified: true,
          isCardLinkedToMoneyAccount: true,
        }),
      );
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.HEADER));

      expect(mockTrackSurfaceClicked).toHaveBeenCalledTimes(1);
      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        redirect_target: SCREEN_NAMES.CARD_HOME,
        component_name: COMPONENT_NAMES.MONEY_METAMASK_CARD_SECTION_HEADER,
      });
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockTrackSurfaceClicked.mock.invocationCallOrder[0]).toBeLessThan(
        mockNavigate.mock.invocationCallOrder[0],
      );
    });

    it('tracks the link sheet before starting a verified link flow', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockGetLinkFlowRedirectTarget.mockReturnValue(
        BOTTOM_SHEET_NAMES.CARD_LINK_SHEET,
      );
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          isCardAuthenticated: true,
          isCardVerified: true,
          primaryMoneyAccount: MOCK_MONEY_ACCOUNT,
          moneyAccountCardToken: MOCK_CARD_FUNDING_TOKEN,
          canLink: true,
        }),
      );
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.HEADER));

      expect(mockTrackSurfaceClicked).toHaveBeenCalledTimes(1);
      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        redirect_target: BOTTOM_SHEET_NAMES.CARD_LINK_SHEET,
        component_name: COMPONENT_NAMES.MONEY_METAMASK_CARD_SECTION_HEADER,
      });
      expect(mockStartLinkFlow).toHaveBeenCalledTimes(1);
      expect(mockTrackSurfaceClicked.mock.invocationCallOrder[0]).toBeLessThan(
        mockStartLinkFlow.mock.invocationCallOrder[0],
      );
    });

    it('tracks Card Home before opening login for a logged-out cardholder', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockGetLinkFlowRedirectTarget.mockReturnValue(SCREEN_NAMES.CARD_HOME);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          primaryMoneyAccount: MOCK_MONEY_ACCOUNT,
          moneyAccountCardToken: MOCK_CARD_FUNDING_TOKEN,
        }),
      );
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.HEADER));

      expect(mockTrackSurfaceClicked).toHaveBeenCalledTimes(1);
      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        redirect_target: SCREEN_NAMES.CARD_HOME,
        component_name: COMPONENT_NAMES.MONEY_METAMASK_CARD_SECTION_HEADER,
      });
      expect(mockStartLinkFlow).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: {
          screen: Routes.CARD.AUTHENTICATION,
          params: { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
        },
      });
      expect(mockTrackSurfaceClicked.mock.invocationCallOrder[0]).toBeLessThan(
        mockNavigate.mock.invocationCallOrder[0],
      );
    });

    it('omits redirect analytics when the link flow has no destination', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockGetLinkFlowRedirectTarget.mockReturnValue(undefined);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          isCardAuthenticated: true,
          isCardVerified: false,
          primaryMoneyAccount: MOCK_MONEY_ACCOUNT,
          moneyAccountCardToken: MOCK_CARD_FUNDING_TOKEN,
        }),
      );
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.HEADER));

      expect(mockTrackSurfaceClicked).not.toHaveBeenCalledWith(
        expect.objectContaining({
          component_name: COMPONENT_NAMES.MONEY_METAMASK_CARD_SECTION_HEADER,
        }),
      );
      expect(mockTrackSurfaceClicked).toHaveBeenCalledTimes(0);
      expect(mockStartLinkFlow).toHaveBeenCalledTimes(1);
    });
  });

  it('opens the APY info sheet when the APY info button is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE));

    expect(mockTrackTooltipClicked).toHaveBeenCalledTimes(1);
    expect(mockTrackTooltipClicked).toHaveBeenCalledWith({
      tooltip_name: MONEY_TOOLTIP_NAMES.APY,
      tooltip_type: MONEY_TOOLTIP_TYPES.INFO,
      component_name: COMPONENT_NAMES.MONEY_BALANCE_SUMMARY_APY,
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.APY_INFO_SHEET,
      params: { apy: 5, vaultStatus: 'base' },
    });
  });

  describe('vault status on Money home', () => {
    it('shows neither the Member badge nor a pending pill in the base state', () => {
      mockUseMoneyVaultState.mockReturnValue({
        ...defaultMoneyVaultState,
        status: 'base',
      });

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.PREMIUM_TAG),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
      ).not.toBeOnTheScreen();
    });

    it('shows the Member badge when vault status is premium', () => {
      mockUseMoneyVaultState.mockReturnValue({
        ...defaultMoneyVaultState,
        status: 'premium',
        currentVault: 'premium',
        apyDecimal: 0.08,
        apyPercent: 8,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.PREMIUM_TAG),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
      ).not.toBeOnTheScreen();
    });

    it('shows the upgrading pill when vault status is upgrading', () => {
      mockUseMoneyVaultState.mockReturnValue({
        ...defaultMoneyVaultState,
        status: 'upgrading',
        currentVault: 'base',
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
      ).toHaveTextContent('Upgrading to Premium APY');
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.PREMIUM_TAG),
      ).not.toBeOnTheScreen();
    });

    it('shows the upgrading pill when the vault rate has not resolved', () => {
      mockUseMoneyVaultState.mockReturnValue({
        ...defaultMoneyVaultState,
        status: 'upgrading',
        currentVault: 'base',
        apyDecimal: undefined,
        apyPercent: undefined,
        isLoading: true,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
      ).toHaveTextContent('Upgrading to Premium APY');
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.APY),
      ).not.toBeOnTheScreen();
    });

    it('shows the downgrading pill when vault status is downgrading', () => {
      mockUseMoneyVaultState.mockReturnValue({
        ...defaultMoneyVaultState,
        status: 'downgrading',
        currentVault: 'premium',
        apyDecimal: 0.08,
        apyPercent: 8,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
      ).toHaveTextContent('Moving to standard APY');
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.PREMIUM_TAG),
      ).not.toBeOnTheScreen();
    });

    it('passes vaultStatus to the APY info sheet', () => {
      mockUseMoneyVaultState.mockReturnValue({
        ...defaultMoneyVaultState,
        status: 'upgrading',
        currentVault: 'base',
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.APY_INFO_SHEET,
        params: { apy: 5, vaultStatus: 'upgrading' },
      });
    });
  });

  it('opens the monthly earnings info sheet when the monthly label is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyEarningsTestIds.MONTHLY_LABEL));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.EARNINGS_INFO_SHEET,
      params: { variant: 'monthly' },
    });
  });

  it('opens the lifetime earnings info sheet when the lifetime label is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyEarningsTestIds.LIFETIME_LABEL));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.EARNINGS_INFO_SHEET,
      params: { variant: 'lifetime' },
    });
  });

  it('opens the earn-crypto info sheet when projected earnings is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(
      getByTestId(MoneyPotentialEarningsTestIds.PROJECTED_BUTTON),
    );

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.MODALS.ROOT, {
      screen: Routes.MONEY.MODALS.EARN_CRYPTO_INFO_SHEET,
    });
  });

  it('tracks source context when projected earnings is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(
      getByTestId(MoneyPotentialEarningsTestIds.PROJECTED_BUTTON),
    );

    expect(mockTrackTooltipClicked).toHaveBeenCalledWith({
      tooltip_name: MONEY_TOOLTIP_NAMES.EARN_ON_YOUR_CRYPTO,
      tooltip_type: MONEY_TOOLTIP_TYPES.INFO,
      component_name: COMPONENT_NAMES.MONEY_POTENTIAL_EARNINGS_PROJECTED_AMOUNT,
    });
  });

  it('navigates to Card Home when upsell content is pressed', () => {
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.CONTENT));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
      screen: Routes.CARD.HOME,
      params: { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
      animation: 'slide_from_bottom',
    });
  });

  it('navigates to potential earnings when its section header is pressed', () => {
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: Array.from({ length: 6 }, (_, i) => ({
        ...mockDepositTokens[0],
        address:
          `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB${i.toString(16).padStart(2, '0')}` as `0x${string}`,
        fiat: { balance: 5000 },
      })),
      isNoFeeToken: jest.fn(() => false),
    });
    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyPotentialEarningsTestIds.HEADER));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.POTENTIAL_EARNINGS, {
      overrideToUsd: true,
    });
  });

  it('opens the Money landing URL in the in-app browser when learn more is pressed in unfunded state', () => {
    const mockOpenURL = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(undefined);

    mockUseMoneyAccountBalance.mockReturnValue({
      totalFiatFormatted: '$0.00',
      totalFiatRaw: '0',
      tokenTotal: new BigNumber(0),
      isBalanceLoading: false,
      isBalanceFetchError: false,
      refetchBalance: mockRefetchBalance,
      apyPercent: 5,
      vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
      moneyBalanceQuery: { data: undefined, isLoading: false },
    } as unknown as ReturnType<typeof useMoneyAccountBalance>);
    mockUseMoneyAccountTransactions.mockReturnValue({
      allTransactions: [],
      deposits: [],
      transfers: [],
      submittedTransactions: [],
      moneyAddress: '0x0000000000000000000000000000000000000001',
    });

    const { getByTestId } = renderWithProvider(<MoneyHomeView />);

    fireEvent.press(getByTestId(MoneyWhatYouGetTestIds.LEARN_MORE_BUTTON));

    expect(mockOpenURL).not.toHaveBeenCalled();
    expect(mockTrackButtonClicked).toHaveBeenCalledTimes(1);
    expect(mockTrackButtonClicked).toHaveBeenCalledWith({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.LEARN_MORE,
      component_name: COMPONENT_NAMES.MONEY_WHAT_YOU_GET_SECTION,
      label_key: 'money.what_you_get.learn_more',
      redirect_target: MONEY_URLS.MONEY_LANDING,
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.BROWSER.HOME, {
      newTabUrl: AppConstants.URLS.MONEY_LANDING,
      timestamp: expect.any(Number),
      fromMoney: true,
    });
    mockOpenURL.mockRestore();
  });

  describe('API-backed earnings', () => {
    it('passes the formatted last 30 days interest to MoneyEarnings', () => {
      mockMoneyFormatUsd.mockImplementation((value) =>
        String(value) === '11.37' ? '$11.37' : '$0.12',
      );

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyEarningsTestIds.LAST_30_DAYS_VALUE),
      ).toHaveTextContent('+$11.37');
    });

    it('passes the formatted since inception interest to MoneyEarnings', () => {
      mockMoneyFormatUsd.mockImplementation((value) =>
        String(value) === '139.02' ? '$139.02' : '$0.12',
      );

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyEarningsTestIds.SINCE_INCEPTION_VALUE),
      ).toHaveTextContent('+$139.02');
    });

    it('falls back monthly to APY projection and hides lifetime when interest fails', () => {
      mockUseMoneyAccountInterest.mockReturnValue({
        last30DaysQuery: {
          data: undefined,
          isLoading: false,
          isError: true,
        },
        sinceInceptionQuery: {
          data: undefined,
          isLoading: false,
          isError: true,
        },
        refetchInterest: mockRefetchInterest,
      } as unknown as ReturnType<typeof useMoneyAccountInterest>);
      mockMoneyFormatUsd.mockImplementation((value) => {
        if (String(value) === '0') return '$0.00';
        return '$0.01';
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyEarningsTestIds.LAST_30_DAYS_VALUE),
      ).toHaveTextContent('+$0.01');
      expect(
        queryByTestId(MoneyEarningsTestIds.SINCE_INCEPTION),
      ).not.toBeOnTheScreen();
    });

    it('keeps previously fetched lifetime earnings when a refetch fails', () => {
      mockUseMoneyAccountInterest.mockReturnValue({
        last30DaysQuery: {
          data: undefined,
          isLoading: false,
          isError: false,
        },
        sinceInceptionQuery: {
          data: { interest_earned_usd: '139.02' },
          isLoading: false,
          isError: true,
        },
        refetchInterest: mockRefetchInterest,
      } as unknown as ReturnType<typeof useMoneyAccountInterest>);
      mockMoneyFormatUsd.mockImplementation((value) =>
        String(value) === '139.02' ? '$139.02' : '$0.00',
      );

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyEarningsTestIds.SINCE_INCEPTION_VALUE),
      ).toHaveTextContent('+$139.02');
    });

    it('falls back monthly to projection and lifetime to zero for invalid interest values', () => {
      mockUseMoneyAccountInterest.mockReturnValue({
        last30DaysQuery: {
          data: { interest_earned_usd: 'invalid' },
          isLoading: false,
          isError: false,
        },
        sinceInceptionQuery: {
          data: { interest_earned_usd: 'NaN' },
          isLoading: false,
          isError: false,
        },
        refetchInterest: mockRefetchInterest,
      } as unknown as ReturnType<typeof useMoneyAccountInterest>);
      mockMoneyFormatUsd.mockImplementation((value) =>
        String(value) === '0' ? '$0.00' : '$0.01',
      );

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyEarningsTestIds.LAST_30_DAYS_VALUE),
      ).toHaveTextContent('+$0.01');
      expect(
        getByTestId(MoneyEarningsTestIds.SINCE_INCEPTION_VALUE),
      ).toHaveTextContent(/^\$0\.00$/);
    });

    it('shows skeletons while interest is initially loading', () => {
      mockUseMoneyAccountInterest.mockReturnValue({
        last30DaysQuery: {
          data: undefined,
          isLoading: true,
          isError: false,
        },
        sinceInceptionQuery: {
          data: undefined,
          isLoading: true,
          isError: false,
        },
        refetchInterest: mockRefetchInterest,
      } as unknown as ReturnType<typeof useMoneyAccountInterest>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyEarningsTestIds.LAST_30_DAYS_SKELETON),
      ).toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsTestIds.SINCE_INCEPTION_SKELETON),
      ).toBeOnTheScreen();
    });

    it('does not show skeletons while interest is refetching with cached data', () => {
      mockUseMoneyAccountInterest.mockReturnValue({
        last30DaysQuery: {
          data: { interest_earned_usd: '11.37' },
          isLoading: false,
          isFetching: true,
          isError: false,
        },
        sinceInceptionQuery: {
          data: { interest_earned_usd: '139.02' },
          isLoading: false,
          isFetching: true,
          isError: false,
        },
        refetchInterest: mockRefetchInterest,
      } as unknown as ReturnType<typeof useMoneyAccountInterest>);
      mockMoneyFormatUsd.mockImplementation((value) => {
        if (String(value) === '11.37') return '$11.37';
        if (String(value) === '139.02') return '$139.02';
        return '$0.12';
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        queryByTestId(MoneyEarningsTestIds.LAST_30_DAYS_SKELETON),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsTestIds.SINCE_INCEPTION_SKELETON),
      ).not.toBeOnTheScreen();
      expect(
        getByTestId(MoneyEarningsTestIds.LAST_30_DAYS_VALUE),
      ).toHaveTextContent('+$11.37');
      expect(
        getByTestId(MoneyEarningsTestIds.SINCE_INCEPTION_VALUE),
      ).toHaveTextContent('+$139.02');
    });

    it('drops the + prefix when earnings round to formatted zero', () => {
      mockMoneyFormatUsd.mockReturnValue('$0.00');
      // totalFiatRaw must be >= DUST_THRESHOLD so hasSpendableBalance is true
      // and MoneyEarnings renders. moneyFormatUsd is mocked to return '$0.00'
      // for all API and fallback values, exercising the no-plus-prefix path.
      mockUseMoneyAccountBalance.mockReturnValue({
        ...defaultMoneyAccountBalance,
        totalFiatFormatted: '$3.00',
        totalFiatRaw: '3',
        isBalanceLoading: false,
        moneyBalanceQuery: { data: undefined, isLoading: false },
      } as unknown as ReturnType<typeof useMoneyAccountBalance>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyEarningsTestIds.LAST_30_DAYS_VALUE),
      ).toHaveTextContent(/^\$0\.00$/);
      expect(
        getByTestId(MoneyEarningsTestIds.SINCE_INCEPTION_VALUE),
      ).toHaveTextContent(/^\$0\.00$/);
    });

    it('hides MoneyEarnings when totalFiatFormatted is absent in non-error, non-loading state', () => {
      // Prevents inconsistent UI where "Balance unavailable" headline pairs
      // with concrete "$0.00" projected earnings — that mismatch was the bug.
      mockMoneyFormatUsd.mockReturnValue('$0.00');
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: undefined,
        totalFiatRaw: undefined,
        tokenTotal: undefined,
        isBalanceLoading: false,
        isBalanceFetchError: false,
        refetchBalance: jest.fn(),
        apyDecimal: 0.05,
        apyPercent: 5,
        apyPercentFormatted: '5%',
        vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
        moneyBalanceQuery: { data: undefined, isLoading: false },
      } as unknown as ReturnType<typeof useMoneyAccountBalance>);

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyEarningsTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyEarningsTestIds.LAST_30_DAYS_VALUE),
      ).not.toBeOnTheScreen();
    });
  });

  describe('funded state (positive balance)', () => {
    beforeEach(() => {
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: Array.from({ length: 3 }, (_, index) => ({
          ...MONEY_ACTIVITY_TRANSACTIONS[
            index % MONEY_ACTIVITY_TRANSACTIONS.length
          ],
          id: `funded-${index}`,
        })),
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
    });

    it('renders the activity list', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(getByTestId(MoneyActivityListTestIds.CONTAINER)).toBeOnTheScreen();
    });

    it('renders Accounts-API rows in the activity list', () => {
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({ activity: [CARD_TX] }),
      );

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(`money-activity-api-${CARD_TX.hash}`),
      ).toBeOnTheScreen();
    });

    it('renders a static Activity header with five or fewer transactions', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const activityList = getByTestId(MoneyActivityListTestIds.CONTAINER);

      expect(
        within(activityList).queryByTestId(MoneySectionHeaderTestIds.CHEVRON),
      ).not.toBeOnTheScreen();
    });

    it('renders condensed info cards', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        getByTestId(MoneyCondensedInfoCardsTestIds.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('navigates to HowItWorks when the condensed how-it-works card is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(
        getByTestId(MoneyCondensedInfoCardsTestIds.HOW_IT_WORKS_CARD),
      );

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.HOW_IT_WORKS);
    });

    it('opens the mUSD price URL in the in-app browser when the condensed mUSD card is pressed', () => {
      const mockOpenURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyCondensedInfoCardsTestIds.MUSD_CARD));

      expect(mockOpenURL).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockTrackSurfaceClicked).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.BROWSER.HOME, {
        newTabUrl: AppConstants.URLS.MUSD_PRICE,
        timestamp: expect.any(Number),
        fromMoney: true,
      });
      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        component_name: COMPONENT_NAMES.MONEY_CONDENSED_INFO_CARDS_MUSD,
        redirect_target: MONEY_URLS.MUSD_PRICE,
      });
      mockOpenURL.mockRestore();
    });

    it('opens the Money landing URL in the in-app browser when the condensed What you get card is pressed', () => {
      const mockOpenURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(
        getByTestId(MoneyCondensedInfoCardsTestIds.WHAT_YOU_GET_CARD),
      );

      expect(mockOpenURL).not.toHaveBeenCalledWith(
        AppConstants.URLS.MONEY_LANDING,
      );
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockTrackSurfaceClicked).toHaveBeenCalledTimes(1);
      expect(mockTrackSurfaceClicked).toHaveBeenCalledWith({
        component_name: COMPONENT_NAMES.MONEY_CONDENSED_INFO_CARDS_WHAT_YOU_GET,
        redirect_target: MONEY_URLS.MONEY_LANDING,
      });
      expect(mockNavigate).toHaveBeenCalledWith(Routes.BROWSER.HOME, {
        newTabUrl: AppConstants.URLS.MONEY_LANDING,
        timestamp: expect.any(Number),
        fromMoney: true,
      });
      mockOpenURL.mockRestore();
    });

    it('hides expanded HowItWorks section', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        queryByTestId(MoneyHowItWorksTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('hides expanded WhatYouGet section', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        queryByTestId(MoneyWhatYouGetTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('renders the MetaMask Card section', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(getByTestId(MoneyMetaMaskCardTestIds.CONTAINER)).toBeOnTheScreen();
    });
  });

  describe('card-unlinked state (funded + has cardholder)', () => {
    beforeEach(() => {
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: Array.from({ length: 3 }, (_, index) => ({
          ...MONEY_ACTIVITY_TRANSACTIONS[
            index % MONEY_ACTIVITY_TRANSACTIONS.length
          ],
          id: `card-unlinked-${index}`,
        })),
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
      mockSelectHasCard.mockReturnValue(true);
      // Money Account ↔ card requirements met (incl. VEDA allowlisted) so the
      // Link content is offered.
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: false,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'veda' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);
    });

    it('renders MetaMask Card section in sign-in mode', () => {
      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );
      expect(
        getByTestId(MoneyMetaMaskCardTestIds.SIGN_IN_CONTAINER),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.VIRTUAL_CARD_ROW),
      ).not.toBeOnTheScreen();
    });

    it('renders the balance summary section', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        getByTestId(MoneyBalanceSummaryTestIds.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('renders the action button row', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        getByTestId(MoneyActionButtonRowTestIds.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('renders the earnings section', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(getByTestId(MoneyEarningsTestIds.CONTAINER)).toBeOnTheScreen();
    });

    it('renders the activity list', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(getByTestId(MoneyActivityListTestIds.CONTAINER)).toBeOnTheScreen();
    });

    it('renders condensed info cards', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        getByTestId(MoneyCondensedInfoCardsTestIds.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('renders the potential earnings section', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        getByTestId(MoneyPotentialEarningsTestIds.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('hides expanded HowItWorks section', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        queryByTestId(MoneyHowItWorksTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('hides expanded WhatYouGet section', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        queryByTestId(MoneyWhatYouGetTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('opens Card login from MetaMask Card content', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.CONTENT));

      expect(mockStartLinkFlow).not.toHaveBeenCalled();
      expect(mockOpenLinkCardSheet).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: {
          screen: Routes.CARD.AUTHENTICATION,
          params: { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
        },
      });
    });

    describe('fully ready for inline linking (canLink=true)', () => {
      beforeEach(() => {
        mockUseMoneyAccountCardLinkage.mockReturnValue({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          isCardAuthenticated: true,
          isCardVerified: true,
          isCardLinkedToMoneyAccount: false,
          primaryMoneyAccount: { address: '0xabc' },
          moneyAccountCardToken: { symbol: 'USDC' },
          canLink: true,
          status: 'idle',
          isLinking: false,
          error: null,
          startLinkFlow: mockStartLinkFlow,
          openLinkCardSheet: mockOpenLinkCardSheet,
          reset: jest.fn(),
        } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);
      });

      it('starts the shared link flow from card content when inline linking is ready', async () => {
        const { getByTestId } = renderWithProvider(<MoneyHomeView />);

        await act(async () => {
          fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.CONTENT));
        });

        expect(mockStartLinkFlow).toHaveBeenCalledTimes(1);
        expect(mockStartLinkFlow).toHaveBeenCalledWith({
          ...MONEY_HOME_CARD_ORIGIN,
          entrypoint: CardEntryPoint.MONEY_HOME_METAMASK_CARD,
        });
        expect(mockNavigate).not.toHaveBeenCalledWith(Routes.CARD.ROOT, {
          screen: Routes.CARD.HOME,
        });
      });
    });
  });

  describe('unfunded state (zero balance)', () => {
    beforeEach(() => {
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: '$0.00',
        totalFiatRaw: '0',
        tokenTotal: new BigNumber(0),
        withdrawableMusd: undefined,
        isBalanceLoading: false,
        isBalanceFetchError: false,
        refetchBalance: mockRefetchBalance,
        apyDecimal: 0.05,
        apyPercent: 5,
        apyPercentFormatted: '5%',
        vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
        moneyBalanceQuery: { data: undefined, isLoading: false },
      } as unknown as ReturnType<typeof useMoneyAccountBalance>);
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
    });

    it('does not render the activity list', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        queryByTestId(MoneyActivityListTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('does not render condensed info cards', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        queryByTestId(MoneyCondensedInfoCardsTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('renders expanded HowItWorks section', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(getByTestId(MoneyHowItWorksTestIds.CONTAINER)).toBeOnTheScreen();
    });

    it('renders HowItWorks without the mUSD token row', () => {
      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      // Inlined literals: MoneyMusdTokenRow and its testIds module are deleted.
      expect(getByTestId(MoneyHowItWorksTestIds.CONTAINER)).toBeOnTheScreen();
      expect(
        queryByTestId('money-musd-token-row-container'),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId('money-musd-token-row-add-button'),
      ).not.toBeOnTheScreen();
    });

    it('renders expanded WhatYouGet section', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(getByTestId(MoneyWhatYouGetTestIds.CONTAINER)).toBeOnTheScreen();
    });

    it('hides MoneyEarnings for a brand-new account with no activity', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyEarningsTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('navigates to HowItWorks when its section header is pressed', () => {
      const { getByText } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByText(strings('money.how_it_works.title')));

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.HOW_IT_WORKS);
    });

    it('opens the Money landing URL in the in-app browser when Learn more is pressed', () => {
      const mockOpenURL = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyWhatYouGetTestIds.LEARN_MORE_BUTTON));

      expect(mockOpenURL).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.BROWSER.HOME, {
        newTabUrl: AppConstants.URLS.MONEY_LANDING,
        timestamp: expect.any(Number),
        fromMoney: true,
      });
      mockOpenURL.mockRestore();
    });
  });

  describe('activity preview still settling (empty bucket, more pages pending)', () => {
    beforeEach(() => {
      // A funded account whose local tx history is empty and whose first
      // Accounts-API page parsed to zero preview rows, with more pages still
      // to fetch (isComplete: false). This is the window where the section
      // used to vanish entirely — no rows and no spinner.
      mockUseMoneyAccountBalance.mockReturnValue(defaultMoneyAccountBalance);
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({
          activity: [],
          isLoading: false,
          isLoadingMore: true,
          isComplete: false,
          hasMore: true,
          pageCount: 1,
        }),
      );
    });

    it('keeps the activity loading skeleton on screen instead of hiding the section', () => {
      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyActivityLoadingTestIds.CONTAINER),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyActivityListTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('drops the skeleton once the empty list is exhaustive (isComplete)', () => {
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({
          activity: [],
          isLoading: false,
          isLoadingMore: false,
          isComplete: true,
          hasMore: false,
        }),
      );

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyActivityLoadingTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyActivityListTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('drops the skeleton once the auto-fill page budget is exhausted', () => {
      // Still-empty bucket with pages remaining, but the fill budget is
      // spent: the fetch loop has stopped, so the skeleton must settle
      // rather than spin forever.
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({
          activity: [],
          isLoading: false,
          isLoadingMore: false,
          isComplete: false,
          hasMore: true,
          pageCount: AUTO_FILL_MAX_PAGES,
        }),
      );

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyActivityLoadingTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyActivityListTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('drops the skeleton when the fetch fails (error is terminal)', () => {
      mockUseMoneyAccountApiActivity.mockReturnValue(
        apiActivityResult({
          activity: [],
          isLoading: false,
          isLoadingMore: false,
          isComplete: true,
          hasMore: false,
          error: true,
        }),
      );

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyActivityLoadingTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });
  });

  describe('balance not ready (loading state)', () => {
    beforeEach(() => {
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: undefined,
        totalFiatRaw: undefined,
        isBalanceLoading: true,
        isBalanceFetchError: false,
        refetchBalance: mockRefetchBalance,
        apyPercent: 5,
        vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
        moneyBalanceQuery: { data: undefined, isLoading: false },
      } as unknown as ReturnType<typeof useMoneyAccountBalance>);
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
    });

    it('renders neither the funded nor the unfunded blocks', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyCondensedInfoCardsTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyHowItWorksTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyWhatYouGetTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });
    it('renders the muted zero placeholder without the unavailable banner when there is no last known balance', () => {
      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_LOADING),
      ).toHaveTextContent(/\$/);
      expect(
        queryByTestId(MoneyHomeViewTestIds.BALANCE_UNAVAILABLE_BANNER),
      ).not.toBeOnTheScreen();
    });

    it('renders the last known balance without the unavailable banner when one is cached', () => {
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: undefined,
        totalFiatRaw: undefined,
        isBalanceLoading: true,
        isBalanceFetchError: false,
        lastKnownTotalFiatFormatted: '$2,384.34',
        refetchBalance: mockRefetchBalance,
        apyPercent: 5,
        vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
        moneyBalanceQuery: { data: undefined, isLoading: false },
      } as unknown as ReturnType<typeof useMoneyAccountBalance>);

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE),
      ).toHaveTextContent('$2,384.34');
      expect(
        queryByTestId(MoneyHomeViewTestIds.BALANCE_UNAVAILABLE_BANNER),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.BALANCE_LOADING),
      ).not.toBeOnTheScreen();
    });
  });

  describe('spent-to-zero (zero balance with activity)', () => {
    beforeEach(() => {
      mockUseMoneyAccountBalance.mockReturnValue({
        totalFiatFormatted: '$0.00',
        totalFiatRaw: '0',
        tokenTotal: new BigNumber(0),
        withdrawableMusd: undefined,
        isBalanceLoading: false,
        isBalanceFetchError: false,
        refetchBalance: mockRefetchBalance,
        apyDecimal: 0.05,
        apyPercent: 5,
        apyPercentFormatted: '5%',
        vaultApyQuery: { data: { apy: 0.05 }, isLoading: false },
        moneyBalanceQuery: { data: undefined, isLoading: false },
      } as unknown as ReturnType<typeof useMoneyAccountBalance>);
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: Array.from({ length: 3 }, (_, index) => ({
          ...MONEY_ACTIVITY_TRANSACTIONS[
            index % MONEY_ACTIVITY_TRANSACTIONS.length
          ],
          id: `spent-to-zero-${index}`,
        })),
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
    });

    it('renders condensed info cards', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        getByTestId(MoneyCondensedInfoCardsTestIds.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('renders MoneyEarnings when balance is zero but activity exists', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(getByTestId(MoneyEarningsTestIds.CONTAINER)).toBeOnTheScreen();
    });

    it('hides expanded HowItWorks section', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        queryByTestId(MoneyHowItWorksTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('hides expanded WhatYouGet section', () => {
      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);
      expect(
        queryByTestId(MoneyWhatYouGetTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });
  });

  describe('navigation handlers', () => {
    it('navigates to Potential Earnings when its header is pressed', () => {
      mockUseMoneyDepositTokens.mockReturnValue({
        tokens: Array.from({ length: 6 }, (_, i) => ({
          ...mockDepositTokens[0],
          address:
            `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB${i.toString(16).padStart(2, '0')}` as `0x${string}`,
          fiat: { balance: 5000 },
        })),
        isNoFeeToken: jest.fn(() => false),
      });
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyPotentialEarningsTestIds.HEADER));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.POTENTIAL_EARNINGS,
        { overrideToUsd: true },
      );
    });

    it('navigates to deposit when a token Convert button is pressed', async () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      const potentialEarnings = getByTestId(
        MoneyPotentialEarningsTestIds.CONTAINER,
      );
      await act(async () => {
        fireEvent.press(
          within(potentialEarnings).getByText(
            strings('money.potential_earnings.add'),
          ),
        );
      });

      expect(mockNavigateToMoneyDeposit).toHaveBeenCalledWith({
        preferredPaymentToken: {
          address: mockDepositTokens[0].address,
          chainId: mockDepositTokens[0].chainId,
        },
        track: expect.any(Function),
      });
    });

    it('tracks positive balance when a token Convert button is pressed', async () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const potentialEarnings = getByTestId(
        MoneyPotentialEarningsTestIds.CONTAINER,
      );

      await act(async () => {
        fireEvent.press(
          within(potentialEarnings).getByText(
            strings('money.potential_earnings.add'),
          ),
        );
      });

      expect(mockTrackTokenButtonClicked).toHaveBeenCalledWith({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.ADD_MONEY,
        component_name:
          COMPONENT_NAMES.MONEY_POTENTIAL_EARNINGS_SECTION_TOKEN_ROW,
        label_key: 'money.potential_earnings.add',
        redirect_target: SCREEN_NAMES.MONEY_DEPOSIT,
        token_symbol: mockDepositTokens[0].symbol,
        token_position_in_list: 1,
        token_chain_id: mockDepositTokens[0].chainId,
        tokens_in_list: mockDepositTokens.length,
        token_has_balance: true,
      });
    });

    it('tracks positive balance when a token row is pressed', async () => {
      const { getByText } = renderWithProvider(<MoneyHomeView />);

      await act(async () => {
        fireEvent.press(getByText(mockDepositTokens[0].name));
      });

      expect(mockNavigateToMoneyDeposit).toHaveBeenCalledWith({
        preferredPaymentToken: {
          address: mockDepositTokens[0].address,
          chainId: mockDepositTokens[0].chainId,
        },
        track: expect.any(Function),
      });
      expect(mockTrackTokenSurfaceClicked).toHaveBeenCalledWith({
        component_name:
          COMPONENT_NAMES.MONEY_POTENTIAL_EARNINGS_SECTION_TOKEN_ROW,
        redirect_target: SCREEN_NAMES.MONEY_DEPOSIT,
        token_symbol: mockDepositTokens[0].symbol,
        token_position_in_list: 1,
        token_chain_id: mockDepositTokens[0].chainId,
        tokens_in_list: mockDepositTokens.length,
        token_has_balance: true,
      });
    });

    it('logs an error when deposit navigation rejects', async () => {
      mockNavigateToMoneyDeposit.mockRejectedValueOnce(
        new Error('network failure'),
      );
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      const potentialEarnings = getByTestId(
        MoneyPotentialEarningsTestIds.CONTAINER,
      );
      await act(async () => {
        fireEvent.press(
          within(potentialEarnings).getByText(
            strings('money.potential_earnings.add'),
          ),
        );
      });

      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          message: expect.stringContaining('MoneyHomeView'),
        }),
      );
    });
  });

  describe('card upsell content', () => {
    it('navigates to Card Home when upsell content is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.CONTENT));

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
        animation: 'slide_from_bottom',
      });
    });
  });

  describe('MetaMask card mode selection', () => {
    it('selects mode="sign_in" when a logged-out cardholder is linked', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: false,
        hasMoneyAccountBaseRequirements: false,
        isCardAuthenticated: false,
        isCardLinkedToMoneyAccount: true,
        primaryMoneyAccount: undefined,
        moneyAccountCardToken: null,
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.SIGN_IN_CONTAINER),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE),
      ).not.toBeOnTheScreen();
    });

    it('selects mode="sign_in" when cardholder but not linked', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: false,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'veda' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.SIGN_IN_CONTAINER),
      ).toBeOnTheScreen();
    });

    it('opens Card login when Log in is pressed', () => {
      const markCardFlowOpened = jest.fn();
      mockUseCardEnableCard.mockReturnValue({
        canEnableCard: false,
        enableCard: null,
        provisioningView: 'provisioning',
        setupStep: null,
        needsKycReverify: false,
        continueVerification: null,
        isEnableCardPending: false,
        isProvisioningPollActive: false,
        recheck: jest.fn(),
        markCardFlowOpened,
      });
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: false,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'veda' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.SIGN_IN_BUTTON));

      expect(markCardFlowOpened).toHaveBeenCalledTimes(1);
      expect(mockStartLinkFlow).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: {
          screen: Routes.CARD.AUTHENTICATION,
          params: { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
        },
      });
    });

    it('selects mode="sign_in" for an unauthenticated cardholder when VEDA is unavailable', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: false,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: false,
        isCardVerified: false,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: null,
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.SIGN_IN_CONTAINER),
      ).toBeOnTheScreen();
      expect(getByTestId(MoneyMetaMaskCardTestIds.CONTENT)).toBeOnTheScreen();
    });

    it('hides the card section when cardholder but VEDA is not allowlisted (cannot link)', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: false,
        hasMoneyAccountBaseRequirements: false,
        isCardAuthenticated: true,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: null,
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.LINK_CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('hides the card section when residency is blocked', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        isCardAuthenticated: true,
        isCardVerified: true,
        isCardLinkedToMoneyAccount: false,
        isResidencyBlocked: true,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'veda' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.LINK_CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('still shows manage mode when residency is blocked but card is already linked', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        isCardAuthenticated: true,
        isCardVerified: true,
        isCardLinkedToMoneyAccount: true,
        isResidencyBlocked: true,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'veda' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.MANAGE_CONTAINER),
      ).toBeOnTheScreen();
    });

    it('selects mode="sign_in" for a logged-out cardholder even with zero transactions', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: false,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'veda' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.SIGN_IN_CONTAINER),
      ).toBeOnTheScreen();
    });

    it('selects mode="upsell" when not cardholder', () => {
      mockSelectHasCard.mockReturnValue(false);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.VIRTUAL_CARD_ROW),
      ).toBeOnTheScreen();
    });

    it('replaces the card upsell with the unfinished setup card row', () => {
      const enableCard = jest.fn();
      mockSelectHasCard.mockReturnValue(false);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          isCardAuthenticated: true,
          isCardVerified: false,
          reportsVerificationStatus: false,
          isMoneyCardSectionAvailable: true,
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
        }),
      );
      mockUseCardHomeData.mockReturnValue({
        data: {
          alerts: [{ type: 'card_provisioning', dismissable: false }],
        },
        isLoading: false,
        isRefreshing: false,
        isError: false,
        refetch: jest.fn(),
        primaryToken: null,
        availableTokens: [],
        fundingTokens: [],
        balanceMap: new Map(),
      } as unknown as ReturnType<typeof useCardHomeData>);
      mockUseCardEnableCard.mockReturnValue({
        canEnableCard: true,
        enableCard,
        provisioningView: 'hidden',
        setupStep: 'kyc',
        needsKycReverify: false,
        continueVerification: null,
        isEnableCardPending: false,
        isProvisioningPollActive: false,
        recheck: jest.fn(),
        markCardFlowOpened: jest.fn(),
      });

      const { getByTestId, getByText, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.SETUP_CONTAINER),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('money.metamask_card.setup.finish_kyc_title')),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('money.metamask_card.setup.finish_kyc_description')),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.VIRTUAL_CARD_ROW),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        getByTestId(MoneyMetaMaskCardTestIds.SETUP_CONTINUE_BUTTON),
      );

      expect(enableCard).toHaveBeenCalledTimes(1);
      expect(mockUseCardEnableCard).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          navigateFromOutsideCard: true,
          recheckOnFocus: true,
        }),
      );
    });

    it('asks a linked cardholder to verify again instead of showing manage', () => {
      const enableCard = jest.fn();
      const continueVerification = jest.fn();
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          isCardAuthenticated: true,
          isCardLinkedToMoneyAccount: true,
          reportsVerificationStatus: false,
          isMoneyCardSectionAvailable: true,
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
        }),
      );
      mockUseCardHomeData.mockReturnValue({
        data: {
          card: { id: 'card-1' },
          alerts: [{ type: 'kyc_action_required', dismissable: false }],
        },
        isLoading: false,
        isRefreshing: false,
        isError: false,
        refetch: jest.fn(),
        primaryToken: null,
        availableTokens: [],
        fundingTokens: [],
        balanceMap: new Map(),
      } as unknown as ReturnType<typeof useCardHomeData>);
      mockUseCardEnableCard.mockReturnValue({
        canEnableCard: false,
        enableCard,
        provisioningView: 'hidden',
        setupStep: null,
        needsKycReverify: true,
        continueVerification,
        isEnableCardPending: false,
        isProvisioningPollActive: false,
        recheck: jest.fn(),
        markCardFlowOpened: jest.fn(),
      });

      const { getByTestId, getByText } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByText(strings('money.metamask_card.setup.reverify_kyc_title')),
      ).toBeOnTheScreen();

      fireEvent.press(
        getByTestId(MoneyMetaMaskCardTestIds.SETUP_CONTINUE_BUTTON),
      );

      expect(continueVerification).toHaveBeenCalledTimes(1);
      expect(enableCard).not.toHaveBeenCalled();
    });

    it('marks the Card flow before opening Card Home from the setup row', () => {
      const markCardFlowOpened = jest.fn();
      mockSelectHasCard.mockReturnValue(false);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          isCardAuthenticated: true,
          isCardVerified: false,
          reportsVerificationStatus: false,
          isMoneyCardSectionAvailable: true,
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
        }),
      );
      mockUseCardHomeData.mockReturnValue({
        data: {
          alerts: [{ type: 'card_provisioning', dismissable: false }],
        },
        isLoading: false,
        isRefreshing: false,
        isError: false,
        refetch: jest.fn(),
        primaryToken: null,
        availableTokens: [],
        fundingTokens: [],
        balanceMap: new Map(),
      } as unknown as ReturnType<typeof useCardHomeData>);
      mockUseCardEnableCard.mockReturnValue({
        canEnableCard: true,
        enableCard: jest.fn(),
        provisioningView: 'hidden',
        setupStep: 'kyc',
        needsKycReverify: false,
        continueVerification: null,
        isEnableCardPending: false,
        isProvisioningPollActive: false,
        recheck: jest.fn(),
        markCardFlowOpened,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.CONTENT));

      expect(markCardFlowOpened).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
      });
      expect(markCardFlowOpened.mock.invocationCallOrder[0]).toBeLessThan(
        mockNavigate.mock.invocationCallOrder[0],
      );
    });

    it('hides the upsell MetaMask Card when the Money account is not visible', () => {
      mockSelectHasCard.mockReturnValue(false);
      mockSelectIsMoneyAccountVisible.mockReturnValue(false);

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('hides the verifying MetaMask Card when the Money account is not visible', () => {
      mockSelectHasCard.mockReturnValue(false);
      mockSelectIsMoneyAccountVisible.mockReturnValue(false);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: true,
        isCardVerified: false,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'USDC' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('renders upsell MetaMask Card below Activity and Earn on your crypto', () => {
      mockSelectHasCard.mockReturnValue(false);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const scrollRoot = getByTestId(MoneyHomeViewTestIds.SCROLL_VIEW);

      expectTestIdBefore(
        scrollRoot,
        MoneyActivityListTestIds.CONTAINER,
        MoneyMetaMaskCardTestIds.CONTAINER,
      );
      expectTestIdBefore(
        scrollRoot,
        MoneyPotentialEarningsTestIds.CONTAINER,
        MoneyMetaMaskCardTestIds.CONTAINER,
      );
    });

    it('renders link MetaMask Card above Activity and Earn on your crypto', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: false,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'veda' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const scrollRoot = getByTestId(MoneyHomeViewTestIds.SCROLL_VIEW);

      expectTestIdBefore(
        scrollRoot,
        MoneyMetaMaskCardTestIds.CONTAINER,
        MoneyActivityListTestIds.CONTAINER,
      );
      expectTestIdBefore(
        scrollRoot,
        MoneyMetaMaskCardTestIds.CONTAINER,
        MoneyPotentialEarningsTestIds.CONTAINER,
      );
    });

    it('selects mode="link" when card-authenticated and VERIFIED even if selected wallet is not a cardholder account', () => {
      mockSelectHasCard.mockReturnValue(false);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: true,
        isCardVerified: true,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'USDC' },
        canLink: true,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.LINK_CONTAINER),
      ).toBeOnTheScreen();
    });

    it('shows the MetaMask Card section with verification banner when authenticated but not VERIFIED', () => {
      mockSelectHasCard.mockReturnValue(false);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: true,
        isCardVerified: false,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'USDC' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId, getByText } = renderWithProvider(<MoneyHomeView />);

      expect(getByTestId(MoneyMetaMaskCardTestIds.CONTAINER)).toBeOnTheScreen();
      expect(
        getByTestId(MoneyMetaMaskCardTestIds.VERIFYING_BANNER),
      ).toBeOnTheScreen();
      expect(
        getByText(strings('money.metamask_card.verification_pending')),
      ).toBeOnTheScreen();
    });

    it('shows a loading spinner instead of the verification banner while card state is unresolved', () => {
      mockSelectHasCard.mockReturnValue(false);
      mockSelectIsCardStateResolved.mockReturnValue(false);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: true,
        isCardVerified: false,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'USDC' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(getByTestId(MoneyMetaMaskCardTestIds.CONTAINER)).toBeOnTheScreen();
      expect(
        getByTestId(MoneyMetaMaskCardTestIds.LOADING_SPINNER),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.VERIFYING_BANNER),
      ).not.toBeOnTheScreen();
    });

    it('hides the MetaMask Card section when the first card fetch fails for a provider without verification status', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockSelectIsCardStateResolved.mockReturnValue(false);
      mockSelectIsCardHomeDataResolved.mockReturnValue(false);
      mockSelectCardHomeDataStatus.mockReturnValue('error');
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          isCardAuthenticated: true,
          isCardVerified: false,
          isCardLinkedToMoneyAccount: false,
          isMoneyCardSectionAvailable: true,
          reportsVerificationStatus: false,
          primaryMoneyAccount: MOCK_MONEY_ACCOUNT,
          moneyAccountCardToken: MOCK_CARD_FUNDING_TOKEN,
          canLink: true,
        }),
      );

      const { queryByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.LOADING_SPINNER),
      ).not.toBeOnTheScreen();
    });

    it('shows the card upsell for a signed-in provider with no card', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockSelectIsCardStateResolved.mockReturnValue(false);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          isCardAuthenticated: true,
          isCardVerified: false,
          isCardLinkedToMoneyAccount: false,
          isMoneyCardSectionAvailable: true,
          reportsVerificationStatus: false,
          primaryMoneyAccount: MOCK_MONEY_ACCOUNT,
          moneyAccountCardToken: MOCK_CARD_FUNDING_TOKEN,
          canLink: true,
        }),
      );

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(getByTestId(MoneyMetaMaskCardTestIds.CONTAINER)).toBeOnTheScreen();
      expect(
        getByTestId(MoneyMetaMaskCardTestIds.VIRTUAL_CARD_ROW),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.LINK_CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('shows the link section once the provider reports a card', () => {
      mockSelectHasCard.mockReturnValue(false);
      mockUseCardHomeData.mockReturnValue({
        data: { card: { id: 'card-1' }, alerts: [] },
        isLoading: false,
        isRefreshing: false,
        isError: false,
        refetch: jest.fn(),
        primaryToken: null,
        availableTokens: [],
        fundingTokens: [],
        balanceMap: new Map(),
      } as unknown as ReturnType<typeof useCardHomeData>);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          isCardAuthenticated: true,
          isCardVerified: false,
          isCardLinkedToMoneyAccount: false,
          isMoneyCardSectionAvailable: true,
          reportsVerificationStatus: false,
          primaryMoneyAccount: MOCK_MONEY_ACCOUNT,
          moneyAccountCardToken: MOCK_CARD_FUNDING_TOKEN,
          canLink: true,
        }),
      );

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.LINK_CONTAINER),
      ).toBeOnTheScreen();
    });

    it('hides the MetaMask Card section when the authenticated provider cannot link a Money account', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockSelectIsCardStateResolved.mockReturnValue(false);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          isCardAuthenticated: true,
          isCardVerified: true,
          isCardLinkedToMoneyAccount: true,
          isMoneyAccountLinkingSupported: false,
          isMoneyCardSectionAvailable: false,
          primaryMoneyAccount: MOCK_MONEY_ACCOUNT,
        }),
      );

      const { queryByTestId, getByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.LOADING_SPINNER),
      ).not.toBeOnTheScreen();
      expect(
        getByTestId(MoneyActionButtonRowTestIds.CARD_BUTTON),
      ).toBeOnTheScreen();
    });

    it('shows the MetaMask Card section again for a logged-out cardholder', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockSelectIsCardStateResolved.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          isCardAuthenticated: false,
          isCardVerified: false,
          isCardLinkedToMoneyAccount: false,
          isMoneyAccountLinkingSupported: true,
          isMoneyCardSectionAvailable: true,
          primaryMoneyAccount: MOCK_MONEY_ACCOUNT,
        }),
      );

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(getByTestId(MoneyMetaMaskCardTestIds.CONTAINER)).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.LOADING_SPINNER),
      ).not.toBeOnTheScreen();
      expect(
        getByTestId(MoneyActionButtonRowTestIds.CARD_BUTTON),
      ).toBeOnTheScreen();
    });

    it('leaves the sign-in prompt after signing in to a provider without verification status', () => {
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
      mockSelectHasCard.mockReturnValue(true);
      mockSelectIsCardStateResolved.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          isCardAuthenticated: false,
          isCardVerified: false,
          isCardLinkedToMoneyAccount: false,
          isMoneyCardSectionAvailable: true,
          reportsVerificationStatus: false,
          primaryMoneyAccount: MOCK_MONEY_ACCOUNT,
        }),
      );
      const { getByTestId, queryByTestId, store } = renderWithProvider(
        <MoneyHomeView />,
      );
      expect(
        getByTestId(MoneyMetaMaskCardTestIds.SIGN_IN_CONTAINER),
      ).toBeOnTheScreen();

      mockSelectIsCardStateResolved.mockReturnValue(false);
      mockUseMoneyAccountCardLinkage.mockReturnValue(
        createLinkageMock({
          hasMoneyAccountRequirements: true,
          hasMoneyAccountBaseRequirements: true,
          isCardAuthenticated: true,
          isCardVerified: false,
          isCardLinkedToMoneyAccount: false,
          isMoneyCardSectionAvailable: true,
          reportsVerificationStatus: false,
          primaryMoneyAccount: MOCK_MONEY_ACCOUNT,
        }),
      );
      act(() => {
        store.dispatch({ type: 'SET_SHOW_HEX_DATA', showHexData: true });
      });

      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.SIGN_IN_CONTAINER),
      ).not.toBeOnTheScreen();
      expect(
        getByTestId(MoneyMetaMaskCardTestIds.VIRTUAL_CARD_ROW),
      ).toBeOnTheScreen();
    });

    it('disables link content while linkage is in progress', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: true,
        isCardVerified: true,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'veda' },
        canLink: false,
        status: 'idle',
        isLinking: true,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      const linkContent = getByTestId(MoneyMetaMaskCardTestIds.CONTENT);

      expect(linkContent.props.onPress).toBeUndefined();
      fireEvent.press(linkContent);
      expect(mockStartLinkFlow).not.toHaveBeenCalled();
    });

    it('navigates to Card Home when manage content is pressed', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: false,
        hasMoneyAccountBaseRequirements: false,
        isCardAuthenticated: true,
        isCardLinkedToMoneyAccount: true,
        primaryMoneyAccount: undefined,
        moneyAccountCardToken: null,
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.CONTENT));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
      });
    });

    it('navigates to Card root with push animation when Card button is pressed in manage mode', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: false,
        hasMoneyAccountBaseRequirements: false,
        isCardAuthenticated: true,
        isCardLinkedToMoneyAccount: true,
        primaryMoneyAccount: undefined,
        moneyAccountCardToken: null,
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);
      jest.clearAllMocks();

      fireEvent.press(getByTestId(MoneyActionButtonRowTestIds.CARD_BUTTON));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
      });
      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.CARD.ROOT,
        expect.objectContaining({ animation: 'slide_from_bottom' }),
      );
    });
  });

  describe('manage card balance', () => {
    const baseCardHomeData = {
      data: null,
      isLoading: false,
      isRefreshing: false,
      isError: false,
      refetch: jest.fn(),
      availableTokens: [],
      fundingTokens: [],
      balanceMap: new Map(),
    };

    afterEach(() => {
      mockUseCardHomeData.mockReturnValue({
        ...baseCardHomeData,
        primaryToken: null,
      });
    });

    const linkedCardLinkage = {
      hasMoneyAccountRequirements: false,
      hasMoneyAccountBaseRequirements: false,
      isCardAuthenticated: true,
      isCardLinkedToMoneyAccount: true,
      primaryMoneyAccount: undefined,
      moneyAccountCardToken: null,
      canLink: false,
      status: 'idle',
      isLinking: false,
      error: null,
      startLinkFlow: mockStartLinkFlow,
      openLinkCardSheet: mockOpenLinkCardSheet,
      reset: jest.fn(),
    } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>;

    // EUR/ETH = 900, USD/ETH = 1000 -> conversionRate/usdConversionRate
    // are derived by the compat selector from AssetsController's native
    // ETH price entry (denominated in the selected currency) + usdPrice.
    const eurCurrencyRatesState = {
      engine: {
        backgroundState: {
          AssetsController: {
            selectedCurrency: 'eur' as const,
            assetsInfo: {
              'eip155:1/slip44:60': {
                type: 'native' as const,
                symbol: 'ETH',
                name: 'Ether',
                decimals: 18,
              },
            },
            assetsPrice: {
              'eip155:1/slip44:60': {
                assetPriceType: 'fungible' as const,
                price: 900,
                usdPrice: 1000,
                lastUpdated: 0,
              },
            },
          },
        },
      },
    };

    beforeEach(() => {
      mockMoneyFormatUsd.mockImplementation(
        (value: BigNumber) => `$${value.toFixed(2)}`,
      );
    });

    it('converts a non-Money primary token raw fiat number to USD', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(linkedCardLinkage);
      mockUseCardHomeData.mockReturnValue({
        ...baseCardHomeData,
        primaryToken: {
          balanceFiat: '€90.00',
          rawFiatNumber: 90,
          isMoneyAccountEntry: false,
        } as unknown as CardFundingTokenWithBalance,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />, {
        state: eurCurrencyRatesState,
      });

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE),
      ).toHaveTextContent('$100.00');
    });

    it('renders the Money Account USD raw fiat number without reconverting it', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(linkedCardLinkage);
      mockUseCardHomeData.mockReturnValue({
        ...baseCardHomeData,
        primaryToken: {
          balanceFiat: '$100.00',
          rawFiatNumber: 100,
          isMoneyAccountEntry: true,
        } as unknown as CardFundingTokenWithBalance,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />, {
        state: eurCurrencyRatesState,
      });

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE),
      ).toHaveTextContent('$100.00');
    });

    it('shows a dash when card home data has no primary token', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(linkedCardLinkage);
      mockUseCardHomeData.mockReturnValue({
        ...baseCardHomeData,
        primaryToken: null,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE),
      ).toHaveTextContent('—');
    });

    it('shows a dash when the card balance is unavailable', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(linkedCardLinkage);
      mockUseCardHomeData.mockReturnValue({
        ...baseCardHomeData,
        primaryToken: {
          balanceFiat: '',
          rawFiatNumber: undefined,
          isMoneyAccountEntry: true,
          isUnavailable: true,
        } as unknown as CardFundingTokenWithBalance,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />, {
        state: eurCurrencyRatesState,
      });

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE),
      ).toHaveTextContent('—');
    });

    it('shows a skeleton while the Money account card balance is still loading', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(linkedCardLinkage);
      mockUseCardHomeData.mockReturnValue({
        ...baseCardHomeData,
        primaryToken: {
          balanceFiat: TOKEN_BALANCE_LOADING,
          rawFiatNumber: undefined,
          isMoneyAccountEntry: true,
        } as unknown as CardFundingTokenWithBalance,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE_SKELETON),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE),
      ).not.toBeOnTheScreen();
    });

    it('uses the token amount for a USD-pegged card balance before rates are ready', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(linkedCardLinkage);
      mockUseCardHomeData.mockReturnValue({
        ...baseCardHomeData,
        primaryToken: {
          balanceFiat: '',
          rawFiatNumber: undefined,
          rawTokenBalance: 25,
          assumeUsdParity: true,
          isMoneyAccountEntry: false,
        } as unknown as CardFundingTokenWithBalance,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE),
      ).toHaveTextContent('$25.00');
    });

    it('marks the card balance stale only when card home data failed', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(linkedCardLinkage);
      mockUseCardHomeData.mockReturnValue({
        ...baseCardHomeData,
        primaryToken: {
          balanceFiat: '$100.00',
          rawFiatNumber: 100,
          isMoneyAccountEntry: true,
        } as unknown as CardFundingTokenWithBalance,
      });
      mockSelectCardHomeDataStatus.mockReturnValue('success');

      const ready = renderWithProvider(<MoneyHomeView />);
      const readyStyle = JSON.stringify(
        ready.getByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE).props.style,
      );

      mockSelectCardHomeDataStatus.mockReturnValue('error');
      const failed = renderWithProvider(<MoneyHomeView />);
      const failedStyle = JSON.stringify(
        failed.getByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE).props.style,
      );

      expect(failedStyle).not.toBe(readyStyle);
    });

    it('renders the Money Account USD balance when currency rates are unavailable', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(linkedCardLinkage);
      mockUseCardHomeData.mockReturnValue({
        ...baseCardHomeData,
        primaryToken: {
          balanceFiat: '$90.00',
          rawFiatNumber: 90,
          isMoneyAccountEntry: true,
        } as unknown as CardFundingTokenWithBalance,
      });

      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE),
      ).toHaveTextContent('$90.00');
    });

    it('masks the Card manage balance when privacy mode is on', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue(linkedCardLinkage);
      mockUseCardHomeData.mockReturnValue({
        ...baseCardHomeData,
        primaryToken: {
          balanceFiat: '€90.00',
          rawFiatNumber: 90,
          isMoneyAccountEntry: true,
        } as unknown as CardFundingTokenWithBalance,
      });
      mockSelectPrivacyMode.mockReturnValue(true);

      const { getByTestId } = renderWithProvider(<MoneyHomeView />, {
        state: eurCurrencyRatesState,
      });

      expect(
        getByTestId(MoneyMetaMaskCardTestIds.MANAGE_BALANCE),
      ).toHaveTextContent('•'.repeat(9));
    });
  });

  describe('hasMetalCard selector wiring', () => {
    it('uses the metal card image in link mode when the user holds a Metal card', () => {
      mockSelectHasCard.mockReturnValue(true);
      mockSelectHasMetalCard.mockReturnValue(true);
      mockUseMoneyAccountCardLinkage.mockReturnValue({
        hasMoneyAccountRequirements: true,
        hasMoneyAccountBaseRequirements: true,
        isCardAuthenticated: true,
        isCardVerified: true,
        isCardLinkedToMoneyAccount: false,
        primaryMoneyAccount: { address: '0xabc' },
        moneyAccountCardToken: { symbol: 'veda' },
        canLink: false,
        status: 'idle',
        isLinking: false,
        error: null,
        startLinkFlow: mockStartLinkFlow,
        openLinkCardSheet: mockOpenLinkCardSheet,
        reset: jest.fn(),
      } as unknown as ReturnType<typeof useMoneyAccountCardLinkage>);

      const { getByTestId, queryByText } = renderWithProvider(
        <MoneyHomeView />,
      );

      expect(
        getByTestId(`${MoneyMetaMaskCardTestIds.LINK_CARD_IMAGE}-metal`),
      ).toBeOnTheScreen();
      expect(queryByText(/mUSD back/)).not.toBeOnTheScreen();
    });
  });

  describe('Card upsell navigation', () => {
    it('navigates to card sign-up when upsell content is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyHomeView />);

      fireEvent.press(getByTestId(MoneyMetaMaskCardTestIds.CONTENT));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        params: { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
        animation: 'slide_from_bottom',
      });
    });
  });
});
