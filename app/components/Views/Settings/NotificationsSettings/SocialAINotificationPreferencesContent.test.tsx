/* eslint-disable import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog */
import { AvatarAccount } from '@metamask/design-system-react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { Image } from 'expo-image';
import React from 'react';
import { strings } from '../../../../../locales/i18n';
import {
  fireSwitchHaptic,
  ImpactFeedbackStyle,
  ImpactMoment,
  playImpact,
} from '../../../../util/haptics';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import {
  useFollowedTraders,
  useNotificationPreferences,
  type FollowedTrader,
  type SocialAIPreference,
  type UseFollowedTradersResult,
  type UseNotificationPreferencesResult,
} from '../../SocialLeaderboard/NotificationPreferences/hooks';
import { NotificationPreferencesSelectorsIDs } from '../../SocialLeaderboard/NotificationPreferences/NotificationPreferences.testIds';
import { navigateToSocialV1Profile } from '../../SocialLeaderboard/navigation/navigateToSocialV1Profile';
import SocialAINotificationPreferencesContent from './SocialAINotificationPreferencesContent';

const mockNavigate = jest.fn();
const mockNavigateToSocialV1Profile = jest.mocked(navigateToSocialV1Profile);
let mockIsSocialLeaderboardEnabled = true;
const mockHardware = jest.fn();
const mockNetwork = jest.fn();

jest.mock('#app/util/deviceCapability', () => ({
  ...jest.requireActual('#app/util/deviceCapability'),
  getHardwareTier: () => mockHardware(),
}));
jest.mock('#app/hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetwork(),
}));

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ navigate: mockNavigate }),
  };
});

jest.mock('../../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: () => 'USD',
}));

jest.mock(
  '../../../../selectors/featureFlagController/socialLeaderboard',
  () => ({
    selectSocialLeaderboardEnabled: () => mockIsSocialLeaderboardEnabled,
  }),
);

jest.mock(
  '../../SocialLeaderboard/navigation/navigateToSocialV1Profile',
  () => ({
    navigateToSocialV1Profile: jest.fn(),
  }),
);

jest.mock('../../../../util/haptics', () => ({
  ...jest.requireActual('../../../../util/haptics'),
  fireSwitchHaptic: jest.fn(),
  playImpact: jest.fn(),
}));

jest.mock('../../SocialLeaderboard/NotificationPreferences/hooks', () => ({
  ...jest.requireActual(
    '../../SocialLeaderboard/NotificationPreferences/hooks',
  ),
  useFollowedTraders: jest.fn(),
  useNotificationPreferences: jest.fn(),
}));

const mockUseFollowedTraders = jest.mocked(useFollowedTraders);
const mockUseNotificationPreferences = jest.mocked(useNotificationPreferences);
const mockFireSwitchHaptic = jest.mocked(fireSwitchHaptic);
const mockPlayImpact = jest.mocked(playImpact);

const mockSetPushNotificationsEnabled = jest.fn().mockResolvedValue(undefined);
const mockSetInAppNotificationsEnabled = jest.fn().mockResolvedValue(undefined);
const mockSetTxAmountLimit = jest.fn().mockResolvedValue(undefined);
const mockToggleTraderNotification = jest.fn().mockResolvedValue(undefined);
const mockIsTraderNotificationEnabled = jest.fn().mockReturnValue(true);
const mockRefreshFollowed = jest.fn().mockResolvedValue(undefined);

const makePreferences = (
  overrides: Partial<SocialAIPreference> = {},
): SocialAIPreference => ({
  pushNotificationsEnabled: true,
  inAppNotificationsEnabled: true,
  txAmountLimit: 500,
  mutedTraderProfileIds: [],
  ...overrides,
});

const makeFollowedTradersResult = (
  overrides: Partial<UseFollowedTradersResult> = {},
): UseFollowedTradersResult => ({
  traders: [],
  count: overrides.traders?.length ?? 0,
  isComplete: true,
  isLoading: false,
  error: null,
  refresh: mockRefreshFollowed,
  ...overrides,
});

const makeNotificationPreferencesResult = (
  overrides: Partial<UseNotificationPreferencesResult> = {},
): UseNotificationPreferencesResult => ({
  preferences: makePreferences(),
  hasNotificationPreferences: true,
  isLoading: false,
  error: null,
  setPushNotificationsEnabled: mockSetPushNotificationsEnabled,
  setInAppNotificationsEnabled: mockSetInAppNotificationsEnabled,
  setTxAmountLimit: mockSetTxAmountLimit,
  toggleTraderNotification: mockToggleTraderNotification,
  isTraderNotificationEnabled: mockIsTraderNotificationEnabled,
  ...overrides,
});

const followedTraders: FollowedTrader[] = [
  {
    id: 'trader-1',
    username: 'trader1',
    address: '0x0000000000000000000000000000000000000001',
    avatarUri: 'https://example.com/avatar.png',
  },
  {
    id: 'trader-2',
    username: 'pixelmage',
    address: '0x0000000000000000000000000000000000000002',
  },
];

const renderComponent = (
  props: React.ComponentProps<
    typeof SocialAINotificationPreferencesContent
  > = {},
) => renderWithProvider(<SocialAINotificationPreferencesContent {...props} />);

describe('SocialAINotificationPreferencesContent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHardware.mockReturnValue(null);
    mockNetwork.mockReturnValue(null);
    mockIsSocialLeaderboardEnabled = true;
    mockIsTraderNotificationEnabled.mockReturnValue(true);
    mockUseFollowedTraders.mockReturnValue(makeFollowedTradersResult());
    mockUseNotificationPreferences.mockReturnValue(
      makeNotificationPreferencesResult(),
    );
  });

  it('passes the social leaderboard feature flag to the followed traders hook', () => {
    mockIsSocialLeaderboardEnabled = false;

    renderComponent();

    expect(mockUseFollowedTraders).toHaveBeenCalledWith({ enabled: false });
  });

  it('renders the preferences skeleton while preferences load', () => {
    mockUseNotificationPreferences.mockReturnValue(
      makeNotificationPreferencesResult({ isLoading: true }),
    );

    renderComponent();

    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.PREFERENCES_LOADING,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(NotificationPreferencesSelectorsIDs.GLOBAL_TOGGLE),
    ).toBeNull();
  });

  it('renders the empty followed traders state when the user follows no traders', () => {
    renderComponent();

    expect(
      screen.getByTestId(NotificationPreferencesSelectorsIDs.TRADERS_EMPTY),
    ).toBeOnTheScreen();
  });

  it('does not claim an incomplete page means the viewer follows nobody', () => {
    mockUseFollowedTraders.mockReturnValue(
      makeFollowedTradersResult({ count: 8, isComplete: false }),
    );

    renderComponent();

    expect(
      screen.queryByTestId(NotificationPreferencesSelectorsIDs.TRADERS_EMPTY),
    ).toBeNull();
  });

  it('calls refreshFollowed when retry is pressed from the followed traders error state', () => {
    mockUseFollowedTraders.mockReturnValue(
      makeFollowedTradersResult({
        error: 'Failed to load traders',
      }),
    );

    renderComponent();

    fireEvent.press(screen.getByText(strings('homepage.error.retry')));

    expect(
      screen.getByTestId(NotificationPreferencesSelectorsIDs.TRADERS_ERROR),
    ).toBeOnTheScreen();
    expect(mockRefreshFollowed).toHaveBeenCalledTimes(1);
  });

  it('renders followed trader rows with their notification toggle values', () => {
    mockUseFollowedTraders.mockReturnValue(
      makeFollowedTradersResult({ traders: followedTraders }),
    );
    mockIsTraderNotificationEnabled.mockImplementation(
      (traderId: string) => traderId === 'trader-1',
    );

    renderComponent();

    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_ROW('trader-1'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_TOGGLE('trader-1'),
      ).props.value,
    ).toBe(true);
    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_TOGGLE('trader-2'),
      ).props.value,
    ).toBe(false);
  });

  it('renders the Maskicon fallback for traders without a profile image', () => {
    mockUseFollowedTraders.mockReturnValue(
      makeFollowedTradersResult({ traders: followedTraders }),
    );

    renderComponent();

    expect(screen.UNSAFE_getAllByType(AvatarAccount)).toHaveLength(1);
    expect(screen.UNSAFE_getAllByType(Image)).toHaveLength(1);
  });

  it.each([
    ['LOW', 'WIFI'],
    ['HIGH', 'SLOW_CELLULAR'],
    ['MID', 'NONE'],
  ])(
    'keeps all trader controls without remote images on %s / %s',
    (hardware, network) => {
      mockHardware.mockReturnValue(hardware);
      mockNetwork.mockReturnValue(network);
      mockUseFollowedTraders.mockReturnValue(
        makeFollowedTradersResult({ traders: followedTraders }),
      );

      renderComponent();

      expect(screen.UNSAFE_queryAllByType(Image)).toHaveLength(0);
      for (const trader of followedTraders) {
        expect(
          screen.getByTestId(
            NotificationPreferencesSelectorsIDs.TRADER_TOGGLE(trader.id),
          ),
        ).toBeOnTheScreen();
      }
    },
  );

  it('sets push notifications enabled and fires a medium switch haptic when the global toggle changes', () => {
    renderComponent();

    fireEvent(
      screen.getByTestId(NotificationPreferencesSelectorsIDs.GLOBAL_TOGGLE),
      'valueChange',
      false,
    );

    expect(mockFireSwitchHaptic).toHaveBeenCalledWith(
      ImpactFeedbackStyle.Medium,
      { override: true },
    );
    expect(mockSetPushNotificationsEnabled).toHaveBeenCalledWith(false);
  });

  it('sets the transaction amount limit and fires a quick amount haptic when a new threshold is pressed', () => {
    renderComponent();

    fireEvent.press(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.THRESHOLD_OPTION(100),
      ),
    );

    expect(mockPlayImpact).toHaveBeenCalledWith(
      ImpactMoment.QuickAmountSelection,
    );
    expect(mockSetTxAmountLimit).toHaveBeenCalledWith(100);
  });

  it('does not set the transaction amount limit when the selected threshold is pressed again', () => {
    renderComponent();

    fireEvent.press(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.THRESHOLD_OPTION(500),
      ),
    );

    expect(mockPlayImpact).not.toHaveBeenCalled();
    expect(mockSetTxAmountLimit).not.toHaveBeenCalled();
  });

  it('toggles a trader notification and fires a light switch haptic when push notifications are on', () => {
    mockUseFollowedTraders.mockReturnValue(
      makeFollowedTradersResult({ traders: followedTraders }),
    );

    renderComponent();

    fireEvent(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_TOGGLE('trader-1'),
      ),
      'valueChange',
      false,
    );

    expect(mockFireSwitchHaptic).toHaveBeenCalledWith(
      ImpactFeedbackStyle.Light,
    );
    expect(mockToggleTraderNotification).toHaveBeenCalledWith('trader-1');
  });

  it('disables threshold and trader toggles only when both channels are off', () => {
    mockUseFollowedTraders.mockReturnValue(
      makeFollowedTradersResult({ traders: followedTraders }),
    );
    mockUseNotificationPreferences.mockReturnValue(
      makeNotificationPreferencesResult({
        preferences: makePreferences({
          pushNotificationsEnabled: false,
          inAppNotificationsEnabled: false,
        }),
      }),
    );

    renderComponent();

    fireEvent(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_TOGGLE('trader-1'),
      ),
      'valueChange',
      false,
    );

    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.THRESHOLD_OPTION(100),
      ).props.accessibilityState.disabled,
    ).toBe(true);
    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_TOGGLE('trader-1'),
      ).props.disabled,
    ).toBe(true);
    expect(mockFireSwitchHaptic).not.toHaveBeenCalled();
    expect(mockToggleTraderNotification).not.toHaveBeenCalled();
  });

  it('keeps threshold and trader toggles enabled when in-app is on but push is off', () => {
    mockUseFollowedTraders.mockReturnValue(
      makeFollowedTradersResult({ traders: followedTraders }),
    );
    mockUseNotificationPreferences.mockReturnValue(
      makeNotificationPreferencesResult({
        preferences: makePreferences({
          pushNotificationsEnabled: false,
          inAppNotificationsEnabled: true,
        }),
      }),
    );

    renderComponent();

    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.THRESHOLD_OPTION(100),
      ).props.accessibilityState.disabled,
    ).toBe(false);
    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_TOGGLE('trader-1'),
      ).props.disabled,
    ).toBe(false);
  });

  it('forces threshold and trader toggles disabled when disabled prop is true', () => {
    mockUseFollowedTraders.mockReturnValue(
      makeFollowedTradersResult({ traders: followedTraders }),
    );
    mockUseNotificationPreferences.mockReturnValue(
      makeNotificationPreferencesResult({
        preferences: makePreferences({
          pushNotificationsEnabled: true,
          inAppNotificationsEnabled: true,
        }),
      }),
    );

    renderComponent({ disabled: true });

    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.THRESHOLD_OPTION(100),
      ).props.accessibilityState.disabled,
    ).toBe(true);
    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_TOGGLE('trader-1'),
      ).props.disabled,
    ).toBe(true);
  });

  it('navigates to the Social V1 profile when a trader row is pressed', () => {
    mockUseFollowedTraders.mockReturnValue(
      makeFollowedTradersResult({ traders: followedTraders }),
    );

    renderComponent();

    fireEvent.press(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_PRESS('trader-1'),
      ),
    );

    expect(mockNavigateToSocialV1Profile).toHaveBeenCalledWith(
      expect.any(Object),
      {
        traderId: 'trader-1',
        traderName: 'trader1',
        traderAddress: followedTraders[0].address,
        traderAvatarUri: followedTraders[0].avatarUri,
      },
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('omits the global push toggle when showPushToggle is false', () => {
    renderComponent({ showPushToggle: false });

    expect(
      screen.queryByTestId(NotificationPreferencesSelectorsIDs.GLOBAL_TOGGLE),
    ).toBeNull();
    expect(
      screen.getByTestId(
        NotificationPreferencesSelectorsIDs.THRESHOLD_OPTION(500),
      ),
    ).toBeOnTheScreen();
  });
});
