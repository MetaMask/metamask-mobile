import React from 'react';
import {
  Platform,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { RiveErrorType, type RiveError } from '@rive-app/react-native';
import MoneyVbaHomeCard from './MoneyVbaHomeCard';
import {
  MONEY_VBA_HOME_CARD_CONFIG,
  type MoneyVbaHomeCardVariant,
} from './MoneyVbaHomeCardConfig';
import {
  MONEY_VBA_HOME_CARD_HERO_TEST_IDS,
  MONEY_VBA_HOME_CARD_TEST_IDS,
} from './MoneyVbaHomeCard.testIds';
import { VbaModuleAnimationTestIds } from '../VbaModuleAnimation';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import {
  canOpenPersistedVbaDetails,
  navigateToVbaOnboardingDestination,
  openVbaAccountSetup,
  openVbaEntry,
  resolveVbaOnboarding,
} from '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaOnboardingRouting';
import {
  endVbaCufJourney,
  startVbaCufJourney,
} from '../../../Ramp/Views/VirtualBankAccount/vbaCufTrace';
import {
  VBA_CUF_END_REASON,
  VBA_CUF_ENTRY_SURFACE,
} from '../../../Ramp/Views/VirtualBankAccount/vbaCufTags';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { expectButtonContentWrapperNotCollapsable } from '../../../../../util/test/expectButtonContentWrapperNotCollapsable';
import { EMPTY_VBA_ONBOARDING_SNAPSHOT } from '../../../Ramp/Views/VirtualBankAccount/vbaOnboardingSnapshot';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  MONEY_URLS,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import I18n, { strings } from '../../../../../../locales/i18n';
import Logger from '../../../../../util/Logger';
import Routes from '../../../../../constants/navigation/Routes';
import { METAMASK_SUPPORT_URL } from '../../../../../constants/urls';

jest.mock('../../../../../util/haptics', () => ({
  fireImpact: jest.fn(),
  ImpactMoment: {
    SecondaryCTA: 'secondaryCta',
  },
}));

const mockNavigate = jest.fn();
const mockIsFocused = jest.fn(() => true);
const mockNavigation = {
  dispatch: jest.fn(),
  navigate: mockNavigate,
  isFocused: mockIsFocused,
};

const mockOpenSupportWithConsent = jest.fn();
jest.mock('../../../../hooks/useSupportConsent', () => ({
  useSupportConsent: () => ({
    openSupportWithConsent: mockOpenSupportWithConsent,
  }),
}));

let mockChooseCurrency = false;
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => ({ chooseCurrency: mockChooseCurrency })),
}));

const mockTrackButtonClicked = jest.fn();
const mockTrackComponentViewed = jest.fn();

jest.mock('../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));

jest.mock(
  '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaOnboardingRouting',
  () => ({
    canOpenPersistedVbaDetails: jest.fn(),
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
jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
    log: jest.fn(),
  },
}));
jest.mock('../../../../../util/deviceCapability', () => ({
  ...jest.requireActual('../../../../../util/deviceCapability'),
  getHardwareTier: jest.fn(() => 'HIGH'),
}));

jest.mock('../../hooks/useReduceMotion', () => {
  const mockReduceMotion = jest.fn();
  return {
    useReduceMotion: mockReduceMotion,
    useReduceMotionState: (): boolean | null => mockReduceMotion(),
  };
});

// Wraps the shared Nitro Rive mock (`app/__mocks__/rive-app-react-native`) so
// tests can read the RiveView props (runtime names, style, onError) and flip
// the native view's readiness, which gates hiding the static hero art.
let mockRiveViewReady = true;
const mockRiveView = {
  reset: jest.fn(),
  play: jest.fn(),
  playIfNeeded: jest.fn(),
  awaitViewReady: jest.fn().mockResolvedValue(undefined),
  bindViewModelInstance: jest.fn(),
};

const mockRiveViewProps: {
  current?: {
    artboardName?: string;
    stateMachineName?: string;
    autoPlay?: boolean;
    style?: StyleProp<ViewStyle>;
    onError?: (error: RiveError) => void;
  };
} = {};

jest.mock('@rive-app/react-native', () => {
  const actual = jest.requireActual('@rive-app/react-native');
  const ReactActual = jest.requireActual('react');
  const MockRiveView = (props: Record<string, unknown>) => {
    ReactActual.useEffect(() => {
      mockRiveViewProps.current = props;
    });
    return ReactActual.createElement(actual.RiveView, props);
  };
  return {
    __esModule: true,
    ...actual,
    useRive: () => ({
      riveRef: { current: null },
      riveViewRef: mockRiveViewReady ? mockRiveView : null,
      setHybridRef: { f: jest.fn() },
    }),
    RiveView: MockRiveView,
  };
});

// Mount counts as the first focus (as on a focused screen); `refocus()`
// replays the latest callback, like tabbing back to the Money screen.
let mockFocusCallback: (() => void) | undefined;

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  const ReactActual = jest.requireActual('react');
  return {
    ...actual,
    useNavigation: () => mockNavigation,
    useIsFocused: (): boolean => true,
    useFocusEffect: (callback: () => void) => {
      mockFocusCallback = callback;
      ReactActual.useEffect(() => {
        callback();
      }, []);
    },
  };
});

const refocus = async () => {
  await act(async () => {
    mockFocusCallback?.();
  });
};

const mockUseReduceMotion = jest.mocked(useReduceMotion);
const mockUseMoneyAnalytics = jest.mocked(useMoneyAnalytics);
const mockNavigateToDestination = jest.mocked(
  navigateToVbaOnboardingDestination,
);
const mockResolve = jest.mocked(resolveVbaOnboarding);

type ResolvedOnboarding = Awaited<ReturnType<typeof resolveVbaOnboarding>>;

/**
 * Holds `resolveVbaOnboarding` open until the test settles it.
 *
 * @returns Settles the pending resolution with a result.
 */
const deferResolveOnboarding = (): ((result: ResolvedOnboarding) => void) => {
  let settle!: (result: ResolvedOnboarding) => void;
  mockResolve.mockReturnValue(
    new Promise<ResolvedOnboarding>((resolve) => {
      settle = resolve;
    }),
  );
  return (result) => settle(result);
};
const mockOpenVbaAccountSetup = jest.mocked(openVbaAccountSetup);
const mockOpenVbaEntry = jest.mocked(openVbaEntry);
const mockCanOpenPersistedVbaDetails = jest.mocked(canOpenPersistedVbaDetails);
const mockEndVbaCufJourney = jest.mocked(endVbaCufJourney);
const mockStartVbaCufJourney = jest.mocked(startVbaCufJourney);
const mockLoggerError = jest.mocked(Logger.error);

const VARIANTS: MoneyVbaHomeCardVariant[] = [
  'get_started',
  'account_is_ready',
  'identity_verified',
  'kyc_pending',
  'finish_verification',
  'kyc_decision',
  'kyc_retry',
];

/** Variants whose CTA hydrates in place on the card before navigating. */
const HYDRATING_CTA_VARIANTS = VARIANTS.filter(
  (variant) =>
    variant !== 'kyc_pending' &&
    variant !== 'kyc_decision' &&
    variant !== 'get_started',
);

/**
 * Literal per-variant expectations, independent of `MONEY_VBA_HOME_CARD_CONFIG`,
 * so the tests pin the contract instead of echoing the config back.
 */
const VARIANT_EXPECTATIONS: Record<
  MoneyVbaHomeCardVariant,
  {
    source: string;
    i18nPrefix: string;
    /**
     * When set, the CTA reports this identifier instead of
     * `${i18nPrefix}.cta`.
     */
    analyticsCtaLabel?: string;
    /** Undefined for the disabled KYC_PENDING CTA. */
    buttonIntent?: MONEY_BUTTON_INTENTS;
    componentName: COMPONENT_NAMES;
  }
> = {
  get_started: {
    componentName: COMPONENT_NAMES.MONEY_VBA_GET_STARTED_CARD,
    source: 'vba-home-card-get-started',
    i18nPrefix: 'money.vba_home_card.get_started',
    buttonIntent: MONEY_BUTTON_INTENTS.GET_STARTED,
  },
  account_is_ready: {
    componentName: COMPONENT_NAMES.MONEY_VBA_ACCOUNT_READY_CARD,
    source: 'vba-home-card-account-is-ready',
    i18nPrefix: 'money.vba_home_card.account_is_ready',
    buttonIntent: MONEY_BUTTON_INTENTS.GO_TO_MONEY_ONBOARDING,
  },
  identity_verified: {
    componentName: COMPONENT_NAMES.MONEY_VBA_IDENTITY_VERIFIED_CARD,
    source: 'vba-home-card-identity-verified',
    i18nPrefix: 'money.vba_home_card.identity_verified',
    buttonIntent: MONEY_BUTTON_INTENTS.GO_TO_MONEY_ONBOARDING,
  },
  kyc_pending: {
    componentName: COMPONENT_NAMES.MONEY_VBA_KYC_PENDING_CARD,
    source: 'vba-home-card-kyc-pending',
    i18nPrefix: 'money.vba_home_card.kyc_pending',
  },
  finish_verification: {
    componentName: COMPONENT_NAMES.MONEY_VBA_FINISH_VERIFICATION_CARD,
    source: 'vba-home-card-finish-verification',
    i18nPrefix: 'money.vba_home_card.finish_verification',
    buttonIntent: MONEY_BUTTON_INTENTS.GO_TO_MONEY_ONBOARDING,
  },
  kyc_decision: {
    componentName: COMPONENT_NAMES.MONEY_VBA_KYC_DECISION_CARD,
    source: 'vba-home-card-kyc-decision',
    i18nPrefix: 'money.vba_home_card.kyc_decision',
    buttonIntent: MONEY_BUTTON_INTENTS.LEARN_MORE,
  },
  kyc_retry: {
    componentName: COMPONENT_NAMES.MONEY_VBA_KYC_RETRY_CARD,
    source: 'vba-home-card-kyc-retry',
    i18nPrefix: 'money.vba_home_card.finish_verification',
    analyticsCtaLabel: 'money_vba_kyc_retry',
    buttonIntent: MONEY_BUTTON_INTENTS.GO_TO_MONEY_ONBOARDING,
  },
};

describe('MoneyVbaHomeCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // clearAllMocks keeps the last mockReturnValue. The persisted-details
    // case sets this to true, which would skip hydration on a later
    // account_is_ready run.
    mockCanOpenPersistedVbaDetails.mockReturnValue(false);
    mockIsFocused.mockReturnValue(true);
    mockChooseCurrency = false;
    mockResolve.mockResolvedValue({
      status: 'ready',
      destinationId: 'kycPending',
      snapshot: { ...EMPTY_VBA_ONBOARDING_SNAPSHOT },
    });
    mockUseMoneyAnalytics.mockReturnValue({
      trackButtonClicked: mockTrackButtonClicked,
      trackComponentViewed: mockTrackComponentViewed,
    } as unknown as ReturnType<typeof useMoneyAnalytics>);
    mockUseReduceMotion.mockReturnValue(false);
    mockRiveViewReady = true;
    mockRiveViewProps.current = undefined;
    mockFocusCallback = undefined;
    mockRiveView.reset.mockResolvedValue(undefined);
    mockRiveView.play.mockResolvedValue(undefined);
  });

  it.each(VARIANTS)('renders the %s copy, CTA, and test ids', (variant) => {
    const expectations = VARIANT_EXPECTATIONS[variant];
    const testIds = MONEY_VBA_HOME_CARD_TEST_IDS[variant];

    const { getByTestId } = render(<MoneyVbaHomeCard variant={variant} />);

    expect(getByTestId(testIds.CONTAINER)).toBeOnTheScreen();
    expect(getByTestId(testIds.TITLE)).toHaveTextContent(
      strings(`${expectations.i18nPrefix}.title`),
    );
    expect(getByTestId(testIds.DESCRIPTION)).toHaveTextContent(
      strings(`${expectations.i18nPrefix}.description`),
    );
    expect(getByTestId(testIds.CTA_BUTTON)).toHaveTextContent(
      strings(`${expectations.i18nPrefix}.cta`),
    );
  });

  /**
   * Title face is a narrow render contract. Component-view drives Redux and
   * does not assert design-system font props, so this stays on the unit suite.
   */
  describe('title typography', () => {
    const originalLocale = I18n.locale;
    const originalOS = Platform.OS;

    afterEach(() => {
      I18n.locale = originalLocale;
      Platform.OS = originalOS;
    });

    it.each(VARIANTS)(
      'renders the %s title in the hero face at DisplayMd',
      (variant) => {
        I18n.locale = 'en';

        const { getByRole } = render(<MoneyVbaHomeCard variant={variant} />);
        const title = getByRole('header', {
          name: strings(`${VARIANT_EXPECTATIONS[variant].i18nPrefix}.title`),
        });

        expect(title).toHaveStyle({
          fontFamily: 'GrotzecCond-Bold',
          fontSize: 32,
          lineHeight: 32,
          letterSpacing: 0,
          paddingTop: 0,
          paddingBottom: 0,
          marginBottom: 0,
        });
      },
    );

    it.each(VARIANTS)(
      'keeps the %s title line height at 32px on Android',
      (variant) => {
        I18n.locale = 'en';
        Platform.OS = 'android';

        const { getByRole } = render(<MoneyVbaHomeCard variant={variant} />);
        const title = getByRole('header', {
          name: strings(`${VARIANT_EXPECTATIONS[variant].i18nPrefix}.title`),
        });

        expect(title).toHaveStyle({ lineHeight: 32 });
        expect(title).not.toHaveStyle({ lineHeight: 35.2 });
      },
    );

    it.each(VARIANTS)(
      'renders the %s title in the system face when Grotzec does not cover the locale',
      (variant) => {
        I18n.locale = 'ja';

        const { getByRole } = render(<MoneyVbaHomeCard variant={variant} />);
        const title = getByRole('header', {
          name: strings(`${VARIANT_EXPECTATIONS[variant].i18nPrefix}.title`),
        });

        expect(title).toHaveStyle({
          fontFamily: Platform.OS === 'ios' ? 'System' : 'Roboto',
          fontWeight: '700',
          fontSize: 24,
          lineHeight: 32,
        });
      },
    );
  });

  it.each(VARIANTS)('fires the card-shown event once for %s', (variant) => {
    const { rerender } = render(<MoneyVbaHomeCard variant={variant} />);
    rerender(<MoneyVbaHomeCard variant={variant} />);

    expect(mockUseMoneyAnalytics).toHaveBeenCalledWith({
      screen_name: SCREEN_NAMES.MONEY_HOME,
      component_name: VARIANT_EXPECTATIONS[variant].componentName,
    });
    expect(mockTrackComponentViewed).toHaveBeenCalledTimes(1);
  });

  it.each(HYDRATING_CTA_VARIANTS)(
    'hydrates on the card and opens the resolved destination for %s',
    async (variant) => {
      const expectations = VARIANT_EXPECTATIONS[variant];

      const { getByTestId } = render(<MoneyVbaHomeCard variant={variant} />);

      fireEvent.press(
        getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS[variant].CTA_BUTTON),
      );

      expect(mockTrackButtonClicked).toHaveBeenCalledWith(
        expect.objectContaining({
          button_type: MONEY_BUTTON_TYPES.TEXT,
          button_intent: expectations.buttonIntent,
          redirect_target: SCREEN_NAMES.VBA_ONBOARDING,
          ...(expectations.analyticsCtaLabel
            ? {
                label_en: expectations.analyticsCtaLabel,
                label_localized: expectations.analyticsCtaLabel,
              }
            : { label_key: `${expectations.i18nPrefix}.cta` }),
        }),
      );
      expect(mockResolve).toHaveBeenCalledWith(expectations.source);
      await waitFor(() => {
        expect(mockNavigateToDestination).toHaveBeenCalledWith(
          mockNavigation,
          'kycPending',
          EMPTY_VBA_ONBOARDING_SNAPSHOT,
        );
      });
      expect(mockStartVbaCufJourney).toHaveBeenCalledWith(
        VBA_CUF_ENTRY_SURFACE.HOME_CARD,
      );
      expect(mockOpenSupportWithConsent).not.toHaveBeenCalled();
    },
  );

  it('names the market currency in the get_started description', () => {
    const testIds = MONEY_VBA_HOME_CARD_TEST_IDS.get_started;

    const { getByTestId } = render(
      <MoneyVbaHomeCard variant="get_started" sourceCurrency="EUR" />,
    );

    expect(getByTestId(testIds.DESCRIPTION)).toHaveTextContent(
      strings('money.vba_home_card.get_started.description_with_currency', {
        currency: 'EUR',
      }),
    );
  });

  it('renders the identity_verified copy from Connor', () => {
    const testIds = MONEY_VBA_HOME_CARD_TEST_IDS.identity_verified;

    const { getByTestId } = render(
      <MoneyVbaHomeCard variant="identity_verified" />,
    );

    expect(getByTestId(testIds.TITLE)).toHaveTextContent('Identity verified');
    expect(getByTestId(testIds.DESCRIPTION)).toHaveTextContent(
      'Next, get your virtual account details to add funds from your bank.',
    );
    expect(getByTestId(testIds.CTA_BUTTON)).toHaveTextContent(
      'Get account details',
    );
  });

  it.each([false, true])(
    'skips Identity verified from the identity_verified card (chooseCurrency %s)',
    async (chooseCurrency) => {
      mockChooseCurrency = chooseCurrency;
      mockResolve.mockResolvedValue({
        status: 'ready',
        destinationId: 'identityVerified',
        snapshot: { ...EMPTY_VBA_ONBOARDING_SNAPSHOT, kycStatus: 'approved' },
      });
      const { getByTestId } = render(
        <MoneyVbaHomeCard variant="identity_verified" sourceCurrency="EUR" />,
      );

      fireEvent.press(
        getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.identity_verified.CTA_BUTTON),
      );

      await waitFor(() => {
        expect(mockOpenVbaAccountSetup).toHaveBeenCalledWith(
          mockNavigation,
          chooseCurrency,
          'EUR',
        );
      });
      expect(mockNavigateToDestination).not.toHaveBeenCalled();
    },
  );

  it('keeps Identity verified for other cards that resolve to it', async () => {
    mockCanOpenPersistedVbaDetails.mockReturnValue(false);
    const snapshot = {
      ...EMPTY_VBA_ONBOARDING_SNAPSHOT,
      kycStatus: 'approved' as const,
    };
    mockResolve.mockResolvedValue({
      status: 'ready',
      destinationId: 'identityVerified',
      snapshot,
    });
    const { getByTestId } = render(
      <MoneyVbaHomeCard variant="account_is_ready" />,
    );

    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.account_is_ready.CTA_BUTTON),
    );

    await waitFor(() => {
      expect(mockNavigateToDestination).toHaveBeenCalledWith(
        mockNavigation,
        'identityVerified',
        snapshot,
      );
    });
    expect(mockOpenVbaAccountSetup).not.toHaveBeenCalled();
  });

  it('tracks the CTA click before starting the VBA journey', () => {
    const { getByTestId } = render(<MoneyVbaHomeCard variant="get_started" />);

    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.get_started.CTA_BUTTON),
    );

    expect(mockTrackButtonClicked.mock.invocationCallOrder[0]).toBeLessThan(
      mockStartVbaCufJourney.mock.invocationCallOrder[0],
    );
    expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.SecondaryCTA);
  });

  it('opens persisted account details directly and stays tappable afterward', () => {
    mockCanOpenPersistedVbaDetails.mockReturnValue(true);
    const { getByTestId } = render(
      <MoneyVbaHomeCard variant="account_is_ready" />,
    );
    const cta = getByTestId(
      MONEY_VBA_HOME_CARD_TEST_IDS.account_is_ready.CTA_BUTTON,
    );

    fireEvent.press(cta);
    fireEvent.press(cta);

    expect(mockResolve).not.toHaveBeenCalled();
    expect(mockOpenVbaEntry).toHaveBeenCalledTimes(2);
    expect(mockOpenVbaEntry).toHaveBeenCalledWith(mockNavigation, {
      source: 'vba-home-card-account-is-ready',
    });
    expect(cta.props.accessibilityState?.busy).toBeFalsy();
  });

  it('opens VBA entry directly without waiting when the get_started card is tapped', () => {
    const { getByTestId } = render(<MoneyVbaHomeCard variant="get_started" />);
    const cta = getByTestId(
      MONEY_VBA_HOME_CARD_TEST_IDS.get_started.CTA_BUTTON,
    );

    fireEvent.press(cta);

    expect(mockTrackButtonClicked).toHaveBeenCalledWith(
      expect.objectContaining({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.GET_STARTED,
        label_key: 'money.vba_home_card.get_started.cta',
        redirect_target: SCREEN_NAMES.VBA_ONBOARDING,
      }),
    );
    expect(mockStartVbaCufJourney).toHaveBeenCalledWith(
      VBA_CUF_ENTRY_SURFACE.HOME_CARD,
    );
    expect(mockResolve).not.toHaveBeenCalled();
    expect(mockOpenVbaEntry).toHaveBeenCalledWith(mockNavigation, {
      source: 'vba-home-card-get-started',
    });
    expect(cta.props.accessibilityState?.busy).toBeFalsy();
  });

  it('keeps the CTA busy while onboarding status resolves', () => {
    mockResolve.mockReturnValue(
      new Promise<Awaited<ReturnType<typeof resolveVbaOnboarding>>>(
        () => undefined,
      ),
    );
    const { getByTestId } = render(
      <MoneyVbaHomeCard variant="finish_verification" />,
    );
    const cta = getByTestId(
      MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CTA_BUTTON,
    );

    fireEvent.press(cta);

    expect(cta.props.accessibilityState?.busy).toBe(true);
  });

  it('ignores a repeat CTA tap while the first is still presenting', () => {
    mockResolve.mockReturnValue(
      new Promise<Awaited<ReturnType<typeof resolveVbaOnboarding>>>(
        () => undefined,
      ),
    );
    const { getByTestId } = render(
      <MoneyVbaHomeCard variant="finish_verification" />,
    );
    const cta = getByTestId(
      MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CTA_BUTTON,
    );

    fireEvent.press(cta);
    fireEvent.press(cta);

    expect(mockResolve).toHaveBeenCalledTimes(1);
    expect(mockTrackButtonClicked).toHaveBeenCalledTimes(1);
  });

  it('opens the error destination when onboarding cannot resolve', async () => {
    mockResolve.mockResolvedValue({ status: 'error' });
    const { getByTestId } = render(
      <MoneyVbaHomeCard variant="finish_verification" />,
    );

    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CTA_BUTTON),
    );

    await waitFor(() => {
      expect(mockNavigateToDestination).toHaveBeenCalledWith(
        mockNavigation,
        'error',
      );
    });
    expect(mockEndVbaCufJourney).toHaveBeenCalledWith(
      false,
      VBA_CUF_END_REASON.ERROR,
    );
  });

  it('logs rejected onboarding resolution and opens the error destination', async () => {
    const error = new Error('hydrate failed');
    mockResolve.mockRejectedValue(error);
    const { getByTestId } = render(
      <MoneyVbaHomeCard variant="finish_verification" />,
    );

    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CTA_BUTTON),
    );

    await waitFor(() => {
      expect(mockLoggerError).toHaveBeenCalledWith(error, expect.any(Object));
      expect(mockNavigateToDestination).toHaveBeenCalledWith(
        mockNavigation,
        'error',
      );
    });
    expect(mockEndVbaCufJourney).toHaveBeenCalledWith(
      false,
      VBA_CUF_END_REASON.ERROR,
    );
  });

  it('reports routing while the CTA resolves its destination', async () => {
    const resolveOnboarding = deferResolveOnboarding();
    const onRoutingChange = jest.fn();
    const { getByTestId } = render(
      <MoneyVbaHomeCard
        variant="finish_verification"
        onRoutingChange={onRoutingChange}
      />,
    );

    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CTA_BUTTON),
    );

    expect(onRoutingChange).toHaveBeenLastCalledWith(true);

    await act(async () => {
      resolveOnboarding({
        status: 'ready',
        destinationId: 'accountCreateUnavailable',
        snapshot: { ...EMPTY_VBA_ONBOARDING_SNAPSHOT },
      });
    });

    expect(onRoutingChange).toHaveBeenLastCalledWith(false);
    expect(onRoutingChange).toHaveBeenCalledTimes(2);
  });

  it('opens the resolved destination when the card unmounts while Money home stays in front', async () => {
    const resolveOnboarding = deferResolveOnboarding();
    const snapshot = { ...EMPTY_VBA_ONBOARDING_SNAPSHOT };
    const { getByTestId, unmount } = render(
      <MoneyVbaHomeCard variant="finish_verification" />,
    );
    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CTA_BUTTON),
    );

    unmount();
    await act(async () => {
      resolveOnboarding({
        status: 'ready',
        destinationId: 'accountCreateUnavailable',
        snapshot,
      });
    });

    expect(mockNavigateToDestination).toHaveBeenCalledWith(
      mockNavigation,
      'accountCreateUnavailable',
      snapshot,
    );
  });

  it('does not navigate when the user leaves Money home while the card stays mounted', async () => {
    const resolveOnboarding = deferResolveOnboarding();
    const { getByTestId } = render(
      <MoneyVbaHomeCard variant="finish_verification" />,
    );
    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CTA_BUTTON),
    );

    mockIsFocused.mockReturnValue(false);
    await act(async () => {
      resolveOnboarding({
        status: 'ready',
        destinationId: 'accountCreateUnavailable',
        snapshot: { ...EMPTY_VBA_ONBOARDING_SNAPSHOT },
      });
    });

    expect(mockNavigateToDestination).not.toHaveBeenCalled();
    expect(mockEndVbaCufJourney).toHaveBeenCalledWith(
      false,
      VBA_CUF_END_REASON.BAILED,
    );
  });

  it('does not navigate after the card unmounts and the user has left Money home', async () => {
    mockIsFocused.mockReturnValue(false);

    const resolveOnboarding = deferResolveOnboarding();
    const { getByTestId, unmount } = render(
      <MoneyVbaHomeCard variant="finish_verification" />,
    );
    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CTA_BUTTON),
    );

    unmount();
    await act(async () => {
      resolveOnboarding({
        status: 'ready',
        destinationId: 'kycPending',
        snapshot: { ...EMPTY_VBA_ONBOARDING_SNAPSHOT },
      });
    });

    expect(mockNavigateToDestination).not.toHaveBeenCalled();
  });

  it('renders finish_verification copy on the kyc_retry card with no Dismiss button', () => {
    const testIds = MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry;

    const { getByTestId, queryByText } = render(
      <MoneyVbaHomeCard variant="kyc_retry" />,
    );

    expect(getByTestId(testIds.TITLE)).toHaveTextContent(
      strings('money.vba_home_card.finish_verification.title'),
    );
    expect(getByTestId(testIds.DESCRIPTION)).toHaveTextContent(
      strings('money.vba_home_card.finish_verification.description'),
    );
    expect(getByTestId(testIds.CTA_BUTTON)).toHaveTextContent(
      strings('money.vba_home_card.finish_verification.cta'),
    );
    expect(
      queryByText(strings('money.vba_home_card.kyc_decision.dismiss')),
    ).toBeNull();
    expect(MONEY_VBA_HOME_CARD_CONFIG.kyc_retry.heroArt).toBe(
      MONEY_VBA_HOME_CARD_CONFIG.finish_verification.heroArt,
    );
    expect(MONEY_VBA_HOME_CARD_CONFIG.kyc_retry.isDismissible).toBeUndefined();
  });

  it('opens the resolved retry screen when the kyc_retry CTA is pressed', async () => {
    const snapshot = {
      ...EMPTY_VBA_ONBOARDING_SNAPSHOT,
      kycStatus: 'retry' as const,
    };
    mockResolve.mockResolvedValue({
      status: 'ready',
      destinationId: 'kycRejected',
      snapshot,
    });
    const { getByTestId } = render(<MoneyVbaHomeCard variant="kyc_retry" />);

    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.CTA_BUTTON),
    );

    expect(mockTrackButtonClicked).toHaveBeenCalledWith({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.GO_TO_MONEY_ONBOARDING,
      label_en: 'money_vba_kyc_retry',
      label_localized: 'money_vba_kyc_retry',
      redirect_target: SCREEN_NAMES.VBA_ONBOARDING,
    });
    expect(mockResolve).toHaveBeenCalledWith('vba-home-card-kyc-retry');
    await waitFor(() => {
      expect(mockNavigateToDestination).toHaveBeenCalledWith(
        mockNavigation,
        'kycRejected',
        snapshot,
      );
    });
    expect(mockOpenSupportWithConsent).not.toHaveBeenCalled();
    expect(mockStartVbaCufJourney).toHaveBeenCalledWith(
      VBA_CUF_ENTRY_SURFACE.HOME_CARD,
    );
  });

  it('keeps kyc_retry view and tap analytics distinct from finish_verification', async () => {
    const { getByTestId, unmount } = render(
      <MoneyVbaHomeCard variant="finish_verification" />,
    );
    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.finish_verification.CTA_BUTTON),
    );
    const finishView = mockUseMoneyAnalytics.mock.calls[0][0];
    const finishTap = mockTrackButtonClicked.mock.calls[0][0];
    await waitFor(() => {
      expect(mockNavigateToDestination).toHaveBeenCalledTimes(1);
    });

    unmount();
    mockUseMoneyAnalytics.mockClear();
    mockTrackButtonClicked.mockClear();

    const retryRender = render(<MoneyVbaHomeCard variant="kyc_retry" />);
    fireEvent.press(
      retryRender.getByTestId(
        MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.CTA_BUTTON,
      ),
    );
    const retryView = mockUseMoneyAnalytics.mock.calls[0][0];
    const retryTap = mockTrackButtonClicked.mock.calls[0][0];
    await waitFor(() => {
      expect(mockNavigateToDestination).toHaveBeenCalledTimes(2);
    });

    expect(finishView).toEqual({
      screen_name: SCREEN_NAMES.MONEY_HOME,
      component_name: COMPONENT_NAMES.MONEY_VBA_FINISH_VERIFICATION_CARD,
    });
    expect(retryView).toEqual({
      screen_name: SCREEN_NAMES.MONEY_HOME,
      component_name: COMPONENT_NAMES.MONEY_VBA_KYC_RETRY_CARD,
    });
    expect(retryView).not.toEqual(finishView);
    expect(finishTap).toEqual({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.GO_TO_MONEY_ONBOARDING,
      label_key: 'money.vba_home_card.finish_verification.cta',
      redirect_target: SCREEN_NAMES.VBA_ONBOARDING,
    });
    expect(retryTap).toEqual({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.GO_TO_MONEY_ONBOARDING,
      label_en: 'money_vba_kyc_retry',
      label_localized: 'money_vba_kyc_retry',
      redirect_target: SCREEN_NAMES.VBA_ONBOARDING,
    });
    expect(retryTap).not.toEqual(finishTap);
    expect(mockResolve.mock.calls.map((call) => call[0])).toEqual([
      'vba-home-card-finish-verification',
      'vba-home-card-kyc-retry',
    ]);
  });

  it('opens the MetaMask support article when Learn more is pressed on kyc_decision', () => {
    const { getByTestId } = render(<MoneyVbaHomeCard variant="kyc_decision" />);

    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision.CTA_BUTTON),
    );

    expect(mockTrackButtonClicked).toHaveBeenCalledWith(
      expect.objectContaining({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.LEARN_MORE,
        label_key: 'money.vba_home_card.kyc_decision.cta',
        redirect_target: MONEY_URLS.METAMASK_SUPPORT,
      }),
    );
    expect(mockOpenSupportWithConsent).toHaveBeenCalledWith(
      expect.any(Function),
      METAMASK_SUPPORT_URL,
    );
    expect(mockOpenVbaEntry).not.toHaveBeenCalled();
    expect(mockStartVbaCufJourney).not.toHaveBeenCalled();

    const [openSupportUrl] = mockOpenSupportWithConsent.mock.calls[0] as [
      (url: string) => void,
    ];
    const consentedUrl = `${METAMASK_SUPPORT_URL}&metamask_version=1.0.0`;
    openSupportUrl(consentedUrl);

    expect(mockNavigate).toHaveBeenCalledWith(Routes.BROWSER.HOME, {
      newTabUrl: consentedUrl,
      timestamp: expect.any(Number),
      fromMoney: true,
    });
  });

  it('hides the kyc_decision card when Dismiss is pressed', () => {
    const onDismiss = jest.fn();
    const testIds = MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision;
    const { getByTestId, queryByTestId } = render(
      <MoneyVbaHomeCard variant="kyc_decision" onDismiss={onDismiss} />,
    );

    fireEvent.press(getByTestId(testIds.DISMISS_BUTTON as string));

    expect(queryByTestId(testIds.CONTAINER)).toBeNull();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(mockTrackButtonClicked).toHaveBeenCalledWith(
      expect.objectContaining({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.DISMISS,
        label_key: 'money.vba_home_card.kyc_decision.dismiss',
      }),
    );
    expect(mockResolve).not.toHaveBeenCalled();
    expect(mockOpenVbaEntry).not.toHaveBeenCalled();
    expect(mockOpenSupportWithConsent).not.toHaveBeenCalled();
  });

  it('offers Dismiss only on the kyc_decision card', () => {
    const decisionCta = MONEY_VBA_HOME_CARD_CONFIG.kyc_decision.cta;
    expect(decisionCta.isDisabled).not.toBe(true);
    if (decisionCta.isDisabled) {
      return;
    }
    expect(decisionCta.opensSupportArticle).toBe(true);
    expect(MONEY_VBA_HOME_CARD_CONFIG.kyc_decision.isDismissible).toBe(true);
    const otherVariants = VARIANTS.filter(
      (variant) => variant !== 'kyc_decision',
    );
    otherVariants.forEach((variant) => {
      const { cta } = MONEY_VBA_HOME_CARD_CONFIG[variant];
      expect(MONEY_VBA_HOME_CARD_CONFIG[variant].isDismissible).toBeUndefined();
      if (!cta.isDisabled) {
        expect(cta.opensSupportArticle).toBeUndefined();
      }
    });
  });

  it.each(VARIANTS.filter((variant) => variant !== 'kyc_decision'))(
    'renders no Dismiss button for %s',
    (variant) => {
      const { queryByText } = render(<MoneyVbaHomeCard variant={variant} />);

      expect(
        queryByText(strings('money.vba_home_card.kyc_decision.dismiss')),
      ).toBeNull();
    },
  );

  describe('Rive hero', () => {
    it('leaves the first play to autoplay on the initial focus', () => {
      render(<MoneyVbaHomeCard variant="kyc_pending" />);

      expect(mockRiveView.reset).not.toHaveBeenCalled();
      expect(mockRiveView.play).not.toHaveBeenCalled();
    });

    it('replays from the start each time the screen regains focus', async () => {
      render(<MoneyVbaHomeCard variant="kyc_pending" />);

      await refocus();

      expect(mockRiveView.reset).toHaveBeenCalledTimes(1);
      expect(mockRiveView.play).toHaveBeenCalledTimes(1);
      expect(mockRiveView.reset.mock.invocationCallOrder[0]).toBeLessThan(
        mockRiveView.play.mock.invocationCallOrder[0],
      );

      await refocus();

      expect(mockRiveView.reset).toHaveBeenCalledTimes(2);
      expect(mockRiveView.play).toHaveBeenCalledTimes(2);
    });

    it('does not replay on refocus when Reduce Motion is on', async () => {
      mockUseReduceMotion.mockReturnValue(true);
      render(<MoneyVbaHomeCard variant="kyc_pending" />);

      await refocus();

      expect(mockRiveView.reset).not.toHaveBeenCalled();
      expect(mockRiveView.play).not.toHaveBeenCalled();
    });

    it('does not replay on refocus before the Rive view is ready', async () => {
      mockRiveViewReady = false;
      render(<MoneyVbaHomeCard variant="kyc_pending" />);

      await refocus();

      expect(mockRiveView.reset).not.toHaveBeenCalled();
      expect(mockRiveView.play).not.toHaveBeenCalled();
    });

    it('logs and skips play when a replay fails', async () => {
      mockRiveView.reset.mockRejectedValue(new Error('view detached'));
      render(<MoneyVbaHomeCard variant="kyc_pending" />);

      await refocus();

      expect(mockRiveView.play).not.toHaveBeenCalled();
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'view detached' }),
        expect.objectContaining({
          tags: { feature: 'money-home' },
          context: expect.objectContaining({
            name: 'MoneyVbaHomeCardHeroAnimation',
          }),
        }),
      );
    });

    it('plays the Verify Identity state machine on the kyc_pending card', () => {
      const { getByTestId, queryByTestId } = render(
        <MoneyVbaHomeCard variant="kyc_pending" />,
      );

      expect(
        getByTestId(MONEY_VBA_HOME_CARD_HERO_TEST_IDS.RIVE),
      ).toBeOnTheScreen();
      expect(mockRiveViewProps.current).toMatchObject({
        artboardName: 'Verify Identity',
        stateMachineName: 'Verify Identity',
        autoPlay: true,
      });
      expect(
        StyleSheet.flatten(mockRiveViewProps.current?.style),
      ).toMatchObject({ width: 106.5, height: 88 });
      expect(
        queryByTestId(MONEY_VBA_HOME_CARD_HERO_TEST_IDS.FALLBACK),
      ).toBeNull();
    });

    it('plays the single VBA module artboard on the get_started card', () => {
      const { getByTestId, queryByTestId } = render(
        <MoneyVbaHomeCard variant="get_started" />,
      );

      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
      expect(queryByTestId(VbaModuleAnimationTestIds.INTRO)).toBeNull();
    });

    it('shows the static get_started art when Reduce Motion is on', () => {
      mockUseReduceMotion.mockReturnValue(true);

      const { getByTestId, queryByTestId } = render(
        <MoneyVbaHomeCard variant="get_started" />,
      );

      expect(getByTestId(VbaModuleAnimationTestIds.FALLBACK)).toBeOnTheScreen();
      expect(queryByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeNull();
    });

    it('does not use the VBA module animation on kyc_pending', () => {
      const { queryByTestId } = render(
        <MoneyVbaHomeCard variant="kyc_pending" />,
      );

      expect(queryByTestId(VbaModuleAnimationTestIds.CONTAINER)).toBeNull();
    });

    it('keeps the static art visible until the Rive view is ready', () => {
      mockRiveViewReady = false;

      const { getByTestId } = render(
        <MoneyVbaHomeCard variant="kyc_pending" />,
      );

      expect(
        getByTestId(MONEY_VBA_HOME_CARD_HERO_TEST_IDS.FALLBACK),
      ).toBeOnTheScreen();
      expect(
        StyleSheet.flatten(mockRiveViewProps.current?.style),
      ).toMatchObject({ opacity: 0 });
    });

    it('shows only the static art when Reduce Motion is on', () => {
      mockUseReduceMotion.mockReturnValue(true);

      const { getByTestId, queryByTestId } = render(
        <MoneyVbaHomeCard variant="kyc_pending" />,
      );

      expect(
        getByTestId(MONEY_VBA_HOME_CARD_HERO_TEST_IDS.FALLBACK),
      ).toBeOnTheScreen();
      expect(queryByTestId(MONEY_VBA_HOME_CARD_HERO_TEST_IDS.RIVE)).toBeNull();
    });

    it('falls back to the static art and logs when Rive errors', () => {
      const { getByTestId, queryByTestId } = render(
        <MoneyVbaHomeCard variant="kyc_pending" />,
      );

      act(() => {
        mockRiveViewProps.current?.onError?.({
          message: 'bad artboard',
          type: RiveErrorType.IncorrectArtboardName,
        });
      });

      expect(
        getByTestId(MONEY_VBA_HOME_CARD_HERO_TEST_IDS.FALLBACK),
      ).toBeOnTheScreen();
      expect(queryByTestId(MONEY_VBA_HOME_CARD_HERO_TEST_IDS.RIVE)).toBeNull();
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'bad artboard' }),
        expect.objectContaining({
          context: expect.objectContaining({
            name: 'MoneyVbaHomeCardHeroAnimation',
          }),
        }),
      );
    });

    it.each(VARIANTS.filter((variant) => variant !== 'kyc_pending'))(
      'keeps the static hero art on the %s card',
      (variant) => {
        const { queryByTestId } = render(
          <MoneyVbaHomeCard variant={variant} />,
        );

        expect(
          queryByTestId(MONEY_VBA_HOME_CARD_HERO_TEST_IDS.RIVE),
        ).toBeNull();
        expect(
          MONEY_VBA_HOME_CARD_CONFIG[variant].heroAnimation,
        ).toBeUndefined();
      },
    );

    it('keeps the mounted view warm instead of calling reset on Android refocus', async () => {
      const originalPlatformOs = Platform.OS;
      Platform.OS = 'android';
      try {
        render(<MoneyVbaHomeCard variant="kyc_pending" />);

        await refocus();

        expect(mockRiveView.reset).not.toHaveBeenCalled();
        expect(mockRiveView.play).not.toHaveBeenCalled();
      } finally {
        Platform.OS = originalPlatformOs;
      }
    });

    it('renders only the static art on LOW hardware tier', () => {
      jest.mocked(getHardwareTier).mockReturnValueOnce('LOW');

      const { getByTestId, queryByTestId } = render(
        <MoneyVbaHomeCard variant="kyc_pending" />,
      );

      expect(
        getByTestId(MONEY_VBA_HOME_CARD_HERO_TEST_IDS.FALLBACK),
      ).toBeOnTheScreen();
      expect(queryByTestId(MONEY_VBA_HOME_CARD_HERO_TEST_IDS.RIVE)).toBeNull();
    });
  });

  it('keeps the CTA button content wrapper non-collapsable to prevent Android Fabric crash', () => {
    const { getByTestId } = render(
      <MoneyVbaHomeCard variant="identity_verified" />,
    );

    expectButtonContentWrapperNotCollapsable(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.identity_verified.CTA_BUTTON),
      strings('money.vba_home_card.identity_verified.cta'),
    );
  });
});
