import TimerHelper from '../../../framework/TimerHelper';
import { sleep } from '../../../framework';
import type { AppiumElement } from '../../../framework/AppiumElement';
import {
  addOverheadSleep,
  withImplicitWait,
} from '../../../framework/AppiumUtilities';
import OnboardingInterestQuestionnaireView from '../../../page-objects/Onboarding/OnboardingInterestQuestionnaireView';
import OnboardingNotificationPermissionView from '../../../page-objects/Onboarding/OnboardingNotificationPermissionView';
import WalletView from '../../../page-objects/wallet/WalletView';

const SCREEN_POLL_INTERVAL_MS = 100;
const SCREEN_DETECTION_TIMEOUT_MS = 30_000;

const isElementDisplayedNow = async (
  elem: Promise<AppiumElement>,
): Promise<boolean> => {
  try {
    const resolved = await elem;
    return await resolved.isVisible();
  } catch {
    return false;
  }
};

type PostCreatePasswordStep = 'notification-permission' | 'questionnaire';
type PostCreatePasswordDestination = PostCreatePasswordStep | 'home';

/**
 * Polls sequentially with 0ms implicit wait and non-recovering probes so no
 * losing wait keeps polling the shared Appium session or triggers interrupting
 * screen recovery mid-flow.
 */
const detectPostCreatePasswordScreen = async (
  remainingSkips: Set<PostCreatePasswordStep>,
): Promise<PostCreatePasswordDestination> =>
  withImplicitWait(0, async () => {
    const deadline = Date.now() + SCREEN_DETECTION_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (await isElementDisplayedNow(WalletView.accountIcon)) {
        return 'home' as const;
      }
      if (
        remainingSkips.has('notification-permission') &&
        (await isElementDisplayedNow(
          OnboardingNotificationPermissionView.skipButton,
        ))
      ) {
        return 'notification-permission' as const;
      }
      if (
        remainingSkips.has('questionnaire') &&
        (await isElementDisplayedNow(
          OnboardingInterestQuestionnaireView.skipButton,
        ))
      ) {
        return 'questionnaire' as const;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        break;
      }
      const delay = Math.min(SCREEN_POLL_INTERVAL_MS, remaining);
      addOverheadSleep(delay);
      await sleep(delay);
    }
    throw new Error(
      `Post-create-password destination not visible within ${SCREEN_DETECTION_TIMEOUT_MS}ms`,
    );
  });

/**
 * After Create Password tap: measure Create Password → wallet home.
 * Home-first (no intermediate prompts): timer records the full create → home
 * latency. If notification permission or the interest questionnaire appears
 * first, each skip is untimed and the timer is re-measured for post-skip →
 * home only (prompt time is not kept in the recorded duration).
 */
export async function measureCreatePasswordToWalletHome(
  timer: TimerHelper,
): Promise<void> {
  const remainingSkips = new Set<PostCreatePasswordStep>([
    'notification-permission',
    'questionnaire',
  ]);

  while (true) {
    let destination: PostCreatePasswordDestination = 'home';

    await timer.measure(async () => {
      destination = await detectPostCreatePasswordScreen(remainingSkips);
    });

    if (destination === 'home') {
      return;
    }

    remainingSkips.delete(destination);
    if (destination === 'notification-permission') {
      await OnboardingNotificationPermissionView.skip();
    } else {
      await OnboardingInterestQuestionnaireView.tapSkipButton();
    }
  }
}
