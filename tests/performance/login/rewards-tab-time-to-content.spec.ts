import { test as perfTest } from '../../framework/fixtures/playwright';
import TimerHelper from '../../framework/TimerHelper';
import { loginToAppPlaywright } from '../../flows/wallet.flow';
import { isOptionalElementVisible } from '../../framework/AppiumUtilities';
import TabBarComponent from '../../page-objects/wallet/TabBarComponent';
import ToastModal from '../../page-objects/wallet/ToastModal';
import RewardsView from '../../page-objects/Rewards/RewardsView';
import RewardsMoneyView from '../../page-objects/Rewards/RewardsMoneyView';
import {
  Performance,
  PerformanceLogin,
  PerformanceRewards,
} from '../../tags.performance.js';
import { enableHermesAppProfiling } from '../helpers/appProfiling';

const REWARDS_CONTENT_TIMEOUT_MS = 30_000;
// Per-element probe budget for an absent element. `isOptionalElementVisible`
// looks the element up under a short implicit wait, so an absent dashboard
// costs about this long instead of the session's 3.5s implicit wait.
const REWARDS_PROBE_TIMEOUT_MS = 500;

/**
 * Resolves with the first Rewards dashboard that paints.
 *
 * A WebDriver session runs one command at a time, so the two dashboards are
 * probed in turn rather than raced. Racing them (the previous approach) queued
 * commands behind each other and inflated the measured time.
 */
const waitForRewardsDashboard = async (): Promise<
  'dashboard' | 'money_dashboard'
> => {
  const deadline = Date.now() + REWARDS_CONTENT_TIMEOUT_MS;

  while (Date.now() < deadline) {
    if (
      await isOptionalElementVisible(
        async () => RewardsView.title,
        REWARDS_PROBE_TIMEOUT_MS,
      )
    ) {
      return 'dashboard';
    }
    if (
      await isOptionalElementVisible(
        async () => RewardsMoneyView.dashboard,
        REWARDS_PROBE_TIMEOUT_MS,
      )
    ) {
      return 'money_dashboard';
    }
  }

  throw new Error(
    `Rewards content was not visible within ${REWARDS_CONTENT_TIMEOUT_MS}ms: neither the dashboard title nor the Money dashboard appeared`,
  );
};

/*
 * Scenario: Rewards tab time-to-content
 *
 * Measures how long it takes after tapping Rewards until the first dashboard
 * paints. The Rewards tab opens on one of two homes, depending on the feature flag:
 * - Points dashboard (`rewards-view-title`), when the Money flag is off.
 * - Money dashboard (`rewards-money-dashboard`), for every account when the
 *   flag is on, plain users included. It renders only once its loading and
 *   pending states have settled.
 *
 * Permanent dashboard body content is still evolving, so this gate intentionally
 * stops at the stable shell rather than season/points UI.
 */
perfTest.describe(
  `${Performance} ${PerformanceLogin} ${PerformanceRewards}`,
  () => {
    perfTest(
      'Rewards tab time-to-content',
      { tag: '@performance-team' },
      async ({ currentDeviceDetails, performanceTracker }) => {
        await loginToAppPlaywright();

        const rewardsContentTimer = new TimerHelper(
          'Time since the user taps Rewards until Rewards content is visible',
          { ios: 8000, android: 3000 },
          currentDeviceDetails.platform,
        );

        await ToastModal.waitForToastToDismiss();
        await enableHermesAppProfiling();
        await TabBarComponent.tapRewards();

        await rewardsContentTimer.measure(async () => {
          await waitForRewardsDashboard();
        });

        performanceTracker.addTimer(rewardsContentTimer);
      },
    );
  },
);
