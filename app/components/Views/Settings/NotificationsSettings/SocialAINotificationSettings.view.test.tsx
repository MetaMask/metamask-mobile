/**
 * Component-view tests for the Settings trading-signals section.
 *
 * The section unit test replaces this content with null, and the content unit
 * test mocks `useNotificationPreferences`. These cases drive the AUS
 * preferences read/write and `SocialService:fetchFollowing` through the
 * rendered switches.
 *
 * Run with:
 * yarn jest -c jest.config.view.js app/components/Views/Settings/NotificationsSettings/SocialAINotificationSettings.view.test.tsx --runInBand --silent --coverage=false
 */

import '../../../../../tests/component-view/mocks';
import {
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import type { FollowingResponse } from '@metamask/social-controllers';
import { strings } from '../../../../../locales/i18n';
import Engine from '../../../../core/Engine';
import {
  clearLeaderboardApiMock,
  setupLeaderboardApiMock,
} from '../../../../../tests/component-view/api-mocking/socialLeaderboard';
import { renderSocialAINotificationSettingsSection } from '../../../../../tests/component-view/renderers/socialLeaderboard';
import { getSwitchValue } from '../../../../../tests/component-view/helpers/switch';
import { describeForPlatforms } from '../../../../../tests/component-view/platform';
// eslint-disable-next-line import-x/no-restricted-paths -- test ids live with the social preferences UI this settings section renders
import { NotificationPreferencesSelectorsIDs } from '../../SocialLeaderboard/NotificationPreferences/NotificationPreferences.testIds';
import { NotificationSettingsViewSelectorsIDs } from './NotificationSettingsView.testIds';

const getUpdateNotificationPreferencesSpy = () =>
  jest.mocked(
    Engine.context.NotificationServicesController.updateNotificationPreferences,
  );

const FOLLOWED: FollowingResponse['following'] = [
  {
    profileId: 'trader-1',
    address: '0x0000000000000000000000000000000000000001',
    name: 'alpha.eth',
    imageUrl: 'https://example.com/avatar1.png',
  },
  {
    profileId: 'trader-2',
    address: '0x0000000000000000000000000000000000000002',
    name: 'beta.eth',
    imageUrl: null,
  },
];

const FOLLOWED_IDS = FOLLOWED.map((trader) => trader.profileId);

const threshold = (amount: number) =>
  NotificationPreferencesSelectorsIDs.THRESHOLD_OPTION(amount);

const traderToggle = (traderId: string) =>
  NotificationPreferencesSelectorsIDs.TRADER_TOGGLE(traderId);

/** iOS exposes `value`; Android exposes `on`. */
const isSwitchOn = (testId: string): boolean =>
  getSwitchValue(screen.getByTestId(testId));

const isThresholdChecked = (amount: number): boolean =>
  screen.getByTestId(threshold(amount)).props.accessibilityState?.checked ===
  true;

const isThresholdDisabled = (amount: number): boolean =>
  screen.getByTestId(threshold(amount)).props.accessibilityState?.disabled ===
  true;

const renderSection = () => {
  setupLeaderboardApiMock({ following: FOLLOWED });
  return renderSocialAINotificationSettingsSection({
    presetOptions: { followingProfileIds: FOLLOWED_IDS },
  });
};

describeForPlatforms('Social AI notification settings', () => {
  beforeEach(() => {
    // The Engine mock shares this jest.fn across tests, so drop earlier calls.
    getUpdateNotificationPreferencesSpy().mockClear();
  });

  afterEach(() => {
    clearLeaderboardApiMock();
  });

  it('lists every followed trader and the saved trade threshold', async () => {
    renderSection();

    expect(
      await screen.findByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_ROW('trader-1'),
      ),
    ).toBeOnTheScreen();
    expect(
      await screen.findByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_ROW('trader-2'),
      ),
    ).toBeOnTheScreen();

    expect(
      within(
        screen.getByTestId(
          NotificationPreferencesSelectorsIDs.TRADER_ROW('trader-1'),
        ),
      ).getByText('alpha.eth'),
    ).toBeOnTheScreen();
    expect(
      within(
        screen.getByTestId(
          NotificationPreferencesSelectorsIDs.TRADER_ROW('trader-2'),
        ),
      ).getByText('beta.eth'),
    ).toBeOnTheScreen();

    await waitFor(() => {
      expect(isSwitchOn(traderToggle('trader-1'))).toBe(true);
      expect(isSwitchOn(traderToggle('trader-2'))).toBe(true);
      expect(isThresholdChecked(500)).toBe(true);
      expect(isThresholdDisabled(500)).toBe(false);
    });
    expect(
      screen.queryByTestId(NotificationPreferencesSelectorsIDs.TRADERS_EMPTY),
    ).not.toBeOnTheScreen();
  });

  it('persists a lower trade threshold and selects that option', async () => {
    renderSection();

    await waitFor(() => {
      expect(isThresholdChecked(500)).toBe(true);
      expect(isThresholdDisabled(100)).toBe(false);
    });

    fireEvent.press(screen.getByTestId(threshold(100)));

    await waitFor(() => {
      expect(getUpdateNotificationPreferencesSpy()).toHaveBeenCalledWith(
        expect.objectContaining({
          socialAI: expect.objectContaining({ txAmountLimit: 100 }),
        }),
      );
    });
    expect(isThresholdChecked(100)).toBe(true);
    expect(isThresholdChecked(500)).toBe(false);
  });

  it('mutes one followed trader and leaves the other enabled', async () => {
    renderSection();

    await waitFor(() => {
      expect(isSwitchOn(traderToggle('trader-1'))).toBe(true);
    });

    fireEvent(
      screen.getByTestId(traderToggle('trader-1')),
      'valueChange',
      false,
    );

    await waitFor(() => {
      expect(isSwitchOn(traderToggle('trader-1'))).toBe(false);
    });
    expect(isSwitchOn(traderToggle('trader-2'))).toBe(true);
    expect(getUpdateNotificationPreferencesSpy()).toHaveBeenCalledWith(
      expect.objectContaining({
        socialAI: expect.objectContaining({
          mutedTraderProfileIds: ['trader-1'],
        }),
      }),
    );
  });

  it('turns both channels off and ignores a threshold press', async () => {
    renderSection();

    await waitFor(() => {
      expect(
        isSwitchOn(
          NotificationSettingsViewSelectorsIDs.PUSH_NOTIFICATIONS_TOGGLE,
        ),
      ).toBe(true);
      expect(
        isSwitchOn(
          NotificationSettingsViewSelectorsIDs.FEATURE_ANNOUNCEMENTS_TOGGLE,
        ),
      ).toBe(true);
    });

    fireEvent(
      screen.getByTestId(
        NotificationSettingsViewSelectorsIDs.PUSH_NOTIFICATIONS_TOGGLE,
      ),
      'valueChange',
      false,
    );
    fireEvent(
      screen.getByTestId(
        NotificationSettingsViewSelectorsIDs.FEATURE_ANNOUNCEMENTS_TOGGLE,
      ),
      'valueChange',
      false,
    );

    await waitFor(() => {
      expect(isThresholdDisabled(100)).toBe(true);
    });
    expect(
      isSwitchOn(
        NotificationSettingsViewSelectorsIDs.PUSH_NOTIFICATIONS_TOGGLE,
      ),
    ).toBe(false);
    expect(
      isSwitchOn(
        NotificationSettingsViewSelectorsIDs.FEATURE_ANNOUNCEMENTS_TOGGLE,
      ),
    ).toBe(false);

    getUpdateNotificationPreferencesSpy().mockClear();

    fireEvent.press(screen.getByTestId(threshold(100)));

    expect(isThresholdChecked(500)).toBe(true);
    expect(isThresholdChecked(100)).toBe(false);
    expect(getUpdateNotificationPreferencesSpy()).not.toHaveBeenCalled();
  });

  it('loads followed traders after the list error is retried', async () => {
    setupLeaderboardApiMock({
      following: FOLLOWED,
      followingFailuresBeforeSuccess: 1,
    });
    renderSocialAINotificationSettingsSection({
      presetOptions: { followingProfileIds: FOLLOWED_IDS },
    });

    expect(
      await screen.findByText(
        strings(
          'social_leaderboard.notification_preferences.error_loading_followed',
        ),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_ROW('trader-1'),
      ),
    ).not.toBeOnTheScreen();

    fireEvent.press(screen.getByText(strings('homepage.error.retry')));

    expect(
      await screen.findByTestId(
        NotificationPreferencesSelectorsIDs.TRADER_ROW('trader-1'),
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('alpha.eth')).toBeOnTheScreen();
    expect(screen.getByText('beta.eth')).toBeOnTheScreen();
    expect(
      screen.queryByText(
        strings(
          'social_leaderboard.notification_preferences.error_loading_followed',
        ),
      ),
    ).not.toBeOnTheScreen();
  });
});
