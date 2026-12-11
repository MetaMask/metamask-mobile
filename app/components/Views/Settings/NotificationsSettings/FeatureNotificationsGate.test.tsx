import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { toast as designSystemToast } from '@metamask/design-system-react-native';
// eslint-disable-next-line import-x/no-namespace
import * as NotificationActions from '../../../../actions/notification/helpers';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { FeatureNotificationsGate } from './FeatureNotificationsGate';
import {
  FeatureNotificationsGateSheet,
  type FeatureNotificationsGateSheetParams,
} from './FeatureNotificationsGateSheet';
import { NotificationSettingsViewSelectorsIDs } from './NotificationSettingsView.testIds';
import Routes from '../../../../constants/navigation/Routes';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { createMockUseAnalyticsHook } from '../../../../util/test/analyticsMock';
import NotificationService, {
  isPushPermissionGranted,
  isPushPermissionPromptable,
  requestPushPermissions,
} from '../../../../util/notifications/services/NotificationService';
// eslint-disable-next-line import-x/no-namespace
import * as NotificationStorageKeys from '../../../../util/notifications/constants/notification-storage-keys';
import { useNotificationStoragePreferences } from './hooks/useNotificationStoragePreferences';
import { useMainNotificationToggle } from './MainNotificationToggle.hooks';
// eslint-disable-next-line import-x/no-namespace
import * as OsPushPermission from './promptOsPushPermission';
// eslint-disable-next-line import-x/no-namespace
import * as UsePushNotifications from '../../../../util/notifications/hooks/usePushNotifications';
import { strings } from '../../../../../locales/i18n';
import {
  beginFeatureNotificationsGateSheetOpen,
  currentFeatureNotificationsGateSheetOpenGeneration,
  endFeatureNotificationsGateSheetOpen,
  isFeatureNotificationsGateSheetPresented,
  notifyFeatureNotificationsGateSheetOpened,
  resetFeatureNotificationsGateSheetSignal,
  subscribeFeatureNotificationsGateSheetOpened,
} from './featureNotificationsGateSheetSignal';

jest.mock('./hooks/useNotificationStoragePreferences');
jest.mock('./MainNotificationToggle.hooks');
jest.mock('../../../hooks/useAnalytics/useAnalytics');
jest.mock('../../../../util/notifications/hooks/usePushNotifications');
jest.mock('../../../../util/notifications/constants', () => ({
  isNotificationsFeatureEnabled: () => true,
}));

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockEnableNotifications = jest.fn().mockResolvedValue(undefined);
const mockTogglePushNotification = jest.fn().mockResolvedValue(true);
const mockRefetch = jest.fn();
let mockIsFocused = true;
let mockSheetParams: FeatureNotificationsGateSheetParams = {
  feature: 'priceAlerts',
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate }),
  useIsFocused: () => mockIsFocused,
  useRoute: () => ({ params: mockSheetParams }),
}));

let mockIsMasterEnabled = false;
jest.mock('../../../../selectors/notifications', () => ({
  selectIsMetamaskNotificationsEnabled: () => mockIsMasterEnabled,
  selectIsFeatureAnnouncementsEnabled: () => false,
  selectIsUpdatingMetamaskNotifications: () => false,
}));

// `useSelector` memoizes against store state, which never changes here — re-read
// the (mocked) selector on every render so master can flip between re-renders.
jest.mock('react-redux', () => {
  const actual = jest.requireActual('react-redux');
  return {
    ...actual,
    useSelector: (selector: (state: unknown) => unknown) =>
      selector(actual.useStore().getState()),
  };
});

jest.mock(
  '../../../../util/notifications/services/NotificationService',
  () => ({
    __esModule: true,
    default: { requestPushNotificationsPermission: jest.fn() },
    canOsPromptForPushPermission: jest.fn(() => true),
    isPushPermissionGranted: jest.fn(),
    isPushPermissionPromptable: jest.fn(),
    requestPushPermissions: jest.fn(),
  }),
);

const mockBottomSheetHandlers: {
  onOpen?: (hasPendingAction?: boolean) => void;
  onClose?: (hasCallback?: boolean) => void;
} = {};

// Mirrors the shared sheet: the open timing callback runs before close, and
// onOpen is forwarded only when that animation completed.
function finishBottomSheetOpen(finished: boolean) {
  if (finished) {
    mockBottomSheetHandlers.onOpen?.(false);
  }
}

// The real BottomSheet drives open/close through animations. This double keeps
// the imperative ref contract: closing invokes `onClose` and then the callback.
// `onOpen` is the finished-open signal and is left for the test to fire.
jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  const MockBottomSheet = forwardRef(
    (
      {
        children,
        onClose,
        onOpen,
        testID,
      }: {
        children: React.ReactNode;
        onClose?: (hasCallback?: boolean) => void;
        onOpen?: (hasPendingAction?: boolean) => void;
        testID?: string;
      },
      ref: React.Ref<unknown>,
    ) => {
      mockBottomSheetHandlers.onOpen = onOpen;
      mockBottomSheetHandlers.onClose = onClose;
      useImperativeHandle(ref, () => ({
        onOpenBottomSheet: () => undefined,
        onCloseBottomSheet: (callback?: () => void) => {
          onClose?.(Boolean(callback));
          callback?.();
        },
      }));

      return <View testID={testID}>{children}</View>;
    },
  );

  return {
    ...actual,
    BottomSheet: MockBottomSheet,
    toast: jest.fn(),
  };
});

const TURN_ON_BUTTON =
  NotificationSettingsViewSelectorsIDs.FEATURE_GATE_TURN_ON_BUTTON;

const SHEET_ROUTE_ARGS = [
  Routes.MODAL.ROOT_MODAL_FLOW,
  {
    screen: Routes.SHEET.FEATURE_NOTIFICATIONS_GATE,
    params: { feature: 'priceAlerts', autoDismiss: undefined },
  },
] as const;

interface PreferencesState {
  isPushEnabled?: boolean;
  isInAppEnabled?: boolean;
  isLoading?: boolean;
  hasPreferences?: boolean;
}

const arrangePreferences = ({
  isPushEnabled = false,
  isInAppEnabled = false,
  isLoading = false,
  hasPreferences = true,
}: PreferencesState = {}) => {
  const preferences = hasPreferences
    ? {
        walletActivity: {
          pushNotificationsEnabled: true,
          inAppNotificationsEnabled: true,
          accounts: [],
        },
        marketing: {
          pushNotificationsEnabled: false,
          inAppNotificationsEnabled: false,
        },
        perps: {
          pushNotificationsEnabled: true,
          inAppNotificationsEnabled: true,
        },
        socialAI: {
          pushNotificationsEnabled: isPushEnabled,
          inAppNotificationsEnabled: isInAppEnabled,
          txAmountLimit: 500,
          mutedTraderProfileIds: [],
        },
        agenticCli: {
          pushNotificationsEnabled: true,
          inAppNotificationsEnabled: true,
        },
        priceAlerts: {
          pushNotificationsEnabled: isPushEnabled,
          inAppNotificationsEnabled: isInAppEnabled,
        },
      }
    : undefined;

  mockRefetch.mockResolvedValue({ data: preferences });
  jest.mocked(useNotificationStoragePreferences).mockReturnValue({
    preferences,
    hasNotificationPreferences: hasPreferences,
    isLoading,
    isUpdatingPreferences: false,
    error: null,
    updatePreference: jest.fn(),
    updateSectionChannel: jest.fn().mockResolvedValue(undefined),
    updatePreferencesSection: jest.fn().mockResolvedValue(undefined),
    refetch: mockRefetch,
  });

  return preferences;
};

const renderGate = (
  props: { onDismiss?: () => void; autoDismiss?: boolean } = {},
) =>
  renderWithProvider(
    <FeatureNotificationsGate feature="priceAlerts" {...props} />,
  );

const renderSheet = (
  params: Partial<FeatureNotificationsGateSheetParams> = {},
) => {
  mockSheetParams = { feature: 'priceAlerts', ...params };
  return renderWithProvider(<FeatureNotificationsGateSheet />);
};

describe('FeatureNotificationsGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsMasterEnabled = false;
    mockIsFocused = true;
    mockSheetParams = { feature: 'priceAlerts' };
    arrangePreferences();
    resetFeatureNotificationsGateSheetSignal();

    jest.mocked(useMainNotificationToggle).mockReturnValue({
      onToggle: jest.fn(),
      value: mockIsMasterEnabled,
      isUpdating: false,
    });
    jest.mocked(useAnalytics).mockReturnValue(createMockUseAnalyticsHook());
    jest.mocked(isPushPermissionGranted).mockResolvedValue(true);
    jest.mocked(isPushPermissionPromptable).mockResolvedValue(false);
    jest.mocked(requestPushPermissions).mockResolvedValue(true);
  });

  describe('opening the sheet', () => {
    it('does nothing while stored preferences are loading', () => {
      arrangePreferences({ isLoading: true, hasPreferences: false });

      renderGate();

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('opens the sheet once preferences load with the feature blocked', () => {
      arrangePreferences({ isLoading: true, hasPreferences: false });
      const { rerender } = renderGate();

      arrangePreferences({ isPushEnabled: false, isInAppEnabled: false });
      rerender(<FeatureNotificationsGate feature="priceAlerts" />);

      expect(mockNavigate).toHaveBeenCalledWith(...SHEET_ROUTE_ARGS);
    });

    it('does not open the sheet when master and a channel are already on', () => {
      mockIsMasterEnabled = true;
      arrangePreferences({ isInAppEnabled: true });

      renderGate();

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('opens the sheet when only the master toggle is on', () => {
      mockIsMasterEnabled = true;

      renderGate();

      expect(mockNavigate).toHaveBeenCalledWith(...SHEET_ROUTE_ARGS);
    });

    it('opens the sheet only once', () => {
      const { rerender } = renderGate();

      rerender(<FeatureNotificationsGate feature="priceAlerts" />);

      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });

    it('does not open the sheet while the screen is unfocused', () => {
      mockIsFocused = false;

      renderGate();

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('opens the sheet when an unfocused screen gains focus', () => {
      // e.g. mounted in an inactive tab, or behind some other modal: nothing
      // happens until the screen is actually in front of the user.
      mockIsFocused = false;
      const { rerender } = renderGate();

      mockIsFocused = true;
      rerender(<FeatureNotificationsGate feature="priceAlerts" />);

      expect(mockNavigate).toHaveBeenCalledWith(...SHEET_ROUTE_ARGS);
      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('dismiss', () => {
    const openThenRefocus = (
      props: { onDismiss?: () => void } = {},
      refocusPreferences: PreferencesState = {},
    ) => {
      const { rerender } = renderGate(props);

      mockIsFocused = false;
      rerender(<FeatureNotificationsGate feature="priceAlerts" {...props} />);

      mockIsFocused = true;
      arrangePreferences(refocusPreferences);
      rerender(<FeatureNotificationsGate feature="priceAlerts" {...props} />);
    };

    it('navigates back when the screen refocuses with the gate still blocked', () => {
      openThenRefocus();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('calls onDismiss instead of navigating back when provided', () => {
      const mockOnDismiss = jest.fn();

      openThenRefocus({ onDismiss: mockOnDismiss });

      expect(mockOnDismiss).toHaveBeenCalledTimes(1);
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('stays on the screen when the gate was satisfied before refocus', () => {
      mockIsMasterEnabled = true;
      openThenRefocus({}, { isPushEnabled: true, isInAppEnabled: true });

      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('OS push permission', () => {
    it('shows the OS prompt when push is on and the OS can still ask', async () => {
      mockIsMasterEnabled = true;
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });

      renderGate();

      await waitFor(() => {
        expect(requestPushPermissions).toHaveBeenCalledTimes(1);
      });
    });

    it('deep-links to settings when the OS can no longer prompt', async () => {
      mockIsMasterEnabled = true;
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(false);
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });

      renderGate();

      await waitFor(() => {
        expect(
          NotificationService.requestPushNotificationsPermission,
        ).toHaveBeenCalledTimes(1);
      });
    });

    it('skips the OS prompt when permission is already granted', async () => {
      mockIsMasterEnabled = true;
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });

      renderGate();

      await waitFor(() => {
        expect(isPushPermissionGranted).toHaveBeenCalled();
      });
      expect(requestPushPermissions).not.toHaveBeenCalled();
      expect(
        NotificationService.requestPushNotificationsPermission,
      ).not.toHaveBeenCalled();
    });

    it('skips the OS prompt when push is off for the feature', async () => {
      renderGate();

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalled();
      });
      expect(isPushPermissionGranted).not.toHaveBeenCalled();
    });

    it('prompts after the sheet opens when push is already enabled', async () => {
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: false });

      renderGate();

      expect(mockNavigate).toHaveBeenCalledWith(...SHEET_ROUTE_ARGS);
      expect(isPushPermissionGranted).not.toHaveBeenCalled();

      act(() => {
        notifyFeatureNotificationsGateSheetOpened(
          currentFeatureNotificationsGateSheetOpenGeneration(),
        );
      });

      await waitFor(() => {
        expect(requestPushPermissions).toHaveBeenCalledTimes(1);
      });
    });

    it('ignores a cancelled open and prompts when the restarted open finishes', async () => {
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: false });
      renderGate();
      const firstOpen = currentFeatureNotificationsGateSheetOpenGeneration();

      act(() => {
        finishBottomSheetOpen(false);
        endFeatureNotificationsGateSheetOpen(firstOpen);
        notifyFeatureNotificationsGateSheetOpened(firstOpen);
        beginFeatureNotificationsGateSheetOpen();
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(isPushPermissionGranted).not.toHaveBeenCalled();

      act(() => {
        notifyFeatureNotificationsGateSheetOpened(
          currentFeatureNotificationsGateSheetOpenGeneration(),
        );
      });

      await waitFor(() => {
        expect(requestPushPermissions).toHaveBeenCalledTimes(1);
      });
    });

    it('prompts immediately when push turns on after the sheet is gone', async () => {
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
      arrangePreferences({ isPushEnabled: false, isInAppEnabled: false });
      const { rerender } = renderGate();

      expect(mockNavigate).toHaveBeenCalledWith(...SHEET_ROUTE_ARGS);
      act(() => {
        endFeatureNotificationsGateSheetOpen(
          currentFeatureNotificationsGateSheetOpenGeneration(),
        );
      });
      expect(isPushPermissionGranted).not.toHaveBeenCalled();

      mockIsMasterEnabled = true;
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });
      rerender(<FeatureNotificationsGate feature="priceAlerts" />);

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(requestPushPermissions).toHaveBeenCalledTimes(1);
      });
    });

    it('does not prompt after the sheet signal once the gate has unmounted', async () => {
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: false });
      const { unmount } = renderGate();

      unmount();
      act(() => {
        notifyFeatureNotificationsGateSheetOpened(
          currentFeatureNotificationsGateSheetOpenGeneration(),
        );
      });
      await act(async () => {
        await Promise.resolve();
      });

      expect(isPushPermissionGranted).not.toHaveBeenCalled();
    });

    it('prompts immediately when no sheet is presented and the screen is focused', async () => {
      mockIsMasterEnabled = true;
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });

      renderGate();

      expect(mockNavigate).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(requestPushPermissions).toHaveBeenCalledTimes(1);
      });
    });

    it('does not prompt when no sheet is presented and the screen is unfocused', async () => {
      mockIsMasterEnabled = true;
      mockIsFocused = false;
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });
      const { rerender } = renderGate();

      await act(async () => {
        await Promise.resolve();
      });
      expect(isPushPermissionGranted).not.toHaveBeenCalled();

      mockIsFocused = true;
      rerender(<FeatureNotificationsGate feature="priceAlerts" />);

      await waitFor(() => {
        expect(requestPushPermissions).toHaveBeenCalledTimes(1);
      });
    });

    it('does not prompt when the screen unmounts before the immediate prompt', () => {
      const queued: (() => void)[] = [];
      const originalQueueMicrotask = global.queueMicrotask.bind(global);
      const queueMicrotaskSpy = jest
        .spyOn(global, 'queueMicrotask')
        .mockImplementation((callback: () => void) => {
          if (callback.toString().includes('prompt()')) {
            queued.push(callback);
            return;
          }
          originalQueueMicrotask(callback);
        });
      mockIsMasterEnabled = true;
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });
      const { unmount } = renderGate();

      unmount();
      queued.forEach((callback) => callback());

      expect(isPushPermissionGranted).not.toHaveBeenCalled();
      queueMicrotaskSpy.mockRestore();
    });

    it('prompts again after push is turned off and back on', async () => {
      mockIsMasterEnabled = true;
      jest.mocked(isPushPermissionGranted).mockResolvedValue(false);
      jest.mocked(isPushPermissionPromptable).mockResolvedValue(true);
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });
      const { rerender } = renderGate();
      await waitFor(() => {
        expect(requestPushPermissions).toHaveBeenCalledTimes(1);
      });

      arrangePreferences({ isPushEnabled: false, isInAppEnabled: true });
      rerender(<FeatureNotificationsGate feature="priceAlerts" />);
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });
      rerender(<FeatureNotificationsGate feature="priceAlerts" />);

      await waitFor(() => {
        expect(requestPushPermissions).toHaveBeenCalledTimes(2);
      });
    });
  });
});

describe('FeatureNotificationsGateSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsMasterEnabled = false;
    mockSheetParams = { feature: 'priceAlerts' };
    arrangePreferences();
    resetFeatureNotificationsGateSheetSignal();
    mockEnableNotifications.mockResolvedValue(undefined);
    jest
      .spyOn(OsPushPermission, 'promptOsPushPermissionIfNeeded')
      .mockResolvedValue(true);
    mockTogglePushNotification.mockResolvedValue(true);
    jest
      .spyOn(NotificationActions, 'enableNotifications')
      .mockImplementation(mockEnableNotifications);
    jest
      .spyOn(
        NotificationStorageKeys,
        'updateNotificationSubscriptionExpiration',
      )
      .mockResolvedValue(undefined);
    jest
      .mocked(UsePushNotifications.usePushNotificationsToggle)
      .mockReturnValue({
        data: false,
        loading: false,
        togglePushNotification: mockTogglePushNotification,
      });
    jest.mocked(useAnalytics).mockReturnValue(createMockUseAnalyticsHook());
  });

  describe('open completion', () => {
    it('emits the open signal from the finished open callback', () => {
      const opened = jest.fn();
      const openGeneration = beginFeatureNotificationsGateSheetOpen();
      const unsubscribe = subscribeFeatureNotificationsGateSheetOpened(opened);
      renderSheet();

      expect(opened).not.toHaveBeenCalled();
      act(() => {
        finishBottomSheetOpen(true);
      });
      expect(opened).toHaveBeenCalledTimes(1);

      act(() => {
        mockBottomSheetHandlers.onClose?.(false);
      });
      act(() => {
        notifyFeatureNotificationsGateSheetOpened(openGeneration);
      });
      expect(opened).toHaveBeenCalledTimes(1);
      unsubscribe();
    });

    it('does not emit the open signal when a cancelled open arrives before close', () => {
      const opened = jest.fn();
      const openGeneration = beginFeatureNotificationsGateSheetOpen();
      const unsubscribe = subscribeFeatureNotificationsGateSheetOpened(opened);
      renderSheet();

      act(() => {
        finishBottomSheetOpen(false);
        mockBottomSheetHandlers.onClose?.(false);
      });
      act(() => {
        notifyFeatureNotificationsGateSheetOpened(openGeneration);
      });

      expect(opened).not.toHaveBeenCalled();
      unsubscribe();
    });

    it('retires the presentation when navigation removes the sheet', () => {
      const openGeneration = beginFeatureNotificationsGateSheetOpen();
      const { unmount } = renderSheet();

      unmount();
      notifyFeatureNotificationsGateSheetOpened(openGeneration);

      expect(isFeatureNotificationsGateSheetPresented()).toBe(false);
    });

    it('keeps a newer presentation when the previous sheet unmounts', () => {
      beginFeatureNotificationsGateSheetOpen();
      const { unmount } = renderSheet();
      const nextGeneration = beginFeatureNotificationsGateSheetOpen();

      unmount();

      expect(currentFeatureNotificationsGateSheetOpenGeneration()).toBe(
        nextGeneration,
      );
      expect(isFeatureNotificationsGateSheetPresented()).toBe(true);
    });
  });

  describe('contents', () => {
    it('renders a single turn-on CTA instead of preference toggles', () => {
      renderSheet();

      expect(screen.getByTestId(TURN_ON_BUTTON)).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          NotificationSettingsViewSelectorsIDs.PUSH_NOTIFICATIONS_TOGGLE,
        ),
      ).not.toBeOnTheScreen();
    });

    it('renders the copy mapped to the selected feature', () => {
      renderSheet();

      expect(
        screen.getByText(
          strings('notifications.feature_gate.price_alerts.title'),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(
          strings('notifications.feature_gate.price_alerts.description'),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(
          strings('notifications.feature_gate.price_alerts.preview.title'),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(
          strings('notifications.feature_gate.price_alerts.preview.message'),
        ),
      ).toBeOnTheScreen();
    });
  });

  describe('turn on CTA', () => {
    it('enables master notifications and both feature channels', async () => {
      const updatePreferencesSection = jest.fn().mockResolvedValue(undefined);
      arrangePreferences();
      jest.mocked(useNotificationStoragePreferences).mockReturnValue({
        ...jest.mocked(useNotificationStoragePreferences)(),
        updatePreferencesSection,
      });

      renderSheet();
      await act(async () => {
        fireEvent.press(screen.getByTestId(TURN_ON_BUTTON));
      });

      await waitFor(() => {
        expect(mockEnableNotifications).toHaveBeenCalled();
      });
      expect(
        jest.mocked(OsPushPermission.promptOsPushPermissionIfNeeded).mock
          .invocationCallOrder[0],
      ).toBeLessThan(mockEnableNotifications.mock.invocationCallOrder[0]);
      expect(updatePreferencesSection).toHaveBeenCalledWith(
        'priceAlerts',
        expect.any(Function),
      );

      const sectionUpdater = updatePreferencesSection.mock.calls[0][1] as (
        section: Record<string, boolean>,
      ) => Record<string, boolean>;
      expect(
        sectionUpdater({
          pushNotificationsEnabled: false,
          inAppNotificationsEnabled: false,
        }),
      ).toEqual({
        pushNotificationsEnabled: true,
        inAppNotificationsEnabled: true,
      });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it.each(['priceAlerts', 'socialAI'] as const)(
      'enables in-app notifications when OS push permission is denied for %s',
      async (feature) => {
        const updatePreferencesSection = jest.fn().mockResolvedValue(undefined);
        jest
          .spyOn(OsPushPermission, 'promptOsPushPermissionIfNeeded')
          .mockResolvedValue(false);
        arrangePreferences();
        jest.mocked(useNotificationStoragePreferences).mockReturnValue({
          ...jest.mocked(useNotificationStoragePreferences)(),
          updatePreferencesSection,
        });

        renderSheet({ feature });
        await act(async () => {
          fireEvent.press(screen.getByTestId(TURN_ON_BUTTON));
        });

        const sectionUpdater = updatePreferencesSection.mock.calls[0][1] as (
          section: Record<string, boolean>,
        ) => Record<string, boolean>;
        expect(
          sectionUpdater({
            pushNotificationsEnabled: true,
            inAppNotificationsEnabled: false,
          }),
        ).toEqual({
          pushNotificationsEnabled: false,
          inAppNotificationsEnabled: true,
        });
        expect(mockGoBack).toHaveBeenCalledTimes(1);
      },
    );

    it.each(['priceAlerts', 'socialAI'] as const)(
      'keeps push on when it was already enabled and OS push permission is denied for %s',
      async (feature) => {
        const updatePreferencesSection = jest.fn().mockResolvedValue(undefined);
        jest
          .spyOn(OsPushPermission, 'promptOsPushPermissionIfNeeded')
          .mockResolvedValue(false);
        arrangePreferences({ isPushEnabled: true, isInAppEnabled: false });
        jest.mocked(useNotificationStoragePreferences).mockReturnValue({
          ...jest.mocked(useNotificationStoragePreferences)(),
          updatePreferencesSection,
        });

        renderSheet({ feature });
        await act(async () => {
          fireEvent.press(screen.getByTestId(TURN_ON_BUTTON));
        });

        const sectionUpdater = updatePreferencesSection.mock.calls[0][1] as (
          section: Record<string, boolean>,
        ) => Record<string, boolean>;
        expect(
          sectionUpdater({
            pushNotificationsEnabled: true,
            inAppNotificationsEnabled: false,
          }),
        ).toEqual({
          pushNotificationsEnabled: true,
          inAppNotificationsEnabled: true,
        });
        expect(mockGoBack).toHaveBeenCalledTimes(1);
      },
    );

    it('turns push off when first-time setup seeds it on and OS push permission is denied', async () => {
      const updatePreferencesSection = jest.fn().mockResolvedValue(undefined);
      jest
        .spyOn(OsPushPermission, 'promptOsPushPermissionIfNeeded')
        .mockResolvedValue(false);
      const seededPreferences = arrangePreferences({
        isPushEnabled: true,
        isInAppEnabled: true,
      });
      arrangePreferences({ hasPreferences: false });
      mockRefetch.mockResolvedValue({ data: seededPreferences });
      jest.mocked(useNotificationStoragePreferences).mockReturnValue({
        ...jest.mocked(useNotificationStoragePreferences)(),
        updatePreferencesSection,
      });

      renderSheet({ feature: 'socialAI' });
      await act(async () => {
        fireEvent.press(screen.getByTestId(TURN_ON_BUTTON));
      });

      expect(mockEnableNotifications).toHaveBeenCalled();
      const sectionUpdater = updatePreferencesSection.mock.calls[0][1] as (
        section: Record<string, boolean>,
      ) => Record<string, boolean>;
      expect(
        sectionUpdater({
          pushNotificationsEnabled: true,
          inAppNotificationsEnabled: true,
        }),
      ).toEqual({
        pushNotificationsEnabled: false,
        inAppNotificationsEnabled: true,
      });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('refreshes preferences after creating the preferences row', async () => {
      const seededPreferences = arrangePreferences({
        isPushEnabled: true,
        isInAppEnabled: true,
      });
      arrangePreferences({ hasPreferences: false });
      mockRefetch.mockResolvedValue({ data: seededPreferences });

      renderSheet({ feature: 'socialAI' });

      await act(async () => {
        fireEvent.press(screen.getByTestId(TURN_ON_BUTTON));
      });

      expect(mockEnableNotifications).toHaveBeenCalled();
      expect(mockRefetch).toHaveBeenCalled();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('skips enabling master when it is already on', async () => {
      mockIsMasterEnabled = true;
      const updatePreferencesSection = jest.fn().mockResolvedValue(undefined);
      arrangePreferences();
      jest.mocked(useNotificationStoragePreferences).mockReturnValue({
        ...jest.mocked(useNotificationStoragePreferences)(),
        updatePreferencesSection,
      });

      renderSheet();
      await act(async () => {
        fireEvent.press(screen.getByTestId(TURN_ON_BUTTON));
      });

      await waitFor(() => {
        expect(updatePreferencesSection).toHaveBeenCalled();
      });
      expect(mockEnableNotifications).not.toHaveBeenCalled();
    });

    it('shows an error toast when preferences remain unavailable', async () => {
      arrangePreferences({ hasPreferences: false });
      mockRefetch.mockResolvedValue({ data: undefined });

      renderSheet();

      await act(async () => {
        fireEvent.press(screen.getByTestId(TURN_ON_BUTTON));
      });

      expect(designSystemToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: strings('notifications.feature_gate.error'),
        }),
      );
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('shows an error toast when enabling notifications fails', async () => {
      mockEnableNotifications.mockRejectedValueOnce(
        new Error('Unable to enable notifications'),
      );

      renderSheet();

      await act(async () => {
        fireEvent.press(screen.getByTestId(TURN_ON_BUTTON));
      });

      expect(designSystemToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: strings('notifications.feature_gate.error'),
        }),
      );
      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('auto-close', () => {
    it('closes when the gate becomes satisfied', () => {
      const { rerender } = renderSheet();

      mockIsMasterEnabled = true;
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });
      rerender(<FeatureNotificationsGateSheet />);

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('closes when master is on and at least one channel is on', () => {
      arrangePreferences({ isPushEnabled: true });
      const { rerender } = renderSheet();

      mockIsMasterEnabled = true;
      arrangePreferences({ isPushEnabled: true });
      rerender(<FeatureNotificationsGateSheet />);

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('stays open when autoDismiss is false and the gate is satisfied', () => {
      const { rerender } = renderSheet({ autoDismiss: false });

      mockIsMasterEnabled = true;
      arrangePreferences({ isPushEnabled: true, isInAppEnabled: true });
      rerender(<FeatureNotificationsGateSheet />);

      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('close button', () => {
    it('closes the sheet when the header close button is pressed', () => {
      renderSheet();

      fireEvent.press(
        screen.getByTestId(
          NotificationSettingsViewSelectorsIDs.FEATURE_GATE_CLOSE_BUTTON,
        ),
      );

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });
});
