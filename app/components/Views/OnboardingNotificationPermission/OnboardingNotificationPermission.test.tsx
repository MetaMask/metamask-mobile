import React from 'react';
import { BackHandler } from 'react-native';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import OnboardingNotificationPermission from './OnboardingNotificationPermission';
import { OnboardingNotificationPermissionTestIds } from './OnboardingNotificationPermission.testIds';

import DarkBackground from '../../../images/notification-onboarding-background.png';
import LightBackground from '../../../images/notification-onboarding-background-light.png';

import { resolveNativePushPermissionStatus } from '../../../util/notifications/utils/push-notification-status';
import { strings } from '../../../../locales/i18n';
import Logger from '../../../util/Logger';
import { selectIsUpdatingMetamaskNotifications as mockSelectIsUpdatingMetamaskNotifications } from '../../../selectors/notifications';
import { selectDataCollectionForMarketingEnabled as mockSelectDataCollectionForMarketingEnabled } from '../../../selectors/engagement';

jest.mock('../../../util/Logger', () => ({ error: jest.fn() }));
jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: jest.fn(),
}));
let mockFeatureEnabled = true;
let mockShowQuestionnaire = true;
let mockHasMarketingConsent = true;

let mockThemeAppearance = 'light';
jest.mock('../../../util/theme', () => ({
  ...jest.requireActual('../../../util/theme'),
  useTheme: () => ({
    ...jest.requireActual('../../../util/theme').useTheme(),
    themeAppearance: mockThemeAppearance,
  }),
}));

const mockTrackDismissed = jest.fn();
const mockTrackPrePromptButtonClicked = jest.fn();
const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockOnComplete = jest.fn();
const mockMarkAnswered = jest.fn().mockResolvedValue(undefined);
const mockRequestPushPermission = jest.fn().mockResolvedValue(true);
const mockEnableNotificationsInBackground = jest.fn().mockResolvedValue(true);

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => (() => void) | undefined) => {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
  useNavigation: () => ({
    goBack: mockGoBack,
    navigate: mockNavigate,
  }),
  useRoute: () => ({
    params: {
      accountType: 'metamask',
      onComplete: mockOnComplete,
      shouldShowQuestionnaire: mockShowQuestionnaire,
    },
  }),
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector) => {
    if (selector === mockSelectDataCollectionForMarketingEnabled) {
      return mockHasMarketingConsent;
    }
    return selector !== mockSelectIsUpdatingMetamaskNotifications;
  }),
  useDispatch: () => jest.fn(),
}));

jest.mock('../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => 'WIFI',
}));

jest.mock('../../../util/deviceCapability', () => ({
  getHardwareTier: () => 'HIGH',
}));

jest.mock('../../../util/notifications/constants', () => ({
  isNotificationsFeatureEnabled: () => mockFeatureEnabled,
}));

jest.mock('../../../util/notifications/utils/push-notification-status', () => ({
  resolveNativePushPermissionStatus: jest.fn().mockResolvedValue({
    nativeOsPermissionEnabled: false,
    nativeOsPermissionPromptable: true,
  }),
}));

jest.mock(
  '../../../util/notifications/constants/notification-storage-keys',
  () => ({
    setPushPrePromptAnswered: () => mockMarkAnswered(),
  }),
);

jest.mock(
  '../../../util/notifications/hooks/usePushPermissionNotificationSetup',
  () => ({
    usePushPermissionNotificationSetup: () => ({
      enableNotificationsInBackground: mockEnableNotificationsInBackground,
      requestPushPermission: mockRequestPushPermission,
    }),
  }),
);

jest.mock(
  '../../../util/notifications/hooks/usePushPrePromptAnalytics',
  () => ({
    usePushPrePromptAnalytics: () => ({
      identifyPushNotificationsEnabled: jest.fn().mockResolvedValue(undefined),
      trackOsPromptResponse: jest.fn(),
      trackOsPromptShown: jest.fn(),
      trackPrePromptButtonClicked: mockTrackPrePromptButtonClicked,
      trackPrePromptViewed: jest.fn(),
      trackPrePromptDismissed: mockTrackDismissed,
    }),
  }),
);

const renderAndPress = async (
  buttonId: OnboardingNotificationPermissionTestIds,
  presses = 1,
) => {
  const utils = render(<OnboardingNotificationPermission />);
  const button = await utils.findByTestId(buttonId);
  await act(async () => {
    for (let i = 0; i < presses; i++) {
      fireEvent.press(button);
    }
  });
  return utils;
};

describe('OnboardingNotificationPermission', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEnableNotificationsInBackground.mockResolvedValue(true);
    mockThemeAppearance = 'light';
    mockFeatureEnabled = true;
    mockShowQuestionnaire = true;
    mockHasMarketingConsent = true;
    jest.mocked(resolveNativePushPermissionStatus).mockResolvedValue({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });
  });

  it('does not offer navigation back to completed onboarding steps', async () => {
    const { findByTestId, UNSAFE_getByType } = render(
      <OnboardingNotificationPermission />,
    );

    await findByTestId(OnboardingNotificationPermissionTestIds.SCREEN);

    expect(UNSAFE_getByType(HeaderStandardGlass).props.onBack).toBeUndefined();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('consumes hardware Back and removes the listener on cleanup', () => {
    const remove = jest.fn();
    const addListener = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockReturnValue({ remove });
    const { unmount } = render(<OnboardingNotificationPermission />);
    const handler = addListener.mock.calls.find(
      ([event]) => event === 'hardwareBackPress',
    )?.[1];

    const handled = handler?.({ type: 'hardwareBackPress', timeStamp: 0 });
    unmount();

    expect(handled).toBe(true);
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(1);
    addListener.mockRestore();
  });

  it('bypasses the prompt when notifications are disabled', async () => {
    mockFeatureEnabled = false;

    render(<OnboardingNotificationPermission />);

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(1));
    expect(resolveNativePushPermissionStatus).not.toHaveBeenCalled();
    expect(mockMarkAnswered).not.toHaveBeenCalled();
  });

  it('bypasses already-decided permission', async () => {
    jest.mocked(resolveNativePushPermissionStatus).mockResolvedValue({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: false,
    });

    render(<OnboardingNotificationPermission />);

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(1));
    expect(mockMarkAnswered).not.toHaveBeenCalled();
    expect(mockRequestPushPermission).not.toHaveBeenCalled();
  });

  it.each([new Error('permission check failed'), 'permission check failed'])(
    'logs a permission lookup failure and continues: %s',
    async (error) => {
      jest
        .mocked(resolveNativePushPermissionStatus)
        .mockRejectedValueOnce(error);

      render(<OnboardingNotificationPermission />);

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(1));
      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        'Failed to resolve onboarding notification permission',
      );
    },
  );

  it.each(['light', 'dark'])(
    'uses the %s wallet illustration',
    async (theme) => {
      mockThemeAppearance = theme;

      const { findByTestId } = render(<OnboardingNotificationPermission />);
      const background = await findByTestId(
        OnboardingNotificationPermissionTestIds.BACKGROUND,
      );

      expect(background.props.source).toBe(
        theme === 'dark' ? DarkBackground : LightBackground,
      );
    },
  );

  it('logs and continues when the Skip answer cannot be saved', async () => {
    const error = new Error('storage failed');
    mockMarkAnswered.mockRejectedValueOnce(error);

    await renderAndPress(OnboardingNotificationPermissionTestIds.SKIP_BUTTON);

    expect(Logger.error).toHaveBeenCalledWith(
      error,
      'Failed to record onboarding notification answer',
    );
    expect(mockTrackPrePromptButtonClicked).toHaveBeenCalledWith(
      'push_permission',
      'not_now',
    );
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    [
      'setup reports failure',
      () => mockEnableNotificationsInBackground.mockResolvedValueOnce(false),
    ],
    [
      'setup throws',
      () =>
        mockEnableNotificationsInBackground.mockRejectedValueOnce(
          new Error('setup failed'),
        ),
    ],
  ])(
    'shows an error toast and stays on the screen when %s',
    async (_label, arrangeFailure) => {
      arrangeFailure();

      await renderAndPress(
        OnboardingNotificationPermissionTestIds.ENABLE_BUTTON,
      );

      expect(toast).toHaveBeenCalledWith({
        title: strings('notifications.push_onboarding.onboarding.setup_error'),
        severity: ToastSeverity.Danger,
        hasNoTimeout: false,
      });
      expect(mockOnComplete).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    },
  );

  it('records no answer merely from displaying the screen', async () => {
    const { findByTestId } = render(<OnboardingNotificationPermission />);

    await findByTestId(OnboardingNotificationPermissionTestIds.SCREEN);

    expect(mockMarkAnswered).not.toHaveBeenCalled();
  });

  it('ignores a duplicate Enable tap while permission resolves', async () => {
    await renderAndPress(
      OnboardingNotificationPermissionTestIds.ENABLE_BUTTON,
      2,
    );

    expect(mockRequestPushPermission).toHaveBeenCalledTimes(1);
    expect(mockEnableNotificationsInBackground).toHaveBeenCalledTimes(1);
  });

  it.each([
    { label: 'accepted', hasMarketingConsent: true },
    { label: 'declined', hasMarketingConsent: false },
  ])(
    'passes the $label marketing choice to notification setup',
    async ({ hasMarketingConsent }) => {
      mockHasMarketingConsent = hasMarketingConsent;

      await renderAndPress(
        OnboardingNotificationPermissionTestIds.ENABLE_BUTTON,
      );

      expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
        true,
        hasMarketingConsent,
      );
    },
  );

  it('keeps the label in a native wrapper throughout the loading transition', async () => {
    let resolvePermission!: (granted: boolean) => void;
    mockRequestPushPermission.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        resolvePermission = resolve;
      }),
    );
    const { findByTestId, getByText } = render(
      <OnboardingNotificationPermission />,
    );
    const enable = await findByTestId(
      OnboardingNotificationPermissionTestIds.ENABLE_BUTTON,
    );
    const nativeLabelWrapper = () => {
      let parent = getByText(enable.props.accessibilityLabel).parent;
      while (parent && typeof parent.type !== 'string') {
        parent = parent.parent;
      }
      return parent;
    };
    const wrapper = nativeLabelWrapper();
    expect(wrapper?.props.collapsable).toBe(false);

    fireEvent.press(enable);

    await waitFor(() =>
      expect(enable.props.accessibilityState.busy).toBe(true),
    );
    expect(nativeLabelWrapper()).toBe(wrapper);
    expect(wrapper?.props.collapsable).toBe(false);

    await act(async () => resolvePermission(false));

    expect(nativeLabelWrapper()).toBe(wrapper);
    expect(wrapper?.props.collapsable).toBe(false);
    expect(enable.props.accessibilityState.busy).toBeUndefined();
  });
});
