import React from 'react';
import { Keyboard } from 'react-native';
import { render, fireEvent, act, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { useNavigation } from '@react-navigation/native';
import useEmailVerificationSend from '../../hooks/useEmailVerificationSend';
import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import { validateEmail } from '../../../Ramp/utils/depositUtils';
import { validatePassword } from '../../util/validatePassword';
import SignUp from './SignUp';
import Routes from '../../../../../constants/navigation/Routes';
import { MONEY_HOME_CARD_ORIGIN } from '../../hooks/useCardPostAuthRedirect';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { AnalyticsEventBuilder } from '../../../../../util/analytics/AnalyticsEventBuilder';
import { createMockUseAnalyticsHook } from '../../../../../util/test/analyticsMock';
import { CardActions, CardFlow, CardScreens } from '../../util/metrics';
import en from '../../../../../../locales/languages/en.json';

const mockUseCardPostAuthRedirect = jest.fn();
const mockTrackEvent = jest.fn();

jest.mock('../../hooks/useCardPostAuthRedirect', () => ({
  useCardPostAuthRedirect: () => mockUseCardPostAuthRedirect(),
  MONEY_HOME_CARD_ORIGIN: {
    screen: 'Money',
    params: { screen: 'MoneyHome' },
  },
}));

jest.mock('../../../../hooks/useAnalytics/useAnalytics');

// Capture setOnValueChange so tests can simulate country picks from the modal.
let capturedOnValueChange:
  | ((region: {
      key: string;
      name: string;
      emoji?: string;
      areaCode?: string;
      canSignUp?: boolean;
    }) => void)
  | null = null;
jest.mock('./RegionSelectorModal', () => ({
  setOnValueChange: jest.fn((cb) => {
    capturedOnValueChange = cb;
  }),
  clearOnValueChange: jest.fn(),
  createRegionSelectorModalNavigationDetails: (params: unknown) => [
    'RegionSelectorModal',
    { params },
  ],
}));

const mockRefetchLegalDocs = jest.fn();
const mockUseImmersveSupportedRegions = jest.fn(
  (
    _regionCode?: string | null,
    _options?: { enabled?: boolean },
  ): {
    region: null;
    onboardingDocuments: {
      id: string;
      title: string;
      url: string;
    }[];
    permanentDocuments: never[];
    isLoading: boolean;
    error: Error | null;
    refetch: jest.Mock;
  } => ({
    region: null,
    onboardingDocuments: [
      {
        id: 'generalTermsOfUse',
        title: 'Terms of Use',
        url: 'https://example.com/terms',
      },
      {
        id: 'privacyPolicy',
        title: 'Privacy Policy',
        url: 'https://example.com/privacy',
      },
    ],
    permanentDocuments: [],
    isLoading: false,
    error: null,
    refetch: mockRefetchLegalDocs,
  }),
);

jest.mock('../../hooks/useImmersveSupportedRegions', () => ({
  __esModule: true,
  default: (...args: unknown[]) =>
    (
      mockUseImmersveSupportedRegions as unknown as (...a: unknown[]) => unknown
    )(...args),
}));

// Mock navigation
const mockUseRoute = jest.fn<
  {
    params:
      | { fromMigration?: boolean; migrationCountry?: 'GB' | 'US' }
      | undefined;
  },
  []
>(() => ({ params: undefined }));
// The PredictNext entry point's PredictRoot loads the whole Predict stack,
// which this suite's navigation mocks cannot satisfy.
jest.mock('../../../PredictNext/navigation/root/PredictRoot', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
  useRoute: () => mockUseRoute(),
}));

const mockUseNavigation = useNavigation as jest.MockedFunction<
  typeof useNavigation
>;

// Mock i18n
jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

// Mock hooks
jest.mock('../../hooks/useEmailVerificationSend');
const mockSignUpRegions = [
  {
    key: 'US',
    name: 'United States',
    emoji: '🇺🇸',
    areaCode: '1',
    canSignUp: true,
  },
  {
    key: 'CA',
    name: 'Canada',
    emoji: '🇨🇦',
    areaCode: '1',
    canSignUp: true,
  },
  {
    key: 'GB',
    name: 'United Kingdom',
    emoji: '🇬🇧',
    areaCode: '44',
    canSignUp: false,
  },
  {
    key: 'DE',
    name: 'Germany',
    emoji: '🇩🇪',
    areaCode: '49',
    canSignUp: true,
  },
];
const mockGetRegionByCode = (code: string) =>
  mockSignUpRegions.find((r) => r.key === code) ?? null;
jest.mock('../../hooks/useRegions', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    allRegions: mockSignUpRegions,
    signUpRegions: mockSignUpRegions.filter((r) => r.canSignUp),
    getRegionByCode: mockGetRegionByCode,
    isLoading: false,
    isRegistrationSettingsFetched: true,
  })),
}));
jest.mock('../../../../hooks/useDebouncedValue');

let mockIsMoneyAccountCountry = false;
jest.mock('../../hooks/useImmersveFundingChannel', () => ({
  useIsImmersveMoneyAccountCountry: () => mockIsMoneyAccountCountry,
  useImmersveFundingChannel: () => null,
}));

// Mock only the version-gated Immersve flag selector (avoids the real device-info
// version gate); keep the rest of the card selectors actual.
jest.mock('../../../../../selectors/moneyAccountController', () => {
  const actual = jest.requireActual(
    '../../../../../selectors/moneyAccountController',
  );
  return {
    ...actual,
    selectPrimaryMoneyAccount: jest.fn(() => null),
  };
});

jest.mock('../../../../../selectors/featureFlagController/card', () => {
  const actual = jest.requireActual(
    '../../../../../selectors/featureFlagController/card',
  );
  return {
    ...actual,
    selectCardImmersveCountries: jest.fn(() => ['GB']),
    selectCardImmersveEnabled: jest.fn(() => false),
  };
});

jest.mock('../../hooks/useCardUkMigrationState', () => ({
  useCardUkMigrationState: jest.fn(() => ({
    state: {
      phase: 'soft',
      isActive: true,
      deadline: new Date('2026-09-30T23:59:59.999Z'),
    },
    refresh: jest.fn(),
  })),
}));

jest.mock('../../hooks/useCardUsMigrationState', () => ({
  useCardUsMigrationState: jest.fn(() => ({
    state: {
      phase: 'forced',
      isActive: true,
      deadline: new Date('2027-01-25T00:00:00.000Z'),
    },
    refresh: jest.fn(),
  })),
}));

jest.mock('../../hooks/useCardUkMigrationUpdateBadge', () => ({
  useCardUkMigrationUpdateBadge: jest.fn(() => 'warning'),
}));

// Mock utility functions
jest.mock('../../../Ramp/utils/depositUtils');
jest.mock('../../util/validatePassword');

// Mock Engine
const mockSetUserLocation = jest.fn();
const mockSetSelectedCountry = jest.fn();
const mockLogout = jest.fn();
const mockBeginMigration = jest.fn();
const mockCancelMigration = jest.fn();
const mockRequestLegacyAccountClosure = jest.fn();
const mockGetUserDetails = jest.fn();
const mockCreateFundingSource = jest.fn();
const mockGetFundingSources = jest.fn();
const mockGetResumeCardInfo = jest.fn();
const mockGetSpendingPrerequisites = jest.fn();
const mockPatchContactDetails = jest.fn();
const mockRecordProviderOnboardingStarted = jest.fn();
const mockRecordCardActivated = jest.fn();
jest.mock('../../../../../core/Engine', () => ({
  context: {
    CardController: {
      setUserLocation: (...args: unknown[]) => mockSetUserLocation(...args),
      setSelectedCountry: (...args: unknown[]) =>
        mockSetSelectedCountry(...args),
      logout: (...args: unknown[]) => mockLogout(...args),
      beginMigration: (...args: unknown[]) => mockBeginMigration(...args),
      cancelMigration: (...args: unknown[]) => mockCancelMigration(...args),
      requestLegacyAccountClosure: (...args: unknown[]) =>
        mockRequestLegacyAccountClosure(...args),
      getUserDetails: (...args: unknown[]) => mockGetUserDetails(...args),
      createFundingSource: (...args: unknown[]) =>
        mockCreateFundingSource(...args),
      getFundingSources: (...args: unknown[]) => mockGetFundingSources(...args),
      getResumeCardInfo: (...args: unknown[]) => mockGetResumeCardInfo(...args),
      getSpendingPrerequisites: (...args: unknown[]) =>
        mockGetSpendingPrerequisites(...args),
      patchContactDetails: (...args: unknown[]) =>
        mockPatchContactDetails(...args),
      recordProviderOnboardingStarted: (...args: unknown[]) =>
        mockRecordProviderOnboardingStarted(...args),
      recordCardActivated: (...args: unknown[]) =>
        mockRecordCardActivated(...args),
    },
  },
}));

// Resume/routing details are covered in useImmersveResumeOnboarding.test.ts;
// here we assert SignUp wires continue → resume → router.
const mockRouteImmersve = jest.fn();
jest.mock('../../hooks/useImmersveOnboardingRouter', () => ({
  useImmersveOnboardingRouter: () => mockRouteImmersve,
}));

// Immersve onboarding-entry mocks (SIWE + selected-account binding)
const mockImmersveSignIn = jest.fn();
jest.mock('../../hooks/useImmersveSiweAuth', () => ({
  useImmersveSiweAuth: () => ({
    signIn: mockImmersveSignIn,
    isAuthenticating: false,
    error: null,
  }),
}));
const IMMERSVE_TEST_ADDRESS = '0x1234567890123456789012345678901234567890';
let mockAccountGroupName: string | null = 'Account 1';
let mockSelectedImmersveAccount: { address: string } | null = {
  address: IMMERSVE_TEST_ADDRESS,
};
jest.mock('../../../../hooks/multichainAccounts/useAccountGroupName', () => ({
  useAccountGroupName: () => mockAccountGroupName,
}));
jest.mock('../../../../../selectors/multichainAccounts/accounts', () => ({
  selectSelectedInternalAccountByScope: () => () => mockSelectedImmersveAccount,
}));

// Mock OnboardingStep
jest.mock('./OnboardingStep', () => {
  const { mockRenderFooterButtons } = jest.requireActual(
    './testUtils/mockOnboardingStepFooter',
  );
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return (props: {
    title?: unknown;
    description?: unknown;
    formFields?: unknown;
    primaryButtonProps?: Record<string, unknown>;
    secondaryButtonProps?: Record<string, unknown>;
    tertiaryButtonProps?: Record<string, unknown>;
  }) =>
    ReactActual.createElement(
      View,
      { testID: 'onboarding-step' },
      ReactActual.createElement(
        View,
        { testID: 'onboarding-step-title' },
        props.title,
      ),
      ReactActual.createElement(
        View,
        { testID: 'onboarding-step-description' },
        props.description,
      ),
      ReactActual.createElement(
        View,
        { testID: 'onboarding-step-form-fields' },
        props.formFields,
      ),
      ReactActual.createElement(
        View,
        { testID: 'onboarding-step-actions' },
        mockRenderFooterButtons(props),
      ),
    );
});

// Create test store
// SignUp reads geoLocation from state.engine.backgroundState.GeolocationController.
// Pass { geoLocation: 'US', geoStatus: 'loading' } to control it. A location
// without a status is treated as a completed lookup.
const createTestStore = (initialState: Record<string, unknown> = {}) => {
  const { geoLocation, geoStatus, ...cardState } = initialState;
  const hasGeoLocation = typeof geoLocation === 'string';
  const hasGeoStatus = typeof geoStatus === 'string';
  const engineState = {
    backgroundState: {
      GeolocationController:
        hasGeoLocation || hasGeoStatus
          ? {
              ...(hasGeoLocation ? { location: geoLocation } : {}),
              ...(hasGeoStatus
                ? { status: geoStatus }
                : { status: 'complete' }),
            }
          : undefined,
      CardController: {
        selectedCountry: null,
        activeProviderId: 'baanx',
        isAuthenticated: false,
        providerData: {},
        cardHomeData: null,
        cardHomeDataStatus: 'idle',
        moneyAccountCardLinkInProgress: false,
        lastUnauthenticatedReason: null,
      },
    },
  };

  return configureStore({
    reducer: {
      engine: (
        state: typeof engineState = engineState,
        action: { type: string; payload?: unknown } = { type: '' },
      ) => {
        if (action.type === 'test/set-geolocation') {
          return {
            ...state,
            backgroundState: {
              ...state.backgroundState,
              GeolocationController:
                action.payload as typeof engineState.backgroundState.GeolocationController,
            },
          };
        }
        return state;
      },
      card: (
        state = {
          onboarding: {
            selectedCountry: null,
            onboardingId: null,
            contactVerificationId: null,
            user: null,
          },
          ...cardState,
        },
        action = { type: '', payload: null },
      ) => {
        switch (action.type) {
          default:
            return state;
        }
      },
      settings: () => ({
        avatarAccountType: 'Maskicon',
      }),
    },
  });
};

// Each case renders the full sign-up screen. On a loaded CI shard a first
// render can pass Jest's 5s default (CI timed out one case at 81s for the
// file; it runs in ~12s locally). waitFor keeps its own 1s limit, so a real
// hang still fails.
jest.setTimeout(15_000);

describe('SignUp Component', () => {
  let store: ReturnType<typeof createTestStore>;
  let mockSendEmailVerification: jest.Mock;
  let mockNavigate: jest.Mock;
  let mockGoBack: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsMoneyAccountCountry = false;
    mockAccountGroupName = 'Account 1';
    mockSelectedImmersveAccount = { address: IMMERSVE_TEST_ADDRESS };
    const { selectPrimaryMoneyAccount } = jest.requireMock(
      '../../../../../selectors/moneyAccountController',
    );
    selectPrimaryMoneyAccount.mockReset();
    selectPrimaryMoneyAccount.mockImplementation(() => null);
    mockRecordProviderOnboardingStarted.mockResolvedValue(undefined);
    mockRecordCardActivated.mockResolvedValue(undefined);
    capturedOnValueChange = null;
    mockUseRoute.mockReturnValue({ params: undefined });
    mockGetUserDetails.mockReset();
    mockGetUserDetails.mockResolvedValue({});
    mockLogout.mockResolvedValue(undefined);
    mockRequestLegacyAccountClosure.mockResolvedValue(undefined);
    mockUseCardPostAuthRedirect.mockReturnValue(undefined);
    mockUseImmersveSupportedRegions.mockReturnValue({
      region: null,
      onboardingDocuments: [
        {
          id: 'generalTermsOfUse',
          title: 'Terms of Use',
          url: 'https://example.com/terms',
        },
        {
          id: 'privacyPolicy',
          title: 'Privacy Policy',
          url: 'https://example.com/privacy',
        },
      ],
      permanentDocuments: [],
      isLoading: false,
      error: null,
      refetch: mockRefetchLegalDocs,
    });
    mockRefetchLegalDocs.mockResolvedValue(null);
    mockNavigate = jest.fn();
    mockGoBack = jest.fn();
    mockUseNavigation.mockReturnValue({
      navigate: mockNavigate,
      goBack: mockGoBack,
    } as unknown as ReturnType<typeof useNavigation>);
    mockSendEmailVerification = jest
      .fn()
      .mockResolvedValue({ contactVerificationId: '123' });
    (useEmailVerificationSend as jest.Mock).mockReturnValue({
      sendEmailVerification: mockSendEmailVerification,
      isLoading: false,
      isError: false,
      error: null,
      reset: jest.fn(),
    });
    (useDebouncedValue as jest.Mock).mockImplementation((value) => value);
    (validateEmail as jest.Mock).mockReturnValue(true);
    (validatePassword as jest.Mock).mockReturnValue(true);
    const cardFlagSelectors = jest.requireMock(
      '../../../../../selectors/featureFlagController/card',
    );
    (cardFlagSelectors.selectCardImmersveEnabled as jest.Mock).mockReturnValue(
      false,
    );
    (
      cardFlagSelectors.selectCardImmersveCountries as jest.Mock
    ).mockReturnValue(['GB']);
    mockGetResumeCardInfo.mockResolvedValue(null);
    store = createTestStore();
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        trackEvent: mockTrackEvent,
        createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
      }),
    );
  });

  describe('Analytics', () => {
    const eventsNamed = (event: { category: string }) =>
      mockTrackEvent.mock.calls
        .map(
          (call) =>
            call[0] as {
              name: string;
              properties: Record<string, unknown>;
            },
        )
        .filter((trackedEvent) => trackedEvent?.name === event.category);

    it('tracks a prefilled country on CARD_VIEWED without a failure reason', async () => {
      const storeWithGeo = createTestStore({ geoLocation: 'US' });

      render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      await waitFor(() => {
        expect(eventsNamed(MetaMetricsEvents.CARD_VIEWED)).toHaveLength(1);
      });
      expect(eventsNamed(MetaMetricsEvents.CARD_VIEWED)[0].properties).toEqual({
        provider: 'baanx',
        screen: CardScreens.SIGN_UP,
        country_prefill_status: 'prefilled',
        location_format: 'country',
      });
    });

    it('tracks CARD_VIEWED with immersve provider for Immersve countries', async () => {
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(true);

      const storeWithImmersve = createTestStore({ geoLocation: 'GB' });

      render(
        <Provider store={storeWithImmersve}>
          <SignUp />
        </Provider>,
      );

      await waitFor(() => {
        expect(
          eventsNamed(MetaMetricsEvents.CARD_VIEWED)[0]?.properties,
        ).toEqual({
          provider: 'immersve',
          screen: CardScreens.SIGN_UP,
          country_prefill_status: 'prefilled',
          location_format: 'country',
        });
      });
    });

    it('tracks CARD_VIEWED once when the user later changes country', async () => {
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(true);

      const storeWithGeo = createTestStore({ geoLocation: 'US' });
      const { getByTestId } = render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      await waitFor(() => {
        expect(eventsNamed(MetaMetricsEvents.CARD_VIEWED)).toHaveLength(1);
      });

      mockTrackEvent.mockClear();

      fireEvent.press(getByTestId('signup-country-select'));
      expect(capturedOnValueChange).toBeTruthy();
      await act(async () => {
        capturedOnValueChange?.({
          key: 'GB',
          name: 'United Kingdom',
          canSignUp: true,
        });
      });

      expect(eventsNamed(MetaMetricsEvents.CARD_VIEWED)).toHaveLength(0);
    });

    it('tracks CARD_VIEWED after registration settings finish fetching', () => {
      const mockUseRegions = jest.requireMock('../../hooks/useRegions').default;
      const regionsResult = {
        allRegions: mockSignUpRegions,
        signUpRegions: mockSignUpRegions.filter(
          (region: { canSignUp: boolean }) => region.canSignUp,
        ),
        getRegionByCode: mockGetRegionByCode,
        isLoading: false,
        isRegistrationSettingsFetched: true,
      };
      mockUseRegions.mockReturnValue({
        allRegions: [],
        signUpRegions: [],
        getRegionByCode: () => null,
        isLoading: true,
        isRegistrationSettingsFetched: false,
      });

      const storeWithGeo = createTestStore({ geoLocation: 'GB' });
      const { rerender } = render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      expect(mockTrackEvent).not.toHaveBeenCalled();

      mockUseRegions.mockReturnValue(regionsResult);
      rerender(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEvents.CARD_VIEWED.category,
          properties: expect.objectContaining({
            country_prefill_status: 'prefilled',
            location_format: 'country',
          }),
        }),
      );

      mockUseRegions.mockImplementation(() => regionsResult);
    });

    it('tracks CARD_VIEWED when a known location has no terminal geolocation status', () => {
      render(
        <Provider
          store={createTestStore({ geoLocation: 'GB', geoStatus: 'idle' })}
        >
          <SignUp />
        </Provider>,
      );

      expect(mockSetUserLocation).toHaveBeenCalledWith('international');
      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEvents.CARD_VIEWED.category,
          properties: expect.objectContaining({
            country_prefill_status: 'prefilled',
            location_format: 'country',
          }),
        }),
      );
    });

    it('does not track CARD_VIEWED while geolocation is loading', () => {
      const storeWithGeo = createTestStore({
        geoLocation: 'GB',
        geoStatus: 'loading',
      });

      render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      expect(mockTrackEvent).not.toHaveBeenCalled();
      expect(mockSetUserLocation).toHaveBeenCalledWith('international');
    });

    it('tracks CARD_VIEWED after a loading geolocation resolves to a country', () => {
      const storeWithGeo = createTestStore({
        geoLocation: 'UNKNOWN',
        geoStatus: 'loading',
      });

      render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      expect(mockTrackEvent).not.toHaveBeenCalled();

      act(() => {
        storeWithGeo.dispatch({
          type: 'test/set-geolocation',
          payload: { location: 'GB', status: 'complete' },
        });
      });

      expect(eventsNamed(MetaMetricsEvents.CARD_VIEWED)[0]?.properties).toEqual(
        {
          provider: 'baanx',
          screen: CardScreens.SIGN_UP,
          country_prefill_status: 'prefilled',
          location_format: 'country',
        },
      );
    });

    it('tracks a geolocation error without a provider', () => {
      render(
        <Provider
          store={createTestStore({ geoLocation: 'US', geoStatus: 'error' })}
        >
          <SignUp />
        </Provider>,
      );

      expect(eventsNamed(MetaMetricsEvents.CARD_VIEWED)[0]?.properties).toEqual(
        {
          screen: CardScreens.SIGN_UP,
          country_prefill_status: 'failed',
          country_prefill_failure_reason: 'geolocation_error',
          location_format: 'country',
        },
      );
      expect(mockSetUserLocation).not.toHaveBeenCalled();
    });

    it('tracks an unknown location after geolocation completes', () => {
      render(
        <Provider store={createTestStore({ geoLocation: 'UNKNOWN' })}>
          <SignUp />
        </Provider>,
      );

      expect(eventsNamed(MetaMetricsEvents.CARD_VIEWED)[0]?.properties).toEqual(
        {
          screen: CardScreens.SIGN_UP,
          country_prefill_status: 'failed',
          country_prefill_failure_reason: 'unknown_location',
          location_format: 'unknown',
        },
      );
    });

    it('tracks a location that is not a registration country', () => {
      render(
        <Provider store={createTestStore({ geoLocation: 'JP' })}>
          <SignUp />
        </Provider>,
      );

      expect(eventsNamed(MetaMetricsEvents.CARD_VIEWED)[0]?.properties).toEqual(
        {
          screen: CardScreens.SIGN_UP,
          country_prefill_status: 'failed',
          country_prefill_failure_reason: 'unmatched_location',
          location_format: 'country',
        },
      );
    });

    it('tracks unavailable registration settings ahead of geolocation', () => {
      const mockUseRegions = jest.requireMock('../../hooks/useRegions').default;
      mockUseRegions.mockReturnValue({
        allRegions: [],
        signUpRegions: [],
        getRegionByCode: () => null,
        isLoading: false,
        isRegistrationSettingsFetched: true,
      });

      render(
        <Provider
          store={createTestStore({ geoLocation: 'GB', geoStatus: 'error' })}
        >
          <SignUp />
        </Provider>,
      );

      expect(eventsNamed(MetaMetricsEvents.CARD_VIEWED)[0]?.properties).toEqual(
        {
          screen: CardScreens.SIGN_UP,
          country_prefill_status: 'failed',
          country_prefill_failure_reason: 'registration_settings_unavailable',
          location_format: 'country',
        },
      );

      mockUseRegions.mockImplementation(() => ({
        allRegions: mockSignUpRegions,
        signUpRegions: mockSignUpRegions.filter(
          (region: { canSignUp: boolean }) => region.canSignUp,
        ),
        getRegionByCode: mockGetRegionByCode,
        isLoading: false,
        isRegistrationSettingsFetched: true,
      }));
    });

    it('tracks CARD_BUTTON_CLICKED with SIGN_UP_BUTTON when continue is pressed', async () => {
      const storeWithGeo = createTestStore({ geoLocation: 'US' });

      const { getByTestId } = render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      const passwordInput = getByTestId('signup-password-input');
      const continueButton = getByTestId('signup-continue-button');

      await act(async () => {
        fireEvent.changeText(emailInput, 'test@example.com');
        fireEvent.changeText(passwordInput, 'Password123!');
      });

      await waitFor(() => {
        expect(continueButton).toBeEnabled();
      });

      mockTrackEvent.mockClear();

      await act(async () => {
        fireEvent.press(continueButton);
      });

      expect(eventsNamed(MetaMetricsEvents.CARD_BUTTON_CLICKED)).toEqual([
        expect.objectContaining({
          properties: {
            provider: 'baanx',
            action: CardActions.SIGN_UP_BUTTON,
          },
        }),
      ]);
    });
  });

  describe('Initial Render', () => {
    it('renders all form fields with correct testIDs', () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      expect(getByTestId('signup-email-input')).toBeTruthy();
      expect(getByTestId('signup-password-input')).toBeTruthy();
      expect(getByTestId('signup-country-select')).toBeTruthy();
      expect(getByTestId('signup-continue-button')).toBeTruthy();
      expect(getByTestId('signup-password-visibility-toggle')).toBeTruthy();
    });

    it('has continue button disabled initially', () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const continueButton = getByTestId('signup-continue-button');
      expect(continueButton).toBeDisabled();
    });

    it('does not show error messages initially', () => {
      const { queryByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      expect(queryByTestId('signup-email-error-text')).not.toBeOnTheScreen();
      expect(queryByTestId('signup-password-error-text')).not.toBeOnTheScreen();
    });
  });

  describe('Email Input', () => {
    it('uses the email keyboard and autofill hints', () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      expect(emailInput.props.keyboardType).toBe('email-address');
      expect(emailInput.props.autoComplete).toBe('email');
      expect(emailInput.props.textContentType).toBe('emailAddress');
      expect(emailInput.props.autoCapitalize).toBe('none');
      expect(emailInput.props.autoCorrect).toBe(false);
    });

    it('allows text input', () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      fireEvent.changeText(emailInput, 'test@example.com');

      expect(emailInput.props.value).toBe('test@example.com');
    });

    it('shows error message when email is invalid', async () => {
      (validateEmail as jest.Mock).mockReturnValue(false);
      const { getByTestId, findByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      await act(async () => {
        fireEvent.changeText(emailInput, 'invalid-email');
      });

      const errorText = await findByTestId('signup-email-error-text');
      expect(errorText).toBeTruthy();
    });

    it('does not show error message when email is valid', async () => {
      (validateEmail as jest.Mock).mockReturnValue(true);
      const { getByTestId, queryByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      await act(async () => {
        fireEvent.changeText(emailInput, 'valid@example.com');
      });

      await waitFor(() => {
        expect(queryByTestId('signup-email-error-text')).not.toBeOnTheScreen();
      });
    });
  });

  describe('Password Input', () => {
    it('allows text input', () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const passwordInput = getByTestId('signup-password-input');
      fireEvent.changeText(passwordInput, 'password123');

      expect(passwordInput.props.value).toBe('password123');
    });

    it('has password hidden by default (secureTextEntry)', () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const passwordInput = getByTestId('signup-password-input');
      expect(passwordInput.props.secureTextEntry).toBe(true);
    });

    it('toggles password visibility when eye icon is pressed', () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const passwordInput = getByTestId('signup-password-input');
      const visibilityToggle = getByTestId('signup-password-visibility-toggle');

      // Initially hidden
      expect(passwordInput.props.secureTextEntry).toBe(true);

      // Press to show password
      fireEvent.press(visibilityToggle);
      expect(passwordInput.props.secureTextEntry).toBe(false);

      // Press again to hide password
      fireEvent.press(visibilityToggle);
      expect(passwordInput.props.secureTextEntry).toBe(true);
    });

    it('shows description by default when no error', () => {
      const { getByText, queryByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      // Description should be visible
      expect(
        getByText('card.card_onboarding.sign_up.password_description'),
      ).toBeTruthy();

      // Error should not be visible
      expect(queryByTestId('signup-password-error-text')).not.toBeOnTheScreen();
    });

    it('shows error message and hides description when password is invalid', async () => {
      (validatePassword as jest.Mock).mockReturnValue(false);
      const { getByTestId, findByTestId, queryByText } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const passwordInput = getByTestId('signup-password-input');
      await act(async () => {
        fireEvent.changeText(passwordInput, 'weak');
      });

      // Error should be visible
      const errorText = await findByTestId('signup-password-error-text');
      expect(errorText).toBeTruthy();

      // Description should be hidden when error is shown
      expect(
        queryByText('card.card_onboarding.sign_up.password_description'),
      ).not.toBeOnTheScreen();
    });

    it('shows description again when password becomes valid', async () => {
      (validatePassword as jest.Mock).mockReturnValue(false);
      const { getByTestId, findByTestId, queryByTestId, getByText } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const passwordInput = getByTestId('signup-password-input');

      // First, enter invalid password
      await act(async () => {
        fireEvent.changeText(passwordInput, 'weak');
      });

      // Error should be visible
      await findByTestId('signup-password-error-text');

      // Now enter valid password
      (validatePassword as jest.Mock).mockReturnValue(true);
      await act(async () => {
        fireEvent.changeText(passwordInput, 'ValidPassword123!');
      });

      // Error should be hidden
      await waitFor(() => {
        expect(
          queryByTestId('signup-password-error-text'),
        ).not.toBeOnTheScreen();
      });

      // Description should be visible again
      expect(
        getByText('card.card_onboarding.sign_up.password_description'),
      ).toBeTruthy();
    });
  });

  describe('Country Selection', () => {
    it('renders country select touchable', () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const countrySelect = getByTestId('signup-country-select');
      expect(countrySelect).toBeTruthy();
    });

    it('navigates to region selector modal on press', () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const countrySelect = getByTestId('signup-country-select');
      fireEvent.press(countrySelect);

      expect(mockNavigate).toHaveBeenCalled();
    });

    it('prefills country when geoLocation matches a supported country', () => {
      const storeWithGeo = createTestStore({ geoLocation: 'CA' });

      const { getByText } = render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      expect(getByText('Canada', { exact: false })).toBeOnTheScreen();
      expect(mockSetUserLocation).toHaveBeenCalledWith('international');
    });

    it('prefills country and sets US location when geoLocation is US', () => {
      const storeWithGeo = createTestStore({ geoLocation: 'US' });

      render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      expect(mockSetUserLocation).toHaveBeenCalledWith('us');
    });

    it('prefills the US country from a subdivision geolocation', () => {
      const { getByText } = render(
        <Provider store={createTestStore({ geoLocation: 'US-NY' })}>
          <SignUp />
        </Provider>,
      );

      expect(getByText('United States', { exact: false })).toBeOnTheScreen();
      expect(mockSetUserLocation).toHaveBeenCalledWith('us');
      expect(mockSetSelectedCountry).toHaveBeenCalledWith('US');
      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEvents.CARD_VIEWED.category,
          properties: expect.objectContaining({
            country_prefill_status: 'prefilled',
            location_format: 'subdivision',
          }),
        }),
      );
    });

    it('prefills the Canada country from a subdivision geolocation', () => {
      const { getByText } = render(
        <Provider store={createTestStore({ geoLocation: 'CA-ON' })}>
          <SignUp />
        </Provider>,
      );

      expect(getByText('Canada', { exact: false })).toBeOnTheScreen();
      expect(mockSetUserLocation).toHaveBeenCalledWith('international');
      expect(mockSetSelectedCountry).toHaveBeenCalledWith('CA');
    });

    it('does not set userCardLocation when geoLocation is UNKNOWN', () => {
      const storeWithUnknown = createTestStore({ geoLocation: 'UNKNOWN' });

      render(
        <Provider store={storeWithUnknown}>
          <SignUp />
        </Provider>,
      );

      expect(mockSetUserLocation).not.toHaveBeenCalled();
    });

    it('does not set userCardLocation when geoLocation does not match any available region', () => {
      const storeWithUnsupported = createTestStore({ geoLocation: 'JP' });

      render(
        <Provider store={storeWithUnsupported}>
          <SignUp />
        </Provider>,
      );

      expect(mockSetUserLocation).not.toHaveBeenCalled();
    });

    it('pre-selects country when geoLocation matches a canSignUp: false country and enables waitlist mode', () => {
      // GB exists in allRegions with canSignUp: false — now gets auto-selected and shows waitlist CTA
      const storeWithGB = createTestStore({ geoLocation: 'GB' });

      const { getByText, getByTestId, queryByTestId } = render(
        <Provider store={storeWithGB}>
          <SignUp />
        </Provider>,
      );

      // GB is now pre-selected
      expect(getByText('United Kingdom', { exact: false })).toBeOnTheScreen();
      // Button is enabled (country is selected) and shows waitlist label
      expect(getByTestId('signup-continue-button')).toBeEnabled();
      // Country not available info text shown
      expect(
        getByTestId('signup-country-not-available-text'),
      ).toBeOnTheScreen();
      // Password field hidden in waitlist mode
      expect(queryByTestId('signup-password-input')).not.toBeOnTheScreen();
      // GB maps to 'international' location
      expect(mockSetUserLocation).toHaveBeenCalledWith('international');
    });

    it('routes the selected country to the provider via setSelectedCountry on prefill', () => {
      const storeWithGeo = createTestStore({ geoLocation: 'US' });

      render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      expect(mockSetSelectedCountry).toHaveBeenCalledWith('US');
    });

    it('treats an Immersve country as supported (no waitlist) when onboarding is enabled', () => {
      // cardImmersveCountries defaults to ['GB']; enable the gate.
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(true);

      const storeWithImmersve = createTestStore({ geoLocation: 'GB' });

      const { getByText, getByTestId, queryByTestId } = render(
        <Provider store={storeWithImmersve}>
          <SignUp />
        </Provider>,
      );

      // GB is pre-selected but treated as supported (Immersve), not waitlist
      expect(getByText('United Kingdom', { exact: false })).toBeOnTheScreen();
      expect(
        queryByTestId('signup-country-not-available-text'),
      ).not.toBeOnTheScreen();
      // Immersve mode: password hidden, phone + account picker shown instead
      expect(queryByTestId('signup-password-input')).not.toBeOnTheScreen();
      expect(
        getByTestId('signup-immersve-phone-number-input'),
      ).toBeOnTheScreen();
      expect(getByTestId('signup-immersve-account-select')).toBeOnTheScreen();
      expect(getByTestId('signup-immersve-account-avatar')).toBeOnTheScreen();
      expect(mockSetSelectedCountry).toHaveBeenCalledWith('GB');
    });

    it('locks sign-up to the Money account when one exists', () => {
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      const moneySelectors = jest.requireMock(
        '../../../../../selectors/moneyAccountController',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(true);
      moneySelectors.selectPrimaryMoneyAccount.mockReturnValue({
        address: '0x1234567890123456789012345678901234567890',
      });
      mockIsMoneyAccountCountry = true;

      const { getByTestId, queryByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'GB' })}>
          <SignUp />
        </Provider>,
      );

      expect(
        getByTestId('signup-immersve-money-account-row'),
      ).toBeOnTheScreen();
      expect(queryByTestId('signup-immersve-account-select')).toBeNull();
      expect(queryByTestId('signup-money-account-required')).toBeNull();
    });

    it('renders the account picker without an avatar when no account is selected', () => {
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(true);
      mockAccountGroupName = null;
      mockSelectedImmersveAccount = null;

      const { getByTestId, queryByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'GB' })}>
          <SignUp />
        </Provider>,
      );

      expect(getByTestId('signup-immersve-account-select')).toBeOnTheScreen();
      expect(queryByTestId('signup-immersve-account-avatar')).toBeNull();
    });

    it('asks for a Money account when the country requires one and none exists', () => {
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(true);
      mockIsMoneyAccountCountry = true;

      const { getByTestId, queryByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'GB' })}>
          <SignUp />
        </Provider>,
      );

      expect(getByTestId('signup-money-account-required')).toBeOnTheScreen();
      expect(queryByTestId('signup-immersve-money-account-row')).toBeNull();
      expect(queryByTestId('signup-immersve-account-select')).toBeNull();
    });

    // Unit fallback: SignUp has no *.view.test.tsx; this file already renders
    // the screen with mocked hooks/selectors. Title and description stay on
    // the shared keys for Baanx and Immersve.
    it('uses the shared sign-up title and description for Immersve countries', () => {
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(true);

      const storeWithImmersve = createTestStore({ geoLocation: 'GB' });

      const { getByTestId, queryByText } = render(
        <Provider store={storeWithImmersve}>
          <SignUp />
        </Provider>,
      );

      expect(getByTestId('onboarding-step-title')).toHaveTextContent(
        'card.card_onboarding.sign_up.title',
      );
      expect(getByTestId('onboarding-step-description')).toHaveTextContent(
        'card.card_onboarding.sign_up.description',
      );
      expect(
        queryByText('card.card_onboarding.sign_up.title_immersve'),
      ).not.toBeOnTheScreen();
      expect(
        queryByText('card.card_onboarding.sign_up.description_immersve'),
      ).not.toBeOnTheScreen();
    });

    it('renders Immersve-only field labels on the signup screen', () => {
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(true);

      const storeWithImmersve = createTestStore({ geoLocation: 'GB' });

      const { getByText, getByTestId, queryByText } = render(
        <Provider store={storeWithImmersve}>
          <SignUp />
        </Provider>,
      );

      expect(
        getByText('card.card_onboarding.sign_up.email_label'),
      ).toBeOnTheScreen();
      expect(
        getByText('card.card_onboarding.sign_up.phone_number_label_immersve'),
      ).toBeOnTheScreen();
      expect(
        getByText('card.card_onboarding.sign_up.account_label_immersve'),
      ).toBeOnTheScreen();
      expect(
        getByText('card.card_onboarding.sign_up.account_description_immersve'),
      ).toBeOnTheScreen();
      expect(
        getByTestId('signup-i-already-have-an-account-text'),
      ).toHaveTextContent(
        'card.card_onboarding.sign_up.i_already_have_an_account_immersve',
      );
      expect(
        queryByText('card.card_onboarding.set_phone_number.phone_number_label'),
      ).not.toBeOnTheScreen();
    });

    it('keeps the Figma signup copy on the shared English strings', () => {
      const { sign_up: signUp, set_phone_number: setPhoneNumber } =
        en.card.card_onboarding;

      expect(signUp.title).toBe('Set up your MetaMask Card');
      expect(signUp.description).toBe(
        'We need a few details to get your card ready.',
      );
      expect(signUp.email_label).toBe('Email');
      expect(signUp.phone_number_label_immersve).toBe('Phone number');
      expect(signUp.account_label_immersve).toBe('Spending account');
      expect(signUp.account_description_immersve).toBe(
        'Card purchases will come from this account.',
      );
      expect(signUp.i_already_have_an_account_immersve).toBe(
        'I already have a MetaMask Card',
      );
      expect(signUp.clickwrap_prefix).toBe(
        'By pressing "Next", you accept Immersve\'s ',
      );
      expect(setPhoneNumber.phone_number_label).toBe('Enter phone number');
    });

    const enableImmersve = () => {
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(true);
    };

    const fillImmersveForm = (getByTestId: (id: string) => unknown) => {
      fireEvent.changeText(
        getByTestId('signup-email-input') as never,
        'gb@example.com',
      );
      fireEvent.changeText(
        getByTestId('signup-immersve-phone-number-input') as never,
        '7911123456',
      );
    };

    it('shows Immersve legal clickwrap for Immersve countries', () => {
      enableImmersve();
      const storeWithImmersve = createTestStore({ geoLocation: 'GB' });

      const { getByTestId, queryByTestId } = render(
        <Provider store={storeWithImmersve}>
          <SignUp />
        </Provider>,
      );

      expect(getByTestId('signup-immersve-legal-clickwrap')).toBeOnTheScreen();
      expect(queryByTestId('signup-password-input')).not.toBeOnTheScreen();
      expect(mockUseImmersveSupportedRegions).toHaveBeenCalledWith('GB');
    });

    it('hides Immersve legal clickwrap for non-Immersve countries', () => {
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(false);

      const { queryByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      expect(queryByTestId('signup-immersve-legal-clickwrap')).toBeNull();
    });

    it('disables Next while Immersve legal docs are loading', () => {
      enableImmersve();
      mockUseImmersveSupportedRegions.mockReturnValue({
        region: null,
        onboardingDocuments: [],
        permanentDocuments: [],
        isLoading: true,
        error: null,
        refetch: mockRefetchLegalDocs,
      });

      const storeWithImmersve = createTestStore({ geoLocation: 'GB' });
      const { getByTestId } = render(
        <Provider store={storeWithImmersve}>
          <SignUp />
        </Provider>,
      );

      fillImmersveForm(getByTestId);

      expect(getByTestId('signup-continue-button')).toBeDisabled();
      expect(getByTestId('signup-immersve-legal-loading')).toBeOnTheScreen();
    });

    it('disables Next and shows retry when Immersve legal docs fail to load', () => {
      enableImmersve();
      mockUseImmersveSupportedRegions.mockReturnValue({
        region: null,
        onboardingDocuments: [],
        permanentDocuments: [],
        isLoading: false,
        error: new Error('502'),
        refetch: mockRefetchLegalDocs,
      });

      const storeWithImmersve = createTestStore({ geoLocation: 'GB' });
      const { getByTestId } = render(
        <Provider store={storeWithImmersve}>
          <SignUp />
        </Provider>,
      );

      fillImmersveForm(getByTestId);

      expect(getByTestId('signup-continue-button')).toBeDisabled();
      fireEvent.press(getByTestId('signup-immersve-legal-retry'));
      expect(mockRefetchLegalDocs).toHaveBeenCalled();
    });

    it('disables Next and shows retry when Immersve legal docs are empty after load', () => {
      enableImmersve();
      mockUseImmersveSupportedRegions.mockReturnValue({
        region: null,
        onboardingDocuments: [],
        permanentDocuments: [],
        isLoading: false,
        error: null,
        refetch: mockRefetchLegalDocs,
      });

      const storeWithImmersve = createTestStore({ geoLocation: 'GB' });
      const { getByTestId } = render(
        <Provider store={storeWithImmersve}>
          <SignUp />
        </Provider>,
      );

      fillImmersveForm(getByTestId);

      expect(getByTestId('signup-continue-button')).toBeDisabled();
      expect(getByTestId('signup-immersve-legal-error')).toBeOnTheScreen();
      fireEvent.press(getByTestId('signup-immersve-legal-retry'));
      expect(mockRefetchLegalDocs).toHaveBeenCalled();
    });

    it('new user: SIWE, creates a funding source, patches contact, then routes', async () => {
      enableImmersve();
      mockImmersveSignIn.mockResolvedValue({ done: true });
      mockGetFundingSources.mockResolvedValue([]);
      mockCreateFundingSource.mockResolvedValue({ id: 'fs-1' });
      mockPatchContactDetails.mockResolvedValue(undefined);
      mockGetSpendingPrerequisites
        .mockResolvedValueOnce({
          prerequisites: [
            {
              stage: 'kyc',
              status: 'action-required',
              actionType: 'submit_contact_phone',
            },
          ],
        })
        .mockResolvedValueOnce({
          prerequisites: [
            {
              stage: 'kyc',
              status: 'action-required',
              actionType: 'follow_kyc_url',
              params: { kycUrl: 'https://kyc' },
            },
          ],
        });

      const { getByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'GB' })}>
          <SignUp />
        </Provider>,
      );

      fillImmersveForm(getByTestId);
      await act(async () => {
        fireEvent.press(getByTestId('signup-continue-button'));
      });

      expect(mockImmersveSignIn).toHaveBeenCalledWith({
        country: 'GB',
        address: IMMERSVE_TEST_ADDRESS,
      });
      expect(mockGetFundingSources).toHaveBeenCalled();
      expect(mockCreateFundingSource).toHaveBeenCalled();
      await waitFor(() =>
        expect(mockPatchContactDetails).toHaveBeenCalledWith({
          email: 'gb@example.com',
          phone: '+447911123456',
        }),
      );
      expect(mockRouteImmersve).toHaveBeenCalledWith(
        { type: 'kyc', url: 'https://kyc', ctaHint: undefined, reasons: [] },
        expect.objectContaining({
          email: 'gb@example.com',
          countryKey: 'GB',
          hasExistingCard: false,
          fundingAddress: expect.any(String),
        }),
      );
    });

    it('existing user: reuses the funding source (no create) and routes to their state', async () => {
      enableImmersve();
      mockImmersveSignIn.mockResolvedValue({ done: true });
      mockGetFundingSources.mockResolvedValue([{ id: 'fs-existing' }]);
      // Empty prerequisites → all satisfied → active.
      mockGetSpendingPrerequisites.mockResolvedValue({ prerequisites: [] });

      const { getByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'GB' })}>
          <SignUp />
        </Provider>,
      );

      fillImmersveForm(getByTestId);
      await act(async () => {
        fireEvent.press(getByTestId('signup-continue-button'));
      });

      expect(mockCreateFundingSource).not.toHaveBeenCalled();
      expect(mockPatchContactDetails).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(mockGetSpendingPrerequisites).toHaveBeenCalledWith(
          'fs-existing',
          expect.anything(),
        ),
      );
      expect(mockRouteImmersve).toHaveBeenCalledWith(
        { type: 'active' },
        expect.objectContaining({
          email: 'gb@example.com',
          countryKey: 'GB',
          hasExistingCard: false,
          fundingAddress: expect.any(String),
        }),
      );
    });

    it('surfaces an inline error and does not route when resolution fails', async () => {
      enableImmersve();
      mockImmersveSignIn.mockResolvedValue({ done: true });
      mockGetFundingSources.mockRejectedValue(new Error('boom'));

      const { getByTestId, queryByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'GB' })}>
          <SignUp />
        </Provider>,
      );

      fillImmersveForm(getByTestId);
      await act(async () => {
        fireEvent.press(getByTestId('signup-continue-button'));
      });

      expect(mockRouteImmersve).not.toHaveBeenCalled();
      expect(queryByTestId('signup-immersve-error-text')).toBeOnTheScreen();
    });

    it('dismisses the keyboard without continuing when the phone keypad is submitted', async () => {
      enableImmersve();
      const dismissSpy = jest
        .spyOn(Keyboard, 'dismiss')
        .mockImplementation(() => undefined);

      const { getByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'GB' })}>
          <SignUp />
        </Provider>,
      );

      fillImmersveForm(getByTestId);
      await act(async () => {
        fireEvent(
          getByTestId('signup-immersve-phone-number-input'),
          'onSubmitEditing',
        );
      });

      expect(dismissSpy).toHaveBeenCalled();
      expect(mockImmersveSignIn).not.toHaveBeenCalled();
      expect(mockRouteImmersve).not.toHaveBeenCalled();
      dismissSpy.mockRestore();
    });

    it('does not re-run auto-selection when getRegionByCode reference changes after initial selection', () => {
      // Simulates a background re-fetch of registrationSettings that produces a
      // new getRegionByCode reference without changing the actual data.
      const storeWithGeo = createTestStore({ geoLocation: 'US' });
      const mockUseRegions = jest.requireMock('../../hooks/useRegions').default;

      const firstGetRegionByCode = jest.fn(mockGetRegionByCode);
      mockUseRegions.mockReturnValue({
        allRegions: mockSignUpRegions,
        signUpRegions: mockSignUpRegions.filter((r) => r.canSignUp),
        getRegionByCode: firstGetRegionByCode,
        isLoading: false,
        isRegistrationSettingsFetched: true,
      });

      const { getByText, rerender } = render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      // US was auto-selected on first render
      expect(getByText('United States', { exact: false })).toBeOnTheScreen();
      expect(firstGetRegionByCode).toHaveBeenCalledTimes(1);

      // Simulate background refetch: new function identity, same data
      const secondGetRegionByCode = jest.fn(mockGetRegionByCode);
      mockUseRegions.mockReturnValue({
        allRegions: mockSignUpRegions,
        signUpRegions: mockSignUpRegions.filter((r) => r.canSignUp),
        getRegionByCode: secondGetRegionByCode,
        isLoading: false,
        isRegistrationSettingsFetched: true,
      });

      rerender(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      // hasAutoSelectedCountry ref must have blocked the second run
      expect(secondGetRegionByCode).not.toHaveBeenCalled();
      expect(getByText('United States', { exact: false })).toBeOnTheScreen();
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    });
  });

  describe('Form Validation', () => {
    it('enables continue button when all fields are valid', async () => {
      // useRegions is mocked to return signUpRegions; geoLocation US prefills country via effect
      const storeWithGeo = createTestStore({ geoLocation: 'US' });

      const { getByTestId } = render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      const passwordInput = getByTestId('signup-password-input');
      const continueButton = getByTestId('signup-continue-button');

      // Fill in all form fields
      await act(async () => {
        fireEvent.changeText(emailInput, 'test@example.com');
        fireEvent.changeText(passwordInput, 'Password123!');
      });

      // Now check if the continue button is enabled
      await waitFor(
        () => {
          expect(continueButton).toBeEnabled();
        },
        { timeout: 3000 },
      );
    });

    it('keeps continue button disabled when email is invalid', async () => {
      (validateEmail as jest.Mock).mockReturnValue(false);
      const storeWithGeo = createTestStore({ geoLocation: 'US' });

      const { getByTestId } = render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      const passwordInput = getByTestId('signup-password-input');
      const continueButton = getByTestId('signup-continue-button');

      await act(async () => {
        fireEvent.changeText(emailInput, 'invalid-email');
        fireEvent.changeText(passwordInput, 'Password123!');
      });

      await waitFor(() => {
        expect(continueButton).toBeDisabled();
      });
    });

    it('keeps continue button disabled when password is invalid', async () => {
      (validatePassword as jest.Mock).mockReturnValue(false);
      const storeWithCountry = createTestStore({
        onboarding: {
          selectedCountry: { key: 'US', name: 'United States' },
          onboardingId: null,
          contactVerificationId: null,
          user: null,
        },
      });

      const { getByTestId } = render(
        <Provider store={storeWithCountry}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      const passwordInput = getByTestId('signup-password-input');
      const continueButton = getByTestId('signup-continue-button');

      await act(async () => {
        fireEvent.changeText(emailInput, 'test@example.com');
        fireEvent.changeText(passwordInput, 'weak');
      });

      await waitFor(() => {
        expect(continueButton).toBeDisabled();
      });
    });

    it('keeps continue button disabled when no country is selected', async () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      const passwordInput = getByTestId('signup-password-input');
      const continueButton = getByTestId('signup-continue-button');

      await act(async () => {
        fireEvent.changeText(emailInput, 'test@example.com');
        fireEvent.changeText(passwordInput, 'Password123!');
        // Don't select country
      });

      await waitFor(() => {
        expect(continueButton).toBeDisabled();
      });
    });
  });

  describe('Form Submission', () => {
    it('calls sendEmailVerification when continue button is pressed', async () => {
      const storeWithGeo = createTestStore({ geoLocation: 'US' });

      const { getByTestId } = render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      const passwordInput = getByTestId('signup-password-input');
      const continueButton = getByTestId('signup-continue-button');

      await act(async () => {
        fireEvent.changeText(emailInput, 'test@example.com');
        fireEvent.changeText(passwordInput, 'Password123!');
      });

      await waitFor(() => {
        expect(continueButton).toBeEnabled();
      });

      await act(async () => {
        fireEvent.press(continueButton);
      });

      expect(mockSendEmailVerification).toHaveBeenCalled();
    });

    it('passes countryKey to ConfirmEmail navigation params', async () => {
      const storeWithGeo = createTestStore({ geoLocation: 'US' });

      const { getByTestId } = render(
        <Provider store={storeWithGeo}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      const passwordInput = getByTestId('signup-password-input');
      const continueButton = getByTestId('signup-continue-button');

      await act(async () => {
        fireEvent.changeText(emailInput, 'test@example.com');
        fireEvent.changeText(passwordInput, 'Password123!');
      });

      await waitFor(() => {
        expect(continueButton).toBeEnabled();
      });

      await act(async () => {
        fireEvent.press(continueButton);
      });

      expect(mockNavigate).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          email: 'test@example.com',
          password: 'Password123!',
          countryKey: 'US',
        }),
      );
    });

    it('does not call sendEmailVerification when continue button is disabled', async () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const continueButton = getByTestId('signup-continue-button');

      await act(async () => {
        fireEvent.press(continueButton);
      });

      expect(mockSendEmailVerification).not.toHaveBeenCalled();
    });
  });

  describe('Error Handling', () => {
    it('shows email verification error when present', async () => {
      (useEmailVerificationSend as jest.Mock).mockReturnValue({
        sendEmailVerification: jest.fn(),
        isLoading: false,
        isError: true,
        error: 'Email verification failed',
        reset: jest.fn(),
      });

      const { getByTestId, findByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const emailInput = getByTestId('signup-email-input');
      await act(async () => {
        fireEvent.changeText(emailInput, 'test@example.com');
      });

      const errorText = await findByTestId('signup-email-error-text');
      expect(errorText).toBeTruthy();
    });
  });

  describe('Navigation', () => {
    it('navigates to authentication when "I already have an account" is pressed (direct card flow)', () => {
      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      const alreadyHaveAccountButton = getByTestId(
        'signup-i-already-have-an-account-text',
      );
      fireEvent.press(alreadyHaveAccountButton);

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.CARD.AUTHENTICATION,
        undefined,
        { pop: true, merge: true },
      );
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('forwards postAuthRedirect to authentication when opened from Money', () => {
      mockUseCardPostAuthRedirect.mockReturnValue(MONEY_HOME_CARD_ORIGIN);

      const { getByTestId } = render(
        <Provider store={store}>
          <SignUp />
        </Provider>,
      );

      fireEvent.press(getByTestId('signup-i-already-have-an-account-text'));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.CARD.AUTHENTICATION,
        { postAuthRedirect: MONEY_HOME_CARD_ORIGIN },
        { pop: true, merge: true },
      );
      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('UK migration handoff', () => {
    const enableImmersve = () => {
      const { selectCardImmersveEnabled } = jest.requireMock(
        '../../../../../selectors/featureFlagController/card',
      );
      (selectCardImmersveEnabled as jest.Mock).mockReturnValue(true);
    };

    beforeEach(() => {
      mockUseRoute.mockReturnValue({ params: { fromMigration: true } });
      enableImmersve();
    });

    it('preselects UK without calling setSelectedCountry on mount', () => {
      const { getByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'US' })}>
          <SignUp />
        </Provider>,
      );

      expect(getByTestId('signup-country-select')).toHaveTextContent(
        /United Kingdom/,
      );
      expect(mockSetSelectedCountry).not.toHaveBeenCalled();
      expect(mockSetUserLocation).not.toHaveBeenCalled();
    });

    it('hides the already-have-an-account link', () => {
      const { queryByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'US' })}>
          <SignUp />
        </Provider>,
      );

      expect(
        queryByTestId('signup-i-already-have-an-account-text'),
      ).not.toBeOnTheScreen();
    });

    it('ignores country select presses', () => {
      const { getByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'US' })}>
          <SignUp />
        </Provider>,
      );

      fireEvent.press(getByTestId('signup-country-select'));

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('shows migration clickwrap suffix', () => {
      const { getByTestId } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      expect(getByTestId('signup-immersve-legal-clickwrap')).toHaveTextContent(
        /clickwrap_suffix_migration/,
      );
    });

    it('reports the US phase when the UK flag is in a different phase', async () => {
      mockUseRoute.mockReturnValue({
        params: { fromMigration: true, migrationCountry: 'US' },
      });

      render(
        <Provider store={createTestStore({ geoLocation: 'US' })}>
          <SignUp />
        </Provider>,
      );

      await waitFor(() => {
        expect(mockTrackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.CARD_VIEWED.category,
            properties: expect.objectContaining({
              flow: CardFlow.MIGRATION,
              migration_phase: 'post_cutoff',
            }),
          }),
        );
      });
    });

    it('tracks CARD_VIEWED with migration flow props', async () => {
      render(
        <Provider store={createTestStore({ geoLocation: 'US' })}>
          <SignUp />
        </Provider>,
      );

      await waitFor(() => {
        expect(mockTrackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.CARD_VIEWED.category,
            properties: {
              provider: 'immersve',
              screen: CardScreens.SIGN_UP,
              flow: CardFlow.MIGRATION,
              migration_phase: 'grace_window',
              badge_reasons: ['card_migration'],
              country_prefill_status: 'skipped_uk_migration',
              location_format: 'country',
            },
          }),
        );
      });
    });

    it('tracks SIGN_UP_BUTTON with migration flow and country codes only', async () => {
      mockImmersveSignIn.mockResolvedValue({ done: true });
      mockGetFundingSources.mockResolvedValue([{ id: 'fs-existing' }]);
      mockGetSpendingPrerequisites.mockResolvedValue({ prerequisites: [] });

      const { getByTestId } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      fireEvent.changeText(getByTestId('signup-email-input'), 'gb@example.com');
      fireEvent.changeText(
        getByTestId('signup-immersve-phone-number-input'),
        '7911123456',
      );
      mockTrackEvent.mockClear();

      await act(async () => {
        fireEvent.press(getByTestId('signup-continue-button'));
      });

      const buttonEvent = mockTrackEvent.mock.calls
        .map(
          (call) =>
            call[0] as {
              name: string;
              properties: Record<string, unknown>;
            },
        )
        .find(
          (event) =>
            event.name === MetaMetricsEvents.CARD_BUTTON_CLICKED.category,
        );

      expect(buttonEvent?.properties).toEqual({
        provider: 'immersve',
        action: CardActions.SIGN_UP_BUTTON,
        flow: CardFlow.MIGRATION,
        migration_phase: 'grace_window',
        badge_reasons: ['card_migration'],
        country_of_residence: 'GB',
        phone_number_country_code: '44',
      });
      expect(buttonEvent?.properties).not.toHaveProperty('email');
      expect(buttonEvent?.properties).not.toHaveProperty('phone');
    });

    it('prefills phone region after regions load when user details were pending', async () => {
      const mockUseRegions = jest.requireMock('../../hooks/useRegions').default;

      mockUseRegions.mockReturnValue({
        allRegions: [],
        signUpRegions: [],
        getRegionByCode: mockGetRegionByCode,
        isLoading: true,
      });
      mockGetUserDetails.mockResolvedValue({
        email: 'migrating@example.com',
        phoneNumber: '1512345678',
        phoneCountryCode: '+49',
      });

      const { getByTestId, rerender } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      expect(mockGetUserDetails).not.toHaveBeenCalled();

      mockUseRegions.mockReturnValue({
        allRegions: mockSignUpRegions,
        signUpRegions: mockSignUpRegions.filter((r) => r.canSignUp),
        getRegionByCode: mockGetRegionByCode,
        isLoading: false,
      });

      rerender(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      await waitFor(() => {
        expect(mockGetUserDetails).toHaveBeenCalled();
      });
      await waitFor(() => {
        expect(
          getByTestId('signup-immersve-phone-area-code-select'),
        ).toHaveTextContent(/\+49/);
      });

      mockUseRegions.mockImplementation(() => ({
        allRegions: mockSignUpRegions,
        signUpRegions: mockSignUpRegions.filter((r) => r.canSignUp),
        getRegionByCode: mockGetRegionByCode,
        isLoading: false,
      }));
    });

    it('prefills UK phone region when multiple +44 regions exist', async () => {
      const mockUseRegions = jest.requireMock('../../hooks/useRegions').default;
      const regionsWithEnglandFirst = [
        {
          key: 'ENG',
          name: 'England',
          emoji: '🏴',
          areaCode: '44',
          canSignUp: true,
        },
        ...mockSignUpRegions,
      ];
      const getRegionByCodeWithEngland = (code: string) =>
        regionsWithEnglandFirst.find((r) => r.key === code) ?? null;

      mockUseRegions.mockReturnValue({
        allRegions: regionsWithEnglandFirst,
        signUpRegions: regionsWithEnglandFirst.filter((r) => r.canSignUp),
        getRegionByCode: getRegionByCodeWithEngland,
        isLoading: false,
      });
      mockGetUserDetails.mockResolvedValue({
        email: 'migrating@example.com',
        phoneNumber: '7581572277',
        phoneCountryCode: '+44',
      });

      const { getByTestId } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      // Wait for prefill (not only UK auto-select) so a first-match +44 region
      // would fail if GB preference were missing.
      await waitFor(() => {
        expect(mockGetUserDetails).toHaveBeenCalled();
        expect(getByTestId('signup-immersve-phone-number-input')).toHaveProp(
          'value',
          '7581572277',
        );
      });
      expect(
        getByTestId('signup-immersve-phone-area-code-select'),
      ).toHaveTextContent(/🇬🇧/);
      expect(
        getByTestId('signup-immersve-phone-area-code-select'),
      ).not.toHaveTextContent(/🏴/);

      mockUseRegions.mockImplementation(() => ({
        allRegions: mockSignUpRegions,
        signUpRegions: mockSignUpRegions.filter((r) => r.canSignUp),
        getRegionByCode: mockGetRegionByCode,
        isLoading: false,
      }));
    });

    it('prefills email and phone from Baanx user details when available', async () => {
      mockGetUserDetails.mockResolvedValue({
        email: 'migrating@example.com',
        phoneNumber: '7911123456',
        phoneCountryCode: '+44',
      });

      const { getByTestId } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      await waitFor(() => {
        expect(getByTestId('signup-email-input')).toHaveProp(
          'value',
          'migrating@example.com',
        );
      });
      expect(getByTestId('signup-immersve-phone-number-input')).toHaveProp(
        'value',
        '7911123456',
      );
      expect(
        getByTestId('signup-immersve-phone-area-code-select'),
      ).toHaveTextContent(/\+44/);
      // UK auto-select must not re-trigger prefill (selectedCountry is not a dep).
      expect(mockGetUserDetails).toHaveBeenCalledTimes(1);
    });

    it('does not overwrite user edits when prefill resolves late', async () => {
      let resolveUserDetails: (value: {
        email: string;
        phoneNumber: string;
        phoneCountryCode: string;
      }) => void = () => undefined;
      mockGetUserDetails.mockReset();
      mockGetUserDetails.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveUserDetails = resolve;
          }),
      );

      const { getByTestId } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      fireEvent.changeText(
        getByTestId('signup-email-input'),
        'user@example.com',
      );
      fireEvent.changeText(
        getByTestId('signup-immersve-phone-number-input'),
        '7700900123',
      );

      await act(async () => {
        resolveUserDetails({
          email: 'migrating@example.com',
          phoneNumber: '7911123456',
          phoneCountryCode: '+44',
        });
        await Promise.resolve();
      });

      expect(getByTestId('signup-email-input')).toHaveProp(
        'value',
        'user@example.com',
      );
      expect(getByTestId('signup-immersve-phone-number-input')).toHaveProp(
        'value',
        '7700900123',
      );
    });

    it('does not overwrite phone region when area code is changed before prefill resolves', async () => {
      let resolveUserDetails: (value: {
        email: string;
        phoneNumber: string;
        phoneCountryCode: string;
      }) => void = () => undefined;
      mockGetUserDetails.mockReset();
      mockGetUserDetails.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveUserDetails = resolve;
          }),
      );

      const { getByTestId } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      fireEvent.press(getByTestId('signup-immersve-phone-area-code-select'));
      capturedOnValueChange?.({
        key: 'DE',
        name: 'Germany',
        emoji: '🇩🇪',
        areaCode: '49',
        canSignUp: true,
      });

      await act(async () => {
        resolveUserDetails({
          email: 'migrating@example.com',
          phoneNumber: '7911123456',
          phoneCountryCode: '+44',
        });
        await Promise.resolve();
      });

      expect(
        getByTestId('signup-immersve-phone-area-code-select'),
      ).toHaveTextContent(/\+49/);
      expect(
        getByTestId('signup-immersve-phone-area-code-select'),
      ).not.toHaveTextContent(/\+44/);
    });

    it('leaves fields empty when user-details prefill fails', async () => {
      mockGetUserDetails.mockRejectedValue(new Error('unauthorized'));

      const { getByTestId } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      await waitFor(() => {
        expect(mockGetUserDetails).toHaveBeenCalled();
      });
      expect(getByTestId('signup-email-input')).toHaveProp('value', '');
      expect(getByTestId('signup-immersve-phone-number-input')).toHaveProp(
        'value',
        '',
      );
    });

    it('calls beginMigration before Immersve continue on Next', async () => {
      mockImmersveSignIn.mockResolvedValue({ done: true });
      mockGetFundingSources.mockResolvedValue([]);
      mockCreateFundingSource.mockResolvedValue({ id: 'fs-1' });
      mockPatchContactDetails.mockResolvedValue(undefined);
      mockGetSpendingPrerequisites
        .mockResolvedValueOnce({
          prerequisites: [
            {
              stage: 'kyc',
              status: 'action-required',
              actionType: 'submit_contact_phone',
            },
          ],
        })
        .mockResolvedValueOnce({
          prerequisites: [
            {
              stage: 'kyc',
              status: 'action-required',
              actionType: 'follow_kyc_url',
              params: { kycUrl: 'https://kyc' },
            },
          ],
        });

      const { getByTestId } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      fireEvent.changeText(getByTestId('signup-email-input'), 'gb@example.com');
      fireEvent.changeText(
        getByTestId('signup-immersve-phone-number-input'),
        '7911123456',
      );

      await act(async () => {
        fireEvent.press(getByTestId('signup-continue-button'));
      });

      expect(mockLogout).not.toHaveBeenCalled();
      expect(mockRequestLegacyAccountClosure).toHaveBeenCalledTimes(1);
      expect(mockBeginMigration).toHaveBeenCalledTimes(1);
      expect(
        mockRequestLegacyAccountClosure.mock.invocationCallOrder[0],
      ).toBeLessThan(mockBeginMigration.mock.invocationCallOrder[0]);
      await waitFor(() => {
        expect(mockImmersveSignIn).toHaveBeenCalled();
      });
      expect(mockBeginMigration.mock.invocationCallOrder[0]).toBeLessThan(
        mockImmersveSignIn.mock.invocationCallOrder[0],
      );
    });

    it('continues Immersve sign-up when legacy account closure fails', async () => {
      mockRequestLegacyAccountClosure.mockRejectedValue(
        new Error('closure failed'),
      );
      mockImmersveSignIn.mockResolvedValue({ done: true });
      mockGetFundingSources.mockResolvedValue([]);
      mockCreateFundingSource.mockResolvedValue({ id: 'fs-1' });
      mockPatchContactDetails.mockResolvedValue(undefined);
      mockGetSpendingPrerequisites.mockResolvedValue({ prerequisites: [] });

      const { getByTestId } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      fireEvent.changeText(getByTestId('signup-email-input'), 'gb@example.com');
      fireEvent.changeText(
        getByTestId('signup-immersve-phone-number-input'),
        '7911123456',
      );

      await act(async () => {
        fireEvent.press(getByTestId('signup-continue-button'));
      });

      expect(mockBeginMigration).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(mockImmersveSignIn).toHaveBeenCalled();
      });
    });

    it('calls cancelMigration when Immersve continue fails after beginMigration', async () => {
      mockImmersveSignIn.mockRejectedValue(new Error('user rejected'));

      const { getByTestId } = render(
        <Provider store={createTestStore()}>
          <SignUp />
        </Provider>,
      );

      fireEvent.changeText(getByTestId('signup-email-input'), 'gb@example.com');
      fireEvent.changeText(
        getByTestId('signup-immersve-phone-number-input'),
        '7911123456',
      );

      await act(async () => {
        fireEvent.press(getByTestId('signup-continue-button'));
      });

      await waitFor(() => {
        expect(mockBeginMigration).toHaveBeenCalledTimes(1);
        expect(mockCancelMigration).toHaveBeenCalledTimes(1);
      });
      expect(mockBeginMigration.mock.invocationCallOrder[0]).toBeLessThan(
        mockCancelMigration.mock.invocationCallOrder[0],
      );
    });

    it('does not call logout for non-migration Immersve continue', async () => {
      mockUseRoute.mockReturnValue({ params: undefined });
      mockImmersveSignIn.mockResolvedValue({ done: true });
      mockGetFundingSources.mockResolvedValue([{ id: 'fs-existing' }]);
      mockGetSpendingPrerequisites.mockResolvedValue({ prerequisites: [] });

      const { getByTestId } = render(
        <Provider store={createTestStore({ geoLocation: 'GB' })}>
          <SignUp />
        </Provider>,
      );

      fireEvent.changeText(getByTestId('signup-email-input'), 'gb@example.com');
      fireEvent.changeText(
        getByTestId('signup-immersve-phone-number-input'),
        '7911123456',
      );

      await act(async () => {
        fireEvent.press(getByTestId('signup-continue-button'));
      });

      expect(mockLogout).not.toHaveBeenCalled();
      expect(mockRequestLegacyAccountClosure).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(mockImmersveSignIn).toHaveBeenCalled();
      });
    });
  });
});
