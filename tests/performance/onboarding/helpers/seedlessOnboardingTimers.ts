import TimerHelper from '../../../framework/TimerHelper';
import { AppiumAssertions } from '../../../framework';
import OnboardingInterestQuestionnaireView from '../../../page-objects/Onboarding/OnboardingInterestQuestionnaireView';
import OnboardingNotificationPermissionView from '../../../page-objects/Onboarding/OnboardingNotificationPermissionView';
import WalletView from '../../../page-objects/wallet/WalletView';

const waitForFirstSuccessful = async <T>(promises: Promise<T>[]): Promise<T> =>
  await new Promise<T>((resolve, reject) => {
    let rejectedCount = 0;

    promises.forEach((promise) => {
      promise.then(resolve).catch(() => {
        rejectedCount += 1;
        if (rejectedCount === promises.length) {
          reject(new Error('All screen detection promises failed'));
        }
      });
    });
  });

const expectWalletHomeVisible = async (): Promise<void> => {
  await AppiumAssertions.expectElementToBeVisible(WalletView.accountIcon, {
    description: 'Wallet main screen should be visible',
  });
};

type PostCreatePasswordStep = 'notification-permission' | 'questionnaire';
type PostCreatePasswordDestination = PostCreatePasswordStep | 'home';

const detectPostCreatePasswordScreen = async (
  remainingSkips: Set<PostCreatePasswordStep>,
): Promise<PostCreatePasswordDestination> => {
  const candidates: Promise<PostCreatePasswordDestination>[] = [
    expectWalletHomeVisible().then(() => 'home' as const),
  ];

  if (remainingSkips.has('notification-permission')) {
    candidates.push(
      AppiumAssertions.expectElementToBeVisible(
        OnboardingNotificationPermissionView.skipButton,
        {
          description:
            'Onboarding notification permission Skip should be visible',
        },
      ).then(() => 'notification-permission' as const),
    );
  }

  if (remainingSkips.has('questionnaire')) {
    candidates.push(
      AppiumAssertions.expectElementToBeVisible(
        OnboardingInterestQuestionnaireView.skipButton,
        {
          description: 'Interest questionnaire Skip should be visible',
        },
      ).then(() => 'questionnaire' as const),
    );
  }

  return waitForFirstSuccessful(candidates);
};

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
