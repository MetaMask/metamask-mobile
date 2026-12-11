import { renderHook, act } from '@testing-library/react-hooks';
import { waitFor } from '@testing-library/react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSelector, useStore } from 'react-redux';
import {
  AutorampStatus,
  type AutorampAccount,
  type MoneyAccountWalletRegistration,
  type RampsControllerState,
  type VbaOnboardingSnapshot,
} from '@metamask/ramps-controller';
import type {
  KycProviderFlowStatus,
  KycSessionStatus,
} from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { setVbaSplashSeen } from '../../../../../../actions/user';
import { selectIsUnlocked } from '../../../../../../selectors/keyringController';
import { selectIsSignedIn } from '../../../../../../selectors/identity';
import { selectBasicFunctionalityEnabled } from '../../../../../../selectors/settings';
import {
  selectRampsControllerState,
  selectSelectedVbaWalletAddress,
  selectUsableVbaAutoramp,
} from '../../../../../../selectors/rampsController';
import {
  selectKycProviderFlowStatus,
  selectKycSessionStatus,
} from '../../../../../../selectors/kycController';
import { useVbaEligibility, type VbaEligibility } from './useVbaEligibility';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { hasAcceptedVbaVendorTerms } from '../vbaVendorTermsStorage';
import {
  hasViewedVbaAccountDetails,
  subscribeVbaAccountDetailsViewed,
} from '../vbaAccountDetailsViewedStorage';
import { getVbaKycStatusOverride } from '../vbaDevOverrides';
import { VBA_KYC_VENDOR } from '../constants';
import { shouldShowVbaSplashForState } from './useVbaOnboardingRouting';
import {
  getVbaHomeCard,
  resetVbaAccountDiscoveryForTests,
  shouldRefreshKycSessionOnFocus,
  useVbaAccountDiscovery,
  useVbaHomeCard,
  useVbaHomeCardRefresh,
  type VbaHomeCardInputs,
} from './useVbaHomeCard';

jest.mock('react-redux');
jest.mock('../../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      KycController: {
        fetchSessionStatusOnce: jest.fn(),
        getSessionStatusForVendor: jest.fn(),
        refreshSessionStatus: jest.fn(),
        startSessionStatusPolling: jest.fn(),
        clearState: jest.fn(),
        state: { sessionStatus: null as KycSessionStatus | null },
      },
      RampsController: {
        hydrateVbaOnboarding: jest.fn(),
        refreshAutoramps: jest.fn(),
        state: { autoramps: [] as AutorampAccount[] },
      },
    },
  },
}));
jest.mock('../../../../../../selectors/rampsController');
jest.mock('../../../../../../selectors/kycController');
jest.mock('../../../../../../selectors/keyringController');
jest.mock('../../../../../../selectors/identity');
jest.mock('../../../../../../selectors/settings');
jest.mock('./useVbaOnboardingRouting', () => ({
  shouldShowVbaSplashForState: jest.fn(),
}));
jest.mock('./useVbaEligibility');
jest.mock('../../../../../../hooks/useNetworkTier');
jest.mock('../vbaVendorTermsStorage');
jest.mock('../vbaAccountDetailsViewedStorage', () => ({
  hasViewedVbaAccountDetails: jest.fn(),
  subscribeVbaAccountDetailsViewed: jest.fn(),
}));
jest.mock('../vbaDevOverrides', () => ({
  ...jest.requireActual('../vbaDevOverrides'),
  getVbaKycStatusOverride: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockUseStore = jest.mocked(useStore);
const mockSelectIsUnlocked = jest.mocked(selectIsUnlocked);
const mockSelectIsSignedIn = jest.mocked(selectIsSignedIn);
const mockSelectBasicFunctionalityEnabled = jest.mocked(
  selectBasicFunctionalityEnabled,
);
const mockShouldShowVbaSplashForState = jest.mocked(
  shouldShowVbaSplashForState,
);
const mockUseVbaEligibility = jest.mocked(useVbaEligibility);
const mockSelectSelectedVbaWalletAddress = jest.mocked(
  selectSelectedVbaWalletAddress,
);
const mockSelectRampsControllerState = jest.mocked(selectRampsControllerState);
const mockSelectUsableVbaAutoramp = jest.mocked(selectUsableVbaAutoramp);
const mockSelectKycSessionStatus = jest.mocked(selectKycSessionStatus);
const mockSelectKycProviderFlowStatus = jest.mocked(
  selectKycProviderFlowStatus,
);
const mockHasAcceptedVbaVendorTerms = jest.mocked(hasAcceptedVbaVendorTerms);
const mockHasViewedVbaAccountDetails = jest.mocked(hasViewedVbaAccountDetails);
const mockSubscribeVbaAccountDetailsViewed = jest.mocked(
  subscribeVbaAccountDetailsViewed,
);
const mockUnsubscribeDetailsViewed = jest.fn();
const mockGetVbaKycStatusOverride = jest.mocked(getVbaKycStatusOverride);
const mockUseFocusEffect = useFocusEffect as jest.MockedFunction<
  typeof useFocusEffect
>;
const mockHydrateVbaOnboarding = jest.mocked(
  Engine.context.RampsController.hydrateVbaOnboarding,
);
const mockFetchSessionStatusOnce = jest.mocked(
  Engine.context.KycController.fetchSessionStatusOnce,
);
const mockGetSessionStatusForVendor = jest.mocked(
  Engine.context.KycController.getSessionStatusForVendor,
);
const mockClearState = jest.mocked(Engine.context.KycController.clearState);
const mockRefreshSessionStatus = jest.mocked(
  Engine.context.KycController.refreshSessionStatus,
);
const mockStartSessionStatusPolling = jest.mocked(
  Engine.context.KycController.startSessionStatusPolling,
);
const mockUseNetworkTier = jest.mocked(useNetworkTier);

const WALLET = '0xMoneyAccountWallet';
const OTHER_WALLET = '0xOtherWallet';

const makeEligibility = (
  overrides: Partial<VbaEligibility> = {},
): VbaEligibility => ({
  isEligible: true,
  isLoading: false,
  isFlagEnabled: true,
  isRegionEligible: true,
  isDevBypassEnabled: false,
  location: 'BR',
  market: undefined,
  ...overrides,
});

const makeSession = (
  overrides: Partial<KycSessionStatus> = {},
): KycSessionStatus => ({
  id: 'session-1',
  finalStatus: 'pending',
  kycStatus: 'pending',
  externalUserId: 'profile-1',
  vendor: 'sumsub',
  vendorStatus: 'pending',
  ...overrides,
});

const makeAutoramp = (
  overrides: Partial<AutorampAccount> = {},
): AutorampAccount =>
  ({
    id: 'autoramp-1',
    customerId: 'customer-1',
    walletAddress: WALLET,
    status: AutorampStatus.Approved,
    lastSeenStatus: AutorampStatus.Approved,
    updatedAt: 1,
    ...overrides,
  }) as AutorampAccount;

const makeRegistration = (
  overrides: Partial<MoneyAccountWalletRegistration> = {},
): MoneyAccountWalletRegistration => ({
  walletAddress: WALLET,
  status: 'active',
  updatedAt: 1,
  ...overrides,
});

const baseInputs: VbaHomeCardInputs = {
  isEligible: true,
  isEligibilityLoading: false,
  walletAddress: WALLET,
  sessionStatus: null,
  providerFlowStatus: 'not_started',
  hasAcceptedVendorTerms: false,
  hasViewedAccountDetails: false,
  autoramps: [],
  walletRegistrations: [],
  hasUsableAutoramp: false,
};

describe('getVbaHomeCard', () => {
  it('renders no card when the user is not eligible', () => {
    const card = getVbaHomeCard({ ...baseInputs, isEligible: false });

    expect(card).toEqual({ type: 'none' });
  });

  it('renders no card while the geo lookup is still loading', () => {
    const card = getVbaHomeCard({ ...baseInputs, isEligibilityLoading: true });

    expect(card).toEqual({ type: 'none' });
  });

  it('renders no card without a selected wallet (decision rule 1)', () => {
    const card = getVbaHomeCard({ ...baseInputs, walletAddress: null });

    expect(card).toEqual({ type: 'none' });
  });

  it('renders no card when a usable autoramp exists without an approved session', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      autoramps: [makeAutoramp({ status: AutorampStatus.Created })],
    });

    // The autoramp is evidence, so not get_started either; without an approved
    // session no card fits.
    expect(card).toEqual({ type: 'none' });
  });

  it('renders account_is_ready for an approved session with a usable autoramp (decision rule 2 wins over identity_verified)', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'approved',
        kycStatus: 'approved',
      }),
      autoramps: [makeAutoramp()],
      hasUsableAutoramp: true,
    });

    expect(card).toEqual({ type: 'account_is_ready' });
  });

  it('renders kyc_pending for a pending session even with a usable autoramp', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession(),
      autoramps: [makeAutoramp()],
    });

    expect(card).toEqual({ type: 'kyc_pending' });
  });

  it('ignores autoramps belonging to a different wallet', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      autoramps: [makeAutoramp({ walletAddress: OTHER_WALLET })],
    });

    // No evidence for this wallet at all -> fresh start.
    expect(card).toEqual({ type: 'get_started' });
  });

  it('matches autoramp wallet addresses case-insensitively', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      walletAddress: WALLET.toLowerCase(),
      autoramps: [makeAutoramp({ walletAddress: WALLET.toUpperCase() })],
    });

    expect(card).toEqual({ type: 'none' });
  });

  it('does not treat a Rejected autoramp as usable', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      autoramps: [makeAutoramp({ status: AutorampStatus.Rejected })],
    });

    // Dead route is evidence, so not get_started either; nothing fits yet.
    expect(card).toEqual({ type: 'none' });
  });

  it('does not treat a Cancelled autoramp as usable', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      autoramps: [makeAutoramp({ status: AutorampStatus.Cancelled })],
    });

    expect(card).toEqual({ type: 'none' });
  });

  it('renders get_started for a brand-new user (decision rule 3)', () => {
    const card = getVbaHomeCard(baseInputs);

    expect(card).toEqual({ type: 'get_started' });
  });

  it('does not render get_started when a registration row exists, even disabled', () => {
    const disabled = getVbaHomeCard({
      ...baseInputs,
      walletRegistrations: [makeRegistration({ status: 'disabled' })],
    });
    const active = getVbaHomeCard({
      ...baseInputs,
      walletRegistrations: [makeRegistration({ status: 'active' })],
    });

    // Registration evidence rules out a fresh start; with no session or terms
    // no other card fits yet.
    expect(disabled).toEqual({ type: 'none' });
    expect(active).toEqual({ type: 'none' });
  });

  it('renders identity_verified for an approved session while no usable autoramp exists (decision rule 3)', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'approved',
        kycStatus: 'pending',
      }),
    });

    expect(card).toEqual({ type: 'identity_verified' });
  });

  it('renders identity_verified for an approved session with no autoramp at all, even with terms and a submitted flow', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      hasAcceptedVendorTerms: true,
      providerFlowStatus: 'submitted',
      autoramps: [],
      hasUsableAutoramp: false,
      sessionStatus: makeSession({
        finalStatus: 'approved',
        kycStatus: 'approved',
      }),
    });

    expect(card).toEqual({ type: 'identity_verified' });
  });

  it.each([AutorampStatus.Rejected, AutorampStatus.Cancelled])(
    'renders identity_verified for an approved session whose only autoramp is %s (decision rule 3)',
    (status) => {
      const card = getVbaHomeCard({
        ...baseInputs,
        sessionStatus: makeSession({
          finalStatus: 'approved',
          kycStatus: 'approved',
        }),
        autoramps: [makeAutoramp({ status })],
      });

      expect(card).toEqual({ type: 'identity_verified' });
    },
  );

  it('renders kyc_pending when only the relay kycStatus is approved', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'pending',
        kycStatus: 'approved',
      }),
    });

    expect(card).toEqual({ type: 'kyc_pending' });
  });

  it('renders the terminal kyc_decision card when finalStatus is rejected', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'rejected',
        kycStatus: 'rejected',
      }),
      hasAcceptedVendorTerms: true,
    });

    expect(card).toEqual({ type: 'kyc_decision' });
  });

  it('renders the kyc_retry card when finalStatus is retry', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'retry',
        kycStatus: 'retry',
      }),
    });

    expect(card).toEqual({ type: 'kyc_retry' });
  });

  it('renders kyc_pending when the relay kycStatus is pending (decision rule 5)', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession(),
    });

    expect(card).toEqual({ type: 'kyc_pending' });
  });

  it('renders kyc_pending when only kycStatus is pending', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'new',
        kycStatus: 'pending',
      }),
    });

    expect(card).toEqual({ type: 'kyc_pending' });
  });

  it('renders kyc_pending when the provider flow was submitted on a fresh session', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'new',
        kycStatus: 'new',
      }),
      providerFlowStatus: 'submitted',
    });

    expect(card).toEqual({ type: 'kyc_pending' });
  });

  it('renders finish_verification when terms are accepted without a session (decision rule 7)', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      hasAcceptedVendorTerms: true,
    });

    expect(card).toEqual({ type: 'finish_verification' });
  });

  it('renders finish_verification for an incomplete non-terminal session', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'new',
        kycStatus: 'new',
      }),
      providerFlowStatus: 'abandoned',
      hasAcceptedVendorTerms: true,
    });

    expect(card).toEqual({ type: 'finish_verification' });
  });

  it('renders finish_verification for an abandoned flow despite a pending finalStatus', () => {
    // Device-observed state (TRAM-4079): after backing out of SumSub, the
    // relay keeps `finalStatus: 'pending'` while `kycStatus` is still 'new'
    // and the provider flow is 'abandoned'. Nothing is being reviewed, so the
    // card must ask the user to finish verification, not spin.
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'pending',
        kycStatus: 'new',
      }),
      providerFlowStatus: 'abandoned',
      hasAcceptedVendorTerms: true,
    });

    expect(card).toEqual({ type: 'finish_verification' });
  });

  it('ranks a submitted flow (rule 6) above finish_verification (rule 7)', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'new',
        kycStatus: 'new',
      }),
      providerFlowStatus: 'submitted',
      hasAcceptedVendorTerms: true,
    });

    expect(card).toEqual({ type: 'kyc_pending' });
  });

  it('renders no card when no rule matches', () => {
    // A dead autoramp cursor with no session, terms, or registration: rules
    // 2-6 all fail. Reinstall discovery is a follow-up.
    const card = getVbaHomeCard({
      ...baseInputs,
      autoramps: [makeAutoramp({ status: AutorampStatus.Rejected })],
    });

    expect(card).toEqual({ type: 'none' });
  });

  it('bypasses the eligibility guard when a usable autoramp exists', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      isEligible: false,
      isEligibilityLoading: true,
      hasUsableAutoramp: true,
      sessionStatus: makeSession({
        finalStatus: 'approved',
        kycStatus: 'approved',
      }),
    });

    expect(card).toEqual({ type: 'account_is_ready' });
  });

  it.each(['rejected', 'retry'] as const)(
    'renders account_is_ready over a stale %s session when a usable autoramp exists',
    (finalStatus) => {
      const card = getVbaHomeCard({
        ...baseInputs,
        hasUsableAutoramp: true,
        hasAcceptedVendorTerms: true,
        sessionStatus: makeSession({ finalStatus, kycStatus: finalStatus }),
      });

      expect(card).toEqual({ type: 'account_is_ready' });
    },
  );

  it('renders account_is_ready via the grandfather rule when every session-based rule fails', () => {
    // No session, terms, or registration (rules 2 and 6 fail), but a usable
    // autoramp exists on the Money account.
    const card = getVbaHomeCard({
      ...baseInputs,
      hasUsableAutoramp: true,
      autoramps: [makeAutoramp({ status: AutorampStatus.Rejected })],
    });

    expect(card).toEqual({ type: 'account_is_ready' });
  });

  it.each([
    ['viewed', true],
    ['still loading', null],
  ] as const)(
    'renders no card for a usable autoramp once its details are %s',
    (_label, hasViewedAccountDetails) => {
      const card = getVbaHomeCard({
        ...baseInputs,
        hasUsableAutoramp: true,
        hasViewedAccountDetails,
        sessionStatus: makeSession({
          finalStatus: 'approved',
          kycStatus: 'approved',
        }),
      });

      expect(card).toEqual({ type: 'none' });
    },
  );

  it('ignores the details-viewed flag for an approved session without a usable autoramp', () => {
    // Its CTA is how the account gets (re)created, so the flag must not hide
    // it. Compared against the not-viewed result so this holds whichever card
    // the session rules pick for that state.
    const approvedWithoutAccount = {
      ...baseInputs,
      sessionStatus: makeSession({
        finalStatus: 'approved',
        kycStatus: 'approved',
      }),
    };
    const notViewedCard = getVbaHomeCard({
      ...approvedWithoutAccount,
      hasViewedAccountDetails: false,
    });

    expect(notViewedCard).not.toEqual({ type: 'none' });
    for (const hasViewedAccountDetails of [true, null]) {
      expect(
        getVbaHomeCard({ ...approvedWithoutAccount, hasViewedAccountDetails }),
      ).toEqual(notViewedCard);
    }
  });

  it.each([
    ['get_started', {}],
    ['kyc_pending', { sessionStatus: makeSession() }],
    ['finish_verification', { hasAcceptedVendorTerms: true }],
    [
      'kyc_decision',
      {
        sessionStatus: makeSession({
          finalStatus: 'rejected',
          kycStatus: 'rejected',
        }),
      },
    ],
    [
      'kyc_retry',
      {
        sessionStatus: makeSession({
          finalStatus: 'retry',
          kycStatus: 'retry',
        }),
      },
    ],
  ] as const)(
    'leaves %s unchanged whatever the details-viewed flag says',
    (type, overrides) => {
      for (const hasViewedAccountDetails of [true, false, null]) {
        expect(
          getVbaHomeCard({
            ...baseInputs,
            ...overrides,
            hasViewedAccountDetails,
          }),
        ).toEqual({ type });
      }
    },
  );

  it('still renders no card when there is no usable autoramp and no rule matches', () => {
    const card = getVbaHomeCard({
      ...baseInputs,
      hasUsableAutoramp: false,
      autoramps: [makeAutoramp({ status: AutorampStatus.Rejected })],
    });

    expect(card).toEqual({ type: 'none' });
  });
});

describe('shouldRefreshKycSessionOnFocus', () => {
  it.each(['new', 'pending'])(
    'returns true for a non-terminal session (%s)',
    (finalStatus) => {
      expect(shouldRefreshKycSessionOnFocus(finalStatus)).toBe(true);
    },
  );

  it.each(['approved', 'rejected', 'retry'])(
    'returns false for a terminal session (%s)',
    (finalStatus) => {
      expect(shouldRefreshKycSessionOnFocus(finalStatus)).toBe(false);
    },
  );

  it('returns false without a session', () => {
    expect(shouldRefreshKycSessionOnFocus(null)).toBe(false);
  });
});

describe('useVbaHomeCard', () => {
  const setupSelectors = ({
    eligibility,
    walletAddress = WALLET,
    sessionStatus = null,
    providerFlowStatus = 'not_started',
    autoramps = [],
    walletRegistrations = [],
    hasUsableAutoramp = false,
  }: {
    eligibility?: Partial<VbaEligibility>;
    walletAddress?: string | null;
    sessionStatus?: KycSessionStatus | null;
    providerFlowStatus?: KycProviderFlowStatus;
    autoramps?: AutorampAccount[];
    walletRegistrations?: MoneyAccountWalletRegistration[];
    hasUsableAutoramp?: boolean;
  } = {}) => {
    mockUseVbaEligibility.mockReturnValue(makeEligibility(eligibility));
    mockSelectSelectedVbaWalletAddress.mockReturnValue(walletAddress);
    mockSelectKycSessionStatus.mockReturnValue(sessionStatus);
    mockSelectKycProviderFlowStatus.mockReturnValue(providerFlowStatus);
    mockSelectRampsControllerState.mockReturnValue({
      autoramps,
      moneyAccountWalletRegistrations: walletRegistrations,
    } as RampsControllerState);
    mockSelectUsableVbaAutoramp.mockReturnValue(
      hasUsableAutoramp ? makeAutoramp() : undefined,
    );
    mockHasAcceptedVbaVendorTerms.mockResolvedValue(false);
    mockHasViewedVbaAccountDetails.mockResolvedValue(false);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetVbaKycStatusOverride.mockReset();
    mockUseSelector.mockImplementation((selector) =>
      selector(undefined as never),
    );
    mockHydrateVbaOnboarding.mockResolvedValue({} as VbaOnboardingSnapshot);
    mockSubscribeVbaAccountDetailsViewed.mockReturnValue(
      mockUnsubscribeDetailsViewed,
    );
  });

  it('does not hit the network on load', async () => {
    setupSelectors();

    renderHook(() => useVbaHomeCard());
    // Let the local storage reads settle so their state updates stay in act().
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockHydrateVbaOnboarding).not.toHaveBeenCalled();
  });

  it('resolves the card from Redux state', async () => {
    setupSelectors({
      sessionStatus: makeSession(),
    });

    const { result } = renderHook(() => useVbaHomeCard());
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current).toEqual({ type: 'kyc_pending' });
  });

  it('honors the dev KYC status override for the card decision', async () => {
    mockGetVbaKycStatusOverride.mockReturnValue('rejected');
    setupSelectors({
      sessionStatus: makeSession({
        finalStatus: 'pending',
        kycStatus: 'new',
      }),
    });

    const { result } = renderHook(() => useVbaHomeCard());
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current).toEqual({ type: 'kyc_decision' });
  });

  it('honors a retry dev KYC status override as the needs-more-info card', async () => {
    mockGetVbaKycStatusOverride.mockReturnValue('retry');
    setupSelectors({
      sessionStatus: makeSession({
        finalStatus: 'pending',
        kycStatus: 'new',
      }),
    });

    const { result } = renderHook(() => useVbaHomeCard());
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current).toEqual({ type: 'kyc_retry' });
  });

  it('treats local vendor terms as not accepted while loading, then flips once accepted', async () => {
    setupSelectors();

    let resolveTerms: (accepted: boolean) => void = () => undefined;
    mockHasAcceptedVbaVendorTerms.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveTerms = resolve;
        }),
    );

    const { result } = renderHook(() => useVbaHomeCard());
    expect(result.current).toEqual({ type: 'get_started' });

    await act(async () => {
      resolveTerms(true);
    });

    await waitFor(() => {
      expect(result.current).toEqual({ type: 'finish_verification' });
    });
    expect(mockHasAcceptedVbaVendorTerms).toHaveBeenCalledWith(WALLET);
  });

  it('keeps get_started when local terms resolve as not accepted', async () => {
    setupSelectors();

    const { result } = renderHook(() => useVbaHomeCard());
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current).toEqual({ type: 'get_started' });
  });

  it('re-reads local terms and resets to not accepted when the wallet changes', async () => {
    mockHasAcceptedVbaVendorTerms
      .mockResolvedValueOnce(true) // WALLET
      .mockResolvedValueOnce(false); // OTHER_WALLET
    setupSelectors();

    const { result, rerender } = renderHook(() => useVbaHomeCard());
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toEqual({ type: 'finish_verification' });

    mockSelectSelectedVbaWalletAddress.mockReturnValue(OTHER_WALLET);
    rerender();

    // New wallet: treated as not accepted while the fresh read is in flight.
    expect(result.current).toEqual({ type: 'get_started' });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toEqual({ type: 'get_started' });
    expect(mockHasAcceptedVbaVendorTerms).toHaveBeenNthCalledWith(1, WALLET);
    expect(mockHasAcceptedVbaVendorTerms).toHaveBeenNthCalledWith(
      2,
      OTHER_WALLET,
    );
  });

  describe('account details viewed flag', () => {
    const readyAccount = {
      hasUsableAutoramp: true,
      sessionStatus: makeSession({
        finalStatus: 'approved',
        kycStatus: 'approved',
      }),
    };

    it('hides account_is_ready while the flag loads, then shows it when details were never viewed', async () => {
      setupSelectors(readyAccount);
      let resolveViewed: (viewed: boolean) => void = () => undefined;
      mockHasViewedVbaAccountDetails.mockImplementation(
        () =>
          new Promise<boolean>((resolve) => {
            resolveViewed = resolve;
          }),
      );

      const { result } = renderHook(() => useVbaHomeCard());
      expect(result.current).toEqual({ type: 'none' });

      await act(async () => {
        resolveViewed(false);
      });

      expect(result.current).toEqual({ type: 'account_is_ready' });
      expect(mockHasViewedVbaAccountDetails).toHaveBeenCalledWith(WALLET);
    });

    it('keeps account_is_ready hidden when details were already viewed', async () => {
      setupSelectors(readyAccount);
      mockHasViewedVbaAccountDetails.mockResolvedValue(true);

      const { result } = renderHook(() => useVbaHomeCard());
      await act(async () => {
        await Promise.resolve();
      });

      expect(result.current).toEqual({ type: 'none' });
    });

    it('falls back to showing account_is_ready when the flag read fails', async () => {
      setupSelectors(readyAccount);
      mockHasViewedVbaAccountDetails.mockRejectedValue(new Error('read'));
      const loggerSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      const { result } = renderHook(() => useVbaHomeCard());
      await act(async () => {
        await Promise.resolve();
      });

      expect(result.current).toEqual({ type: 'account_is_ready' });
      expect(loggerSpy).toHaveBeenCalled();
      loggerSpy.mockRestore();
    });

    it('hides account_is_ready as soon as the details screen records this wallet', async () => {
      setupSelectors(readyAccount);
      const { result } = renderHook(() => useVbaHomeCard());
      await act(async () => {
        await Promise.resolve();
      });
      expect(result.current).toEqual({ type: 'account_is_ready' });

      const listener = mockSubscribeVbaAccountDetailsViewed.mock.calls[0][0];
      act(() => {
        listener(OTHER_WALLET.toLowerCase());
      });
      expect(result.current).toEqual({ type: 'account_is_ready' });

      act(() => {
        listener(WALLET.toLowerCase());
      });
      expect(result.current).toEqual({ type: 'none' });
    });

    it('lets a mark that lands mid-read win over a stale not-viewed read', async () => {
      setupSelectors(readyAccount);
      let resolveViewed: (viewed: boolean) => void = () => undefined;
      mockHasViewedVbaAccountDetails.mockImplementation(
        () =>
          new Promise<boolean>((resolve) => {
            resolveViewed = resolve;
          }),
      );
      const { result } = renderHook(() => useVbaHomeCard());
      const listener = mockSubscribeVbaAccountDetailsViewed.mock.calls[0][0];

      act(() => {
        listener(WALLET.toLowerCase());
      });
      await act(async () => {
        resolveViewed(false);
      });

      expect(result.current).toEqual({ type: 'none' });
    });

    it('re-reads the flag per wallet and unsubscribes from the previous one', async () => {
      setupSelectors(readyAccount);
      mockHasViewedVbaAccountDetails
        .mockResolvedValueOnce(true) // WALLET
        .mockResolvedValueOnce(false); // OTHER_WALLET

      const { result, rerender } = renderHook(() => useVbaHomeCard());
      await act(async () => {
        await Promise.resolve();
      });
      expect(result.current).toEqual({ type: 'none' });

      mockSelectSelectedVbaWalletAddress.mockReturnValue(OTHER_WALLET);
      rerender();
      await act(async () => {
        await Promise.resolve();
      });

      expect(result.current).toEqual({ type: 'account_is_ready' });
      expect(mockHasViewedVbaAccountDetails).toHaveBeenNthCalledWith(
        2,
        OTHER_WALLET,
      );
      expect(mockUnsubscribeDetailsViewed).toHaveBeenCalledTimes(1);
    });
  });
});

describe('useVbaHomeCardRefresh', () => {
  // The hook's `useCallback` result captured by the `useFocusEffect` mock.
  // Tests assert its identity to lock dependency lists.
  let storedFocusCallback: (() => undefined | (() => void)) | undefined;
  let isFocused = false;
  // Invoking `focusCallback` is the focus event. While focused, the mock
  // re-runs a replacement callback the moment its identity changes — React
  // Navigation's semantics, which are what make dependency-list regressions
  // (a mid-focus rerun firing a second GET) visible to these tests.
  const focusCallback = (): undefined | (() => void) => {
    isFocused = true;
    return storedFocusCallback?.();
  };

  const setupRefreshSelectors = ({
    isEligible = true,
    walletAddress = WALLET,
    sessionStatus = null,
  }: {
    isEligible?: boolean;
    walletAddress?: string | null;
    sessionStatus?: KycSessionStatus | null;
  } = {}) => {
    mockUseVbaEligibility.mockReturnValue(makeEligibility({ isEligible }));
    mockSelectSelectedVbaWalletAddress.mockReturnValue(walletAddress);
    // The refresh hook reads the session from Engine state at focus time.
    Engine.context.KycController.state.sessionStatus = sessionStatus;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    storedFocusCallback = undefined;
    isFocused = false;
    Engine.context.KycController.state.sessionStatus = null;
    mockClearState.mockImplementation(() => {
      Engine.context.KycController.state.sessionStatus = null;
    });
    mockUseSelector.mockImplementation((selector) =>
      selector(undefined as never),
    );
    mockUseFocusEffect.mockImplementation((callback) => {
      const next = callback as () => undefined | (() => void);
      const changed = storedFocusCallback !== next;
      storedFocusCallback = next;
      if (changed && isFocused) {
        next();
      }
    });
    // Unknown network takes the product default — never read as offline.
    mockUseNetworkTier.mockReturnValue(null);
    Engine.context.RampsController.state.autoramps = [];
    mockFetchSessionStatusOnce.mockResolvedValue(makeSession());
    Engine.context.KycController.state.sessionStatus = null;
  });

  it('does not fetch during initial render before focus', () => {
    setupRefreshSelectors({ sessionStatus: makeSession() });

    renderHook(() => useVbaHomeCardRefresh());

    expect(mockFetchSessionStatusOnce).not.toHaveBeenCalled();
    expect(mockHydrateVbaOnboarding).not.toHaveBeenCalled();
  });

  it('fetches the stored session status once with its session id on focus', () => {
    setupRefreshSelectors({ sessionStatus: makeSession() });

    renderHook(() => useVbaHomeCardRefresh());
    focusCallback();

    expect(mockFetchSessionStatusOnce).toHaveBeenCalledTimes(1);
    expect(mockFetchSessionStatusOnce).toHaveBeenCalledWith('session-1');
    expect(mockHydrateVbaOnboarding).not.toHaveBeenCalled();
  });

  it('fetches once per focus: the next focus may fetch again', async () => {
    setupRefreshSelectors({ sessionStatus: makeSession() });

    renderHook(() => useVbaHomeCardRefresh());
    await act(async () => {
      focusCallback();
    });
    await act(async () => {
      focusCallback();
    });

    expect(mockFetchSessionStatusOnce).toHaveBeenCalledTimes(2);
  });

  it('makes no VBA request when the eligibility gate fails (flag or region)', () => {
    setupRefreshSelectors({ isEligible: false, sessionStatus: makeSession() });

    renderHook(() => useVbaHomeCardRefresh());
    focusCallback();

    expect(mockFetchSessionStatusOnce).not.toHaveBeenCalled();
    expect(mockHydrateVbaOnboarding).not.toHaveBeenCalled();
  });

  it('makes no VBA request while the geo lookup is still loading', () => {
    mockUseVbaEligibility.mockReturnValue(
      makeEligibility({ isEligible: false, isLoading: true }),
    );
    mockSelectSelectedVbaWalletAddress.mockReturnValue(WALLET);
    mockSelectKycSessionStatus.mockReturnValue(makeSession());

    renderHook(() => useVbaHomeCardRefresh());
    focusCallback();

    expect(mockFetchSessionStatusOnce).not.toHaveBeenCalled();
  });

  it('makes no VBA request without a selected wallet', () => {
    setupRefreshSelectors({
      sessionStatus: makeSession(),
      walletAddress: null,
    });

    renderHook(() => useVbaHomeCardRefresh());
    focusCallback();

    expect(mockFetchSessionStatusOnce).not.toHaveBeenCalled();
  });

  it('makes no VBA request without a persisted session', () => {
    setupRefreshSelectors({ sessionStatus: null });

    renderHook(() => useVbaHomeCardRefresh());
    focusCallback();

    expect(mockFetchSessionStatusOnce).not.toHaveBeenCalled();
    expect(mockHydrateVbaOnboarding).not.toHaveBeenCalled();
  });

  it.each(['approved', 'rejected', 'retry'])(
    'makes no session GET for a terminal stored status (%s)',
    (finalStatus) => {
      setupRefreshSelectors({
        sessionStatus: makeSession({ finalStatus }),
      });

      renderHook(() => useVbaHomeCardRefresh());
      focusCallback();

      expect(mockFetchSessionStatusOnce).not.toHaveBeenCalled();
    },
  );

  it('makes no VBA request when the network is known to be offline', () => {
    mockUseNetworkTier.mockReturnValue('NONE');
    setupRefreshSelectors({ sessionStatus: makeSession() });

    renderHook(() => useVbaHomeCardRefresh());
    focusCallback();

    expect(mockFetchSessionStatusOnce).not.toHaveBeenCalled();
  });

  it('fetches on the next focus after the network recovers, not mid-focus', () => {
    mockUseNetworkTier.mockReturnValue('NONE');
    setupRefreshSelectors({ sessionStatus: makeSession() });
    const { rerender } = renderHook(() => useVbaHomeCardRefresh());
    const storedCallbackBefore = storedFocusCallback;
    focusCallback();

    expect(mockFetchSessionStatusOnce).not.toHaveBeenCalled();

    // A tier change alone must not re-arm the refresh: the gate reads the
    // latest tier at call time, and the GET waits for the next focus.
    mockUseNetworkTier.mockReturnValue(null);
    rerender();

    // The tier is not a dependency: the focus callback identity is stable, so
    // React Navigation's rerun-on-callback-change semantics cannot refire the
    // GET mid-focus. If networkTier re-enters the dependency list, the new
    // callback identity fails this assertion.
    expect(storedFocusCallback).toBe(storedCallbackBefore);
    expect(mockFetchSessionStatusOnce).not.toHaveBeenCalled();

    focusCallback();

    expect(mockFetchSessionStatusOnce).toHaveBeenCalledTimes(1);
    expect(mockFetchSessionStatusOnce).toHaveBeenCalledWith('session-1');
  });

  it('fetches on the rerender when the user becomes eligible while already focused', () => {
    setupRefreshSelectors({ isEligible: false, sessionStatus: makeSession() });
    const { rerender } = renderHook(() => useVbaHomeCardRefresh());
    focusCallback();

    expect(mockFetchSessionStatusOnce).not.toHaveBeenCalled();

    // Eligibility is a dependency on purpose: the geo lookup resolving
    // mid-focus builds a new callback, React Navigation runs it at once, and
    // the card catches up without waiting for the next focus. Reading
    // `isEligible` through a ref (like the tier) would keep the identity
    // stable, skip this run, and leave the card stale on the cold open.
    mockUseVbaEligibility.mockReturnValue(makeEligibility());
    rerender();

    expect(mockFetchSessionStatusOnce).toHaveBeenCalledTimes(1);
    expect(mockFetchSessionStatusOnce).toHaveBeenCalledWith('session-1');
  });

  it('stays one GET when the fetched status writes mid-focus', async () => {
    const stored = makeSession({ finalStatus: 'new' });
    const fetched = makeSession({ finalStatus: 'pending' });
    mockFetchSessionStatusOnce.mockImplementation(async () => {
      // The real controller writes the resolved session onto its state.
      Engine.context.KycController.state.sessionStatus = fetched;
      return fetched;
    });
    setupRefreshSelectors({ sessionStatus: stored });
    const { rerender } = renderHook(() => useVbaHomeCardRefresh());

    await act(async () => {
      focusCallback();
      // The write lands while Money home stays focused. The gate reads the
      // session from Engine state at call time — not from a dependency — so
      // the write must not rebuild the callback and refire the GET.
      rerender();
    });

    expect(mockFetchSessionStatusOnce).toHaveBeenCalledTimes(1);
    expect(mockFetchSessionStatusOnce).toHaveBeenCalledWith('session-1');
  });

  it('starts no polling loop after the one-shot fetch', () => {
    jest.useFakeTimers();
    try {
      setupRefreshSelectors({ sessionStatus: makeSession() });

      renderHook(() => useVbaHomeCardRefresh());
      focusCallback();
      // Outlive the KYC 15s poll cadence.
      jest.advanceTimersByTime(45_000);

      expect(mockFetchSessionStatusOnce).toHaveBeenCalledTimes(1);
      expect(mockStartSessionStatusPolling).not.toHaveBeenCalled();
      expect(mockRefreshSessionStatus).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('logs and swallows a failed session fetch', async () => {
    const errorSpy = jest
      .spyOn(Logger, 'error')
      .mockImplementation(() => undefined);
    const failure = new Error('session status fetch failed');
    mockFetchSessionStatusOnce.mockRejectedValue(failure);
    setupRefreshSelectors({ sessionStatus: makeSession() });

    renderHook(() => useVbaHomeCardRefresh());
    await act(async () => {
      focusCallback();
    });

    expect(errorSpy).toHaveBeenCalledWith(
      failure,
      expect.objectContaining({
        tags: expect.objectContaining({ feature: 'money-home' }),
        context: expect.objectContaining({
          name: 'useVbaHomeCardRefresh',
          data: { walletAddress: WALLET },
        }),
      }),
    );
    errorSpy.mockRestore();
  });

  it('clears stale KYC state instead of logging when the session GET 404s', async () => {
    const errorSpy = jest
      .spyOn(Logger, 'error')
      .mockImplementation(() => undefined);
    const notFound = Object.assign(new Error('session not found'), {
      httpStatus: 404,
    });
    mockFetchSessionStatusOnce.mockRejectedValue(notFound);
    setupRefreshSelectors({ sessionStatus: makeSession() });

    renderHook(() => useVbaHomeCardRefresh());
    await act(async () => {
      focusCallback();
    });

    expect(mockClearState).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();

    // The cleared state is gone: a refocus must not send another GET.
    focusCallback();
    expect(mockFetchSessionStatusOnce).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });
});

describe('useVbaAccountDiscovery', () => {
  let storedFocusCallback: (() => undefined | (() => void)) | undefined;
  let storedCleanup: (() => void) | undefined;
  let isFocused = false;
  const mockDispatch = jest.fn();
  const mockGetState = jest.fn();

  const focusCallback = (): void => {
    isFocused = true;
    const cleanup = storedFocusCallback?.();
    storedCleanup = typeof cleanup === 'function' ? cleanup : undefined;
  };

  const blurCallback = (): void => {
    isFocused = false;
    storedCleanup?.();
    storedCleanup = undefined;
  };

  const setupDiscovery = ({
    isEligible = true,
    walletAddress = WALLET,
    isUnlocked = true,
    isSignedIn = true,
    isBasicFunctionalityEnabled = true,
    shouldShowSplash = true,
  }: {
    isEligible?: boolean;
    walletAddress?: string | null;
    isUnlocked?: boolean;
    isSignedIn?: boolean;
    isBasicFunctionalityEnabled?: boolean;
    shouldShowSplash?: boolean;
  } = {}): void => {
    mockUseVbaEligibility.mockReturnValue(makeEligibility({ isEligible }));
    mockSelectSelectedVbaWalletAddress.mockReturnValue(walletAddress);
    mockSelectIsUnlocked.mockReturnValue(isUnlocked);
    mockSelectIsSignedIn.mockReturnValue(isSignedIn);
    mockSelectBasicFunctionalityEnabled.mockReturnValue(
      isBasicFunctionalityEnabled,
    );
    mockShouldShowVbaSplashForState.mockReturnValue(shouldShowSplash);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    resetVbaAccountDiscoveryForTests();
    storedFocusCallback = undefined;
    storedCleanup = undefined;
    isFocused = false;
    mockGetState.mockReturnValue({ stateMarker: 'test-store' });
    mockUseStore.mockReturnValue({
      getState: mockGetState,
      dispatch: mockDispatch,
    } as unknown as ReturnType<typeof useStore>);
    mockUseSelector.mockImplementation((selector) => selector({}));
    mockUseFocusEffect.mockImplementation((callback) => {
      const next = callback as () => undefined | (() => void);
      const changed = storedFocusCallback !== next;
      storedFocusCallback = next;
      if (changed && isFocused) {
        storedCleanup?.();
        const cleanup = next();
        storedCleanup = typeof cleanup === 'function' ? cleanup : undefined;
      }
    });
    mockUseNetworkTier.mockReturnValue(null);
    mockGetSessionStatusForVendor.mockResolvedValue(null);
  });

  afterEach(() => {
    resetVbaAccountDiscoveryForTests();
  });

  it('does not query during initial render before focus', () => {
    setupDiscovery();

    renderHook(() => useVbaAccountDiscovery());

    expect(mockGetSessionStatusForVendor).not.toHaveBeenCalled();
  });

  it('dispatches setVbaSplashSeen(true) when all gates pass and a session exists', async () => {
    setupDiscovery();
    mockGetSessionStatusForVendor.mockResolvedValue(makeSession());

    renderHook(() => useVbaAccountDiscovery());
    await act(async () => {
      focusCallback();
    });

    expect(mockGetSessionStatusForVendor).toHaveBeenCalledTimes(1);
    expect(mockGetSessionStatusForVendor).toHaveBeenCalledWith(VBA_KYC_VENDOR);
    expect(mockShouldShowVbaSplashForState).toHaveBeenCalledWith({
      stateMarker: 'test-store',
    });
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(setVbaSplashSeen(true));
  });

  it.each([
    ['ineligible', { isEligible: false }],
    ['no selected wallet', { walletAddress: null }],
    ['locked', { isUnlocked: false }],
    ['signed out', { isSignedIn: false }],
    ['Basic Functionality off', { isBasicFunctionalityEnabled: false }],
    ['splash already seen', { shouldShowSplash: false }],
  ])('skips the lookup when %s', (_label, overrides) => {
    setupDiscovery(overrides);

    renderHook(() => useVbaAccountDiscovery());
    focusCallback();

    expect(mockGetSessionStatusForVendor).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('skips the lookup when the network tier is NONE', () => {
    mockUseNetworkTier.mockReturnValue('NONE');
    setupDiscovery();

    renderHook(() => useVbaAccountDiscovery());
    focusCallback();

    expect(mockGetSessionStatusForVendor).not.toHaveBeenCalled();
  });

  it('remembers a null result per wallet regardless of casing and does not resend on repeat focus', async () => {
    setupDiscovery({ walletAddress: WALLET });
    mockGetSessionStatusForVendor.mockResolvedValue(null);

    const { rerender } = renderHook(() => useVbaAccountDiscovery());
    await act(async () => {
      focusCallback();
    });
    blurCallback();
    mockSelectSelectedVbaWalletAddress.mockReturnValue(WALLET.toLowerCase());
    rerender();
    await act(async () => {
      focusCallback();
    });

    expect(mockGetSessionStatusForVendor).toHaveBeenCalledTimes(1);
    expect(mockDispatch).not.toHaveBeenCalled();

    // A different wallet is not suppressed by the first wallet's 404.
    mockSelectSelectedVbaWalletAddress.mockReturnValue(OTHER_WALLET);
    await act(async () => {
      rerender();
    });

    expect(mockGetSessionStatusForVendor).toHaveBeenCalledTimes(2);
  });

  it('does nothing without logging Logger.error when the lookup rejects and retries next focus', async () => {
    const errorSpy = jest
      .spyOn(Logger, 'error')
      .mockImplementation(() => undefined);
    setupDiscovery();
    mockGetSessionStatusForVendor
      .mockRejectedValueOnce(new Error('transient 503'))
      .mockResolvedValueOnce(makeSession());

    renderHook(() => useVbaAccountDiscovery());
    await act(async () => {
      focusCallback();
    });

    expect(errorSpy).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();

    await act(async () => {
      blurCallback();
      focusCallback();
    });

    expect(mockGetSessionStatusForVendor).toHaveBeenCalledTimes(2);
    expect(mockDispatch).toHaveBeenCalledWith(setVbaSplashSeen(true));
    errorSpy.mockRestore();
  });

  it('shares one in-flight request per wallet across overlapping focuses', async () => {
    let resolveSession!: (value: KycSessionStatus | null) => void;
    mockGetSessionStatusForVendor.mockReturnValue(
      new Promise<KycSessionStatus | null>((resolve) => {
        resolveSession = resolve;
      }),
    );
    setupDiscovery();

    renderHook(() => useVbaAccountDiscovery());
    focusCallback();
    blurCallback();
    focusCallback();

    expect(mockGetSessionStatusForVendor).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSession(makeSession());
    });

    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(setVbaSplashSeen(true));
  });

  it('cancels side effects when cleaned up before the request settles', async () => {
    let resolveSession!: (value: KycSessionStatus | null) => void;
    mockGetSessionStatusForVendor.mockReturnValue(
      new Promise<KycSessionStatus | null>((resolve) => {
        resolveSession = resolve;
      }),
    );
    setupDiscovery();

    renderHook(() => useVbaAccountDiscovery());
    focusCallback();
    blurCallback();

    await act(async () => {
      resolveSession(makeSession());
    });

    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('retries on the next focus when a null lookup is cancelled before settling', async () => {
    let resolveFirst!: (value: KycSessionStatus | null) => void;
    mockGetSessionStatusForVendor
      .mockReturnValueOnce(
        new Promise<KycSessionStatus | null>((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockResolvedValueOnce(makeSession());
    setupDiscovery();

    renderHook(() => useVbaAccountDiscovery());
    focusCallback();
    blurCallback();

    await act(async () => {
      resolveFirst(null);
    });

    expect(mockDispatch).not.toHaveBeenCalled();

    await act(async () => {
      focusCallback();
    });

    expect(mockGetSessionStatusForVendor).toHaveBeenCalledTimes(2);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(setVbaSplashSeen(true));
  });

  it('runs once sign-in finishes while Money home is already focused', async () => {
    setupDiscovery({ isSignedIn: false });
    mockGetSessionStatusForVendor.mockResolvedValue(makeSession());

    const { rerender } = renderHook(() => useVbaAccountDiscovery());
    focusCallback();

    expect(mockGetSessionStatusForVendor).not.toHaveBeenCalled();

    mockSelectIsSignedIn.mockReturnValue(true);
    await act(async () => {
      rerender();
    });

    expect(mockGetSessionStatusForVendor).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(setVbaSplashSeen(true));
  });

  it('waits for the next focus after network recovery instead of refiring mid-focus', async () => {
    mockUseNetworkTier.mockReturnValue('NONE');
    setupDiscovery();
    mockGetSessionStatusForVendor.mockResolvedValue(makeSession());

    const { rerender } = renderHook(() => useVbaAccountDiscovery());
    const callbackBefore = storedFocusCallback;
    focusCallback();

    expect(mockGetSessionStatusForVendor).not.toHaveBeenCalled();

    mockUseNetworkTier.mockReturnValue(null);
    rerender();

    expect(storedFocusCallback).toBe(callbackBefore);
    expect(mockGetSessionStatusForVendor).not.toHaveBeenCalled();

    await act(async () => {
      focusCallback();
    });

    expect(mockGetSessionStatusForVendor).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(setVbaSplashSeen(true));
  });
});
