import '../../../../../tests/component-view/mocks';
import React from 'react';
import { Alert, Platform, Switch, Text } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import {
  useNavigation,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';

import {
  getRouteProbeTestId,
  renderComponentViewScreen,
  renderScreenWithRoutes,
} from '../../../../../tests/component-view/render';
import {
  describeForPlatforms,
  itForPlatforms,
} from '../../../../../tests/component-view/platform';
import { buildNotificationsState } from '../../../../../tests/component-view/presets/notifications';
import { AuthorizationStatus } from '@notifee/react-native';
import type { NotificationPreferences } from '@metamask/authenticated-user-storage';
import { createDeferredPromise } from '@metamask/utils';
import {
  mockAppResume,
  mockOpenSystemSettings,
  setPushPermissionStatus,
} from '../../../../../tests/component-view/helpers/notificationSettings';
import { getSwitchValue } from '../../../../../tests/component-view/helpers/switch';
import NotificationsSettings from './';
import { FeatureNotificationsGate } from './FeatureNotificationsGate';
import { FeatureNotificationsGateSheet } from './FeatureNotificationsGateSheet';
import { NotificationSettingsViewSelectorsIDs } from './NotificationSettingsView.testIds';
import Engine from '../../../../core/Engine';
import Routes from '../../../../constants/navigation/Routes';
import { updateBgState } from '../../../../core/redux/slices/engine';
import { strings } from '../../../../../locales/i18n';
import NotificationSettingsSection from './NotificationSettingsSection';
import { createNotificationsSettingsDeeplinkIntent } from '../../../../core/DeeplinkManager/handlers/intent/handleNotificationsSettingsUrl';
import NotificationService from '../../../../util/notifications/services/NotificationService';
import { CliLoginPushNudgeListener } from '../../../UI/CliLoginPushNudge';
import { emitCliLoginPushNudge } from '../../../../core/AgenticCli/cliLoginPushNudgeSignal';
import PerpsNotificationBottomSheet from '../../../UI/Perps/components/PerpsNotificationBottomSheet';

const MOCK_NOTIFICATION_PREFERENCES = {
  walletActivity: {
    inAppNotificationsEnabled: true,
    pushNotificationsEnabled: true,
    accounts: [],
  },
  perps: {
    inAppNotificationsEnabled: true,
    pushNotificationsEnabled: true,
  },
  agenticCli: {
    inAppNotificationsEnabled: true,
    pushNotificationsEnabled: true,
  },
  socialAI: {
    inAppNotificationsEnabled: true,
    pushNotificationsEnabled: true,
    txAmountLimit: 100,
    mutedTraderProfileIds: [],
  },
  marketing: {
    inAppNotificationsEnabled: false,
    pushNotificationsEnabled: false,
  },
  priceAlerts: {
    inAppNotificationsEnabled: true,
    pushNotificationsEnabled: true,
  },
};

/**
 * Component-view coverage for notification settings toggles and section visibility.
 *
 * AUS-backed notification preferences are provided through Engine, matching
 * the component-view boundary for data-service calls.
 */

const GET_NOTIFICATION_PREFERENCES_ACTION =
  'AuthenticatedUserStorageService:getNotificationPreferences';
const PUT_NOTIFICATION_PREFERENCES_ACTION =
  'AuthenticatedUserStorageService:putNotificationPreferences';

const SECTION_TITLES = {
  walletActivity: 'Wallet activity',
  perps: 'Trading activity',
  agenticCli: 'Agent wallet',
  socialAI: 'Trading signals',
  marketing: 'Updates and rewards',
  priceAlerts: 'Price alerts',
};

const hasFetchedNotificationPreferences = () =>
  (Engine.controllerMessenger.call as jest.Mock).mock.calls.some(
    ([action]) => action === GET_NOTIFICATION_PREFERENCES_ACTION,
  );

function renderSettings(
  stateOverrides?: Parameters<typeof buildNotificationsState>[0],
  rootStateOverrides?: Partial<ReturnType<typeof buildNotificationsState>>,
) {
  return renderComponentViewScreen(
    NotificationsSettings as unknown as React.ComponentType,
    { name: 'NotificationsSettings' },
    {
      state: {
        ...buildNotificationsState(stateOverrides),
        ...rootStateOverrides,
      },
    },
    {},
  );
}

const isSwitchOn = (switchNode: {
  props: { on?: boolean; value?: boolean };
}): boolean => getSwitchValue(switchNode);

function renderSettingsWithSectionRoute(
  stateOverrides?: Parameters<typeof buildNotificationsState>[0],
  initialParams?: Record<string, unknown>,
) {
  return renderScreenWithRoutes(
    NotificationsSettings as unknown as React.ComponentType,
    { name: 'NotificationsSettings' },
    [{ name: Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION }],
    { state: buildNotificationsState(stateOverrides) },
    initialParams,
  );
}

describeForPlatforms('Notifications settings (toggles + visibility)', () => {
  let savedPreferences: NotificationPreferences;
  const savePreferences = jest.fn<Promise<void>, []>();

  beforeEach(() => {
    savedPreferences = MOCK_NOTIFICATION_PREFERENCES;
    savePreferences.mockReset().mockResolvedValue(undefined);
    setPushPermissionStatus(AuthorizationStatus.AUTHORIZED);

    const controllerMessengerCall = Engine.controllerMessenger.call.bind(
      Engine.controllerMessenger,
    ) as (action: string, ...args: unknown[]) => unknown;

    const mockControllerMessengerCall = ((
      action: string,
      ...args: unknown[]
    ) => {
      if (action === GET_NOTIFICATION_PREFERENCES_ACTION) {
        return Promise.resolve(savedPreferences);
      }
      if (action === PUT_NOTIFICATION_PREFERENCES_ACTION) {
        return savePreferences();
      }

      return controllerMessengerCall(action, ...args);
    }) as unknown as typeof Engine.controllerMessenger.call;

    jest
      .spyOn(Engine.controllerMessenger, 'call')
      .mockClear()
      .mockImplementation(mockControllerMessengerCall);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(['perps', 'agenticCli'] as const)(
    'enables only the requested %s channels when the user declines device Settings',
    async (feature) => {
      const off = {
        pushNotificationsEnabled: false,
        inAppNotificationsEnabled: false,
      };
      savedPreferences = {
        ...MOCK_NOTIFICATION_PREFERENCES,
        perps: {
          ...off,
          watchlistMarkets: { hyperliquid: { mainnet: ['ETH'], testnet: [] } },
        },
        agenticCli: off,
      };
      setPushPermissionStatus(AuthorizationStatus.DENIED);
      const settings = jest
        .spyOn(NotificationService, 'requestPushNotificationsPermission')
        .mockResolvedValue(false);
      const PerpsSheet = () => (
        <PerpsNotificationBottomSheet isVisible onClose={jest.fn()} />
      );
      const { getByText } = renderComponentViewScreen(
        feature === 'perps' ? PerpsSheet : CliLoginPushNudgeListener,
        { name: 'FeatureNotificationNudge' },
        {
          state: {
            ...buildNotificationsState(),
            onboarding: { pushNotificationOsPromptRequested: true },
          },
        },
      );
      if (feature === 'agenticCli') {
        act(() => emitCliLoginPushNudge());
      }
      expect(hasFetchedNotificationPreferences()).toBe(false);

      fireEvent.press(
        getByText(
          strings(
            feature === 'perps'
              ? 'perps.tooltips.notifications.turn_on_button'
              : 'sdk_connect_v2.push_nudge.turn_on_button',
          ),
        ),
      );

      await waitFor(() => {
        expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
          PUT_NOTIFICATION_PREFERENCES_ACTION,
          {
            ...savedPreferences,
            [feature]: {
              ...savedPreferences[feature],
              inAppNotificationsEnabled: true,
              pushNotificationsEnabled: true,
            },
          },
          'mobile',
        );
      });
      expect(settings).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps the gate open while saving, then lets the user retry a failed write', async () => {
    savedPreferences = {
      ...MOCK_NOTIFICATION_PREFERENCES,
      priceAlerts: {
        pushNotificationsEnabled: false,
        inAppNotificationsEnabled: false,
      },
    };
    const pendingSave = createDeferredPromise<void>();
    savePreferences.mockReturnValueOnce(pendingSave.promise);
    const GateHost = () => {
      const navigation = useNavigation<NavigationProp<ParamListBase>>();
      return (
        <Text
          testID="open-price-alerts-gate"
          onPress={() =>
            navigation.navigate(Routes.SHEET.FEATURE_NOTIFICATIONS_GATE, {
              feature: 'priceAlerts',
            })
          }
        >
          Open Price Alerts setup
        </Text>
      );
    };
    const { getByTestId, queryByTestId } = renderScreenWithRoutes(
      GateHost,
      { name: Routes.CREATE_PRICE_ALERT },
      [
        {
          name: Routes.SHEET.FEATURE_NOTIFICATIONS_GATE,
          Component: FeatureNotificationsGateSheet,
        },
      ],
      { state: buildNotificationsState() },
    );
    fireEvent.press(getByTestId('open-price-alerts-gate'));
    const turnOnButton =
      NotificationSettingsViewSelectorsIDs.FEATURE_GATE_TURN_ON_BUTTON;

    await act(async () => {
      fireEvent.press(getByTestId(turnOnButton));
    });

    expect(savePreferences).toHaveBeenCalledTimes(1);
    expect(getByTestId(turnOnButton)).toBeOnTheScreen();

    await act(async () =>
      pendingSave.reject(new Error('Could not save preferences')),
    );
    await waitFor(() => expect(getByTestId(turnOnButton)).toBeEnabled());

    fireEvent.press(getByTestId(turnOnButton));

    await waitFor(() =>
      expect(queryByTestId(turnOnButton)).not.toBeOnTheScreen(),
    );
    expect(getByTestId('open-price-alerts-gate')).toBeOnTheScreen();
    expect(savePreferences).toHaveBeenCalledTimes(2);
  });

  describe.each([true, false])(
    'price alert permissions with master enabled: %s',
    (notificationsEnabled) => {
      const modalId = getRouteProbeTestId(Routes.MODAL.ROOT_MODAL_FLOW);
      const PriceAlertGate = () => (
        <FeatureNotificationsGate feature="priceAlerts" />
      );
      const renderGate = () =>
        renderScreenWithRoutes(
          PriceAlertGate,
          { name: Routes.CREATE_PRICE_ALERT },
          [{ name: Routes.MODAL.ROOT_MODAL_FLOW }],
          { state: buildNotificationsState({ notificationsEnabled }) },
        );

      it('requests permission only when the gate does not need a confirmation sheet', async () => {
        setPushPermissionStatus(
          Platform.OS === 'android'
            ? AuthorizationStatus.DENIED
            : AuthorizationStatus.NOT_DETERMINED,
        );
        if (Platform.OS === 'android') {
          jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
        }
        const request = jest.spyOn(NotificationService, 'getAllPermissions');

        const { queryAllByTestId } = renderGate();

        await waitFor(() => {
          expect(queryAllByTestId(modalId)).toHaveLength(
            notificationsEnabled ? 0 : 1,
          );
          expect(request.mock.calls).toEqual(
            notificationsEnabled ? [[true]] : [],
          );
        });
      });

      it('offers Settings only when the gate does not need a confirmation sheet', async () => {
        setPushPermissionStatus(AuthorizationStatus.DENIED);
        if (Platform.OS === 'android') {
          jest.spyOn(Platform, 'Version', 'get').mockReturnValue(32);
        }
        const settingsAlert = jest
          .spyOn(Alert, 'alert')
          .mockImplementation(jest.fn());

        const { queryAllByTestId } = renderGate();

        await waitFor(() => {
          expect(queryAllByTestId(modalId)).toHaveLength(
            notificationsEnabled ? 0 : 1,
          );
          expect(settingsAlert.mock.calls).toEqual(
            notificationsEnabled
              ? [
                  [
                    strings('notifications.prompt_title'),
                    strings('notifications.prompt_desc'),
                    expect.any(Array),
                    expect.any(Object),
                  ],
                ]
              : [],
          );
        });
      });
    },
  );

  it('renders notification sections when notifications are enabled', async () => {
    const { getByTestId, getByText, findAllByText, findByText } =
      renderSettings({
        socialLeaderboardEnabled: true,
      });

    expect(
      getByTestId(NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE),
    ).toBeOnTheScreen();

    expect(await findByText(SECTION_TITLES.walletActivity)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.perps)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.agenticCli)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.socialAI)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.marketing)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.priceAlerts)).toBeOnTheScreen();
    // Wallet activity shows no channel summary; its settings are per-account.
    expect(await findAllByText('Push, In app')).toHaveLength(4);
    expect(getByText('Off')).toBeOnTheScreen();
  });

  it('hides social AI section when social leaderboard feature flag is disabled', async () => {
    const { getByText, queryByText, findAllByText, findByText } =
      renderSettings({ socialLeaderboardEnabled: false });

    expect(await findByText(SECTION_TITLES.walletActivity)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.perps)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.agenticCli)).toBeOnTheScreen();
    expect(queryByText(SECTION_TITLES.socialAI)).toBeNull();
    expect(getByText(SECTION_TITLES.marketing)).toBeOnTheScreen();
    // Wallet activity shows no channel summary; its settings are per-account.
    expect(await findAllByText('Push, In app')).toHaveLength(3);
  });

  it('renders price alerts section when notifications are enabled', async () => {
    const { getByText, findByText } = renderSettings();

    expect(await findByText(SECTION_TITLES.walletActivity)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.perps)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.agenticCli)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.marketing)).toBeOnTheScreen();
    expect(getByText(SECTION_TITLES.priceAlerts)).toBeOnTheScreen();
  });

  it('hides notification sections when main toggle is off', async () => {
    const { getByTestId, queryByText } = renderSettings({
      notificationsEnabled: false,
    });

    expect(
      getByTestId(NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE),
    ).toBeOnTheScreen();

    await waitFor(() => {
      expect(hasFetchedNotificationPreferences()).toBe(true);
      expect(queryByText(SECTION_TITLES.walletActivity)).toBeNull();
    });
    expect(queryByText(SECTION_TITLES.perps)).toBeNull();
    expect(queryByText(SECTION_TITLES.agenticCli)).toBeNull();
    expect(queryByText(SECTION_TITLES.socialAI)).toBeNull();
    expect(queryByText(SECTION_TITLES.marketing)).toBeNull();
    expect(queryByText(SECTION_TITLES.priceAlerts)).toBeNull();
  });

  it('shows the Settings warning when push permission is denied and the master toggle is on', async () => {
    setPushPermissionStatus(AuthorizationStatus.DENIED);
    const expectSystemSettingsOpened = mockOpenSystemSettings();

    const { findByTestId, getByTestId } = renderSettings(undefined, {
      onboarding: { pushNotificationOsPromptRequested: true },
    });

    expect(
      await findByTestId(
        NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING,
      ),
    ).toBeOnTheScreen();
    expect(
      isSwitchOn(
        getByTestId(NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE),
      ),
    ).toBe(true);

    fireEvent.press(
      getByTestId(
        NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_SETTINGS_BUTTON,
      ),
    );

    await waitFor(() => {
      expectSystemSettingsOpened();
    });
  });

  it('shows the Settings warning while push permission is promptable', async () => {
    setPushPermissionStatus(AuthorizationStatus.NOT_DETERMINED);

    const { findByTestId } = renderSettings();

    expect(
      await findByTestId(
        NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING,
      ),
    ).toBeOnTheScreen();
  });

  itForPlatforms(
    'shows the Settings warning before the OS prompt has been requested',
    async ({ os }) => {
      setPushPermissionStatus(AuthorizationStatus.DENIED);
      if (os === 'android') {
        jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
      }
      const getAllPermissions = jest.spyOn(
        NotificationService,
        'getAllPermissions',
      );

      const { findByTestId, getByTestId } = renderSettings(undefined, {
        onboarding: { pushNotificationOsPromptRequested: false },
      });

      expect(
        await findByTestId(
          NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING,
        ),
      ).toBeOnTheScreen();

      if (os === 'android') {
        getAllPermissions.mockClear();
        fireEvent.press(
          getByTestId(
            NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_SETTINGS_BUTTON,
          ),
        );

        await waitFor(() => {
          expect(getAllPermissions).toHaveBeenCalledTimes(1);
          expect(getAllPermissions).toHaveBeenCalledWith(true);
        });
      }
    },
  );

  it('hides the Settings warning when the master toggle is off', async () => {
    setPushPermissionStatus(AuthorizationStatus.DENIED);

    const { getByTestId, queryByText, queryByTestId } = renderSettings({
      notificationsEnabled: false,
    });

    await waitFor(() => {
      expect(queryByText(SECTION_TITLES.walletActivity)).toBeNull();
    });
    expect(
      isSwitchOn(
        getByTestId(NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE),
      ),
    ).toBe(false);
    expect(
      queryByTestId(
        NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING,
      ),
    ).not.toBeOnTheScreen();
  });

  it('hides the Settings warning after push permission is granted and the app resumes', async () => {
    const resumeApp = mockAppResume();
    setPushPermissionStatus(AuthorizationStatus.DENIED);

    const { findByTestId, getByTestId, queryByTestId } = renderSettings(
      undefined,
      {
        onboarding: { pushNotificationOsPromptRequested: true },
      },
    );

    expect(
      await findByTestId(
        NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING,
      ),
    ).toBeOnTheScreen();

    setPushPermissionStatus(AuthorizationStatus.AUTHORIZED);
    await resumeApp();

    await waitFor(() => {
      expect(
        queryByTestId(
          NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING,
        ),
      ).not.toBeOnTheScreen();
    });
    expect(
      isSwitchOn(
        getByTestId(NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE),
      ),
    ).toBe(true);
  });

  it('invokes the disable controller path when the main toggle is pressed (on -> off)', async () => {
    const disableSpy = jest
      .spyOn(
        Engine.context.NotificationServicesController as unknown as {
          disableNotificationServices: () => Promise<void>;
        },
        'disableNotificationServices',
      )
      .mockResolvedValue(undefined);

    try {
      const { getByTestId } = renderSettings();

      fireEvent(
        getByTestId(NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE),
        'onChange',
        { nativeEvent: { value: false } },
      );

      await waitFor(() => {
        expect(disableSpy).toHaveBeenCalled();
      });
    } finally {
      disableSpy.mockRestore();
    }
  });

  it('turns the master toggle on and enables notification services', async () => {
    const enableSpy = jest
      .spyOn(
        Engine.context.NotificationServicesController,
        'enableMetamaskNotifications',
      )
      .mockResolvedValue(undefined);
    const engineWithState = Engine as unknown as {
      state: Record<string, unknown>;
    };
    const originalEngineState = engineWithState.state;

    try {
      const { getByTestId, findByText, getByText, UNSAFE_getByType, store } =
        renderSettings({
          notificationsEnabled: false,
        });

      const toggle = getByTestId(
        NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE,
      );
      expect(toggle).toBeOnTheScreen();
      expect(UNSAFE_getByType(Switch).props.value).toBe(false);

      fireEvent(toggle, 'onValueChange', true);
      await waitFor(() => {
        expect(enableSpy).toHaveBeenCalled();
      });

      // Mirror the controller update reaching Redux after enabling succeeds.
      act(() => {
        engineWithState.state = {
          ...originalEngineState,
          NotificationServicesController: {
            ...store.getState().engine.backgroundState
              .NotificationServicesController,
            isNotificationServicesEnabled: true,
          },
        };
        store.dispatch(
          updateBgState({ key: 'NotificationServicesController' }),
        );
      });

      expect(await findByText(SECTION_TITLES.walletActivity)).toBeOnTheScreen();
      expect(getByText(SECTION_TITLES.priceAlerts)).toBeOnTheScreen();
      await waitFor(() => {
        expect(UNSAFE_getByType(Switch).props.value).toBe(true);
      });
    } finally {
      enableSpy.mockRestore();
      engineWithState.state = originalEngineState;
    }
  });

  itForPlatforms(
    'prompts for OS permission when turning the master toggle on while OS permission is promptable',
    async ({ os }) => {
      if (os === 'android') {
        jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
      }
      setPushPermissionStatus(AuthorizationStatus.NOT_DETERMINED);
      const enableSpy = jest
        .spyOn(
          Engine.context.NotificationServicesController,
          'enableMetamaskNotifications',
        )
        .mockResolvedValue(undefined);
      const requestAllPermissionsSpy = jest
        .spyOn(NotificationService, 'getAllPermissions')
        .mockResolvedValue({ permission: 'authorized' });

      try {
        const { getByTestId } = renderSettings({ notificationsEnabled: false });

        fireEvent(
          getByTestId(
            NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE,
          ),
          'onValueChange',
          true,
        );

        await waitFor(() => {
          expect(enableSpy).toHaveBeenCalledTimes(1);
          expect(requestAllPermissionsSpy).toHaveBeenCalledWith(true);
        });
      } finally {
        enableSpy.mockRestore();
        requestAllPermissionsSpy.mockRestore();
      }
    },
  );

  it('enables notifications and prompts for system settings when turning the master toggle on while OS permission is denied', async () => {
    setPushPermissionStatus(AuthorizationStatus.DENIED);
    const enableSpy = jest
      .spyOn(
        Engine.context.NotificationServicesController,
        'enableMetamaskNotifications',
      )
      .mockResolvedValue(undefined);
    const settingsAlertSpy = jest
      .spyOn(NotificationService, 'requestPushNotificationsPermission')
      .mockResolvedValue(false);

    try {
      const { getByTestId } = renderSettings(
        { notificationsEnabled: false },
        { onboarding: { pushNotificationOsPromptRequested: true } },
      );

      fireEvent(
        getByTestId(NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE),
        'onValueChange',
        true,
      );

      await waitFor(() => {
        expect(enableSpy).toHaveBeenCalledTimes(1);
        expect(settingsAlertSpy).toHaveBeenCalledTimes(1);
      });
    } finally {
      enableSpy.mockRestore();
      settingsAlertSpy.mockRestore();
    }
  });

  it('rolls back the master toggle and keeps sections hidden when enabling fails', async () => {
    const enableSpy = jest
      .spyOn(
        Engine.context.NotificationServicesController,
        'enableMetamaskNotifications',
      )
      .mockRejectedValue(new Error('Enable notifications failed'));

    try {
      const { getByTestId, queryByText, UNSAFE_getByType } = renderSettings({
        notificationsEnabled: false,
      });

      fireEvent(
        getByTestId(NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE),
        'onValueChange',
        true,
      );
      await waitFor(() => {
        expect(enableSpy).toHaveBeenCalled();
      });

      await waitFor(() => {
        expect(UNSAFE_getByType(Switch).props.disabled).toBe(false);
        expect(UNSAFE_getByType(Switch).props.value).toBe(false);
      });
      await waitFor(() => {
        expect(queryByText(SECTION_TITLES.walletActivity)).toBeNull();
      });
      expect(queryByText(SECTION_TITLES.priceAlerts)).toBeNull();
    } finally {
      enableSpy.mockRestore();
    }
  });

  it('carries the stored marketing consent into the notifications enable flow', async () => {
    const enableSpy = jest
      .spyOn(
        Engine.context.NotificationServicesController,
        'enableMetamaskNotifications',
      )
      .mockResolvedValue(undefined);

    try {
      const { getByTestId } = renderComponentViewScreen(
        NotificationsSettings as unknown as React.ComponentType,
        { name: 'NotificationsSettings' },
        {
          state: {
            ...buildNotificationsState({ notificationsEnabled: false }),
            security: { dataCollectionForMarketing: true },
          },
        },
      );

      fireEvent(
        getByTestId(NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE),
        'onValueChange',
        true,
      );

      await waitFor(() => {
        expect(enableSpy).toHaveBeenCalledWith(
          expect.objectContaining({ hasMarketingConsent: true }),
        );
      });
    } finally {
      enableSpy.mockRestore();
    }
  });

  it('navigates to the wallet activity notification section when its row is pressed', async () => {
    const { getByText, findByTestId } = renderSettingsWithSectionRoute();

    fireEvent.press(getByText(SECTION_TITLES.walletActivity));

    expect(
      await findByTestId(
        `route-${Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION}`,
      ),
    ).toBeOnTheScreen();
  });

  it('navigates to the agentic CLI notification section when its row is pressed', async () => {
    const { getByText, findByTestId } = renderSettingsWithSectionRoute();

    fireEvent.press(getByText(SECTION_TITLES.agenticCli));

    expect(
      await findByTestId(
        `route-${Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION}`,
      ),
    ).toBeOnTheScreen();
  });

  it('opens the wallet activity section when rendered with a wallet-activity deeplink section', async () => {
    const { findByTestId } = renderSettingsWithSectionRoute(undefined, {
      section: 'wallet-activity',
    });

    expect(
      await findByTestId(
        `route-${Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION}`,
      ),
    ).toBeOnTheScreen();
  });

  it('opens the price alerts section when rendered with a price-alerts deeplink section', async () => {
    const { findByTestId } = renderSettingsWithSectionRoute(undefined, {
      section: 'price-alerts',
    });

    expect(
      await findByTestId(
        `route-${Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION}`,
      ),
    ).toBeOnTheScreen();
  });

  it('stays on notification settings when the section deeplink value is unknown', async () => {
    const { findByText, queryByTestId } = renderSettingsWithSectionRoute(
      undefined,
      { section: 'not-a-section' },
    );

    expect(await findByText(SECTION_TITLES.walletActivity)).toBeOnTheScreen();
    expect(
      queryByTestId(`route-${Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION}`),
    ).toBeNull();
  });

  it('stays on notification settings when a section deeplink is opened while notifications are off', async () => {
    const { getByTestId, queryByTestId } = renderSettingsWithSectionRoute(
      { notificationsEnabled: false },
      { section: 'wallet-activity' },
    );

    expect(
      getByTestId(NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE),
    ).toBeOnTheScreen();

    await waitFor(() => {
      expect(
        queryByTestId(`route-${Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION}`),
      ).toBeNull();
    });
  });

  it.each([
    ['wallet-activity', 'wallet_activity_desc'],
    ['price-alerts', 'price_alerts_desc'],
  ])(
    'opens the pending %s deeplink section after enabling notifications',
    async (section, descriptionKey) => {
      const intent = createNotificationsSettingsDeeplinkIntent({
        notificationsSettingsPath: `?section=${section}`,
      });
      const targetParams = intent.target.params as {
        screen: string;
        params: Record<string, unknown>;
      };
      const enableSpy = jest
        .spyOn(
          Engine.context.NotificationServicesController,
          'enableMetamaskNotifications',
        )
        .mockResolvedValue(undefined);
      enableSpy.mockClear();
      const engineWithState = Engine as unknown as {
        state: Record<string, unknown>;
      };
      const originalEngineState = engineWithState.state;
      const { findByTestId, findByText, store } = renderScreenWithRoutes(
        NotificationSettingsSection as unknown as React.ComponentType,
        { name: targetParams.screen },
        [
          {
            name: Routes.SETTINGS.NOTIFICATIONS,
            Component: NotificationsSettings as unknown as React.ComponentType,
          },
        ],
        { state: buildNotificationsState({ notificationsEnabled: false }) },
        targetParams.params,
      );

      try {
        const toggle = await findByTestId(
          NotificationSettingsViewSelectorsIDs.NOTIFICATIONS_TOGGLE,
        );
        expect(toggle).toBeOnTheScreen();

        fireEvent(toggle, 'onValueChange', true);
        await waitFor(() => expect(enableSpy).toHaveBeenCalledTimes(1));
        // Mirror the controller update reaching Redux after enabling succeeds.
        act(() => {
          engineWithState.state = {
            ...originalEngineState,
            NotificationServicesController: {
              ...store.getState().engine.backgroundState
                .NotificationServicesController,
              isNotificationServicesEnabled: true,
            },
          };
          store.dispatch(
            updateBgState({ key: 'NotificationServicesController' }),
          );
        });

        expect(
          await findByText(
            strings(`app_settings.notifications_opts.${descriptionKey}`),
          ),
        ).toBeOnTheScreen();
      } finally {
        engineWithState.state = originalEngineState;
      }
    },
  );
});
