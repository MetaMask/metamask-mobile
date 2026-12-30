import React from 'react';
import { Provider } from 'react-redux';
import { act, fireEvent, render } from '@testing-library/react-native';
import { earnRatesFixture } from '../../../../../../tests/component-view/presets/rewardsMoney';
import ExtendedKeyringTypes from '../../../../../constants/keyringTypes';
import configureStore from '../../../../../util/test/configureStore';
import Engine from '../../../../../core/Engine';
import { strings } from '../../../../../../locales/i18n';
import {
  clearPendingReferralCode,
  setPendingReferralCode,
  setReferralMe,
} from '../../../../../reducers/rewardsMoney';
import type { MoneyReferralEntryType } from '../../types/navigation';
import Routes from '../../../../../constants/navigation/Routes';
import { updateBgState } from '../../../../../core/redux/slices/engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import {
  createMockEventBuilder,
  createMockUseAnalyticsHook,
} from '../../../../../util/test/analyticsMock';
import type {
  ReferralLocalizedText,
  ReferralMeDto,
} from '../../../../../core/Engine/controllers/rewards-money-controller/types';
import { MONEY_REFERRAL_CODE_DEBOUNCE_MS } from '../../hooks/useValidateMoneyReferralCode';
import AcceptInviteSheet, {
  ACCEPT_INVITE_SHEET_TEST_IDS,
} from './AcceptInviteSheet';

const PROFILE_ID = 'profile-1';
const KEYRING_ID = 'entropy-source-1';
const TEST_IDS = ACCEPT_INVITE_SHEET_TEST_IDS;

const sessionBackgroundState = (
  profileId: string,
  geoLocation: string | null,
) => ({
  AuthenticationController: {
    isSignedIn: true,
    srpSessionData: {
      [KEYRING_ID]: { profile: { profileId } },
    },
  },
  KeyringController: {
    isUnlocked: true,
    keyrings: [
      {
        type: ExtendedKeyringTypes.hd,
        accounts: [],
        metadata: { id: KEYRING_ID, name: '' },
      },
    ],
  },
  ...(geoLocation
    ? {
        GeolocationController: {
          location: geoLocation,
          status: 'complete' as const,
        },
      }
    : {}),
});

const dispatchDeviceGeo = (
  store: { dispatch: (action: unknown) => void },
  location: string,
) => {
  const engine = Engine as unknown as { state?: Record<string, unknown> };
  engine.state = {
    ...(engine.state ?? {}),
    GeolocationController: { location, status: 'complete' },
  };
  store.dispatch(updateBgState({ key: 'GeolocationController' }));
};

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockOnCloseBottomSheet = jest.fn();
const mockAcceptReferralCode = jest.fn();
const mockUseAcceptMoneyReferralCode = jest.fn();
const mockTrackEvent = jest.fn();
const mockCreateEventBuilder = jest.fn(() => createMockEventBuilder());

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    goBack: mockGoBack,
    navigate: mockNavigate,
  }),
}));

jest.mock('../../../../hooks/useAnalytics/useAnalytics');

// The design-system sheet is mocked globally without forwarding its props;
// forwarding them here is what lets the dismissal wiring be asserted.
jest.mock('@metamask/design-system-react-native', () => {
  const ReactActual = jest.requireActual('react');
  const RN = jest.requireActual('react-native');
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const BottomSheet = ReactActual.forwardRef(
    (
      {
        children,
        testID,
        goBack,
        onClose,
        isInteractable,
      }: {
        children: React.ReactNode;
        testID?: string;
        goBack?: () => void;
        onClose?: () => void;
        isInteractable?: boolean;
      },
      ref: React.Ref<{
        onCloseBottomSheet: () => void;
        onOpenBottomSheet: () => void;
      }>,
    ) => {
      ReactActual.useImperativeHandle(ref, () => ({
        onCloseBottomSheet: mockOnCloseBottomSheet,
        onOpenBottomSheet: jest.fn(),
      }));
      return ReactActual.createElement(
        RN.View,
        { testID, goBack, onClose, isInteractable },
        children,
      );
    },
  );
  BottomSheet.displayName = 'BottomSheet';
  return {
    ...actual,
    BottomSheet,
  };
});

jest.mock('../../hooks/useAcceptMoneyReferralCode', () => ({
  useAcceptMoneyReferralCode: () => mockUseAcceptMoneyReferralCode(),
}));

const LOCALIZED_TEXT = {
  inviteTitle: 'Claim your invite',
  inviteMessageBody: 'Your friend sent you a code that earns you cashback.',
  inviteReferralCode: 'Invite code',
  inviteDecline: 'Continue without referral',
  inviteAccept: 'Accept invite',
  inviteIllustrationLabel: 'Two friends trading',
  inviteTermsLearnMore: 'Learn more',
  inviteTermsUrl: 'https://link.metamask.io/rewards/terms',
} as unknown as ReferralLocalizedText;

const buildReferralMe = (
  overrides: Partial<ReferralMeDto> = {},
): ReferralMeDto => ({
  roles: [],
  ui_variant: 'NONE',
  user_type: 'REGULAR',
  status: 'ACTIVE',
  referral_code: null,
  referral_code_status: null,
  referred_by: null,
  earn_rates: earnRatesFixture(),
  localized_text: LOCALIZED_TEXT,
  invite_hero: null,
  excluded_regions: [],
  ...overrides,
});

let referralMeEntries: Record<
  string,
  { loading: boolean; error: boolean; data: ReferralMeDto | null }
>;

const mockEngineCall = Engine.controllerMessenger.call as jest.Mock;

const advanceDebounce = async () => {
  await act(async () => {
    jest.advanceTimersByTime(MONEY_REFERRAL_CODE_DEBOUNCE_MS);
  });
};

const renderSheetSync = (
  referralCode?: string,
  sessionOrOptions:
    | string
    | {
        geoLocation?: string | null;
        sessionProfileId?: string;
        entryType?: MoneyReferralEntryType;
      } = PROFILE_ID,
) => {
  const sessionProfileId =
    typeof sessionOrOptions === 'string'
      ? sessionOrOptions
      : (sessionOrOptions.sessionProfileId ?? PROFILE_ID);
  const geoLocation =
    typeof sessionOrOptions === 'string'
      ? null
      : (sessionOrOptions.geoLocation ?? null);
  const entryType =
    typeof sessionOrOptions === 'string'
      ? undefined
      : sessionOrOptions.entryType;
  const store = configureStore({
    engine: {
      backgroundState: sessionBackgroundState(sessionProfileId, geoLocation),
    },
    rewardsMoney: { referralMe: referralMeEntries },
  });
  const view = render(
    <Provider store={store}>
      <AcceptInviteSheet route={{ params: { referralCode, entryType } }} />
    </Provider>,
  );
  return { ...view, store };
};

/** Renders and lets the prefilled code finish its debounced validation. */
const renderSheet = async (
  referralCode?: string,
  sessionOrOptions?:
    | string
    | {
        geoLocation?: string | null;
        sessionProfileId?: string;
        entryType?: MoneyReferralEntryType;
      },
) => {
  const view = renderSheetSync(referralCode, sessionOrOptions ?? PROFILE_ID);
  await advanceDebounce();
  return view;
};

describe('AcceptInviteSheet', () => {
  const engineWithState = Engine as unknown as {
    state?: Record<string, unknown>;
  };
  let engineStateBeforeTest: Record<string, unknown> | undefined;

  beforeAll(() => {
    jest.useFakeTimers();
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  afterEach(() => {
    if (engineStateBeforeTest === undefined) {
      delete engineWithState.state;
      return;
    }
    engineWithState.state = engineStateBeforeTest;
  });

  beforeEach(() => {
    engineStateBeforeTest = engineWithState.state;
    jest.clearAllMocks();
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        trackEvent: mockTrackEvent,
        createEventBuilder: mockCreateEventBuilder,
      }),
    );
    referralMeEntries = {
      [PROFILE_ID]: { loading: false, error: false, data: buildReferralMe() },
    };
    mockAcceptReferralCode.mockResolvedValue({ accepted: true });
    mockUseAcceptMoneyReferralCode.mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: false,
      errorMessage: '',
      refusalReason: null,
      acceptBlockedUntil: null,
      clearError: jest.fn(),
    });
    mockEngineCall.mockImplementation(async (action: string) => {
      if (action === 'RewardsMoneyController:validateReferralCode') {
        return { success: true };
      }
      return undefined;
    });
  });

  it('passes a goBack that navigates back to BottomSheet without an onClose override', async () => {
    const { getByTestId } = await renderSheet();

    const sheet = getByTestId(TEST_IDS.CONTAINER);

    expect(typeof sheet.props.goBack).toBe('function');
    expect(sheet.props.onClose).toBeUndefined();

    sheet.props.goBack();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('does not mark the code answered on programmatic unmount when a newer link arrives', async () => {
    const { getByTestId, store, unmount } = await renderSheet('KOL1');
    act(() => {
      store.dispatch(setPendingReferralCode('KOL1'));
      store.dispatch(setPendingReferralCode('KOL2'));
    });

    expect(getByTestId(TEST_IDS.CODE_INPUT).props.value).toBe('KOL2');

    unmount();

    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL2');
    expect(store.getState().rewardsMoney.answeredReferralCode).toBeUndefined();
  });

  it('updates the offered code on a newer link and marks it answered when dismissed by the user', async () => {
    const { getByTestId, store, unmount } = await renderSheet('KOL1');
    act(() => {
      store.dispatch(setPendingReferralCode('KOL1'));
      store.dispatch(setPendingReferralCode('KOL2'));
    });

    expect(getByTestId(TEST_IDS.CODE_INPUT).props.value).toBe('KOL2');
    expect(
      mockCreateEventBuilder.mock.results.at(-1)?.value.addProperties,
    ).toHaveBeenCalledWith({
      interaction_type: 'viewed',
      referral_code: 'KOL2',
    });

    fireEvent.press(getByTestId(TEST_IDS.CLOSE));
    unmount();

    expect(
      mockCreateEventBuilder.mock.results.at(-1)?.value.addProperties,
    ).toHaveBeenCalledWith({
      referral_code: 'KOL2',
      interaction_type: 'dismissed',
    });
    expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
    expect(store.getState().rewardsMoney.answeredReferralCode).toBe('KOL2');
  });

  it('does not revert to the initial route code if pendingReferralCode is cleared while mounted', async () => {
    const { getByTestId, store, unmount } = await renderSheet('KOL1');
    act(() => {
      store.dispatch(setPendingReferralCode('KOL1'));
      store.dispatch(setPendingReferralCode('KOL2'));
    });
    mockCreateEventBuilder.mockClear();

    act(() => {
      store.dispatch(clearPendingReferralCode());
    });

    expect(getByTestId(TEST_IDS.CODE_INPUT).props.value).toBe('KOL2');
    expect(mockCreateEventBuilder).not.toHaveBeenCalled();

    fireEvent.press(getByTestId(TEST_IDS.CLOSE));
    unmount();

    expect(store.getState().rewardsMoney.answeredReferralCode).toBe('KOL2');
  });

  it('leaves a pending deeplink code untouched when a sheet opened without a code closes', async () => {
    const { store, unmount } = await renderSheet();
    act(() => {
      store.dispatch(setPendingReferralCode('KOL1'));
    });

    unmount();

    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
    expect(store.getState().rewardsMoney.answeredReferralCode).toBeUndefined();
  });

  it('keeps the deeplink referral code while the sheet is open', async () => {
    const { store } = await renderSheet('KOL1');

    act(() => {
      store.dispatch(setPendingReferralCode('KOL1'));
    });

    expect(store.getState().rewardsMoney.pendingReferralCode).toBe('KOL1');
  });

  it('leaves native back, overlay, and swipe dismissal enabled', async () => {
    const { getByTestId } = await renderSheet();

    const sheet = getByTestId(TEST_IDS.CONTAINER);

    expect(sheet.props.isInteractable).toBe(true);
    sheet.props.goBack();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'a referee',
      buildReferralMe({ roles: ['REFEREE'], ui_variant: 'REFEREE' }),
    ],
    [
      'a KOL referrer',
      buildReferralMe({
        roles: ['REFERRER'],
        ui_variant: 'REFERRER',
        user_type: 'KOL',
      }),
    ],
  ])('closes without rendering the invite for %s', (_label, referralMe) => {
    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: referralMe,
      },
    };

    const { queryByTestId } = renderSheetSync('KOL1');

    expect(queryByTestId(TEST_IDS.CONTAINER)).toBeNull();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('keeps the invite open for a cashback-experiment member', () => {
    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: buildReferralMe({
          roles: ['CASHBACK_EXPERIMENT'],
          ui_variant: 'REFEREE',
        }),
      },
    };

    const { getByTestId } = renderSheetSync('KOL1');

    expect(getByTestId(TEST_IDS.CONTAINER)).toBeOnTheScreen();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('does not pop again when accept refreshes referral me to a referee', async () => {
    const { getByTestId, queryByTestId, store } = await renderSheet('KOL1');

    expect(getByTestId(TEST_IDS.CONTAINER)).toBeOnTheScreen();

    await act(async () => {
      store.dispatch(
        setReferralMe({
          profileId: PROFILE_ID,
          data: buildReferralMe({
            roles: ['REFEREE'],
            ui_variant: 'REFEREE',
          }),
        }),
      );
    });

    expect(queryByTestId(TEST_IDS.CONTAINER)).toBeOnTheScreen();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('closes when a pending referral-me load settles as already referred', async () => {
    referralMeEntries = {
      [PROFILE_ID]: { loading: true, error: false, data: null },
    };

    const { queryByTestId, store } = renderSheetSync('KOL1');

    expect(queryByTestId(TEST_IDS.CONTAINER)).toBeOnTheScreen();

    await act(async () => {
      store.dispatch(
        setReferralMe({
          profileId: PROFILE_ID,
          data: buildReferralMe({
            roles: ['REFEREE'],
            ui_variant: 'REFEREE',
          }),
        }),
      );
    });

    expect(queryByTestId(TEST_IDS.CONTAINER)).toBeNull();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('prefills the normalized route code in the always-on field', async () => {
    const { getByTestId } = await renderSheet('kol1');

    expect(getByTestId(TEST_IDS.CODE_INPUT).props.value).toBe('KOL1');
  });

  it('shows a usable invite while referral-me data is unavailable', () => {
    referralMeEntries = {};

    const { getByTestId, getByText } = renderSheetSync('KOL1');

    expect(getByTestId(TEST_IDS.CONTAINER)).toBeOnTheScreen();
    expect(getByTestId(TEST_IDS.CODE_INPUT).props.value).toBe('KOL1');
    expect(
      getByText(strings('rewards.vip.splash_accept_invite')),
    ).toBeOnTheScreen();
    expect(getByTestId(TEST_IDS.ACCEPT)).toBeOnTheScreen();
    expect(getByTestId(TEST_IDS.DECLINE)).toBeOnTheScreen();
  });

  it('renders the invite copy of the current profile without a hero', async () => {
    const { getByTestId, queryByTestId } = await renderSheet('KOL1');

    expect(getByTestId(TEST_IDS.BODY)).toHaveTextContent(
      'Your friend sent you a code that earns you cashback. Learn more',
    );
    expect(queryByTestId('accept-invite-sheet-hero')).toBeNull();
  });

  it('opens the terms link after the invite body in the in-app browser', async () => {
    const { getByTestId } = await renderSheet('KOL1');

    expect(getByTestId(TEST_IDS.TERMS_LINK)).toHaveTextContent('Learn more');

    fireEvent.press(getByTestId(TEST_IDS.TERMS_LINK));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.BROWSER.HOME, {
      newTabUrl: 'https://link.metamask.io/rewards/terms',
      timestamp: expect.any(Number),
      fromRewards: true,
    });
  });

  it('does not open the terms link after Accept has started', async () => {
    let settleAccept: (result: { accepted: boolean }) => void = () => undefined;
    mockAcceptReferralCode.mockReturnValue(
      new Promise((resolve) => {
        settleAccept = resolve;
      }),
    );

    const { getByTestId } = await renderSheet('KOL1');

    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
    fireEvent.press(getByTestId(TEST_IDS.TERMS_LINK));

    expect(mockNavigate).not.toHaveBeenCalled();

    await act(async () => {
      settleAccept({ accepted: true });
      await Promise.resolve();
    });
  });

  it('hides the terms link when the terms URL is blank', async () => {
    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: buildReferralMe({
          localized_text: {
            ...LOCALIZED_TEXT,
            inviteTermsUrl: '',
          } as ReferralLocalizedText,
        }),
      },
    };

    const { getByTestId, queryByTestId } = await renderSheet('KOL1');

    expect(getByTestId(TEST_IDS.BODY)).toBeOnTheScreen();
    expect(queryByTestId(TEST_IDS.TERMS_LINK)).toBeNull();
  });

  it('reads no copy from another profile entry', async () => {
    const { queryByTestId } = await renderSheet('KOL1', 'other-profile');

    expect(queryByTestId(TEST_IDS.BODY)).toBeNull();
  });

  it('labels the code from existing Mobile copy when the server sent none', async () => {
    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: buildReferralMe({
          localized_text: undefined as unknown as ReferralLocalizedText,
        }),
      },
    };

    const { getByText } = await renderSheet('KOL1');

    expect(
      getByText(strings('rewards.referral.referral_code')),
    ).toBeOnTheScreen();
  });

  it('keeps the actions usable when the server sent no copy', async () => {
    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: buildReferralMe({
          localized_text: undefined as unknown as ReferralLocalizedText,
        }),
      },
    };

    const { getByTestId } = await renderSheet('KOL1');

    expect(getByTestId(TEST_IDS.ACCEPT)).toBeOnTheScreen();
    expect(getByTestId(TEST_IDS.DECLINE)).toBeOnTheScreen();
  });

  it('normalizes typed codes and validates through the Money validate hook', async () => {
    const { getByTestId } = await renderSheet();

    fireEvent.changeText(getByTestId(TEST_IDS.CODE_INPUT), 'ab-12cd');
    await advanceDebounce();

    expect(getByTestId(TEST_IDS.CODE_INPUT).props.value).toBe('AB12CD');
    expect(mockEngineCall).toHaveBeenCalledWith(
      'RewardsMoneyController:validateReferralCode',
      'AB12CD',
    );
  });

  it('shows the invalid-code error and blocks accept when the server rejects the code', async () => {
    mockEngineCall.mockImplementation(async (action: string) => {
      if (action === 'RewardsMoneyController:validateReferralCode') {
        return { success: false };
      }
      return undefined;
    });

    const { getByTestId } = await renderSheet('BAD1');

    expect(getByTestId(TEST_IDS.CODE_ERROR)).toHaveTextContent(
      strings('rewards.error_messages.invalid_referral_code'),
    );
    expect(getByTestId(TEST_IDS.ACCEPT).props.accessibilityState).toMatchObject(
      { disabled: true },
    );
  });

  it('keeps accept disabled until a 429 Retry-After elapses', async () => {
    mockUseAcceptMoneyReferralCode.mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: false,
      errorMessage: strings('rewards.error_messages.rate_limited'),
      acceptBlockedUntil: Date.now() + 12000,
      clearError: jest.fn(),
    });

    const { getByTestId } = await renderSheet('KOL1');

    expect(getByTestId(TEST_IDS.CODE_ERROR)).toHaveTextContent(
      strings('rewards.error_messages.rate_limited'),
    );
    expect(getByTestId(TEST_IDS.ACCEPT).props.accessibilityState).toMatchObject(
      { disabled: true },
    );
    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
    expect(mockAcceptReferralCode).not.toHaveBeenCalled();
  });

  it('shows a register refusal as the field error instead of blocking accept', async () => {
    mockUseAcceptMoneyReferralCode.mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: false,
      errorMessage: strings('rewards.error_messages.already_referred'),
      clearError: jest.fn(),
    });

    const { getByTestId } = await renderSheet('KOL1');

    expect(getByTestId(TEST_IDS.CODE_ERROR)).toHaveTextContent(
      strings('rewards.error_messages.already_referred'),
    );
    expect(getByTestId(TEST_IDS.ACCEPT).props.accessibilityState).toMatchObject(
      { disabled: false },
    );
  });

  it('clears the register error when the code is edited', async () => {
    const clearError = jest.fn();
    mockUseAcceptMoneyReferralCode.mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: false,
      errorMessage: strings('rewards.error_messages.already_referred'),
      clearError,
    });

    const { getByTestId } = await renderSheet('KOL1');

    fireEvent.changeText(getByTestId(TEST_IDS.CODE_INPUT), 'AB12CD');

    expect(clearError).toHaveBeenCalled();
  });

  it('omits refusal_reason on decline after the code is edited', async () => {
    const clearError = jest.fn();
    mockUseAcceptMoneyReferralCode.mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: false,
      errorMessage: strings('rewards.error_messages.already_referred'),
      refusalReason: 'already_referred',
      acceptBlockedUntil: null,
      clearError,
    });

    const view = await renderSheet('KOL1');
    fireEvent.changeText(view.getByTestId(TEST_IDS.CODE_INPUT), 'AB12CD');
    expect(clearError).toHaveBeenCalled();

    mockUseAcceptMoneyReferralCode.mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: false,
      errorMessage: '',
      refusalReason: null,
      acceptBlockedUntil: null,
      clearError,
    });
    view.rerender(
      <Provider store={view.store}>
        <AcceptInviteSheet route={{ params: { referralCode: 'KOL1' } }} />
      </Provider>,
    );
    await advanceDebounce();
    mockTrackEvent.mockClear();
    mockCreateEventBuilder.mockClear();

    fireEvent.press(view.getByTestId(TEST_IDS.DECLINE));

    const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
    expect(builder.addProperties).toHaveBeenCalledWith({
      referral_code: 'AB12CD',
      interaction_type: 'declined',
    });
    expect(builder.addProperties).not.toHaveBeenCalledWith(
      expect.objectContaining({ refusal_reason: expect.anything() }),
    );
  });

  it('still allows accept when validation itself failed', async () => {
    mockEngineCall.mockImplementation(async (action: string) => {
      if (action === 'RewardsMoneyController:validateReferralCode') {
        throw new Error('network');
      }
      return undefined;
    });

    const { getByTestId } = await renderSheet('KOL1');

    expect(getByTestId(TEST_IDS.CODE_ERROR)).toHaveTextContent(
      strings('rewards.error_messages.something_went_wrong'),
    );
    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));

    expect(mockAcceptReferralCode).toHaveBeenCalledWith('KOL1', {
      onAccepted: expect.any(Function),
    });
  });

  it.each([
    ['the decline button', ACCEPT_INVITE_SHEET_TEST_IDS.DECLINE],
    ['the header close button', ACCEPT_INVITE_SHEET_TEST_IDS.CLOSE],
  ])(
    'closes the sheet from %s without directly navigating',
    async (_name, testId) => {
      const { getByTestId } = await renderSheet('KOL1');

      fireEvent.press(getByTestId(testId));

      expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(mockAcceptReferralCode).not.toHaveBeenCalled();

      // The BottomSheet invokes goBack after its closing animation.
      getByTestId(TEST_IDS.CONTAINER).props.goBack();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    },
  );

  it('accepts with the code on screen and leaves dismissal to the hook', async () => {
    const { getByTestId } = await renderSheet('KOL1');

    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));

    expect(mockAcceptReferralCode).toHaveBeenCalledWith('KOL1', {
      onAccepted: expect.any(Function),
    });
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('accepts with an edited code', async () => {
    const { getByTestId } = await renderSheet('KOL1');

    fireEvent.changeText(getByTestId(TEST_IDS.CODE_INPUT), 'ab12cd');
    await advanceDebounce();
    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));

    expect(mockAcceptReferralCode).toHaveBeenCalledWith('AB12CD', {
      onAccepted: expect.any(Function),
    });
  });

  it('does not accept while the code is being validated', async () => {
    const { getByTestId } = await renderSheet('KOL1');

    fireEvent.changeText(getByTestId(TEST_IDS.CODE_INPUT), 'ab12cd');

    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));

    expect(mockAcceptReferralCode).not.toHaveBeenCalled();
  });

  it('does not accept a code that is too short to be one', async () => {
    const { getByTestId } = await renderSheet();

    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));

    expect(mockAcceptReferralCode).not.toHaveBeenCalled();
  });

  it('shows the accept action as loading while the registration runs', async () => {
    mockUseAcceptMoneyReferralCode.mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: true,
      errorMessage: '',
      clearError: jest.fn(),
    });

    const { getByTestId } = await renderSheet('KOL1');

    expect(getByTestId(TEST_IDS.ACCEPT).props.accessibilityState).toMatchObject(
      { disabled: true, busy: true },
    );
  });

  it('closes without rendering the invite when the device country is excluded', () => {
    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: buildReferralMe({ excluded_regions: ['GB'] }),
      },
    };

    const { queryByTestId } = renderSheetSync('KOL1', { geoLocation: 'GB' });

    expect(queryByTestId(TEST_IDS.CONTAINER)).toBeNull();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockAcceptReferralCode).not.toHaveBeenCalled();
  });

  it('still allows Accept when geo is unknown even if exclusions are set', async () => {
    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: buildReferralMe({ excluded_regions: ['GB'] }),
      },
    };

    const { getByTestId, queryByTestId } = await renderSheet('KOL1', {
      geoLocation: null,
    });

    expect(queryByTestId(TEST_IDS.CODE_ERROR)).toBeNull();
    expect(
      getByTestId(TEST_IDS.ACCEPT).props.accessibilityState?.disabled,
    ).toBeFalsy();

    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));

    expect(mockAcceptReferralCode).toHaveBeenCalledWith('KOL1', {
      onAccepted: expect.any(Function),
    });
  });

  it('treats a country-region geo string as its country prefix for exclusion', () => {
    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: buildReferralMe({ excluded_regions: ['US'] }),
      },
    };

    const { queryByTestId } = renderSheetSync('KOL1', {
      geoLocation: 'US-CA',
    });

    expect(queryByTestId(TEST_IDS.CONTAINER)).toBeNull();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('keeps a server region refusal on the field when client geo failed open', async () => {
    mockUseAcceptMoneyReferralCode.mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: false,
      errorMessage: strings(
        'rewards.onboarding.not_supported_region_description',
      ),
      clearError: jest.fn(),
    });

    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: buildReferralMe({ excluded_regions: ['GB'] }),
      },
    };

    const { getByTestId } = await renderSheet('KOL1', { geoLocation: null });

    expect(getByTestId(TEST_IDS.CONTAINER)).toBeOnTheScreen();
    expect(getByTestId(TEST_IDS.CODE_ERROR)).toHaveTextContent(
      strings('rewards.onboarding.not_supported_region_description'),
    );
  });

  it('does not auto-dismiss for late geo while accept is in flight', async () => {
    mockAcceptReferralCode.mockReturnValue(new Promise(() => undefined));

    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: buildReferralMe({ excluded_regions: ['GB'] }),
      },
    };

    const { getByTestId, queryByTestId, store } = await renderSheet('KOL1', {
      geoLocation: null,
    });

    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
    expect(mockAcceptReferralCode).toHaveBeenCalledWith('KOL1', {
      onAccepted: expect.any(Function),
    });

    await act(async () => {
      dispatchDeviceGeo(store, 'GB');
    });

    expect(queryByTestId(TEST_IDS.CONTAINER)).toBeOnTheScreen();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('does not auto-dismiss for late geo after a refused accept', async () => {
    mockAcceptReferralCode.mockResolvedValue(false);

    referralMeEntries = {
      [PROFILE_ID]: {
        loading: false,
        error: false,
        data: buildReferralMe({ excluded_regions: ['GB'] }),
      },
    };

    const { getByTestId, queryByTestId, store } = await renderSheet('KOL1', {
      geoLocation: null,
    });

    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockAcceptReferralCode).toHaveBeenCalledTimes(1);

    mockUseAcceptMoneyReferralCode.mockReturnValue({
      acceptReferralCode: mockAcceptReferralCode,
      isLoading: false,
      errorMessage: strings(
        'rewards.onboarding.not_supported_region_description',
      ),
      acceptBlockedUntil: null,
      clearError: jest.fn(),
    });

    await act(async () => {
      dispatchDeviceGeo(store, 'GB');
    });

    // acceptStartedRef keeps the sheet up; acceptAllowedForGeo must still
    // disable Accept so a second press cannot call registerReferee again.
    expect(queryByTestId(TEST_IDS.CONTAINER)).toBeOnTheScreen();
    expect(getByTestId(TEST_IDS.CODE_ERROR)).toHaveTextContent(
      strings('rewards.onboarding.not_supported_region_description'),
    );
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(getByTestId(TEST_IDS.ACCEPT).props.accessibilityState).toMatchObject(
      { disabled: true },
    );

    fireEvent.press(getByTestId(TEST_IDS.ACCEPT));

    expect(mockAcceptReferralCode).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['accept', ACCEPT_INVITE_SHEET_TEST_IDS.ACCEPT],
    ['decline', ACCEPT_INVITE_SHEET_TEST_IDS.DECLINE],
    ['close', ACCEPT_INVITE_SHEET_TEST_IDS.CLOSE],
    ['terms link', ACCEPT_INVITE_SHEET_TEST_IDS.TERMS_LINK],
  ])(
    'ignores %s while a registration is already in flight',
    async (_name, testId) => {
      mockUseAcceptMoneyReferralCode.mockReturnValue({
        acceptReferralCode: mockAcceptReferralCode,
        isLoading: true,
        errorMessage: '',
        clearError: jest.fn(),
      });

      const { getByTestId } = await renderSheet('KOL1');

      fireEvent.press(getByTestId(testId));

      expect(getByTestId(TEST_IDS.CONTAINER).props.isInteractable).toBe(false);
      expect(mockAcceptReferralCode).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
      if (testId === ACCEPT_INVITE_SHEET_TEST_IDS.TERMS_LINK) {
        expect(getByTestId(testId).props.onPress).toBeUndefined();
        expect(getByTestId(testId).props.accessibilityState).toEqual({
          disabled: true,
        });
      }
    },
  );
  describe('analytics', () => {
    it('tracks viewed once on mount with the prefilled code', async () => {
      await renderSheet('KOL1');

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
      );
      const viewedBuilder = mockCreateEventBuilder.mock.results[0]?.value;
      expect(viewedBuilder.addProperties).toHaveBeenCalledWith({
        interaction_type: 'viewed',
        referral_code: 'KOL1',
      });
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    });

    it('adds the referral link entry type to the viewed offer and its answer', async () => {
      const { getByTestId } = await renderSheet('KOL1', {
        entryType: 'restored_context',
      });

      fireEvent.press(getByTestId(TEST_IDS.DECLINE));

      const [viewedBuilder, answerBuilder] = mockCreateEventBuilder.mock.results
        .slice(-2)
        .map((result) => result.value);
      expect(viewedBuilder.addProperties).toHaveBeenCalledWith({
        interaction_type: 'viewed',
        referral_code: 'KOL1',
        entry_type: 'restored_context',
      });
      expect(answerBuilder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'declined',
        entry_type: 'restored_context',
      });
    });

    it('adds the referral link entry type to a refused accept', async () => {
      mockAcceptReferralCode.mockResolvedValue({
        accepted: false,
        refusalReason: 'already_referred',
      });
      const { getByTestId } = await renderSheet('KOL1', {
        entryType: 'deeplink',
      });

      await act(async () => {
        fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
      });

      const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
      expect(builder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'refused',
        refusal_reason: 'already_referred',
        entry_type: 'deeplink',
      });
    });

    it('sends no entry type when the sheet was not opened from a referral link', async () => {
      const { getByTestId } = await renderSheet('KOL1');

      fireEvent.press(getByTestId(TEST_IDS.DECLINE));

      for (const { value: builder } of mockCreateEventBuilder.mock.results) {
        expect(builder.addProperties).not.toHaveBeenCalledWith(
          expect.objectContaining({ entry_type: expect.anything() }),
        );
      }
    });

    it('tracks viewed without a code when none was prefilled', async () => {
      await renderSheet();

      const viewedBuilder = mockCreateEventBuilder.mock.results[0]?.value;
      expect(viewedBuilder.addProperties).toHaveBeenCalledWith({
        interaction_type: 'viewed',
      });
    });

    it('tracks the fallback offer while the session profile is unresolved', () => {
      renderSheetSync('KOL1', '');

      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    });

    it('tracks the fallback offer while referral-me is pending', () => {
      referralMeEntries = {
        [PROFILE_ID]: { loading: true, error: false, data: null },
      };

      renderSheetSync('KOL1');

      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    });

    it('tracks no offer for an already-referred profile that closes itself', async () => {
      referralMeEntries = {
        [PROFILE_ID]: {
          loading: false,
          error: false,
          data: buildReferralMe({
            roles: ['REFEREE'],
            ui_variant: 'REFEREE',
          }),
        },
      };

      renderSheetSync('KOL1');

      expect(mockTrackEvent).not.toHaveBeenCalled();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('pairs the offer with dismissal when referral-me settles as ineligible', async () => {
      referralMeEntries = {};

      const { store } = await renderSheet('KOL1');

      expect(mockTrackEvent).toHaveBeenCalledTimes(1);

      await act(async () => {
        store.dispatch(
          setReferralMe({
            profileId: PROFILE_ID,
            data: buildReferralMe({
              roles: ['REFEREE'],
              ui_variant: 'REFEREE',
            }),
          }),
        );
      });

      expect(mockTrackEvent).toHaveBeenCalledTimes(2);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('tracks no offer for a geo-excluded country that closes itself', () => {
      referralMeEntries = {
        [PROFILE_ID]: {
          loading: false,
          error: false,
          data: buildReferralMe({ excluded_regions: ['GB'] }),
        },
      };

      renderSheetSync('KOL1', { geoLocation: 'GB' });

      expect(mockTrackEvent).not.toHaveBeenCalled();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('tracks the offer when referral-me data is unavailable', async () => {
      referralMeEntries = {
        [PROFILE_ID]: { loading: false, error: true, data: null },
      };

      await renderSheet('KOL1');

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
      );
      const viewedBuilder = mockCreateEventBuilder.mock.results[0]?.value;
      expect(viewedBuilder.addProperties).toHaveBeenCalledWith({
        interaction_type: 'viewed',
        referral_code: 'KOL1',
      });
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    });

    it.each([
      [
        'REFEREE',
        buildReferralMe({ roles: ['REFEREE'], ui_variant: 'REFEREE' }),
      ],
      [
        'KOL REFERRER',
        buildReferralMe({
          roles: ['REFERRER'],
          ui_variant: 'REFERRER',
          user_type: 'KOL',
        }),
      ],
    ])(
      'closes without a viewed event when an errored entry holds stale %s data',
      (_role, staleReferralMe) => {
        referralMeEntries = {
          [PROFILE_ID]: {
            loading: false,
            error: true,
            data: staleReferralMe,
          },
        };

        renderSheetSync('KOL1');

        expect(mockTrackEvent).not.toHaveBeenCalled();
        expect(mockGoBack).toHaveBeenCalledTimes(1);
      },
    );

    it('answers a viewed offer as dismissed when geo later resolves to excluded', async () => {
      referralMeEntries = {
        [PROFILE_ID]: {
          loading: false,
          error: false,
          data: buildReferralMe({ excluded_regions: ['GB'] }),
        },
      };

      const { queryByTestId, store } = await renderSheet('KOL1', {
        geoLocation: null,
      });

      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
      expect(queryByTestId(TEST_IDS.CONTAINER)).toBeOnTheScreen();

      await act(async () => {
        dispatchDeviceGeo(store, 'GB');
      });

      expect(queryByTestId(TEST_IDS.CONTAINER)).toBeNull();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockCreateEventBuilder).toHaveBeenCalledTimes(2);
      const dismissedBuilder = mockCreateEventBuilder.mock.results[1]?.value;
      expect(dismissedBuilder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'dismissed',
      });
    });

    it('does not record dismissed for late geo after Accept has started', async () => {
      mockAcceptReferralCode.mockReturnValue(new Promise(() => undefined));

      referralMeEntries = {
        [PROFILE_ID]: {
          loading: false,
          error: false,
          data: buildReferralMe({ excluded_regions: ['GB'] }),
        },
      };

      const { getByTestId, store } = await renderSheet('KOL1', {
        geoLocation: null,
      });

      fireEvent.press(getByTestId(TEST_IDS.ACCEPT));

      await act(async () => {
        dispatchDeviceGeo(store, 'GB');
      });

      expect(mockGoBack).not.toHaveBeenCalled();
      expect(mockCreateEventBuilder).toHaveBeenCalledTimes(1);
      const viewedBuilder = mockCreateEventBuilder.mock.results[0]?.value;
      expect(viewedBuilder.addProperties).toHaveBeenCalledWith({
        interaction_type: 'viewed',
        referral_code: 'KOL1',
      });
      expect(viewedBuilder.addProperties).not.toHaveBeenCalledWith(
        expect.objectContaining({ interaction_type: 'dismissed' }),
      );
    });

    it('pairs the offer with dismissal when a pending read settles as already referred', async () => {
      referralMeEntries = {
        [PROFILE_ID]: { loading: true, error: false, data: null },
      };

      const { store } = await renderSheet('KOL1');

      expect(mockTrackEvent).toHaveBeenCalledTimes(1);

      await act(async () => {
        store.dispatch(
          setReferralMe({
            profileId: PROFILE_ID,
            data: buildReferralMe({
              roles: ['REFEREE'],
              ui_variant: 'REFEREE',
            }),
          }),
        );
      });

      expect(mockTrackEvent).toHaveBeenCalledTimes(2);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('tracks the fallback offer when the sheet is dismissed before referral-me settles', () => {
      referralMeEntries = {
        [PROFILE_ID]: { loading: true, error: false, data: null },
      };

      const { getByTestId } = renderSheetSync('KOL1');

      getByTestId(TEST_IDS.CONTAINER).props.goBack();

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
      );
      expect(mockTrackEvent).toHaveBeenCalledTimes(2);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['decline', TEST_IDS.DECLINE, 'declined'],
      ['close', TEST_IDS.CLOSE, 'dismissed'],
    ])(
      'tracks the fallback offer as viewed and %s when closing completes',
      async (_action, testId, interactionType) => {
        referralMeEntries = {
          [PROFILE_ID]: { loading: true, error: false, data: null },
        };

        const { getByTestId, store } = renderSheetSync('KOL1');

        fireEvent.press(getByTestId(testId));
        expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);

        await act(async () => {
          store.dispatch(
            setReferralMe({ profileId: PROFILE_ID, data: buildReferralMe() }),
          );
        });
        getByTestId(TEST_IDS.CONTAINER).props.goBack();

        expect(mockCreateEventBuilder).toHaveBeenCalledTimes(2);
        const viewedBuilder = mockCreateEventBuilder.mock.results[0]?.value;
        expect(viewedBuilder.addProperties).toHaveBeenCalledWith({
          interaction_type: 'viewed',
          referral_code: 'KOL1',
        });
        const dismissedBuilder = mockCreateEventBuilder.mock.results[1]?.value;
        expect(dismissedBuilder.addProperties).toHaveBeenCalledWith(
          expect.objectContaining({ interaction_type: interactionType }),
        );
      },
    );

    it('tracks the offer before a pending referral-me load settles as eligible', async () => {
      referralMeEntries = {
        [PROFILE_ID]: { loading: true, error: false, data: null },
      };

      const { store } = await renderSheet('KOL1');

      expect(mockTrackEvent).toHaveBeenCalledTimes(1);

      await act(async () => {
        store.dispatch(
          setReferralMe({ profileId: PROFILE_ID, data: buildReferralMe() }),
        );
      });

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
      );
      const viewedBuilder = mockCreateEventBuilder.mock.results[0]?.value;
      expect(viewedBuilder.addProperties).toHaveBeenCalledWith({
        interaction_type: 'viewed',
        referral_code: 'KOL1',
      });
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['accepted', TEST_IDS.ACCEPT],
      ['declined', TEST_IDS.DECLINE],
      ['dismissed', TEST_IDS.CLOSE],
    ] as const)(
      'records %s with the edited code, not the route prefill',
      async (action, testId) => {
        const { getByTestId } = await renderSheet('KOL1');
        mockTrackEvent.mockClear();
        mockCreateEventBuilder.mockClear();

        fireEvent.changeText(getByTestId(TEST_IDS.CODE_INPUT), 'ab12cd');
        await advanceDebounce();

        await act(async () => {
          fireEvent.press(getByTestId(testId));
        });

        const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
        expect(builder.addProperties).toHaveBeenCalledWith({
          referral_code: 'AB12CD',
          interaction_type: action,
        });
      },
    );

    it('tracks accepted after registration succeeds', async () => {
      const { getByTestId } = await renderSheet('KOL1');
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      await act(async () => {
        fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
      });

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
      );
      const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
      expect(builder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'accepted',
      });
      expect(mockAcceptReferralCode).toHaveBeenCalledWith('KOL1', {
        onAccepted: expect.any(Function),
      });
    });

    it('does not record accepted until registration resolves', async () => {
      let resolveAccept: (result: {
        accepted: boolean;
        refusalReason?: string;
      }) => void = () => undefined;
      mockAcceptReferralCode.mockImplementation(
        () =>
          new Promise<{ accepted: boolean; refusalReason?: string }>(
            (resolve) => {
              resolveAccept = resolve;
            },
          ),
      );

      const { getByTestId } = await renderSheet('KOL1');
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      fireEvent.press(getByTestId(TEST_IDS.ACCEPT));

      expect(mockCreateEventBuilder).not.toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
      );

      await act(async () => {
        resolveAccept({ accepted: true });
      });

      const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
      expect(builder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'accepted',
      });
    });

    it.each([
      ['the header close button', TEST_IDS.CLOSE],
      ['the decline button', TEST_IDS.DECLINE],
    ])(
      'keeps accepted as the answer when %s is pressed before the hook reports loading',
      async (_name, testId) => {
        let resolveAccept: (result: {
          accepted: boolean;
          refusalReason?: string;
        }) => void = () => undefined;
        mockAcceptReferralCode.mockImplementation(
          () =>
            new Promise<{ accepted: boolean; refusalReason?: string }>(
              (resolve) => {
                resolveAccept = resolve;
              },
            ),
        );

        const { getByTestId } = await renderSheet('KOL1');
        mockTrackEvent.mockClear();
        mockCreateEventBuilder.mockClear();

        // Two taps can reach the handlers before React commits the hook's
        // loading state, and the second one must not answer for the first.
        fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
        fireEvent.press(getByTestId(testId));

        expect(mockCreateEventBuilder).not.toHaveBeenCalled();
        expect(mockOnCloseBottomSheet).not.toHaveBeenCalled();

        await act(async () => {
          resolveAccept({ accepted: true });
        });

        const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
        expect(builder.addProperties).toHaveBeenCalledWith({
          referral_code: 'KOL1',
          interaction_type: 'accepted',
        });
      },
    );

    it('keeps accepted as the answer when goBack runs before the hook reports loading', async () => {
      let resolveAccept: (result: {
        accepted: boolean;
        refusalReason?: string;
      }) => void = () => undefined;
      mockAcceptReferralCode.mockImplementation(
        () =>
          new Promise<{ accepted: boolean; refusalReason?: string }>(
            (resolve) => {
              resolveAccept = resolve;
            },
          ),
      );

      const { getByTestId } = await renderSheet('KOL1');
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      // Swipe, overlay, and hardware back share this handler. They can arrive
      // before React commits the hook's loading state.
      fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
      getByTestId(TEST_IDS.CONTAINER).props.goBack();

      expect(mockCreateEventBuilder).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();

      await act(async () => {
        resolveAccept({ accepted: true });
      });

      const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
      expect(builder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'accepted',
      });
    });

    it('tracks refused with the reason and keeps the sheet open', async () => {
      mockAcceptReferralCode.mockResolvedValue({
        accepted: false,
        refusalReason: 'already_referred',
      });

      const { getByTestId, queryByTestId } = await renderSheet('KOL1');
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      await act(async () => {
        fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
      });

      const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
      expect(builder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'refused',
        refusal_reason: 'already_referred',
      });
      expect(queryByTestId(TEST_IDS.CONTAINER)).toBeTruthy();
      expect(mockOnCloseBottomSheet).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it.each([
      ['declined', TEST_IDS.DECLINE],
      ['dismissed', TEST_IDS.CLOSE],
    ])(
      'records %s with the on-screen refusal_reason after a refused Accept',
      async (action, testId) => {
        mockAcceptReferralCode.mockResolvedValue({
          accepted: false,
          refusalReason: 'already_referred',
        });
        mockUseAcceptMoneyReferralCode.mockReturnValue({
          acceptReferralCode: mockAcceptReferralCode,
          isLoading: false,
          errorMessage: '',
          refusalReason: 'already_referred',
          acceptBlockedUntil: null,
          clearError: jest.fn(),
        });

        const { getByTestId } = await renderSheet('KOL1');
        mockTrackEvent.mockClear();
        mockCreateEventBuilder.mockClear();

        await act(async () => {
          fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
        });

        expect(
          mockCreateEventBuilder.mock.results.at(-1)?.value.addProperties,
        ).toHaveBeenCalledWith({
          referral_code: 'KOL1',
          interaction_type: 'refused',
          refusal_reason: 'already_referred',
        });

        mockTrackEvent.mockClear();
        mockCreateEventBuilder.mockClear();
        fireEvent.press(getByTestId(testId));

        const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
        expect(builder.addProperties).toHaveBeenCalledWith({
          referral_code: 'KOL1',
          interaction_type: action,
          refusal_reason: 'already_referred',
        });
      },
    );

    it('records accepted without a refusal_reason after a prior refused Accept', async () => {
      mockAcceptReferralCode
        .mockResolvedValueOnce({
          accepted: false,
          refusalReason: 'invalid_code',
        })
        .mockResolvedValueOnce({ accepted: true });
      mockUseAcceptMoneyReferralCode.mockReturnValue({
        acceptReferralCode: mockAcceptReferralCode,
        isLoading: false,
        errorMessage: '',
        refusalReason: 'invalid_code',
        acceptBlockedUntil: null,
        clearError: jest.fn(),
      });

      const { getByTestId } = await renderSheet('KOL1');
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      await act(async () => {
        fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
      });

      expect(
        mockCreateEventBuilder.mock.results.at(-1)?.value.addProperties,
      ).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'refused',
        refusal_reason: 'invalid_code',
      });

      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      await act(async () => {
        fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
      });

      const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
      expect(builder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'accepted',
      });
      expect(builder.addProperties).not.toHaveBeenCalledWith(
        expect.objectContaining({ refusal_reason: expect.anything() }),
      );
    });

    it('does not track refused when Accept fails without a register reason', async () => {
      mockAcceptReferralCode.mockResolvedValue({ accepted: false });

      const { getByTestId } = await renderSheet('KOL1');
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      await act(async () => {
        fireEvent.press(getByTestId(TEST_IDS.ACCEPT));
      });

      expect(mockCreateEventBuilder).not.toHaveBeenCalled();
    });

    it('tracks declined only from the decline button', async () => {
      const { getByTestId } = await renderSheet('KOL1');
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      fireEvent.press(getByTestId(TEST_IDS.DECLINE));

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
      );
      const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
      expect(builder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'declined',
      });
      expect(builder.addProperties).not.toHaveBeenCalledWith(
        expect.objectContaining({ refusal_reason: expect.anything() }),
      );
    });

    it('tracks dismissed, not declined, when the header close button is pressed', async () => {
      const { getByTestId } = await renderSheet('KOL1');
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      fireEvent.press(getByTestId(TEST_IDS.CLOSE));

      const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
      expect(builder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'dismissed',
      });
      expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    });

    it('tracks dismissed, not declined, on a swipe or overlay dismissal', async () => {
      const { getByTestId } = await renderSheet('KOL1');
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      getByTestId(TEST_IDS.CONTAINER).props.goBack();

      const builder = mockCreateEventBuilder.mock.results.at(-1)?.value;
      expect(builder.addProperties).toHaveBeenCalledWith({
        referral_code: 'KOL1',
        interaction_type: 'dismissed',
      });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['accepted', TEST_IDS.ACCEPT],
      ['declined', TEST_IDS.DECLINE],
    ])(
      'keeps %s as the answer when the sheet then closes through goBack',
      async (action, testId) => {
        const { getByTestId } = await renderSheet('KOL1');
        mockTrackEvent.mockClear();
        mockCreateEventBuilder.mockClear();

        await act(async () => {
          fireEvent.press(getByTestId(testId));
        });
        getByTestId(TEST_IDS.CONTAINER).props.goBack();

        expect(mockCreateEventBuilder).toHaveBeenCalledTimes(1);
        const builder = mockCreateEventBuilder.mock.results[0]?.value;
        expect(builder.addProperties).toHaveBeenCalledWith({
          referral_code: 'KOL1',
          interaction_type: action,
        });
        expect(mockGoBack).toHaveBeenCalledTimes(1);
      },
    );

    it('does not track accepted while the Accept button is disabled', async () => {
      const { getByTestId } = await renderSheet();
      mockTrackEvent.mockClear();
      mockCreateEventBuilder.mockClear();

      fireEvent.press(getByTestId(TEST_IDS.ACCEPT));

      expect(mockCreateEventBuilder).not.toHaveBeenCalledWith(
        MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
      );
      expect(mockAcceptReferralCode).not.toHaveBeenCalled();
    });
  });
});
