import { act, renderHook } from '@testing-library/react-native';
import { useNavigation } from '@react-navigation/native';
import { toast } from '@metamask/design-system-react-native';
import { useImmersveOnboardingRouter } from './useImmersveOnboardingRouter';
import Routes from '../../../../constants/navigation/Routes';
import type { ImmersveNextAction } from '../util/immersvePrerequisites';

let mockSelectedCountry: string | null = null;
let mockCountryFunding: Record<string, { source: string }> = {};

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useStore: () => ({
    getState: () => ({}),
  }),
}));

jest.mock('../../../../selectors/cardController', () => ({
  selectCardSelectedCountry: () => mockSelectedCountry,
}));

jest.mock('../../../../selectors/featureFlagController/card', () => ({
  selectCardImmersveCountryFunding: () => mockCountryFunding,
  immersveFundingChannelForCountry: (
    countryFunding: Record<string, { source?: string }> | null | undefined,
    country: string | null | undefined,
  ) => {
    if (!country || !countryFunding) {
      return null;
    }
    return countryFunding[country.toUpperCase()] ?? null;
  },
  isMoneyAccountFundingChannel: (
    channel: { source?: string } | null | undefined,
  ) => channel?.source === 'moneyAccount',
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

const mockAddProperties = jest.fn(() => ({ build: jest.fn() }));
jest.mock('../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: jest.fn(),
    createEventBuilder: jest.fn(() => ({
      addProperties: mockAddProperties,
    })),
  }),
}));

const mockSetSignInLinkStage = jest.fn();
const mockMarkMigrationCompleted = jest.fn();
const mockRecordCardActivated = jest.fn();
const mockIsUsMigrationAwaitingCompletion = jest.fn(() => false);
const mockCompleteMigrationAfterCardConfirmed = jest.fn();
const mockShouldDeferUsMigrationCompletion = jest.fn(() => false);

jest.mock('../../../../core/Engine', () => ({
  context: {
    CardController: {
      setSignInLinkStage: (...args: unknown[]) =>
        mockSetSignInLinkStage(...args),
      markMigrationCompleted: (...args: unknown[]) =>
        mockMarkMigrationCompleted(...args),
      recordCardActivated: (...args: unknown[]) =>
        mockRecordCardActivated(...args),
      isUsMigrationAwaitingCompletion: () =>
        mockIsUsMigrationAwaitingCompletion(),
      completeMigrationAfterCardConfirmed: () =>
        mockCompleteMigrationAfterCardConfirmed(),
      shouldDeferUsMigrationCompletion: () =>
        mockShouldDeferUsMigrationCompletion(),
    },
  },
}));

const mockNavigate = jest.fn();
const mockReset = jest.fn();

const getRoute = () => {
  const { result } = renderHook(() => useImmersveOnboardingRouter());
  return result.current;
};

describe('useImmersveOnboardingRouter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectedCountry = null;
    mockCountryFunding = {};
    mockRecordCardActivated.mockResolvedValue(undefined);
    (useNavigation as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      reset: mockReset,
    });
    mockMarkMigrationCompleted.mockResolvedValue(undefined);
    mockIsUsMigrationAwaitingCompletion.mockReturnValue(false);
    mockShouldDeferUsMigrationCompletion.mockReturnValue(false);
    mockCompleteMigrationAfterCardConfirmed.mockResolvedValue(true);
  });

  it('routes contact to SIGN_UP', () => {
    const action: ImmersveNextAction = {
      type: 'contact',
      needsEmail: true,
      needsPhone: true,
    };
    getRoute()(action, { email: 'a@b.co', countryKey: 'GB' });

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.CARD.ONBOARDING.SIGN_UP,
      {},
    );
  });

  it.each(['kyc', 'pending', 'expected_spend'] as const)(
    'routes %s to KYC_PROCESSING',
    (type) => {
      getRoute()({ type } as ImmersveNextAction, { countryKey: 'GB' });

      expect(mockSetSignInLinkStage).toHaveBeenCalledWith('identity');
      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.CARD.ONBOARDING.KYC_PROCESSING,
        { countryKey: 'GB', kycUrl: undefined },
      );
    },
  );

  it('forwards the kyc url to KYC_PROCESSING so it can skip the first poll', () => {
    getRoute()(
      { type: 'kyc', url: 'https://verify.immersve.com/abc' },
      { countryKey: 'GB' },
    );

    expect(mockSetSignInLinkStage).toHaveBeenCalledWith('identity');
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.CARD.ONBOARDING.KYC_PROCESSING,
      { countryKey: 'GB', kycUrl: 'https://verify.immersve.com/abc' },
    );
  });

  it.each([
    'KYC_NOT_COMPLETED',
    'KYC_INFORMATION_NEEDED',
    'KYC_EXPIRING',
  ] as const)(
    'drops the kyc url for %s so KYC_PROCESSING prompts instead of opening the webview',
    (ctaHint) => {
      getRoute()(
        { type: 'kyc', url: 'https://verify.immersve.com/abc', ctaHint },
        { countryKey: 'GB' },
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.CARD.ONBOARDING.KYC_PROCESSING,
        { countryKey: 'GB', kycUrl: undefined },
      );
    },
  );

  it('keeps the kyc url for KYC_NOT_STARTED', () => {
    getRoute()(
      {
        type: 'kyc',
        url: 'https://verify.immersve.com/abc',
        ctaHint: 'KYC_NOT_STARTED',
      },
      { countryKey: 'GB' },
    );

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.CARD.ONBOARDING.KYC_PROCESSING,
      { countryKey: 'GB', kycUrl: 'https://verify.immersve.com/abc' },
    );
  });

  it('resets to Card Home for kyc when the user already has a card', () => {
    getRoute()(
      { type: 'kyc', url: 'https://verify.immersve.com/abc' },
      { countryKey: 'GB', hasExistingCard: true },
    );

    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: Routes.CARD.HOME }],
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockSetSignInLinkStage).not.toHaveBeenCalled();
    expect(mockAddProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        next_action: 'kyc',
        destination: Routes.CARD.HOME,
      }),
    );
  });

  it('still routes pending to KYC_PROCESSING when the user already has a card', () => {
    getRoute()(
      { type: 'pending' },
      { countryKey: 'GB', hasExistingCard: true },
    );

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.CARD.ONBOARDING.KYC_PROCESSING,
      { countryKey: 'GB', kycUrl: undefined },
    );
  });

  it('routes funding to FUNDING_APPROVAL with countryKey', () => {
    getRoute()(
      {
        type: 'funding',
        write: {
          abi: [],
          contractAddress: '0x',
          method: 'approve',
          params: {},
        },
      },
      { countryKey: 'GB', fundingAddress: '0xFunding' },
    );

    expect(mockSetSignInLinkStage).toHaveBeenCalledWith('spending');
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.CARD.ONBOARDING.FUNDING_APPROVAL,
      { countryKey: 'GB', fundingAddress: '0xFunding' },
    );
    expect(mockAddProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        destination: Routes.CARD.ONBOARDING.FUNDING_APPROVAL,
      }),
    );
  });

  it('routes Money account funding to Card Home', () => {
    mockCountryFunding = { NZ: { source: 'moneyAccount' } };

    getRoute()(
      {
        type: 'funding',
        write: {
          abi: [],
          contractAddress: '0x',
          method: 'approve',
          params: {},
        },
      },
      { countryKey: 'NZ' },
    );

    expect(mockSetSignInLinkStage).toHaveBeenCalledWith('spending');
    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: Routes.CARD.HOME }],
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockAddProperties).toHaveBeenCalledWith(
      expect.objectContaining({ destination: Routes.CARD.HOME }),
    );
  });

  it('uses the selected country when funding has no countryKey', () => {
    mockSelectedCountry = 'NZ';
    mockCountryFunding = { NZ: { source: 'moneyAccount' } };

    getRoute()({
      type: 'funding',
      write: {
        abi: [],
        contractAddress: '0x',
        method: 'approve',
        params: {},
      },
    });

    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: Routes.CARD.HOME }],
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('resets to Card Home for funding when the user already has a card', () => {
    getRoute()(
      {
        type: 'funding',
        write: {
          abi: [],
          contractAddress: '0x',
          method: 'approve',
          params: {},
        },
      },
      { countryKey: 'GB', hasExistingCard: true, fundingAddress: '0xFunding' },
    );

    expect(mockSetSignInLinkStage).toHaveBeenCalledWith('spending');
    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: Routes.CARD.HOME }],
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('resets to KYC_FAILED with the reason codes when rejected', () => {
    getRoute()({ type: 'rejected', reasons: ['INELIGIBLE'] });

    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [
        {
          name: Routes.CARD.ONBOARDING.KYC_FAILED,
          params: { reasons: ['INELIGIBLE'] },
        },
      ],
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens Card Home only after a US migration completion settles', async () => {
    let resolveCompletion: (value: boolean) => void = () => undefined;
    mockIsUsMigrationAwaitingCompletion.mockReturnValue(true);
    mockCompleteMigrationAfterCardConfirmed.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveCompletion = resolve;
      }),
    );

    getRoute()({ type: 'active' });

    expect(mockReset).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
    expect(mockMarkMigrationCompleted).not.toHaveBeenCalled();
    expect(mockRecordCardActivated).not.toHaveBeenCalled();

    await act(async () => {
      resolveCompletion(true);
    });

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'card.card_onboarding.sign_up.account_exists_toast',
      }),
    );
    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: Routes.CARD.HOME }],
    });
  });

  it('shows a toast and resets to Card Home when active', () => {
    getRoute()({ type: 'active' });

    expect(mockMarkMigrationCompleted).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'card.card_onboarding.sign_up.account_exists_toast',
        severity: 'success',
        hasNoTimeout: false,
        showCloseButton: false,
      }),
    );
    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: Routes.CARD.HOME }],
    });
  });

  it('records the card as activated for the funding account when active', () => {
    getRoute()({ type: 'active' }, { fundingAddress: '0xabc' });

    expect(mockRecordCardActivated).toHaveBeenCalledTimes(1);
    expect(mockRecordCardActivated).toHaveBeenCalledWith({
      provider: 'immersve',
      address: '0xabc',
    });
  });

  it('does not record a card activation for a non-active action', () => {
    getRoute()({ type: 'pending' });

    expect(mockRecordCardActivated).not.toHaveBeenCalled();
  });

  it('suppresses the toast when active but showAccountExistsToast is false', () => {
    getRoute()({ type: 'active' }, { showAccountExistsToast: false });

    expect(mockMarkMigrationCompleted).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: Routes.CARD.HOME }],
    });
  });

  describe('navigateFromRoot (caller outside OnboardingNavigator)', () => {
    it('routes contact to the first onboarding page (SignUp)', () => {
      getRoute()(
        { type: 'contact', needsEmail: true, needsPhone: true },
        { email: 'a@b.co', countryKey: 'GB', navigateFromRoot: true },
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ONBOARDING.ROOT, {
        screen: Routes.CARD.ONBOARDING.SIGN_UP,
        params: {},
      });
    });

    it('hops into ONBOARDING.ROOT for kyc', () => {
      getRoute()(
        { type: 'kyc', url: 'https://verify.immersve.com/abc' },
        { countryKey: 'GB', navigateFromRoot: true },
      );

      expect(mockSetSignInLinkStage).toHaveBeenCalledWith('identity');
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ONBOARDING.ROOT, {
        screen: Routes.CARD.ONBOARDING.KYC_PROCESSING,
        params: { countryKey: 'GB', kycUrl: 'https://verify.immersve.com/abc' },
      });
    });

    it('hops into ONBOARDING.ROOT for funding', () => {
      getRoute()(
        {
          type: 'funding',
          write: {
            abi: [],
            contractAddress: '0x',
            method: 'approve',
            params: {},
          },
        },
        {
          countryKey: 'GB',
          navigateFromRoot: true,
          fundingAddress: '0xFunding',
        },
      );

      expect(mockSetSignInLinkStage).toHaveBeenCalledWith('spending');
      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ONBOARDING.ROOT, {
        screen: Routes.CARD.ONBOARDING.FUNDING_APPROVAL,
        params: { countryKey: 'GB', fundingAddress: '0xFunding' },
      });
    });

    it('still resets to Card Home for funding when the user already has a card', () => {
      getRoute()(
        {
          type: 'funding',
          write: {
            abi: [],
            contractAddress: '0x',
            method: 'approve',
            params: {},
          },
        },
        {
          countryKey: 'GB',
          navigateFromRoot: true,
          hasExistingCard: true,
          fundingAddress: '0xFunding',
        },
      );

      expect(mockSetSignInLinkStage).toHaveBeenCalledWith('spending');
      expect(mockReset).toHaveBeenCalledWith({
        index: 0,
        routes: [{ name: Routes.CARD.HOME }],
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('navigates into ONBOARDING.ROOT KYC_FAILED for rejected (no parent reset)', () => {
      getRoute()(
        { type: 'rejected', reasons: ['UNKNOWN'] },
        { navigateFromRoot: true },
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ONBOARDING.ROOT, {
        screen: Routes.CARD.ONBOARDING.KYC_FAILED,
        params: { reasons: ['UNKNOWN'] },
      });
      expect(mockReset).not.toHaveBeenCalled();
    });

    it('still resets to Card Home for active', () => {
      getRoute()(
        { type: 'active' },
        { navigateFromRoot: true, showAccountExistsToast: false },
      );

      expect(mockMarkMigrationCompleted).toHaveBeenCalledTimes(1);
      expect(mockReset).toHaveBeenCalledWith({
        index: 0,
        routes: [{ name: Routes.CARD.HOME }],
      });
    });
  });

  describe('navigateFromOutsideCard (caller outside the Card navigator)', () => {
    const cardRootOnboarding = (
      screen: string,
      params?: Record<string, unknown>,
    ) => [
      Routes.CARD.ROOT,
      {
        screen: Routes.CARD.HOME,
        params: {
          screen: Routes.CARD.ONBOARDING.ROOT,
          params: params === undefined ? { screen } : { screen, params },
        },
        returnToCaller: true,
      },
    ];

    it('routes contact through the Card root to SignUp', () => {
      getRoute()(
        { type: 'contact', needsEmail: true, needsPhone: true },
        { navigateFromOutsideCard: true },
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        ...cardRootOnboarding(Routes.CARD.ONBOARDING.SIGN_UP, {}),
      );
      expect(mockReset).not.toHaveBeenCalled();
    });

    it('forwards the KYC url through the Card root', () => {
      getRoute()(
        { type: 'kyc', url: 'https://verify.immersve.com/abc' },
        { countryKey: 'GB', navigateFromOutsideCard: true },
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        ...cardRootOnboarding(Routes.CARD.ONBOARDING.KYC_PROCESSING, {
          countryKey: 'GB',
          kycUrl: 'https://verify.immersve.com/abc',
        }),
      );
    });

    it('routes expected spend through the Card root to KYC processing', () => {
      getRoute()(
        { type: 'expected_spend' },
        { countryKey: 'GB', navigateFromOutsideCard: true },
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        ...cardRootOnboarding(Routes.CARD.ONBOARDING.KYC_PROCESSING, {
          countryKey: 'GB',
          kycUrl: undefined,
        }),
      );
    });

    it('forwards the country through the Card root to funding approval', () => {
      getRoute()(
        {
          type: 'funding',
          write: {
            abi: [],
            contractAddress: '0x',
            method: 'approve',
            params: {},
          },
        },
        { countryKey: 'GB', navigateFromOutsideCard: true },
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        ...cardRootOnboarding(Routes.CARD.ONBOARDING.FUNDING_APPROVAL, {
          countryKey: 'GB',
        }),
      );
    });

    it('routes a rejected identity check through the Card root', () => {
      getRoute()(
        { type: 'rejected', reasons: ['PROFILE_LIMIT_REACHED'] },
        { navigateFromOutsideCard: true },
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        ...cardRootOnboarding(Routes.CARD.ONBOARDING.KYC_FAILED, {
          reasons: ['PROFILE_LIMIT_REACHED'],
        }),
      );
      expect(mockReset).not.toHaveBeenCalled();
    });

    it('opens Card Home through the Card root when the card is active', () => {
      getRoute()(
        { type: 'active' },
        { navigateFromOutsideCard: true, showAccountExistsToast: false },
      );

      expect(mockNavigate).toHaveBeenCalledWith(Routes.CARD.ROOT, {
        screen: Routes.CARD.HOME,
        returnToCaller: true,
      });
      expect(mockReset).not.toHaveBeenCalled();
    });
  });
});
