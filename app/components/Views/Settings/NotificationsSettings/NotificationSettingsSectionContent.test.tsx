import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import {
  Text,
  TextColor,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import {
  MARKETING_CONSENT_SHEET_TEST_ID,
  NotificationSettingsSectionContent,
} from './NotificationSettingsSectionContent';
import { NotificationSettingsViewSelectorsIDs } from './NotificationSettingsView.testIds';
import { useNotificationStoragePreferences } from './hooks/useNotificationStoragePreferences';
import { useOsPushPermissionMissing } from './hooks/useOsPushPermissionMissing';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { createMockUseAnalyticsHook } from '../../../../util/test/analyticsMock';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { NotificationChannel } from '../../../../core/Analytics/events/channels';
import Logger from '../../../../util/Logger';
import OAuthService from '../../../../core/OAuthService/OAuthService';
import { updateBgState } from '../../../../core/redux/slices/engine';
import type {
  NotificationPreferences,
  PriceAlertPreference,
  WalletActivityPreference,
} from '@metamask/authenticated-user-storage';
import {
  analyticsControllerWithMarketingConsent,
  engineWithMarketingConsent,
} from '../../../../util/test/marketingConsentState';

const mockMessengerCall = jest.fn();
const mockEngineState: {
  AnalyticsController?: ReturnType<
    typeof analyticsControllerWithMarketingConsent
  >;
  SeedlessOnboardingController?: {
    vault?: string;
  };
} = {};
jest.mock('../../../../core/Engine', () => ({
  controllerMessenger: {
    call: (...args: unknown[]) => mockMessengerCall(...args),
  },
  get state() {
    return mockEngineState;
  },
}));

jest.mock('../../../../core/OAuthService/OAuthService', () => ({
  __esModule: true,
  default: {
    updateMarketingOptInStatus: jest.fn(),
  },
}));

jest.mock('./hooks/useNotificationStoragePreferences');
jest.mock('./hooks/useOsPushPermissionMissing', () => ({
  useOsPushPermissionMissing: jest.fn(),
}));
jest.mock('../../../hooks/useAnalytics/useAnalytics');
jest.mock('./SocialAINotificationPreferencesContent', () => () => null);
jest.mock('./AccountsList', () => {
  const MockView = jest.requireActual('react-native').View;

  return {
    AccountsList: ({
      ListHeaderComponent,
    }: {
      ListHeaderComponent?: React.ReactElement;
    }) => (
      <>
        {ListHeaderComponent}
        <MockView testID="notification-settings-wallet-activity-list" />
      </>
    ),
  };
});
let mockHasEnabledAccount = true;

jest.mock('./AccountsList.hooks', () => ({
  useWalletActivityAccountSelection: () => ({
    accountProps: {},
    notificationAccountListProps: {},
    hasEnabledAccount: mockHasEnabledAccount,
    hasNotificationAccounts: true,
    isUpdatingAllAccounts: false,
    toggleAllAccounts: jest.fn(),
  }),
}));

const PUSH_TOGGLE =
  NotificationSettingsViewSelectorsIDs.PUSH_NOTIFICATIONS_TOGGLE;
const IN_APP_TOGGLE =
  NotificationSettingsViewSelectorsIDs.FEATURE_ANNOUNCEMENTS_TOGGLE;

const mockUpdateSectionChannel = jest.fn();
const mockTrackEvent = jest.fn();
const mockIdentify = jest.fn();
const mockIsAnalyticsEnabled = jest.fn();
const mockOpenPushPermissionSettings = jest.fn();
let mockIsPushPermissionMissing = false;

const arrangePreferences = ({
  hasPreferences = true,
  walletActivity = {
    pushNotificationsEnabled: true,
    inAppNotificationsEnabled: true,
    accounts: [],
  },
  priceAlerts = {
    pushNotificationsEnabled: true,
    inAppNotificationsEnabled: true,
  },
  overrides = {},
}: {
  hasPreferences?: boolean;
  walletActivity?: WalletActivityPreference;
  priceAlerts?: PriceAlertPreference;
  overrides?: Partial<NotificationPreferences>;
} = {}) => {
  jest.mocked(useNotificationStoragePreferences).mockReturnValue({
    preferences: hasPreferences
      ? {
          walletActivity,
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
          perps: {
            pushNotificationsEnabled: true,
            inAppNotificationsEnabled: true,
          },
          socialAI: {
            pushNotificationsEnabled: true,
            inAppNotificationsEnabled: true,
            txAmountLimit: 500,
            mutedTraderProfileIds: [],
          },
          agenticCli: {
            pushNotificationsEnabled: true,
            inAppNotificationsEnabled: true,
          },
          priceAlerts,
          ...overrides,
        }
      : undefined,
    hasNotificationPreferences: hasPreferences,
    isLoading: false,
    isUpdatingPreferences: false,
    error: null,
    updatePreference: jest.fn(),
    updateSectionChannel: mockUpdateSectionChannel,
    updatePreferencesSection: jest.fn().mockResolvedValue(undefined),
    refetch: jest.fn(),
  });
};

const renderContent = (
  props: Partial<
    React.ComponentProps<typeof NotificationSettingsSectionContent>
  > = {},
  {
    hasMarketingConsent = false,
    isSeedlessOnboardingLoginFlow = false,
  }: {
    hasMarketingConsent?: boolean;
    isSeedlessOnboardingLoginFlow?: boolean;
  } = {},
) => {
  const baseEngine = engineWithMarketingConsent(hasMarketingConsent);
  return renderWithProvider(
    <NotificationSettingsSectionContent type="priceAlerts" {...props} />,
    {
      state: {
        engine: {
          ...baseEngine,
          backgroundState: {
            ...baseEngine.backgroundState,
            SeedlessOnboardingController: {
              vault: isSeedlessOnboardingLoginFlow ? 'vault' : undefined,
            },
          },
        },
      },
    },
  );
};

describe('NotificationSettingsSectionContent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete mockEngineState.AnalyticsController;
    delete mockEngineState.SeedlessOnboardingController;
    mockUpdateSectionChannel.mockResolvedValue(undefined);
    mockMessengerCall.mockResolvedValue(undefined);
    jest
      .mocked(OAuthService.updateMarketingOptInStatus)
      .mockResolvedValue(undefined);
    mockIsAnalyticsEnabled.mockReturnValue(true);
    mockHasEnabledAccount = true;
    mockIsPushPermissionMissing = false;
    jest.mocked(useOsPushPermissionMissing).mockImplementation(() => ({
      isMissing: mockIsPushPermissionMissing,
      openPushPermissionSettings: mockOpenPushPermissionSettings,
    }));
    arrangePreferences();
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        trackEvent: mockTrackEvent,
        identify: mockIdentify,
        isEnabled: mockIsAnalyticsEnabled,
        createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
      }),
    );
  });

  it('renders nothing when the section has no stored preferences', () => {
    arrangePreferences({ hasPreferences: false });

    renderContent();

    expect(screen.queryByTestId(PUSH_TOGGLE)).not.toBeOnTheScreen();
  });

  it('renders the title and description when both are provided', () => {
    renderContent({ title: 'Price alerts', description: 'Token price moves' });

    expect(screen.getByText('Price alerts')).toBeOnTheScreen();
    expect(screen.getByText('Token price moves')).toBeOnTheScreen();
  });

  it('omits the description when only a title is provided', () => {
    renderContent({ title: 'Price alerts' });

    expect(screen.getByText('Price alerts')).toBeOnTheScreen();
    expect(screen.queryByText('Token price moves')).not.toBeOnTheScreen();
  });

  it('renders both channel toggles enabled by default', () => {
    renderContent();

    expect(screen.getByTestId(PUSH_TOGGLE)).toHaveProp('disabled', undefined);
    expect(screen.getByTestId(IN_APP_TOGGLE)).toHaveProp('disabled', undefined);
  });

  it('uses the section ScrollView for static sections', () => {
    renderContent();

    expect(
      screen.getByTestId(
        NotificationSettingsViewSelectorsIDs.SECTION_SCROLL_VIEW,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        NotificationSettingsViewSelectorsIDs.WALLET_ACTIVITY_LIST,
      ),
    ).not.toBeOnTheScreen();
  });

  it('uses the wallet activity list as the only section scroller', () => {
    renderContent({
      type: 'walletActivity',
      title: 'Wallet activity',
      description: 'Buy, sells, transfers, and swaps',
    });

    expect(
      screen.queryByTestId(
        NotificationSettingsViewSelectorsIDs.SECTION_SCROLL_VIEW,
      ),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(
        NotificationSettingsViewSelectorsIDs.WALLET_ACTIVITY_LIST,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Wallet activity')).toBeOnTheScreen();
  });

  it('omits the channel toggles for the wallet activity section', () => {
    renderContent({
      type: 'walletActivity',
      title: 'Wallet activity',
      description: 'Buy, sells, transfers, and swaps',
    });

    expect(screen.queryByTestId(PUSH_TOGGLE)).not.toBeOnTheScreen();
    expect(screen.queryByTestId(IN_APP_TOGGLE)).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(
        NotificationSettingsViewSelectorsIDs.WALLET_ACTIVITY_LIST,
      ),
    ).toBeOnTheScreen();
  });

  it('keeps the wallet activity accounts interactive when both stored channel flags are off', () => {
    arrangePreferences({
      walletActivity: {
        pushNotificationsEnabled: false,
        inAppNotificationsEnabled: false,
        accounts: [],
      },
    });

    renderContent({
      type: 'walletActivity',
      title: 'Wallet activity',
      description: 'Buy, sells, transfers, and swaps',
    });

    expect(
      screen.getByTestId(
        NotificationSettingsViewSelectorsIDs.ACCOUNT_NOTIFICATIONS_SELECT_ALL,
      ),
    ).not.toBeDisabled();
  });

  it('disables both channel toggles when disabled is true', () => {
    renderContent({ disabled: true });

    expect(screen.getByTestId(PUSH_TOGGLE)).toHaveProp('disabled', true);
    expect(screen.getByTestId(IN_APP_TOGGLE)).toHaveProp('disabled', true);
  });

  it('mutes Push and In-app labels when disabled is true', () => {
    renderContent({ disabled: true });

    const labels = screen
      .UNSAFE_getAllByType(Text)
      .filter(
        (node) =>
          node.props.children ===
            strings('app_settings.notifications_opts.push_recommended') ||
          node.props.children ===
            strings('app_settings.notifications_opts.in_app'),
      );

    expect(labels).toHaveLength(2);
    labels.forEach((label) => {
      expect(label.props.color).toBe(TextColor.TextMuted);
    });
  });

  it('keeps Push and In-app labels at default color when not disabled', () => {
    renderContent();

    const labels = screen
      .UNSAFE_getAllByType(Text)
      .filter(
        (node) =>
          node.props.children ===
            strings('app_settings.notifications_opts.push_recommended') ||
          node.props.children ===
            strings('app_settings.notifications_opts.in_app'),
      );

    expect(labels).toHaveLength(2);
    labels.forEach((label) => {
      expect(label.props.color).toBe(TextColor.TextDefault);
    });
  });

  it('persists and tracks the push channel when the push toggle changes', async () => {
    renderContent();

    await act(async () => {
      fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', false);
    });

    expect(mockUpdateSectionChannel).toHaveBeenCalledWith(
      'priceAlerts',
      'pushNotificationsEnabled',
      false,
    );
    expect(mockTrackEvent).toHaveBeenCalledWith(
      AnalyticsEventBuilder.createEventBuilder(
        MetaMetricsEvents.NOTIFICATIONS_SETTINGS_UPDATED,
      )
        .addProperties({
          settings_type: 'price_alerts',
          notification_channel: NotificationChannel.PUSH,
          enabled: false,
        })
        .build(),
    );
  });

  it('persists and tracks the in-app channel when the in-app toggle changes', async () => {
    renderContent();

    await act(async () => {
      fireEvent(screen.getByTestId(IN_APP_TOGGLE), 'onValueChange', false);
    });

    expect(mockUpdateSectionChannel).toHaveBeenCalledWith(
      'priceAlerts',
      'inAppNotificationsEnabled',
      false,
    );
    expect(mockTrackEvent).toHaveBeenCalledWith(
      AnalyticsEventBuilder.createEventBuilder(
        MetaMetricsEvents.NOTIFICATIONS_SETTINGS_UPDATED,
      )
        .addProperties({
          settings_type: 'price_alerts',
          notification_channel: NotificationChannel.IN_APP,
          enabled: false,
        })
        .build(),
    );
  });

  it('logs an error when persisting the push channel fails', async () => {
    const mockLoggerError = jest
      .spyOn(Logger, 'error')
      .mockImplementation(jest.fn());
    mockUpdateSectionChannel.mockRejectedValue(new Error('network down'));
    renderContent();

    await act(async () => {
      fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', false);
    });

    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        channel: 'pushNotificationsEnabled',
        nextValue: false,
        type: 'priceAlerts',
      }),
    );
  });

  it('restores the push toggle value when persisting fails', async () => {
    jest.spyOn(Logger, 'error').mockImplementation(jest.fn());
    mockUpdateSectionChannel.mockRejectedValue(new Error('network down'));
    renderContent();

    await act(async () => {
      fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', false);
    });

    await waitFor(() => {
      expect(screen.getByTestId(PUSH_TOGGLE)).toHaveProp('value', true);
    });
  });

  it('logs an error when persisting the in-app channel fails', async () => {
    const mockLoggerError = jest
      .spyOn(Logger, 'error')
      .mockImplementation(jest.fn());
    mockUpdateSectionChannel.mockRejectedValue(new Error('network down'));
    renderContent();

    await act(async () => {
      fireEvent(screen.getByTestId(IN_APP_TOGGLE), 'onValueChange', false);
    });

    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        channel: 'inAppNotificationsEnabled',
        nextValue: false,
        type: 'priceAlerts',
      }),
    );
  });

  it('renders the marketing disclaimer for the marketing section', () => {
    renderContent({ type: 'marketing' });

    expect(
      screen.getByText(
        'By turning this on, you agree to receive product news and marketing updates from MetaMask.',
      ),
    ).toBeOnTheScreen();
  });

  it('renders no extra section content for a channels-only section', () => {
    renderContent();

    expect(
      screen.queryByText(
        'By turning this on, you agree to receive product news and marketing updates from MetaMask.',
      ),
    ).not.toBeOnTheScreen();
  });

  describe('marketing consent', () => {
    const SET_MARKETING_CONSENT_ACTION =
      'MarketingConsentSyncService:setMarketingConsent';

    const turnMarketingChannelOn = async (
      toggleTestId: string,
      hasMarketingConsent = false,
    ) => {
      renderContent({ type: 'marketing' }, { hasMarketingConsent });

      await act(async () => {
        fireEvent(screen.getByTestId(toggleTestId), 'onValueChange', true);
      });
    };

    it('opens the opt-in sheet without saving when Push is turned on without marketing consent', async () => {
      await turnMarketingChannelOn(PUSH_TOGGLE);

      expect(
        screen.getByTestId(MARKETING_CONSENT_SHEET_TEST_ID),
      ).toBeOnTheScreen();
      expect(screen.getByTestId(PUSH_TOGGLE)).toHaveProp('value', false);
      expect(mockUpdateSectionChannel).not.toHaveBeenCalled();
      expect(mockMessengerCall).not.toHaveBeenCalled();
    });

    it('saves marketing consent and turns on only Push when the opt-in sheet is confirmed', async () => {
      await turnMarketingChannelOn(PUSH_TOGGLE);

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-confirm`),
        );
      });

      await waitFor(() => {
        expect(mockUpdateSectionChannel).toHaveBeenCalledTimes(1);
      });
      expect(mockMessengerCall).toHaveBeenCalledWith(
        SET_MARKETING_CONSENT_ACTION,
        true,
      );
      expect(mockUpdateSectionChannel).toHaveBeenCalledWith(
        'marketing',
        'pushNotificationsEnabled',
        true,
      );
      expect(mockMessengerCall.mock.invocationCallOrder[0]).toBeLessThan(
        mockUpdateSectionChannel.mock.invocationCallOrder[0],
      );
      expect(mockIdentify).toHaveBeenCalledWith({
        has_marketing_consent: true,
      });
      expect(mockTrackEvent).toHaveBeenCalledWith(
        AnalyticsEventBuilder.createEventBuilder(
          MetaMetricsEvents.ANALYTICS_PREFERENCE_SELECTED,
        )
          .addProperties({
            has_marketing_consent: true,
            updated_after_onboarding: true,
            location: 'notification_settings',
          })
          .build(),
      );
    });

    it('turns on only In-app when the opt-in sheet opened from In-app is confirmed', async () => {
      await turnMarketingChannelOn(IN_APP_TOGGLE);

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-confirm`),
        );
      });

      await waitFor(() => {
        expect(mockUpdateSectionChannel).toHaveBeenCalledTimes(1);
      });
      expect(mockUpdateSectionChannel).toHaveBeenCalledWith(
        'marketing',
        'inAppNotificationsEnabled',
        true,
      );
    });

    it('keeps the opt-in sheet open with an error and saves nothing when saving marketing consent fails', async () => {
      mockMessengerCall.mockRejectedValue(new Error('AUS error'));
      await turnMarketingChannelOn(PUSH_TOGGLE);

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-confirm`),
        );
      });

      expect(
        await screen.findByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-error`),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(MARKETING_CONSENT_SHEET_TEST_ID),
      ).toBeOnTheScreen();
      expect(mockUpdateSectionChannel).not.toHaveBeenCalled();
      expect(mockIdentify).not.toHaveBeenCalled();
      expect(mockTrackEvent).not.toHaveBeenCalled();
    });

    it('closes the sheet, shows an error toast, and emits analytics once when consent succeeds but saving the channel fails', async () => {
      jest.spyOn(Logger, 'error').mockImplementation(jest.fn());
      const { store } = renderContent({ type: 'marketing' });
      mockMessengerCall.mockImplementation(async (action: string) => {
        if (action === SET_MARKETING_CONSENT_ACTION) {
          mockEngineState.AnalyticsController =
            analyticsControllerWithMarketingConsent(true);
          store.dispatch(updateBgState({ key: 'AnalyticsController' }));
        }
      });
      mockUpdateSectionChannel.mockRejectedValueOnce(new Error('network down'));

      await act(async () => {
        fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', true);
      });

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-confirm`),
        );
      });

      await waitFor(() => {
        expect(
          screen.queryByTestId(MARKETING_CONSENT_SHEET_TEST_ID),
        ).not.toBeOnTheScreen();
      });
      expect(toast).toHaveBeenCalledWith({
        severity: ToastSeverity.Danger,
        title: strings('notifications.feature_gate.error'),
        showCloseButton: false,
      });
      expect(mockMessengerCall).toHaveBeenCalledTimes(1);
      expect(mockIdentify).toHaveBeenCalledTimes(1);
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);

      await act(async () => {
        fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', true);
      });

      await waitFor(() => {
        expect(mockUpdateSectionChannel).toHaveBeenCalledTimes(2);
      });
      expect(mockMessengerCall).toHaveBeenCalledTimes(1);
      expect(mockIdentify).toHaveBeenCalledTimes(1);
      expect(mockTrackEvent).toHaveBeenCalledTimes(2);
    });

    it('skips consent write and analytics when confirming after marketing consent is already enabled', async () => {
      const { store } = renderContent({ type: 'marketing' });

      await act(async () => {
        fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', true);
      });

      await act(async () => {
        mockEngineState.AnalyticsController =
          analyticsControllerWithMarketingConsent(true);
        store.dispatch(updateBgState({ key: 'AnalyticsController' }));
      });

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-confirm`),
        );
      });

      await waitFor(() => {
        expect(mockUpdateSectionChannel).toHaveBeenCalledTimes(1);
      });
      expect(
        screen.queryByTestId(MARKETING_CONSENT_SHEET_TEST_ID),
      ).not.toBeOnTheScreen();
      expect(mockMessengerCall).not.toHaveBeenCalled();
      expect(mockIdentify).not.toHaveBeenCalled();
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
      expect(mockTrackEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({
          category: MetaMetricsEvents.ANALYTICS_PREFERENCE_SELECTED.category,
        }),
      );
    });

    it('does not emit marketing consent analytics when MetaMetrics is disabled', async () => {
      mockIsAnalyticsEnabled.mockReturnValue(false);
      await turnMarketingChannelOn(PUSH_TOGGLE);

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-confirm`),
        );
      });

      await waitFor(() => {
        expect(mockUpdateSectionChannel).toHaveBeenCalledTimes(1);
      });
      expect(mockMessengerCall).toHaveBeenCalledWith(
        SET_MARKETING_CONSENT_ACTION,
        true,
      );
      expect(mockIdentify).not.toHaveBeenCalled();
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
      expect(mockTrackEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({
          category: MetaMetricsEvents.ANALYTICS_PREFERENCE_SELECTED.category,
        }),
      );
    });

    it('turns Push on directly without the opt-in sheet when the user consented to marketing', async () => {
      await turnMarketingChannelOn(PUSH_TOGGLE, true);

      expect(
        screen.queryByTestId(MARKETING_CONSENT_SHEET_TEST_ID),
      ).not.toBeOnTheScreen();
      expect(mockUpdateSectionChannel).toHaveBeenCalledWith(
        'marketing',
        'pushNotificationsEnabled',
        true,
      );
      expect(mockMessengerCall).not.toHaveBeenCalled();
    });

    it('turns a non-marketing channel on directly without marketing consent', async () => {
      arrangePreferences({
        overrides: {
          perps: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        },
      });
      renderContent({ type: 'perps' });

      await act(async () => {
        fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', true);
      });

      expect(
        screen.queryByTestId(MARKETING_CONSENT_SHEET_TEST_ID),
      ).not.toBeOnTheScreen();
      expect(mockUpdateSectionChannel).toHaveBeenCalledWith(
        'perps',
        'pushNotificationsEnabled',
        true,
      );
    });

    it('turns a marketing channel off directly without marketing consent', async () => {
      arrangePreferences({
        overrides: {
          marketing: {
            pushNotificationsEnabled: true,
            inAppNotificationsEnabled: true,
          },
        },
      });
      renderContent({ type: 'marketing' });

      await act(async () => {
        fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', false);
      });

      expect(
        screen.queryByTestId(MARKETING_CONSENT_SHEET_TEST_ID),
      ).not.toBeOnTheScreen();
      expect(mockUpdateSectionChannel).toHaveBeenCalledWith(
        'marketing',
        'pushNotificationsEnabled',
        false,
      );
      expect(mockMessengerCall).not.toHaveBeenCalled();
    });

    it('syncs opt-in to the OAuth backend only after confirming the sheet for social login users', async () => {
      renderContent(
        { type: 'marketing' },
        { isSeedlessOnboardingLoginFlow: true },
      );

      await act(async () => {
        fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', true);
      });

      expect(
        screen.getByTestId(MARKETING_CONSENT_SHEET_TEST_ID),
      ).toBeOnTheScreen();
      expect(OAuthService.updateMarketingOptInStatus).not.toHaveBeenCalled();

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-confirm`),
        );
      });

      await waitFor(() => {
        expect(mockUpdateSectionChannel).toHaveBeenCalledTimes(1);
      });
      expect(mockMessengerCall).toHaveBeenCalledWith(
        SET_MARKETING_CONSENT_ACTION,
        true,
      );
      expect(OAuthService.updateMarketingOptInStatus).toHaveBeenCalledTimes(1);
      expect(OAuthService.updateMarketingOptInStatus).toHaveBeenCalledWith(
        true,
      );
    });

    it('does not sync to the OAuth backend for non-social-login users or when AUS fails', async () => {
      await turnMarketingChannelOn(PUSH_TOGGLE);
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-confirm`),
        );
      });
      await waitFor(() => {
        expect(mockUpdateSectionChannel).toHaveBeenCalledTimes(1);
      });
      expect(OAuthService.updateMarketingOptInStatus).not.toHaveBeenCalled();

      jest.clearAllMocks();
      mockMessengerCall.mockRejectedValueOnce(new Error('AUS error'));
      renderContent(
        { type: 'marketing' },
        { isSeedlessOnboardingLoginFlow: true },
      );

      await act(async () => {
        fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', true);
      });
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-confirm`),
        );
      });

      expect(
        await screen.findByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-error`),
      ).toBeOnTheScreen();
      expect(OAuthService.updateMarketingOptInStatus).not.toHaveBeenCalled();
    });

    it('closes the sheet, turns on the channel, and logs when the OAuth backend sync fails', async () => {
      const syncError = new Error('sync failed');
      const loggerErrorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(jest.fn());
      jest
        .mocked(OAuthService.updateMarketingOptInStatus)
        .mockRejectedValueOnce(syncError);
      try {
        renderContent(
          { type: 'marketing' },
          { isSeedlessOnboardingLoginFlow: true },
        );

        await act(async () => {
          fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', true);
        });
        await act(async () => {
          fireEvent.press(
            screen.getByTestId(`${MARKETING_CONSENT_SHEET_TEST_ID}-confirm`),
          );
        });

        await waitFor(() => {
          expect(mockUpdateSectionChannel).toHaveBeenCalledWith(
            'marketing',
            'pushNotificationsEnabled',
            true,
          );
          expect(loggerErrorSpy).toHaveBeenCalledWith(syncError);
        });
        expect(
          screen.queryByTestId(MARKETING_CONSENT_SHEET_TEST_ID),
        ).not.toBeOnTheScreen();
        expect(mockMessengerCall).toHaveBeenCalledWith(
          SET_MARKETING_CONSENT_ACTION,
          true,
        );
        expect(mockIdentify).toHaveBeenCalledWith({
          has_marketing_consent: true,
        });
      } finally {
        loggerErrorSpy.mockRestore();
      }
    });
  });
  describe('push permission warning', () => {
    const warningID =
      NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING;

    it.each([
      'perps',
      'priceAlerts',
      'agenticCli',
      'marketing',
      'socialAI',
    ] as const)(
      'shows on the %s section when its push channel is on and OS permission is missing',
      (type) => {
        mockIsPushPermissionMissing = true;
        if (type === 'marketing') {
          // Marketing channels default to off in the shared fixture.
          arrangePreferences({
            overrides: {
              marketing: {
                pushNotificationsEnabled: true,
                inAppNotificationsEnabled: false,
              },
            },
          });
        }

        renderContent({ type });

        expect(screen.getByTestId(warningID)).toBeOnTheScreen();
      },
    );

    it('hides and re-shows the warning as the section push channel is toggled', async () => {
      mockIsPushPermissionMissing = true;

      renderContent();
      expect(screen.getByTestId(warningID)).toBeOnTheScreen();

      await act(async () => {
        fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', false);
      });
      expect(screen.queryByTestId(warningID)).not.toBeOnTheScreen();

      await act(async () => {
        fireEvent(screen.getByTestId(PUSH_TOGGLE), 'onValueChange', true);
      });
      expect(screen.getByTestId(warningID)).toBeOnTheScreen();
    });

    it('hides when the section push channel is off', () => {
      mockIsPushPermissionMissing = true;
      arrangePreferences({
        priceAlerts: {
          pushNotificationsEnabled: false,
          inAppNotificationsEnabled: true,
        },
      });

      renderContent();

      expect(screen.queryByTestId(warningID)).not.toBeOnTheScreen();
    });

    it('hides when OS push permission is granted', () => {
      renderContent();

      expect(screen.queryByTestId(warningID)).not.toBeOnTheScreen();
    });

    it('shows on wallet activity when at least one account is subscribed', () => {
      mockIsPushPermissionMissing = true;

      renderContent({ type: 'walletActivity' });

      expect(screen.getByTestId(warningID)).toBeOnTheScreen();
    });

    it('hides on wallet activity when no account is subscribed', () => {
      mockIsPushPermissionMissing = true;
      mockHasEnabledAccount = false;

      renderContent({ type: 'walletActivity' });

      expect(screen.queryByTestId(warningID)).not.toBeOnTheScreen();
    });
  });
});
