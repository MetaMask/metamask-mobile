import React from 'react';
import { AccessibilityInfo, TextInput } from 'react-native';
import { fireEvent, screen, waitFor, act } from '@testing-library/react-native';
import { renderScreen } from '../../../../../util/test/renderWithProvider';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { createMockUseAnalyticsHook } from '../../../../../util/test/analyticsMock';
import { AnalyticsEventBuilder } from '../../../../../util/analytics/AnalyticsEventBuilder';
import Logger from '../../../../../util/Logger';
import { setAvatarAccountType } from '../../../../../actions/settings';
import CardAuthentication from './CardAuthentication';
import Routes from '../../../../../constants/navigation/Routes';
import { CardAuthenticationSelectors } from './CardAuthentication.testIds';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { navigateWithDetails } from '../../../../../util/navigation/navUtils';
import { SCREEN_TRANSITION_FALLBACK_MS } from '../../../../hooks/useScreenTransitionComplete';
import { useCardAuth } from '../../hooks/useCardAuth';
import { useCardSignIn } from '../../hooks/useCardSignIn';
import {
  CardProviderError,
  CardProviderErrorCode,
  CardProviderIds,
  type CardAuthStep,
  type CardSignInResolution,
} from '../../../../../core/Engine/controllers/card-controller/provider-types';

jest.mock('../../../../../util/analytics/whenEngineReady', () => ({
  __esModule: true,
  default: jest.fn().mockResolvedValue(undefined),
}));

const mockSetUserLocation = jest.fn();
const mockSetSelectedCountry = jest.fn();
const mockGetSignInOptions = jest.fn().mockReturnValue([
  { providerId: CardProviderIds.Baanx, method: 'email_password' },
  { providerId: CardProviderIds.Immersve, method: 'siwe' },
]);
const mockGetSignInLink = jest.fn().mockReturnValue(null);
const mockLogout = jest.fn().mockResolvedValue(undefined);
const mockSetSelectedAccountGroup = jest.fn();
jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      AccountTreeController: {
        setSelectedAccountGroup: (...args: unknown[]) =>
          mockSetSelectedAccountGroup(...args),
      },
      CardController: {
        setUserLocation: (...args: unknown[]) => mockSetUserLocation(...args),
        setSelectedCountry: (...args: unknown[]) =>
          mockSetSelectedCountry(...args),
        getSignInOptions: (...args: unknown[]) => mockGetSignInOptions(...args),
        getSignInLink: (...args: unknown[]) => mockGetSignInLink(...args),
        logout: (...args: unknown[]) => mockLogout(...args),
      },
    },
  },
}));

jest.mock('../../../../../core/NavigationService', () => ({
  __esModule: true,
  default: {
    get navigation() {
      return { navigate: jest.fn(), goBack: jest.fn() };
    },
  },
}));

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    reset: jest.fn(),
    dispatch: jest.fn(),
    isFocused: () => true,
    addListener: jest.fn(() => jest.fn()),
  }),
  useRoute: () => ({ params: {} }),
}));

jest.mock('../../hooks/useCardAuth');
jest.mock('../../hooks/useCardSignIn');

const mockTrackEvent = jest.fn();
jest.mock('../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: jest.fn(),
}));

let mockIsMoneyAccountCountry = false;
jest.mock('../../hooks/useImmersveFundingChannel', () => {
  const actual = jest.requireActual('../../hooks/useImmersveFundingChannel');
  return {
    ...actual,
    useIsImmersveMoneyAccountCountry: () => mockIsMoneyAccountCountry,
  };
});

let mockPrimaryMoneyAccount: { address: string } | undefined;
jest.mock('../../../../../selectors/moneyAccountController', () => {
  const actual = jest.requireActual(
    '../../../../../selectors/moneyAccountController',
  );
  return {
    ...actual,
    selectPrimaryMoneyAccount: () => mockPrimaryMoneyAccount,
  };
});

const GB_REGION = {
  key: 'GB',
  name: 'United Kingdom',
  code: 'GB',
  currency: 'GBP',
  flag: '🇬🇧',
  canSignUp: false,
};

const US_REGION = {
  key: 'US',
  name: 'United States',
  code: 'US',
  canSignUp: true,
};

const FR_REGION = {
  key: 'FR',
  name: 'France',
  code: 'FR',
  canSignUp: false,
};

const MOCK_REGIONS = [GB_REGION, US_REGION, FR_REGION];

jest.mock('../../hooks/useRegions', () => ({
  __esModule: true,
  default: () => ({
    allRegions: MOCK_REGIONS,
    getRegionByCode: (code: string) =>
      MOCK_REGIONS.find((region) => region.key === code) ?? null,
    isLoading: false,
  }),
}));

let mockUkMigrationPhase: 'soft' | 'forced' = 'soft';
jest.mock('../../hooks/useCardUkMigrationState', () => ({
  useCardUkMigrationState: () => ({
    state: {
      phase: mockUkMigrationPhase,
      isActive: true,
      deadline: new Date('2026-09-30T23:59:59.999Z'),
    },
    refresh: jest.fn(),
  }),
}));

const mockPasswordlessFlag = { enabled: false };
jest.mock('../../../../../selectors/featureFlagController/card', () => ({
  ...jest.requireActual('../../../../../selectors/featureFlagController/card'),
  selectCardForgotPasswordFeatureEnabled: () => true,
  selectCardBaanxPasswordlessLoginEnabled: () => mockPasswordlessFlag.enabled,
}));

let mockGeoLocation = 'GB';
let mockOnRegionChange:
  | ((region: { key: string; name: string; code: string }) => void)
  | null = null;

jest.mock('../../../../../selectors/geolocationController', () => ({
  selectGeolocationLocation: () => mockGeoLocation,
}));

jest.mock('../../components/Onboarding/RegionSelectorModal', () => {
  const actual = jest.requireActual(
    '../../components/Onboarding/RegionSelectorModal',
  );
  return {
    ...actual,
    setOnValueChange: (
      callback: (region: { key: string; name: string; code: string }) => void,
    ) => {
      mockOnRegionChange = callback;
      actual.setOnValueChange(callback);
    },
  };
});

let mockSelectedAccount: { address: string; id: string } = {
  address: '0x1234567890123456789012345678901234567890',
  id: 'acct-selected',
};
const mockSelectAccountByScope = () => mockSelectedAccount;
jest.mock('../../../../../selectors/multichainAccounts/accounts', () => ({
  selectSelectedInternalAccountByScope: () => mockSelectAccountByScope,
}));

jest.mock('../../../../hooks/multichainAccounts/useAccountGroupName', () => ({
  useAccountGroupName: () => 'Account 1',
}));

jest.mock('../../../../Views/AccountSelector', () => ({
  createAccountSelectorNavDetails: jest.fn(() => [
    'AccountSelectorRoute',
    { screen: 'AccountSelector' },
  ]),
}));

jest.mock('../../../../../util/navigation/navUtils', () => ({
  navigateWithDetails: jest.fn(),
  createNavigationDetails: jest.fn(
    (name: string, screenName?: string) =>
      (params?: Record<string, unknown>) => [
        name,
        screenName ? { screen: screenName, params } : params,
      ],
  ),
}));

const mockUseCardAuth = useCardAuth as jest.MockedFunction<typeof useCardAuth>;
const mockUseCardSignIn = useCardSignIn as jest.MockedFunction<
  typeof useCardSignIn
>;

const mockInitiateMutateAsync = jest.fn();
const mockRequestEmailCode = jest.fn();
const mockSubmitMutateAsync = jest.fn();
const mockStepActionMutate = jest.fn();
const mockResetToLogin = jest.fn();
const mockRetry = jest.fn();
const mockVerifyAccount = jest.fn();
const mockSignInWithWallet = jest.fn();
const mockSelectOption = jest.fn();

const walletOption = {
  providerId: CardProviderIds.Immersve,
  method: 'siwe' as const,
};
const emailOption = {
  providerId: CardProviderIds.Baanx,
  method: 'email_password' as const,
};
const ADDR = '0x1234567890123456789012345678901234567890';
const OTHER_ADDR = '0x2222222222222222222222222222222222222222';

function cardAccountState(
  accounts: {
    id: string;
    address: string;
    name: string;
    groupId: string;
    groupName: string;
  }[],
) {
  return {
    AccountsController: {
      internalAccounts: {
        accounts: Object.fromEntries(
          accounts.map((account) => [
            account.id,
            {
              id: account.id,
              address: account.address,
              type: 'eip155:eoa',
              metadata: { name: account.name },
            },
          ]),
        ),
        selectedAccount: accounts[0]?.id ?? '',
      },
    },
    AccountTreeController: {
      accountTree: {
        wallets: {
          'wallet-1': {
            id: 'wallet-1',
            metadata: { name: 'Wallet' },
            groups: Object.fromEntries(
              accounts.map((account) => [
                account.groupId,
                {
                  id: account.groupId,
                  accounts: [account.id],
                  metadata: { name: account.groupName },
                },
              ]),
            ),
          },
        },
      },
    },
  };
}

function makeAuthReturn() {
  return {
    currentStep: { type: 'email_password' as const },
    initiate: {
      mutateAsync: mockInitiateMutateAsync,
      isPending: false,
      error: null,
      reset: jest.fn(),
    },
    submit: {
      mutateAsync: mockSubmitMutateAsync,
      isPending: false,
      error: null,
      reset: jest.fn(),
    },
    stepAction: {
      mutate: mockStepActionMutate,
      isPending: false,
      error: null,
      reset: jest.fn(),
    },
    requestEmailCode: {
      mutateAsync: mockRequestEmailCode,
      isPending: false,
      error: null,
      reset: jest.fn(),
    },
    resetToLogin: mockResetToLogin,
    getErrorMessage: (err: unknown) =>
      (err as Error)?.message ?? 'Unknown error',
  } as unknown as ReturnType<typeof useCardAuth>;
}

function setResolution(
  resolution: CardSignInResolution | null,
  isResolving = false,
) {
  mockUseCardSignIn.mockReturnValue({
    resolution,
    isResolving,
    retry: mockRetry,
    verifyAccount: mockVerifyAccount,
    signInWithWallet: mockSignInWithWallet,
    selectOption: mockSelectOption,
  });
}

function render(controllerState?: Record<string, unknown>) {
  return renderScreen(
    CardAuthentication,
    { name: Routes.CARD.AUTHENTICATION },
    {
      state: {
        engine: {
          backgroundState: {
            ...backgroundState,
            ...controllerState,
            CardController: {
              ...backgroundState.CardController,
              providerData: { baanx: { location: 'international' } },
            },
          },
        },
      },
    },
  );
}

jest.useFakeTimers({ advanceTimers: true });

jest
  .spyOn(AccessibilityInfo, 'announceForAccessibility')
  .mockReturnValue(undefined);

function signInFailures(): { properties: Record<string, unknown> }[] {
  return mockTrackEvent.mock.calls
    .map(
      (call) =>
        call[0] as { name?: string; properties?: Record<string, unknown> },
    )
    .filter(
      (event) => event?.name === MetaMetricsEvents.CARD_SIGN_IN_FAILED.category,
    )
    .map((event) => ({ properties: event.properties ?? {} }));
}

describe('CardAuthentication', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        trackEvent: mockTrackEvent,
        createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
      }),
    );
    mockPasswordlessFlag.enabled = false;
    mockGeoLocation = 'GB';
    mockOnRegionChange = null;
    mockUkMigrationPhase = 'soft';
    mockSelectedAccount = { address: ADDR, id: 'acct-selected' };
    mockUseCardAuth.mockReturnValue(makeAuthReturn());
    mockInitiateMutateAsync.mockResolvedValue(undefined);
    mockRequestEmailCode.mockResolvedValue(undefined);
    mockSubmitMutateAsync.mockResolvedValue({ done: true });
    mockVerifyAccount.mockResolvedValue('found');
    mockSignInWithWallet.mockResolvedValue(undefined);
    mockGetSignInLink.mockReturnValue(null);
    mockLogout.mockResolvedValue(undefined);
    mockIsMoneyAccountCountry = false;
    mockPrimaryMoneyAccount = undefined;
    setResolution({ kind: 'email', option: emailOption });
  });

  describe('R0 Resolving', () => {
    it('shows skeleton rows while resolving', () => {
      setResolution(null, true);
      render();

      expect(
        screen.getByTestId(CardAuthenticationSelectors.RESOLVING_SKELETON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
      ).toBeNull();
    });
  });

  describe('R1 Wallet', () => {
    it('locks the account row to the Money account', () => {
      mockIsMoneyAccountCountry = true;
      mockPrimaryMoneyAccount = { address: ADDR };
      setResolution({
        kind: 'wallet',
        option: walletOption,
        address: ADDR,
        source: 'record',
      });
      render();

      expect(screen.getByTestId('money-account-identity')).toBeOnTheScreen();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.ACCOUNT_SELECT),
      ).toBeOnTheScreen();
    });

    it('asks for a Money account without an email link on wallet sign-in', () => {
      mockIsMoneyAccountCountry = true;
      setResolution({
        kind: 'wallet',
        option: walletOption,
        address: ADDR,
        source: 'record',
      });
      render();

      expect(screen.getByTestId('money-account-required')).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          CardAuthenticationSelectors.MONEY_ACCOUNT_EMAIL_LINK,
        ),
      ).toBeNull();
    });

    it('shows the linked account and SIWE CTA', () => {
      setResolution({
        kind: 'wallet',
        option: walletOption,
        address: ADDR,
        source: 'record',
      });
      render();

      expect(
        screen.getByTestId(CardAuthenticationSelectors.ACCOUNT_SELECT),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
      ).toBeOnTheScreen();
      expect(screen.getByText('Sign in')).toBeOnTheScreen();
      expect(screen.queryByText(/isn't the account your card/i)).toBeNull();
      expect(
        screen.queryByText(/this is the account you set your card up with/i),
      ).toBeNull();
    });

    it('shows the account group name when the account name is empty', () => {
      mockSelectedAccount = { address: ADDR, id: 'acct-card' };
      setResolution({
        kind: 'wallet',
        option: walletOption,
        address: ADDR,
        source: 'record',
      });
      render(
        cardAccountState([
          {
            id: 'acct-card',
            address: ADDR,
            name: '',
            groupId: 'group-card',
            groupName: 'Holiday fund',
          },
        ]),
      );

      expect(screen.getByText('Holiday fund')).toBeOnTheScreen();
    });

    it('shows a later account pick after the linked account was selected', async () => {
      mockSelectedAccount = { address: ADDR, id: 'acct-card' };
      setResolution({
        kind: 'wallet',
        option: walletOption,
        address: ADDR,
        source: 'record',
      });
      const { store } = render(
        cardAccountState([
          {
            id: 'acct-card',
            address: ADDR,
            name: '',
            groupId: 'group-card',
            groupName: 'Holiday fund',
          },
          {
            id: 'acct-other',
            address: OTHER_ADDR,
            name: '',
            groupId: 'group-other',
            groupName: 'Everyday',
          },
        ]),
      );

      expect(screen.getByText('Holiday fund')).toBeOnTheScreen();

      mockSelectedAccount = { address: OTHER_ADDR, id: 'acct-other' };
      act(() => {
        store.dispatch(setAvatarAccountType('Blockies'));
      });

      expect(screen.getByText('Everyday')).toBeOnTheScreen();
      expect(screen.queryByText('Holiday fund')).toBeNull();

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(mockVerifyAccount).toHaveBeenCalledWith(
          OTHER_ADDR,
          walletOption,
        );
      });
      expect(mockSignInWithWallet).toHaveBeenCalledWith(
        expect.objectContaining({ address: OTHER_ADDR }),
      );
    });

    it('switches to the linked account group when another account is selected', () => {
      mockSelectedAccount = { address: OTHER_ADDR, id: 'acct-other' };
      setResolution({
        kind: 'wallet',
        option: walletOption,
        address: ADDR,
        source: 'record',
      });
      render(
        cardAccountState([
          {
            id: 'acct-card',
            address: ADDR,
            name: '',
            groupId: 'group-card',
            groupName: 'Holiday fund',
          },
        ]),
      );

      expect(mockSetSelectedAccountGroup).toHaveBeenCalledWith('group-card');
    });

    it('signs the shown linked account before the selection switches', async () => {
      mockSelectedAccount = { address: OTHER_ADDR, id: 'acct-other' };
      setResolution({
        kind: 'wallet',
        option: walletOption,
        address: ADDR,
        source: 'record',
      });
      render(
        cardAccountState([
          {
            id: 'acct-card',
            address: ADDR,
            name: '',
            groupId: 'group-card',
            groupName: 'Holiday fund',
          },
        ]),
      );

      expect(screen.getByText('Holiday fund')).toBeOnTheScreen();
      expect(mockSetSelectedAccountGroup).toHaveBeenCalledTimes(1);
      expect(mockSetSelectedAccountGroup).toHaveBeenCalledWith('group-card');

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(mockSignInWithWallet).toHaveBeenCalledWith(
          expect.objectContaining({ address: ADDR }),
        );
      });
      expect(mockVerifyAccount).not.toHaveBeenCalled();
      expect(mockSetSelectedAccountGroup).toHaveBeenCalledTimes(1);
    });

    it('verifies the wallet account once when Sign in is pressed twice', async () => {
      mockVerifyAccount.mockImplementation(() => new Promise(() => undefined));
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_WALLET),
      );

      const signInButton = screen.getByTestId(
        CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON,
      );

      await act(async () => {
        fireEvent.press(signInButton);
        fireEvent.press(signInButton);
      });

      expect(mockVerifyAccount).toHaveBeenCalledTimes(1);
    });

    it('shows the no_card banner when a manual wallet verify returns not_found', async () => {
      mockVerifyAccount.mockResolvedValue('not_found');
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_WALLET),
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(CardAuthenticationSelectors.BANNER),
        ).toBeOnTheScreen();
      });
      expect(screen.getByText(/couldn.t find your card/i)).toBeOnTheScreen();
      expect(mockSignInWithWallet).not.toHaveBeenCalled();
    });
  });

  describe('R2 Account missing', () => {
    it('shows the missing-account banner with choose/import actions', () => {
      setResolution({
        kind: 'wallet_account_missing',
        option: walletOption,
        address: ADDR,
      });
      render();

      expect(
        screen.getByTestId(CardAuthenticationSelectors.BANNER),
      ).toBeOnTheScreen();
      expect(screen.getByText(/isn.t on this device/i)).toBeOnTheScreen();
    });
  });

  describe('R3 Resume', () => {
    it('shows finish-updating progress and continue CTA', () => {
      setResolution({
        kind: 'resume',
        option: walletOption,
        address: ADDR,
        stage: 'identity',
      });
      render();

      expect(
        screen.getByTestId(CardAuthenticationSelectors.RESUME_PROGRESS),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.RESUME_SOFT_LINK),
      ).toBeOnTheScreen();
    });

    it('shows identity as the current step while it is still in progress', () => {
      setResolution({
        kind: 'resume',
        option: walletOption,
        address: ADDR,
        stage: 'identity',
      });
      render();

      expect(screen.getByText('Verify your identity')).toBeOnTheScreen();
      expect(screen.queryByText('Identity verified')).toBeNull();
    });

    it('shows identity as verified once spending setup is the current step', () => {
      setResolution({
        kind: 'resume',
        option: walletOption,
        address: ADDR,
        stage: 'spending',
      });
      render();

      expect(screen.getByText('Identity verified')).toBeOnTheScreen();
      expect(screen.queryByText('Verify your identity')).toBeNull();
    });

    it('does not claim identity is verified when the stage is unknown', () => {
      setResolution({
        kind: 'resume',
        option: walletOption,
        address: ADDR,
        stage: null,
      });
      render();

      expect(screen.getByText('Verify your identity')).toBeOnTheScreen();
      expect(screen.queryByText('Identity verified')).toBeNull();
    });

    it('reveals the email form from the soft link', () => {
      setResolution({
        kind: 'resume',
        option: walletOption,
        address: ADDR,
        stage: 'spending',
      });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.RESUME_SOFT_LINK),
      );

      expect(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
      ).toBeOnTheScreen();
    });

    it('shows the pinned account when another account is selected', () => {
      mockSelectedAccount = { address: OTHER_ADDR, id: 'acct-other' };
      setResolution({
        kind: 'resume',
        option: walletOption,
        address: ADDR,
        stage: 'identity',
      });
      render(
        cardAccountState([
          {
            id: 'acct-card',
            address: ADDR,
            name: '',
            groupId: 'group-card',
            groupName: 'Holiday fund',
          },
          {
            id: 'acct-other',
            address: OTHER_ADDR,
            name: 'Everyday',
            groupId: 'group-other',
            groupName: 'Everyday',
          },
        ]),
      );

      expect(screen.getByText('Holiday fund')).toBeOnTheScreen();
      expect(screen.queryByText('Everyday')).toBeNull();
    });

    it('signs the pinned account without checking the other selection', async () => {
      mockSelectedAccount = { address: OTHER_ADDR, id: 'acct-other' };
      setResolution({
        kind: 'resume',
        option: walletOption,
        address: ADDR,
        stage: 'identity',
      });
      render(
        cardAccountState([
          {
            id: 'acct-card',
            address: ADDR,
            name: '',
            groupId: 'group-card',
            groupName: 'Holiday fund',
          },
        ]),
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(mockSignInWithWallet).toHaveBeenCalledWith(
          expect.objectContaining({ address: ADDR }),
        );
      });
      expect(mockVerifyAccount).not.toHaveBeenCalled();
    });
  });

  describe('R4 Email', () => {
    it('renders email and password fields for a single email option', () => {
      setResolution({ kind: 'email', option: emailOption });
      render();

      expect(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.PASSWORD_FIELD),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(CardAuthenticationSelectors.FORK_CONTAINER),
      ).toBeNull();
      expect(
        screen.getByTestId(
          CardAuthenticationSelectors.PASSWORD_VISIBILITY_TOGGLE,
        ),
      ).toHaveProp('accessibilityLabel', 'Show password');

      fireEvent.press(
        screen.getByTestId(
          CardAuthenticationSelectors.PASSWORD_VISIBILITY_TOGGLE,
        ),
      );

      expect(
        screen.getByTestId(
          CardAuthenticationSelectors.PASSWORD_VISIBILITY_TOGGLE,
        ),
      ).toHaveProp('accessibilityLabel', 'Hide password');
    });

    it('requests and submits an email code when passwordless login is enabled', async () => {
      mockPasswordlessFlag.enabled = true;
      setResolution({ kind: 'email', option: emailOption });
      render();

      expect(
        screen.queryByTestId(CardAuthenticationSelectors.PASSWORD_FIELD),
      ).toBeNull();
      expect(
        screen.queryByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
      ).toBeNull();
      expect(screen.getByText('Email me a code')).toBeOnTheScreen();
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        ' user@example.com ',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(mockInitiateMutateAsync).toHaveBeenCalledWith('international');
      });
      expect(mockRequestEmailCode).toHaveBeenCalledWith('user@example.com');
      expect(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_RESEND),
      ).toBeOnTheScreen();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '12345',
      );
      expect(mockSubmitMutateAsync).not.toHaveBeenCalled();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '123456',
      );
      expect(screen.getByText('Sign in')).toBeOnTheScreen();

      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenCalledWith({
          type: 'email_code',
          email: 'user@example.com',
          code: '123456',
        });
      });
    });

    it('asks for a new email code after going back to login', async () => {
      mockPasswordlessFlag.enabled = true;
      const auth = makeAuthReturn();
      let step: { type: 'otp' | 'email_password'; destination?: string } = {
        type: 'email_password',
      };
      mockUseCardAuth.mockImplementation(
        () =>
          ({
            ...auth,
            currentStep: step,
          }) as ReturnType<typeof useCardAuth>,
      );
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '123456',
      );
      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenCalledWith({
          type: 'email_code',
          email: 'user@example.com',
          code: '123456',
        });
      });

      step = { type: 'otp', destination: '+1555****90' };
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1000);
      });
      step = { type: 'email_password' };
      fireEvent.press(
        screen.getByTestId(
          CardAuthenticationSelectors.OTP_BACK_TO_LOGIN_BUTTON,
        ),
      );

      expect(
        screen.queryByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
      ).toBeNull();
      expect(screen.getByText('Email me a code')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });
      expect(mockRequestEmailCode).toHaveBeenCalledTimes(2);
      expect(mockRequestEmailCode).toHaveBeenLastCalledWith('user@example.com');
    });

    it('does not show the code field when the email changes before the request finishes', async () => {
      mockPasswordlessFlag.enabled = true;
      let finishRequest: () => void = () => undefined;
      mockRequestEmailCode.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            finishRequest = () => {
              resolve();
            };
          }),
      );
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );
      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
      );

      await waitFor(() => {
        expect(mockRequestEmailCode).toHaveBeenCalledWith('user@example.com');
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'other@example.com',
      );
      await act(async () => {
        finishRequest();
      });

      expect(
        screen.queryByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
      ).toBeNull();
      expect(screen.getByText('Email me a code')).toBeOnTheScreen();
    });

    it('clears a sent email code when the country changes', async () => {
      mockPasswordlessFlag.enabled = true;
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });
      expect(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
      ).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.COUNTRY_SELECT),
      );
      act(() => {
        mockOnRegionChange?.({ key: 'US', name: 'United States', code: 'US' });
      });

      expect(
        screen.queryByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
      ).toBeNull();
      expect(screen.getByText('Email me a code')).toBeOnTheScreen();
    });

    it('drops a code request error that arrives after the email changes', async () => {
      mockPasswordlessFlag.enabled = true;
      const networkError = new CardProviderError(
        CardProviderErrorCode.Network,
        'Network error. Check your connection and try again.',
      );
      const requestError = { current: null as CardProviderError | null };
      const resetRequest = jest.fn(() => {
        requestError.current = null;
      });
      let failRequest: () => void = () => undefined;
      mockRequestEmailCode.mockImplementation(
        () =>
          new Promise((_resolve, reject) => {
            failRequest = () => {
              requestError.current = networkError;
              reject(networkError);
            };
          }),
      );
      mockUseCardAuth.mockReturnValue({
        ...makeAuthReturn(),
        requestEmailCode: {
          mutateAsync: mockRequestEmailCode,
          isPending: false,
          get error() {
            return requestError.current;
          },
          reset: resetRequest,
        },
      } as unknown as ReturnType<typeof useCardAuth>);
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );
      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
      );
      await waitFor(() => {
        expect(mockRequestEmailCode).toHaveBeenCalledWith('user@example.com');
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'other@example.com',
      );
      await act(async () => {
        failRequest();
      });

      expect(resetRequest).toHaveBeenCalled();
      expect(
        screen.queryByTestId(CardAuthenticationSelectors.LOGIN_ERROR_TEXT),
      ).toBeNull();
    });

    it('clears a rejected code error when the country changes', async () => {
      mockPasswordlessFlag.enabled = true;
      const invalidCredentials = new CardProviderError(
        CardProviderErrorCode.InvalidCredentials,
        'Invalid login details',
      );
      const authError = { current: null as CardProviderError | null };
      mockSubmitMutateAsync.mockImplementation(async () => {
        authError.current = invalidCredentials;
        throw invalidCredentials;
      });
      mockUseCardAuth.mockReturnValue({
        ...makeAuthReturn(),
        submit: {
          mutateAsync: mockSubmitMutateAsync,
          isPending: false,
          get error() {
            return authError.current;
          },
          reset: jest.fn(() => {
            authError.current = null;
          }),
        },
      } as unknown as ReturnType<typeof useCardAuth>);
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '123456',
      );
      await waitFor(() => {
        expect(screen.getByText('Incorrect code, try again')).toBeOnTheScreen();
      });
      expect(
        screen.getByTestId(CardAuthenticationSelectors.LOGIN_ERROR_TEXT),
      ).toHaveProp('accessibilityLiveRegion', 'polite');
      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
        'Incorrect code, try again',
      );

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.COUNTRY_SELECT),
      );
      act(() => {
        mockOnRegionChange?.({ key: 'US', name: 'United States', code: 'US' });
      });

      await waitFor(() => {
        expect(screen.queryByText('Incorrect code, try again')).toBeNull();
      });
      expect(screen.getByText('Email me a code')).toBeOnTheScreen();
    });

    it('clears the used email code after a resend succeeds', async () => {
      mockPasswordlessFlag.enabled = true;
      const invalidCredentials = new CardProviderError(
        CardProviderErrorCode.InvalidCredentials,
        'Invalid login details',
      );
      mockSubmitMutateAsync
        .mockRejectedValueOnce(invalidCredentials)
        .mockResolvedValueOnce({ done: true });
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '123456',
      );
      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenCalledTimes(1);
      });

      for (let second = 0; second < 60; second += 1) {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(1000);
        });
      }
      fireEvent.press(screen.getByText('Resend it'));
      await waitFor(() => {
        expect(
          screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD).props
            .value,
        ).toBe('');
      });

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '123456',
      );
      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenLastCalledWith({
          type: 'email_code',
          email: 'user@example.com',
          code: '123456',
        });
      });
      expect(mockSubmitMutateAsync).toHaveBeenCalledTimes(2);
    });

    it('waits for an in-flight email-code sign-in before submitting an edited code', async () => {
      mockPasswordlessFlag.enabled = true;
      const invalidCredentials = new CardProviderError(
        CardProviderErrorCode.InvalidCredentials,
        'Invalid login details',
      );
      let rejectFirstLogin: () => void = () => undefined;
      mockSubmitMutateAsync.mockImplementation(() => {
        if (mockSubmitMutateAsync.mock.calls.length === 1) {
          return new Promise((_resolve, reject) => {
            rejectFirstLogin = () => {
              reject(invalidCredentials);
            };
          });
        }
        return Promise.resolve({ done: true });
      });
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '123456',
      );
      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenCalledTimes(1);
      });

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '654321',
      );
      expect(mockSubmitMutateAsync).toHaveBeenCalledTimes(1);

      await act(async () => {
        rejectFirstLogin();
      });
      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenLastCalledWith({
          type: 'email_code',
          email: 'user@example.com',
          code: '654321',
        });
      });
      expect(mockSubmitMutateAsync).toHaveBeenCalledTimes(2);
    });

    it('keeps the original email code when authenticator sign-in follows an edited attempt', async () => {
      mockPasswordlessFlag.enabled = true;
      const auth = makeAuthReturn();
      let setAuthStep: (step: CardAuthStep) => void = () => undefined;
      mockUseCardAuth.mockImplementation(() => {
        const [step, setStep] = React.useState<CardAuthStep>(auth.currentStep);
        setAuthStep = setStep;
        return {
          ...auth,
          currentStep: step,
        } as ReturnType<typeof useCardAuth>;
      });
      let finishFirstLogin: (value: unknown) => void = () => undefined;
      mockSubmitMutateAsync.mockImplementation(() => {
        if (mockSubmitMutateAsync.mock.calls.length === 1) {
          return new Promise((resolve) => {
            finishFirstLogin = resolve;
          });
        }
        return Promise.resolve({ done: true });
      });
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '123456',
      );
      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenCalledTimes(1);
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '654321',
      );

      await act(async () => {
        finishFirstLogin({
          nextStep: {
            type: 'otp',
            destination: 'user@example.com',
            mode: 'TOTP',
          },
        });
      });
      expect(mockSubmitMutateAsync).toHaveBeenCalledTimes(1);

      act(() => {
        setAuthStep({
          type: 'otp',
          destination: 'user@example.com',
          mode: 'TOTP',
        });
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.OTP_CODE_FIELD),
        '111111',
      );

      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenLastCalledWith({
          type: 'email_code',
          email: 'user@example.com',
          code: '123456',
          otpCode: '111111',
        });
      });
      expect(mockSubmitMutateAsync).toHaveBeenCalledTimes(2);
    });

    it('submits a code typed while a resend fails', async () => {
      mockPasswordlessFlag.enabled = true;
      const networkError = new CardProviderError(
        CardProviderErrorCode.Network,
        'Network error. Check your connection and try again.',
      );
      let failResend: () => void = () => undefined;
      mockRequestEmailCode.mockImplementation(() => {
        if (mockRequestEmailCode.mock.calls.length === 1) {
          return Promise.resolve();
        }
        return new Promise((_resolve, reject) => {
          failResend = () => {
            reject(networkError);
          };
        });
      });
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });
      for (let second = 0; second < 60; second += 1) {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(1000);
        });
      }
      fireEvent.press(screen.getByText('Resend it'));
      await waitFor(() => {
        expect(mockRequestEmailCode).toHaveBeenCalledTimes(2);
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '123456',
      );
      expect(mockSubmitMutateAsync).not.toHaveBeenCalled();

      await act(async () => {
        failResend();
      });

      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenCalledWith({
          type: 'email_code',
          email: 'user@example.com',
          code: '123456',
        });
      });
    });

    it('keeps sign in enabled after a rejected email code', async () => {
      mockPasswordlessFlag.enabled = true;
      const invalidCredentials = new CardProviderError(
        CardProviderErrorCode.InvalidCredentials,
        'Invalid login details',
      );
      const authError = { current: null as CardProviderError | null };
      mockSubmitMutateAsync.mockImplementation(async () => {
        authError.current = invalidCredentials;
        throw invalidCredentials;
      });
      mockUseCardAuth.mockReturnValue({
        ...makeAuthReturn(),
        submit: {
          mutateAsync: mockSubmitMutateAsync,
          isPending: false,
          get error() {
            return authError.current;
          },
          reset: jest.fn(() => {
            authError.current = null;
          }),
        },
      } as unknown as ReturnType<typeof useCardAuth>);
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '123456',
      );

      await waitFor(() => {
        expect(
          screen.getByTestId(CardAuthenticationSelectors.BANNER),
        ).toBeOnTheScreen();
      });
      expect(screen.getByText('Incorrect code, try again')).toBeOnTheScreen();
      expect(
        screen.getByText('Check the code and try again.'),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/password/i)).toBeNull();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
      ).not.toBeDisabled();

      mockSubmitMutateAsync.mockResolvedValue({ done: true });
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_CODE_FIELD),
        '113702',
      );

      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenLastCalledWith({
          type: 'email_code',
          email: 'user@example.com',
          code: '113702',
        });
      });
    });

    it('shows an error when requesting an email code fails', () => {
      mockPasswordlessFlag.enabled = true;
      const requestError = new CardProviderError(
        CardProviderErrorCode.Network,
        'Network error. Check your connection and try again.',
      );
      mockUseCardAuth.mockReturnValue({
        ...makeAuthReturn(),
        requestEmailCode: {
          mutateAsync: mockRequestEmailCode,
          isPending: false,
          error: requestError,
          reset: jest.fn(),
        },
        getErrorMessage: () => requestError.message,
      } as unknown as ReturnType<typeof useCardAuth>);
      setResolution({ kind: 'email', option: emailOption });
      render();
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );

      expect(
        screen.getByTestId(CardAuthenticationSelectors.LOGIN_ERROR_TEXT),
      ).toHaveTextContent(requestError.message);
      expect(
        screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
      ).not.toBeDisabled();
    });

    it('shows bad_creds banner for InvalidCredentials', async () => {
      mockSubmitMutateAsync.mockRejectedValue(
        new CardProviderError(
          CardProviderErrorCode.InvalidCredentials,
          'Invalid login details',
        ),
      );
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'a@b.com',
      );
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.PASSWORD_FIELD),
        'password123',
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(CardAuthenticationSelectors.BANNER),
        ).toBeOnTheScreen();
      });
      expect(screen.getByText(/couldn.t sign you in/i)).toBeOnTheScreen();
      expect(
        screen.getByText(
          'Check your email address and password and try again.',
        ),
      ).toBeOnTheScreen();
    });

    it('does not show bad_creds banner for Network failures', async () => {
      const networkError = new CardProviderError(
        CardProviderErrorCode.Network,
        'Network error. Please check your connection and try again.',
      );
      mockSubmitMutateAsync.mockRejectedValue(networkError);
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'a@b.com',
      );
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.PASSWORD_FIELD),
        'password123',
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenCalled();
      });
      expect(
        screen.queryByTestId(CardAuthenticationSelectors.BANNER),
      ).toBeNull();
    });

    it('shows inline network error text without a banner', () => {
      const networkError = new CardProviderError(
        CardProviderErrorCode.Network,
        'Network error. Please check your connection and try again.',
      );
      mockUseCardAuth.mockReturnValue({
        ...makeAuthReturn(),
        submit: {
          mutateAsync: mockSubmitMutateAsync,
          isPending: false,
          error: networkError,
          reset: jest.fn(),
        },
        getErrorMessage: () => networkError.message,
      } as unknown as ReturnType<typeof useCardAuth>);
      setResolution({ kind: 'email', option: emailOption });
      render();

      expect(
        screen.getByTestId(CardAuthenticationSelectors.LOGIN_ERROR_TEXT),
      ).toBeOnTheScreen();
      expect(screen.getByText(/network error/i)).toBeOnTheScreen();
      expect(
        screen.queryByTestId(CardAuthenticationSelectors.BANNER),
      ).toBeNull();
    });

    it('shows authenticator instructions without sending an SMS code', () => {
      mockUseCardAuth.mockReturnValue({
        ...makeAuthReturn(),
        currentStep: {
          type: 'otp' as const,
          destination: '+502*******8',
          mode: 'TOTP' as const,
        },
      } as unknown as ReturnType<typeof useCardAuth>);
      setResolution({ kind: 'email', option: emailOption });
      render();

      expect(
        screen.getByText('Enter the code from your authenticator app.'),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          CardAuthenticationSelectors.OTP_RESEND_VERIFICATION,
        ),
      ).toBeNull();
      expect(mockStepActionMutate).not.toHaveBeenCalled();
    });

    it('submits the verification code when the step is OTP', async () => {
      mockUseCardAuth.mockReturnValue({
        ...makeAuthReturn(),
        currentStep: { type: 'otp' as const, destination: '+1555****90' },
      } as unknown as ReturnType<typeof useCardAuth>);
      setResolution({ kind: 'email', option: emailOption });
      render();

      const codeField = screen.getByTestId(
        CardAuthenticationSelectors.OTP_CODE_FIELD,
      );
      expect(codeField.props.autoFocus).not.toBe(true);
      expect(codeField.props.textContentType).toBe('oneTimeCode');
      expect(codeField.props.keyboardType).toBe('number-pad');

      fireEvent.changeText(codeField, '123456');

      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'email_password',
            otpCode: '123456',
          }),
        );
      });
    });

    it('focuses the code field as soon as OTP appears on the open screen', () => {
      const auth = makeAuthReturn();
      let step: { type: 'otp' | 'email_password'; destination?: string } = {
        type: 'email_password',
      };
      mockUseCardAuth.mockImplementation(
        () =>
          ({
            ...auth,
            currentStep: step,
          }) as ReturnType<typeof useCardAuth>,
      );
      setResolution({ kind: 'email', option: emailOption });
      render();

      act(() => {
        jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
      });

      const focus = jest
        .spyOn(TextInput.prototype, 'focus')
        .mockImplementation(() => undefined);

      step = { type: 'otp', destination: '+1555****90' };
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'user@example.com',
      );

      expect(focus).toHaveBeenCalled();
      focus.mockRestore();
    });

    it('does not show the password banner after an invalid code', async () => {
      const auth = makeAuthReturn();
      let step: { type: 'otp' | 'email_password'; destination?: string } = {
        type: 'otp',
        destination: '+1555****90',
      };
      mockUseCardAuth.mockImplementation(
        () =>
          ({
            ...auth,
            currentStep: step,
          }) as ReturnType<typeof useCardAuth>,
      );
      mockSubmitMutateAsync.mockRejectedValue(
        new CardProviderError(
          CardProviderErrorCode.InvalidOtp,
          'Incorrect code',
        ),
      );
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.OTP_CODE_FIELD),
        '123456',
      );

      await waitFor(() => {
        expect(mockSubmitMutateAsync).toHaveBeenCalled();
      });

      step = { type: 'email_password' };
      fireEvent.press(
        screen.getByTestId(
          CardAuthenticationSelectors.OTP_BACK_TO_LOGIN_BUTTON,
        ),
      );

      expect(
        screen.queryByTestId(CardAuthenticationSelectors.BANNER),
      ).toBeNull();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
      ).toBeOnTheScreen();
    });
  });

  describe('R5 Unresolved', () => {
    it('replaces the fork with the Money account setup CTA when none exists', () => {
      mockIsMoneyAccountCountry = true;
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      expect(screen.getByTestId('money-account-required')).toBeOnTheScreen();
      expect(
        screen.queryByTestId(CardAuthenticationSelectors.FORK_CONTAINER),
      ).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Continue with email' }),
      ).toBeOnTheScreen();
    });

    it('opens email sign-in from the Money account setup screen', () => {
      mockIsMoneyAccountCountry = true;
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      fireEvent.press(
        screen.getByTestId(
          CardAuthenticationSelectors.MONEY_ACCOUNT_EMAIL_LINK,
        ),
      );

      expect(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId('money-account-required')).toBeNull();
    });

    it('keeps the fork when a Money account already exists', () => {
      mockIsMoneyAccountCountry = true;
      mockPrimaryMoneyAccount = { address: ADDR };
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      expect(
        screen.getByTestId(CardAuthenticationSelectors.FORK_CONTAINER),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId('money-account-required')).toBeNull();
    });

    it('shows the email/wallet fork', () => {
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      expect(
        screen.getByTestId(CardAuthenticationSelectors.FORK_CONTAINER),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.FORK_EMAIL),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.FORK_WALLET),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.FORK_NOT_SURE),
      ).toBeOnTheScreen();
    });

    it('shows Try again when reason is check_failed', () => {
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'check_failed',
      });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_TRY_AGAIN),
      );
      expect(mockRetry).toHaveBeenCalled();
    });

    it('opens the email form from the fork', () => {
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_EMAIL),
      );

      expect(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
      ).toBeOnTheScreen();
    });

    it('shows the no_card banner and signup link when verify returns not_found', async () => {
      mockVerifyAccount.mockResolvedValue('not_found');
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_WALLET),
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(CardAuthenticationSelectors.BANNER),
        ).toBeOnTheScreen();
      });
      expect(screen.getByText(/couldn.t find your card/i)).toBeOnTheScreen();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.SIGNUP_BUTTON),
      ).toBeOnTheScreen();
      expect(mockSignInWithWallet).not.toHaveBeenCalled();
    });

    it('clears the no_card banner when switching to email sign-in', async () => {
      mockVerifyAccount.mockResolvedValue('not_found');
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_WALLET),
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(CardAuthenticationSelectors.BANNER),
        ).toBeOnTheScreen();
      });

      fireEvent.press(screen.getByText(/signing in with your wallet/i));
      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_EMAIL),
      );

      expect(
        screen.queryByTestId(CardAuthenticationSelectors.BANNER),
      ).toBeNull();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
      ).toBeOnTheScreen();
    });

    it('shows account_check_failed when verify returns unknown', async () => {
      mockVerifyAccount.mockResolvedValue('unknown');
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_WALLET),
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(CardAuthenticationSelectors.UK_LOGIN_ERROR_TEXT),
        ).toBeOnTheScreen();
      });
      expect(
        screen.getByText(/couldn.t check this account/i),
      ).toBeOnTheScreen();
      expect(mockSignInWithWallet).not.toHaveBeenCalled();
    });

    it('shows the no_card banner when authenticateWithWallet rejects with NotFound', async () => {
      mockVerifyAccount.mockResolvedValue('found');
      mockSignInWithWallet.mockRejectedValue(
        new CardProviderError(
          CardProviderErrorCode.NotFound,
          'Account does not exist',
          403,
          'ACCOUNT_DOES_NOT_EXIST',
        ),
      );
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_WALLET),
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(CardAuthenticationSelectors.BANNER),
        ).toBeOnTheScreen();
      });
      expect(screen.getByText(/couldn.t find your card/i)).toBeOnTheScreen();
      expect(
        screen.queryByTestId(CardAuthenticationSelectors.UK_LOGIN_ERROR_TEXT),
      ).toBeNull();
    });
  });

  describe('R6 Wrong door', () => {
    it('shows the moved banner with wallet CTA and logs out the Baanx session', async () => {
      mockGetSignInLink.mockReturnValue({
        status: 'completed',
        address: ADDR,
      });
      mockSubmitMutateAsync.mockResolvedValue({ done: true });
      setResolution({
        kind: 'resume',
        option: walletOption,
        address: ADDR,
        stage: 'identity',
      });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.RESUME_SOFT_LINK),
      );

      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'a@b.com',
      );
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.PASSWORD_FIELD),
        'password123',
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(CardAuthenticationSelectors.BANNER),
        ).toBeOnTheScreen();
      });
      expect(screen.getByText(/card has moved/i)).toBeOnTheScreen();
      expect(screen.getByText(/continue with your wallet/i)).toBeOnTheScreen();
      expect(mockLogout).toHaveBeenCalled();

      fireEvent.press(screen.getByText(/continue with your wallet/i));

      expect(
        screen.getByTestId(CardAuthenticationSelectors.ACCOUNT_SELECT),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
      ).toBeOnTheScreen();
    });
  });

  describe('country field', () => {
    it.each([
      [
        'linked wallet',
        {
          kind: 'wallet' as const,
          option: walletOption,
          address: ADDR,
          source: 'record' as const,
        },
      ],
      [
        'resume wallet',
        {
          kind: 'resume' as const,
          option: walletOption,
          address: ADDR,
          stage: 'identity' as const,
        },
      ],
      [
        'missing account',
        {
          kind: 'wallet_account_missing' as const,
          option: walletOption,
          address: ADDR,
        },
      ],
    ])('stays pressable for a %s resolution', (_label, resolution) => {
      setResolution(resolution);
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.COUNTRY_SELECT),
      );

      expect(navigateWithDetails).toHaveBeenCalled();
    });

    it('stays pressable for GB email sign-in during forced migration', () => {
      mockUkMigrationPhase = 'forced';
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.COUNTRY_SELECT),
      );

      expect(navigateWithDetails).toHaveBeenCalled();
    });

    it('renders the country select', () => {
      setResolution({ kind: 'email', option: emailOption });
      render();

      expect(
        screen.getByTestId(CardAuthenticationSelectors.COUNTRY_SELECT),
      ).toBeOnTheScreen();
    });

    it('offers only live countries in the country picker', () => {
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.COUNTRY_SELECT),
      );

      expect(navigateWithDetails).toHaveBeenCalledWith(expect.anything(), [
        Routes.CARD.MODALS.ID,
        {
          screen: Routes.CARD.MODALS.REGION_SELECTION,
          params: {
            regions: [GB_REGION, US_REGION],
            selectedRegionKey: 'GB',
          },
        },
      ]);
    });

    it('pre-selects a live geolocation country', () => {
      mockGeoLocation = 'US';
      setResolution({ kind: 'email', option: emailOption });
      render();

      expect(screen.getByText(/United States/)).toBeOnTheScreen();
      expect(mockUseCardSignIn).toHaveBeenCalledWith('US');
      expect(mockSetUserLocation).toHaveBeenCalledWith('us');
      expect(mockSetSelectedCountry).not.toHaveBeenCalled();
    });

    it('does not commit a picked country to the controller before sign-in', () => {
      mockGeoLocation = 'UNKNOWN';
      setResolution({ kind: 'email', option: emailOption });
      render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.COUNTRY_SELECT),
      );
      act(() => {
        mockOnRegionChange?.({
          key: 'GB',
          name: 'United Kingdom',
          code: 'GB',
        });
      });

      expect(screen.getByText(/United Kingdom/)).toBeOnTheScreen();
      expect(mockSetUserLocation).toHaveBeenCalledWith('international');
      expect(mockSetSelectedCountry).not.toHaveBeenCalled();
    });

    it('does not pre-select a country that is not live', () => {
      mockGeoLocation = 'FR';
      setResolution({ kind: 'email', option: emailOption });
      render();

      expect(screen.queryByText(/France/)).toBeNull();
      expect(mockUseCardSignIn).toHaveBeenCalledWith(null);
      expect(mockUseCardSignIn).not.toHaveBeenCalledWith('FR');
      expect(mockSetUserLocation).not.toHaveBeenCalled();
    });

    it('keeps a manually chosen country when geolocation arrives later', () => {
      mockGeoLocation = 'UNKNOWN';
      setResolution({ kind: 'email', option: emailOption });
      const { store } = render();

      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.COUNTRY_SELECT),
      );
      act(() => {
        mockOnRegionChange?.({ key: 'US', name: 'United States', code: 'US' });
      });

      expect(screen.getByText(/United States/)).toBeOnTheScreen();

      mockGeoLocation = 'GB';
      act(() => {
        store.dispatch({ type: 'test/geolocation-updated' });
      });

      expect(screen.getByText(/United States/)).toBeOnTheScreen();
      expect(screen.queryByText(/United Kingdom/)).toBeNull();
    });
  });

  describe('sign up link', () => {
    it.each([
      ['email sign-in', { kind: 'email' as const, option: emailOption }],
      [
        'fork',
        {
          kind: 'unresolved' as const,
          options: [walletOption, emailOption],
          reason: 'no_match' as const,
        },
      ],
    ])(
      'returns to the existing onboarding route from %s',
      (_label, resolution) => {
        setResolution(resolution);
        render();

        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.SIGNUP_BUTTON),
        );

        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.CARD.ONBOARDING.ROOT,
          undefined,
          { pop: true, merge: true },
        );
      },
    );
  });

  describe('sign-in failure reporting', () => {
    async function submitEmailLogin() {
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'a@b.com',
      );
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.PASSWORD_FIELD),
        'password123',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });
    }

    it('tracks a rejected password and keeps the raw error out of Sentry', async () => {
      const invalidCredentials = new CardProviderError(
        CardProviderErrorCode.InvalidCredentials,
        'Invalid login details',
        401,
      );
      mockSubmitMutateAsync.mockRejectedValue(invalidCredentials);
      setResolution({ kind: 'email', option: emailOption });
      render();

      await submitEmailLogin();

      await waitFor(() => {
        expect(signInFailures()).toEqual([
          {
            properties: expect.objectContaining({
              provider: CardProviderIds.Baanx,
              method: 'email_password',
              step: 'submit',
              error_code: CardProviderErrorCode.InvalidCredentials,
              provider_error_code: null,
              status_code: 401,
            }),
          },
        ]);
      });
      expect(JSON.stringify(signInFailures())).not.toContain(
        'Invalid login details',
      );
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('tracks and reports an unexpected password failure', async () => {
      const serverError = new CardProviderError(
        CardProviderErrorCode.ServerError,
        'upstream exploded',
        500,
        'INTERNAL',
      );
      mockSubmitMutateAsync.mockRejectedValue(serverError);
      setResolution({ kind: 'email', option: emailOption });
      render();

      await submitEmailLogin();

      await waitFor(() => {
        expect(signInFailures()[0]?.properties).toEqual(
          expect.objectContaining({
            method: 'email_password',
            step: 'submit',
            error_code: CardProviderErrorCode.ServerError,
            provider_error_code: 'INTERNAL',
            status_code: 500,
          }),
        );
      });
      expect(JSON.stringify(signInFailures())).not.toContain(
        'upstream exploded',
      );
      expect(Logger.error).toHaveBeenCalledWith(
        serverError,
        expect.objectContaining({
          tags: { feature: 'card', operation: 'signIn' },
          context: {
            name: 'CardAuthentication',
            data: expect.objectContaining({
              method: 'email_password',
              step: 'submit',
              error_code: CardProviderErrorCode.ServerError,
            }),
          },
        }),
      );
    });

    it('records the initiate step when starting sign-in fails', async () => {
      mockInitiateMutateAsync.mockRejectedValue(
        new CardProviderError(CardProviderErrorCode.Network, 'offline', 0),
      );
      setResolution({ kind: 'email', option: emailOption });
      render();

      await submitEmailLogin();

      await waitFor(() => {
        expect(signInFailures()[0]?.properties).toEqual(
          expect.objectContaining({
            method: 'email_password',
            step: 'initiate',
            error_code: CardProviderErrorCode.Network,
          }),
        );
      });
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('tracks a missing card without reporting it', async () => {
      mockVerifyAccount.mockResolvedValue('found');
      mockSignInWithWallet.mockRejectedValue(
        new CardProviderError(
          CardProviderErrorCode.NotFound,
          'Account does not exist for 0xabc',
          404,
        ),
      );
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();
      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_WALLET),
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(signInFailures()[0]?.properties).toEqual(
          expect.objectContaining({
            provider: CardProviderIds.Immersve,
            method: 'siwe',
            step: 'submit',
            error_code: CardProviderErrorCode.NotFound,
          }),
        );
      });
      expect(JSON.stringify(signInFailures())).not.toContain('0xabc');
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('reports an unexpected wallet sign-in failure', async () => {
      const serverError = new CardProviderError(
        CardProviderErrorCode.ServerError,
        'wallet upstream exploded',
        500,
      );
      mockVerifyAccount.mockResolvedValue('found');
      mockSignInWithWallet.mockRejectedValue(serverError);
      setResolution({
        kind: 'unresolved',
        options: [walletOption, emailOption],
        reason: 'no_match',
      });
      render();
      fireEvent.press(
        screen.getByTestId(CardAuthenticationSelectors.FORK_WALLET),
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(Logger.error).toHaveBeenCalledWith(
          serverError,
          expect.objectContaining({
            context: {
              name: 'CardAuthentication',
              data: expect.objectContaining({
                method: 'siwe',
                step: 'submit',
              }),
            },
          }),
        );
      });
    });

    it('tracks a failed email-code request without reporting it', async () => {
      mockPasswordlessFlag.enabled = true;
      mockRequestEmailCode.mockRejectedValue(
        new CardProviderError(CardProviderErrorCode.Timeout, 'timed out', 408),
      );
      setResolution({ kind: 'email', option: emailOption });
      render();
      fireEvent.changeText(
        screen.getByTestId(CardAuthenticationSelectors.EMAIL_FIELD),
        'a@b.com',
      );

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(CardAuthenticationSelectors.VERIFY_ACCOUNT_BUTTON),
        );
      });

      await waitFor(() => {
        expect(signInFailures()[0]?.properties).toEqual(
          expect.objectContaining({
            method: 'email_code',
            step: 'request_code',
            error_code: CardProviderErrorCode.Timeout,
          }),
        );
      });
      expect(JSON.stringify(signInFailures())).not.toContain('a@b.com');
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('reports a failed one-time code send', async () => {
      const serverError = new CardProviderError(
        CardProviderErrorCode.Unknown,
        'otp send exploded',
        500,
      );
      mockStepActionMutate.mockImplementation((_variables, options) => {
        options.onError(serverError);
      });
      mockUseCardAuth.mockReturnValue({
        ...makeAuthReturn(),
        currentStep: { type: 'otp' as const, destination: '+1555****90' },
      });
      setResolution({ kind: 'email', option: emailOption });
      render();

      await waitFor(() => {
        expect(signInFailures()[0]?.properties).toEqual(
          expect.objectContaining({
            method: 'email_password',
            step: 'otp',
            error_code: CardProviderErrorCode.Unknown,
          }),
        );
      });
      expect(Logger.error).toHaveBeenCalledWith(serverError, expect.anything());
    });

    it('reports a failed one-time code resend', async () => {
      const serverError = new CardProviderError(
        CardProviderErrorCode.Conflict,
        'resend exploded',
        409,
      );
      mockStepActionMutate.mockImplementation((_variables, options) => {
        if (mockStepActionMutate.mock.calls.length === 1) {
          options.onSuccess();
          return;
        }
        options.onError(serverError);
      });
      mockUseCardAuth.mockReturnValue({
        ...makeAuthReturn(),
        currentStep: { type: 'otp' as const, destination: '+1555****90' },
      });
      setResolution({ kind: 'email', option: emailOption });
      render();

      for (let second = 0; second < 60; second += 1) {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(1000);
        });
      }
      fireEvent.press(screen.getByText('Resend it'));

      await waitFor(() => {
        expect(signInFailures().map((event) => event.properties.step)).toEqual(
          expect.arrayContaining(['otp']),
        );
      });
      expect(Logger.error).toHaveBeenCalledWith(serverError, expect.anything());
    });
  });
});
