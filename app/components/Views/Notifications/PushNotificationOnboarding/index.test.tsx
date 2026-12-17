import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';
import {
  IconAlert,
  IconAlertSeverity,
  IconSize,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import PushNotificationOnboarding from '.';
import type { PushPrePromptVariant } from '../../../../util/notifications/hooks/usePushPrePromptVariant';

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

const mockToast = jest.mocked(toast);

const mockDismissPrePrompt = jest.fn();
const mockRequestPushPermission = jest.fn();
const mockEnableNotificationsInBackground = jest.fn();
let mockMasterEnabled = false;
const mockEnableMarketingConsent = jest.fn();
const mockTrackPrePromptViewed = jest.fn();
const mockTrackPrePromptDismissed = jest.fn();
const mockTrackPrePromptButtonClicked = jest.fn();
const mockTrackOsPromptShown = jest.fn();
const mockTrackOsPromptResponse = jest.fn();
const mockIdentifyMarketingConsent = jest.fn();
const mockIdentifyPushNotificationsEnabled = jest.fn();
const mockOnComplete = jest.fn();
const mockOnUserAnswered = jest.fn();
const mockEnableNotificationsWithoutMarketing = jest
  .fn()
  .mockResolvedValue(true);
const mockNotifyOsPushPermissionChanged = jest.fn();

jest.mock('../../../../util/notifications/hooks/useNotifications', () => ({
  useEnableNotifications: () => ({
    enableNotifications: mockEnableNotificationsWithoutMarketing,
    data: mockMasterEnabled,
  }),
}));

jest.mock(
  '../../../../util/notifications/utils/push-notification-os-permission-sync',
  () => ({
    notifyOsPushPermissionChanged: () => mockNotifyOsPushPermissionChanged(),
  }),
);

jest.mock(
  '../../../../util/notifications/hooks/usePushPermissionNotificationSetup',
  () => ({
    usePushPermissionNotificationSetup: () => ({
      enableNotificationsInBackground: mockEnableNotificationsInBackground,
      requestPushPermission: mockRequestPushPermission,
    }),
  }),
);

jest.mock(
  '../../../../util/notifications/hooks/useEnableMarketingConsent',
  () => ({
    useEnableMarketingConsent: () => ({
      enableMarketingConsent: mockEnableMarketingConsent,
    }),
  }),
);

jest.mock(
  '../../../../util/notifications/hooks/usePushPrePromptAnalytics',
  () => ({
    usePushPrePromptAnalytics: () => ({
      trackPrePromptViewed: mockTrackPrePromptViewed,
      trackPrePromptDismissed: mockTrackPrePromptDismissed,
      trackPrePromptButtonClicked: mockTrackPrePromptButtonClicked,
      trackOsPromptShown: mockTrackOsPromptShown,
      trackOsPromptResponse: mockTrackOsPromptResponse,
      identifyMarketingConsent: mockIdentifyMarketingConsent,
      identifyPushNotificationsEnabled: mockIdentifyPushNotificationsEnabled,
    }),
  }),
);

jest.mock(
  '../../../../util/notifications/services/NotificationService',
  () => ({
    __esModule: true,
    default: {
      requestPushNotificationsPermission: jest.fn(),
    },
    canOsPromptForPushPermission: jest.fn(),
    isPushPermissionGranted: jest.fn(),
    isPushPermissionPromptable: jest.fn(),
  }),
);
const mockNotificationService = jest.requireMock(
  '../../../../util/notifications/services/NotificationService',
);
const mockIsPushPermissionPromptable =
  mockNotificationService.isPushPermissionPromptable as jest.Mock;
const mockIsPushPermissionGranted =
  mockNotificationService.isPushPermissionGranted as jest.Mock;
const mockCanOsPromptForPushPermission =
  mockNotificationService.canOsPromptForPushPermission as jest.Mock;
const mockRequestPushNotificationsPermission = mockNotificationService.default
  .requestPushNotificationsPermission as jest.Mock;

jest.mock('./NewUserSheet', () => ({
  __esModule: true,
  default: (props: {
    isVisible: boolean;
    onClose: (hasPendingAction?: boolean) => void;
    onYes: () => void;
    onNotNow: () => void;
    onUserAnswered: () => void;
  }) => {
    const MockReact = jest.requireActual('react');
    const { Pressable: MockPressable, View: MockView } =
      jest.requireActual('react-native');

    return props.isVisible
      ? MockReact.createElement(
          MockView,
          { testID: 'mock-push-permission-sheet' },
          MockReact.createElement(MockPressable, {
            testID: 'mock-push-permission-dismiss',
            onPress: props.onClose,
          }),
          MockReact.createElement(MockPressable, {
            testID: 'mock-push-permission-action-close',
            onPress: () => props.onClose(true),
          }),
          MockReact.createElement(MockPressable, {
            testID: 'mock-push-permission-yes',
            onPress: () => {
              props.onUserAnswered();
              props.onYes();
            },
          }),
          MockReact.createElement(MockPressable, {
            testID: 'mock-push-permission-not-now',
            onPress: () => {
              props.onUserAnswered();
              props.onNotNow();
            },
          }),
        )
      : null;
  },
}));

jest.mock('./ExistingUserSheet', () => ({
  __esModule: true,
  default: (props: {
    isVisible: boolean;
    onConfirm: () => void;
    onNotNow: () => void;
    onUserAnswered: () => void;
  }) => {
    const MockReact = jest.requireActual('react');
    const { Pressable: MockPressable, View: MockView } =
      jest.requireActual('react-native');

    return props.isVisible
      ? MockReact.createElement(
          MockView,
          { testID: 'mock-marketing-consent-sheet' },
          MockReact.createElement(MockPressable, {
            testID: 'mock-marketing-consent-confirm',
            onPress: () => {
              props.onUserAnswered();
              props.onConfirm();
            },
          }),
          MockReact.createElement(MockPressable, {
            testID: 'mock-marketing-consent-not-now',
            onPress: () => {
              props.onUserAnswered();
              props.onNotNow();
            },
          }),
        )
      : null;
  },
}));

const buildOnboarding = ({
  isVisible = true,
  nativeOsPermissionEnabled = false,
  prePromptVariant = 'push_permission',
}: {
  isVisible?: boolean;
  nativeOsPermissionEnabled?: boolean | null;
  prePromptVariant?: PushPrePromptVariant;
} = {}) => (
  <PushNotificationOnboarding
    dismissPrePrompt={mockDismissPrePrompt}
    isVisible={isVisible}
    nativeOsPermissionEnabled={nativeOsPermissionEnabled}
    onComplete={mockOnComplete}
    onUserAnswered={mockOnUserAnswered}
    prePromptVariant={prePromptVariant}
  />
);

const renderPushNotificationOnboarding = (
  props: Parameters<typeof buildOnboarding>[0] = {},
) =>
  renderWithProvider(buildOnboarding(props), {
    state: {
      security: {
        dataCollectionForMarketing: false,
      },
    },
  });

const expectNotificationsOnToast = () => {
  expect(mockToast).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Notifications are on',
      description: "We'll send you transactions, price alerts, and updates.",
      severity: ToastSeverity.Success,
      hasNoTimeout: false,
      showCloseButton: false,
    }),
  );
};

const expectInfoIcon = (startAccessory: React.ReactElement | undefined) => {
  expect(startAccessory?.type).toBe(IconAlert);
  expect(startAccessory?.props).toMatchObject({
    severity: IconAlertSeverity.Info,
    size: IconSize.Lg,
  });
};

const expectNotificationsOffToast = () => {
  expect(mockToast).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Notifications are off',
      description: 'Turn them on anytime in Settings → Notifications.',
      severity: ToastSeverity.Default,
      hasNoTimeout: false,
      showCloseButton: false,
    }),
  );
  const call = mockToast.mock.calls.find(
    ([options]) => options.title === 'Notifications are off',
  );
  expectInfoIcon(call?.[0].startAccessory as React.ReactElement | undefined);
};

const expectPersonalizedAlertsOnToast = () => {
  expect(mockToast).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Personalized alerts is on',
      description: 'Manage this anytime in Settings.',
      severity: ToastSeverity.Success,
      hasNoTimeout: false,
      showCloseButton: false,
    }),
  );
};

const expectPersonalizedAlertsOffToast = () => {
  expect(mockToast).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Personalized alerts is off',
      description: 'Turn it on anytime in Settings.',
      severity: ToastSeverity.Default,
      hasNoTimeout: false,
      showCloseButton: false,
    }),
  );
  const call = mockToast.mock.calls.find(
    ([options]) => options.title === 'Personalized alerts is off',
  );
  expectInfoIcon(call?.[0].startAccessory as React.ReactElement | undefined);
};

describe('PushNotificationOnboarding', () => {
  const returnFromSettings = async (
    addListener: jest.SpiedFunction<typeof AppState.addEventListener>,
  ) => {
    await waitFor(() =>
      expect(addListener).toHaveBeenCalledWith('change', expect.any(Function)),
    );
    const listener = addListener.mock.calls.find(
      ([event]) => event === 'change',
    )?.[1];
    listener?.('background');
    listener?.('active');
  };

  beforeEach(() => {
    jest.clearAllMocks();
    Platform.OS = 'ios';
    mockMasterEnabled = false;
    mockEnableNotificationsInBackground.mockResolvedValue(true);
    mockEnableMarketingConsent.mockResolvedValue(undefined);
    mockEnableNotificationsWithoutMarketing.mockResolvedValue(true);
    mockOnUserAnswered.mockResolvedValue(undefined);
    mockRequestPushPermission.mockResolvedValue(false);
    mockIsPushPermissionPromptable.mockResolvedValue(true);
    mockIsPushPermissionGranted.mockResolvedValue(false);
    mockCanOsPromptForPushPermission.mockReturnValue(true);
    mockRequestPushNotificationsPermission.mockResolvedValue(false);
    mockIdentifyMarketingConsent.mockResolvedValue(undefined);
    mockIdentifyPushNotificationsEnabled.mockResolvedValue(undefined);
  });

  it('records an impression without consuming the prompt', async () => {
    renderPushNotificationOnboarding();

    await waitFor(() => {
      expect(mockTrackPrePromptViewed).toHaveBeenCalledWith('push_permission');
    });
    expect(mockTrackPrePromptViewed).toHaveBeenCalledWith('push_permission');
    expect(mockOnUserAnswered).not.toHaveBeenCalled();
  });

  it('does not render or mark shown when not visible', () => {
    const { queryByTestId } = renderPushNotificationOnboarding({
      isVisible: false,
    });

    expect(queryByTestId('mock-push-permission-sheet')).toBeNull();
    expect(mockOnUserAnswered).not.toHaveBeenCalled();
  });

  it('records another impression when an unanswered presentation resumes', () => {
    const view = renderWithProvider(buildOnboarding());

    view.rerender(buildOnboarding({ isVisible: false }));
    view.rerender(buildOnboarding());

    expect(mockTrackPrePromptViewed).toHaveBeenCalledTimes(2);
    expect(mockOnUserAnswered).not.toHaveBeenCalled();
    expect(mockOnComplete).not.toHaveBeenCalled();
  });

  it('requests OS permission, leaves marketing consent untouched, and starts background setup with push when Yes is pressed', async () => {
    mockRequestPushPermission.mockResolvedValue(true);
    const { getByTestId } = renderPushNotificationOnboarding();

    fireEvent.press(getByTestId('mock-push-permission-yes'));

    await waitFor(() => {
      expect(mockOnComplete).toHaveBeenCalledWith('engage');
    });
    expect(mockRequestPushPermission).toHaveBeenCalledTimes(1);
    expect(mockEnableMarketingConsent).not.toHaveBeenCalled();
    expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
      true,
      false,
    );
    expect(mockDismissPrePrompt).toHaveBeenCalledTimes(1);
    expect(mockTrackPrePromptButtonClicked).toHaveBeenCalledWith(
      'push_permission',
      'yes',
    );
    expect(mockTrackOsPromptShown).toHaveBeenCalledWith('push_permission');
    expect(mockTrackOsPromptResponse).toHaveBeenCalledWith(
      'push_permission',
      'allowed',
    );
    expect(mockIdentifyPushNotificationsEnabled).toHaveBeenCalledWith(true);
    expectNotificationsOnToast();
    expect(mockOnComplete.mock.invocationCallOrder[0]).toBeLessThan(
      mockEnableNotificationsInBackground.mock.invocationCallOrder[0],
    );
    expect(mockOnUserAnswered.mock.invocationCallOrder[0]).toBeLessThan(
      mockEnableNotificationsInBackground.mock.invocationCallOrder[0],
    );
  });

  it('passes existing marketing consent when push permission Yes is pressed', async () => {
    const { getByTestId } = renderWithProvider(
      buildOnboarding({ nativeOsPermissionEnabled: true }),
      { state: { security: { dataCollectionForMarketing: true } } },
    );

    fireEvent.press(getByTestId('mock-push-permission-yes'));

    await waitFor(() => {
      expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
        true,
        true,
      );
    });
  });

  it('starts background setup without push when OS permission is denied', async () => {
    const { getByTestId } = renderPushNotificationOnboarding();

    fireEvent.press(getByTestId('mock-push-permission-yes'));

    await waitFor(() => {
      expect(mockOnComplete).toHaveBeenCalledWith('engage');
    });
    expect(mockRequestPushPermission).toHaveBeenCalledTimes(1);
    expect(mockEnableMarketingConsent).not.toHaveBeenCalled();
    expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
      false,
      false,
    );
    expect(mockTrackOsPromptResponse).toHaveBeenCalledWith(
      'push_permission',
      'denied',
    );
    expect(mockIdentifyPushNotificationsEnabled).toHaveBeenCalledWith(false);
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Notifications are on',
        description:
          'Turn on notifications in your device settings to get push alerts.',
      }),
    );
  });

  it('does not announce activation on OS grant when the backend setup fails', async () => {
    mockRequestPushPermission.mockResolvedValue(true);
    mockEnableNotificationsInBackground.mockResolvedValue(false);
    const { getByTestId } = renderPushNotificationOnboarding();

    fireEvent.press(getByTestId('mock-push-permission-yes'));

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ severity: ToastSeverity.Danger }),
      ),
    );
    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it.each(['ios', 'android'] as const)(
    'redirects to system settings on %s when OS dialog cannot be shown and detects grant on return',
    async (platform) => {
      Platform.OS = platform;
      mockIsPushPermissionPromptable.mockResolvedValue(false);
      mockCanOsPromptForPushPermission.mockReturnValue(platform === 'ios');
      mockRequestPushNotificationsPermission.mockResolvedValue(true);
      mockIsPushPermissionGranted
        .mockResolvedValueOnce(false)
        .mockResolvedValue(true);
      const addListener = jest
        .spyOn(AppState, 'addEventListener')
        .mockReturnValue({ remove: jest.fn() });

      const { getByTestId } = renderWithProvider(buildOnboarding(), {
        state: {
          security: { dataCollectionForMarketing: false },
          onboarding: {
            pushNotificationOsPromptRequested: platform === 'android',
          },
        },
      });

      fireEvent.press(getByTestId('mock-push-permission-yes'));
      await returnFromSettings(addListener);

      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith('engage');
      });
      expect(mockRequestPushNotificationsPermission).toHaveBeenCalledTimes(1);
      expect(mockIsPushPermissionGranted).toHaveBeenCalledTimes(2);
      expect(mockNotifyOsPushPermissionChanged).toHaveBeenCalledTimes(1);
      expect(mockRequestPushPermission).not.toHaveBeenCalled();
      expect(mockTrackOsPromptShown).not.toHaveBeenCalled();
      expect(mockTrackOsPromptResponse).not.toHaveBeenCalled();
      expect(mockIdentifyPushNotificationsEnabled).toHaveBeenCalledWith(true);
      expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
        true,
        false,
      );
      expectNotificationsOnToast();
      addListener.mockRestore();
    },
  );

  it.each(['ios', 'android'] as const)(
    'initializes in-app non-blockingly on %s when Settings alert is dismissed',
    async (platform) => {
      Platform.OS = platform;
      mockIsPushPermissionPromptable.mockResolvedValue(false);
      mockCanOsPromptForPushPermission.mockReturnValue(platform === 'ios');
      mockRequestPushNotificationsPermission.mockResolvedValue(false);

      const { getByTestId } = renderWithProvider(buildOnboarding(), {
        state: {
          security: { dataCollectionForMarketing: false },
          onboarding: {
            pushNotificationOsPromptRequested: platform === 'android',
          },
        },
      });

      fireEvent.press(getByTestId('mock-push-permission-yes'));

      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith('engage');
      });
      expect(mockRequestPushNotificationsPermission).toHaveBeenCalledTimes(1);
      expect(mockRequestPushPermission).not.toHaveBeenCalled();
      expect(mockIdentifyPushNotificationsEnabled).toHaveBeenCalledWith(false);
      expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
        false,
        false,
      );
      expect(mockToast).not.toHaveBeenCalled();
    },
  );

  describe('when the OS cannot show a push permission dialog', () => {
    beforeEach(() => {
      Platform.OS = 'android';
      mockIsPushPermissionPromptable.mockResolvedValue(true);
      mockCanOsPromptForPushPermission.mockReturnValue(false);
    });

    it('routes to system settings instead of requesting permission', async () => {
      const { getByTestId } = renderPushNotificationOnboarding();

      fireEvent.press(getByTestId('mock-push-permission-yes'));

      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith('engage');
      });
      expect(mockRequestPushNotificationsPermission).toHaveBeenCalledTimes(1);
      expect(mockRequestPushPermission).not.toHaveBeenCalled();
    });

    it('does not record an OS prompt response the user never gave', async () => {
      const { getByTestId } = renderPushNotificationOnboarding();

      fireEvent.press(getByTestId('mock-push-permission-yes'));

      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith('engage');
      });
      expect(mockTrackOsPromptShown).not.toHaveBeenCalled();
      expect(mockTrackOsPromptResponse).not.toHaveBeenCalled();
    });

    it('initializes preferences without push and leaves marketing consent untouched', async () => {
      const { getByTestId } = renderPushNotificationOnboarding();

      fireEvent.press(getByTestId('mock-push-permission-yes'));

      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith('engage');
      });
      expect(mockEnableMarketingConsent).not.toHaveBeenCalled();
      expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
        false,
        false,
      );
      expect(mockIdentifyPushNotificationsEnabled).toHaveBeenCalledWith(false);
    });

    it('suppresses the notifications-off toast that would contradict the settings prompt', async () => {
      const { getByTestId } = renderPushNotificationOnboarding();

      fireEvent.press(getByTestId('mock-push-permission-yes'));

      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith('engage');
      });
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('does not route to settings when the OS permission is already granted', async () => {
      const { getByTestId } = renderPushNotificationOnboarding({
        nativeOsPermissionEnabled: true,
      });

      fireEvent.press(getByTestId('mock-push-permission-yes'));

      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith('engage');
      });
      expect(mockRequestPushNotificationsPermission).not.toHaveBeenCalled();
      expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
        true,
        false,
      );
      expectNotificationsOnToast();
    });

    it('still routes to settings on Android < 13 even when Notifee reports not promptable', async () => {
      mockIsPushPermissionPromptable.mockResolvedValue(false);
      mockRequestPushNotificationsPermission.mockResolvedValue(true);
      mockIsPushPermissionGranted
        .mockResolvedValueOnce(false)
        .mockResolvedValue(true);
      const addListener = jest
        .spyOn(AppState, 'addEventListener')
        .mockReturnValue({ remove: jest.fn() });
      const { getByTestId } = renderPushNotificationOnboarding();

      fireEvent.press(getByTestId('mock-push-permission-yes'));
      await returnFromSettings(addListener);

      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith('engage');
      });
      expect(mockRequestPushNotificationsPermission).toHaveBeenCalledTimes(1);
      expect(mockRequestPushPermission).not.toHaveBeenCalled();
      expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
        true,
        false,
      );
      expectNotificationsOnToast();
      addListener.mockRestore();
    });
  });

  it('requests OS permission normally when the OS can show a dialog', async () => {
    Platform.OS = 'android';
    mockCanOsPromptForPushPermission.mockReturnValue(true);
    mockRequestPushPermission.mockResolvedValue(true);
    const { getByTestId } = renderPushNotificationOnboarding();

    fireEvent.press(getByTestId('mock-push-permission-yes'));

    await waitFor(() => {
      expect(mockOnComplete).toHaveBeenCalledWith('engage');
    });
    expect(mockRequestPushNotificationsPermission).not.toHaveBeenCalled();
    expect(mockRequestPushPermission).toHaveBeenCalledTimes(1);
    expect(mockTrackOsPromptResponse).toHaveBeenCalledWith(
      'push_permission',
      'allowed',
    );
  });

  it('keeps the pre-prompt pending until the OS prompt result resolves', async () => {
    let resolveRequestPushPermission: (isEnabled: boolean) => void = jest.fn();
    mockRequestPushPermission.mockReturnValue(
      new Promise((resolve) => {
        resolveRequestPushPermission = resolve;
      }),
    );
    const { getByTestId } = renderPushNotificationOnboarding();

    fireEvent.press(getByTestId('mock-push-permission-yes'));

    await waitFor(() => {
      expect(mockRequestPushPermission).toHaveBeenCalledTimes(1);
    });
    expect(mockOnComplete).not.toHaveBeenCalled();
    expect(mockDismissPrePrompt).not.toHaveBeenCalled();
    expect(mockEnableNotificationsInBackground).not.toHaveBeenCalled();

    resolveRequestPushPermission(true);

    await waitFor(() => {
      expect(mockOnComplete).toHaveBeenCalledWith('engage');
    });
    expect(mockDismissPrePrompt).toHaveBeenCalledTimes(1);
    expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
      true,
      false,
    );
  });

  it('does not reopen an answered sheet when home returns during the permission request', async () => {
    let finish: (enabled: boolean) => void = () => undefined;
    mockRequestPushPermission.mockReturnValue(
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
    );
    const view = renderPushNotificationOnboarding();
    fireEvent.press(view.getByTestId('mock-push-permission-yes'));
    fireEvent.press(view.getByTestId('mock-push-permission-action-close'));
    await waitFor(() =>
      expect(mockRequestPushPermission).toHaveBeenCalledTimes(1),
    );

    view.rerender(buildOnboarding({ isVisible: false }));
    view.rerender(buildOnboarding());

    expect(
      view.queryByTestId('mock-push-permission-sheet'),
    ).not.toBeOnTheScreen();
    expect(mockOnUserAnswered).toHaveBeenCalledTimes(1);
    expect(mockOnComplete).not.toHaveBeenCalled();
    finish(true);
    await waitFor(() => expect(mockOnComplete).toHaveBeenCalledWith('engage'));
    expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
      true,
      false,
    );
  });

  it('skips the OS permission request when native push is already enabled', async () => {
    const { getByTestId } = renderPushNotificationOnboarding({
      nativeOsPermissionEnabled: true,
    });

    fireEvent.press(getByTestId('mock-push-permission-yes'));

    await waitFor(() => {
      expect(mockOnComplete).toHaveBeenCalledWith('engage');
    });
    expect(mockRequestPushPermission).not.toHaveBeenCalled();
    expect(mockTrackOsPromptShown).not.toHaveBeenCalled();
    expect(mockTrackOsPromptResponse).not.toHaveBeenCalled();
    expect(mockIdentifyPushNotificationsEnabled).toHaveBeenCalledWith(true);
    expect(mockEnableMarketingConsent).not.toHaveBeenCalled();
    expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
      true,
      false,
    );
    expectNotificationsOnToast();
  });

  it('does not claim notifications are off when Not now leaves master on', () => {
    mockMasterEnabled = true;
    const { getByTestId } = renderPushNotificationOnboarding();

    fireEvent.press(getByTestId('mock-push-permission-not-now'));

    expect(mockToast).not.toHaveBeenCalled();
    expect(mockEnableNotificationsInBackground).not.toHaveBeenCalled();
  });

  it('does not request notifications when Not now is pressed', () => {
    const { getByTestId } = renderPushNotificationOnboarding();

    fireEvent.press(getByTestId('mock-push-permission-not-now'));

    expect(mockRequestPushPermission).not.toHaveBeenCalled();
    expect(mockEnableNotificationsInBackground).not.toHaveBeenCalled();
    expect(mockDismissPrePrompt).toHaveBeenCalledTimes(1);
    expect(mockOnComplete).toHaveBeenCalledWith('dismiss');
    expect(mockTrackPrePromptButtonClicked).toHaveBeenCalledWith(
      'push_permission',
      'not_now',
    );
    expectNotificationsOffToast();
  });

  it('sets marketing consent when the marketing prompt is confirmed', () => {
    const { getByTestId } = renderPushNotificationOnboarding({
      nativeOsPermissionEnabled: true,
      prePromptVariant: 'marketing_consent',
    });

    fireEvent.press(getByTestId('mock-marketing-consent-confirm'));

    expect(mockOnComplete).toHaveBeenCalledWith('engage');
    expect(mockRequestPushPermission).not.toHaveBeenCalled();
    expect(mockEnableMarketingConsent).toHaveBeenCalledTimes(1);
    expect(mockTrackPrePromptButtonClicked).toHaveBeenCalledWith(
      'marketing_consent',
      'confirm',
    );
    expectPersonalizedAlertsOnToast();
  });

  it('initializes notification preferences when the marketing prompt is confirmed', () => {
    const { getByTestId } = renderPushNotificationOnboarding({
      nativeOsPermissionEnabled: true,
      prePromptVariant: 'marketing_consent',
    });

    fireEvent.press(getByTestId('mock-marketing-consent-confirm'));

    expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
      true,
      true,
    );
  });

  it('does not register push when confirming the marketing prompt without OS permission', () => {
    const { getByTestId } = renderPushNotificationOnboarding({
      nativeOsPermissionEnabled: null,
      prePromptVariant: 'marketing_consent',
    });

    fireEvent.press(getByTestId('mock-marketing-consent-confirm'));

    // Preferences are still initialized, only push registration is skipped.
    expect(mockEnableNotificationsInBackground).toHaveBeenCalledWith(
      false,
      true,
    );
  });

  it('does not enable marketing notifications when the marketing prompt is skipped', () => {
    const { getByTestId } = renderPushNotificationOnboarding({
      nativeOsPermissionEnabled: true,
      prePromptVariant: 'marketing_consent',
    });

    fireEvent.press(getByTestId('mock-marketing-consent-not-now'));

    expect(mockOnComplete).toHaveBeenCalledWith('dismiss');
    expect(mockEnableMarketingConsent).not.toHaveBeenCalled();
    expect(mockEnableNotificationsInBackground).not.toHaveBeenCalled();
    expect(mockEnableNotificationsWithoutMarketing).toHaveBeenCalledTimes(1);
    expect(mockTrackPrePromptButtonClicked).toHaveBeenCalledWith(
      'marketing_consent',
      'not_now',
    );
    expect(mockIdentifyMarketingConsent).toHaveBeenCalledWith(false);
    expectPersonalizedAlertsOffToast();
  });

  it('does not dismiss when the sheet closes for a pending button action', () => {
    const { getByTestId } = renderPushNotificationOnboarding();

    fireEvent.press(getByTestId('mock-push-permission-action-close'));

    expect(mockDismissPrePrompt).not.toHaveBeenCalled();
    expect(mockTrackPrePromptDismissed).not.toHaveBeenCalled();
  });

  it('dismisses when the sheet is closed directly', () => {
    const { getByTestId } = renderPushNotificationOnboarding();

    fireEvent.press(getByTestId('mock-push-permission-dismiss'));

    expect(mockDismissPrePrompt).toHaveBeenCalledTimes(1);
    expect(mockOnComplete).toHaveBeenCalledWith('dismiss');
    expect(mockTrackPrePromptDismissed).toHaveBeenCalledWith('push_permission');
  });
});
