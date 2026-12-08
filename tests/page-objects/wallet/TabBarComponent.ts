import Matchers from '../../framework/Matchers';
import Gestures from '../../framework/Gestures';
import { TabBarSelectorIDs } from '../../../app/components/Nav/Main/TabBar.testIds';
import { TAB_BAR_FLOATING_TEST_IDS } from '../../../app/component-library/components/Navigation/TabBarFloating/TabBarFloating.testIds';
import {
  Assertions,
  PlatformDetector,
  Utilities,
  type AppiumElement,
  sleep,
} from '../../framework';
import { withImplicitWait } from '../../framework/AppiumUtilities';
import { resolveE2EWaitTimeoutMs } from '../../framework/Constants';
import { waitForWalletHomePlaywright } from '../../flows/wallet.flow';
import ActivitiesView from '../Transactions/ActivitiesView';
import SettingsView from '../Settings/SettingsView';
import AccountMenu from '../AccountMenu/AccountMenu';
import WalletView from './WalletView';
import WalletActionsBottomSheet from './WalletActionsBottomSheet';
import { TrendingViewSelectorsIDs } from '../../locators/Trending/TrendingView.selectors';

/** Short implicit so JS probe budgets match wall clock under degraded UIA2. */
const SOCIAL_ACTIVITY_PROBE_IMPLICIT_WAIT_MS = 300;

/** Native iOS 26 tab items have no testID; UIKit exposes them by title. */
const NATIVE_TAB_LABELS = {
  WALLET: 'Home',
  EXPLORE: 'Explore',
  ACTIVITY: 'Activity',
  MONEY: 'Money',
  REWARDS: 'Rewards',
  SOCIAL: 'Social',
} as const;

const NATIVE_TAB_BAR_MIN_IOS_VERSION = 26;

const INTERACTIVE_TAP_TIMEOUT_MS = 15_000;

class TabBarComponent {
  private tabItem(
    testId: string,
    nativeLabel: (typeof NATIVE_TAB_LABELS)[keyof typeof NATIVE_TAB_LABELS],
  ): Promise<AppiumElement> {
    if (PlatformDetector.isIOSAtLeast(NATIVE_TAB_BAR_MIN_IOS_VERSION)) {
      return Matchers.getElementByLabel(nativeLabel);
    }
    return Matchers.getElementByID(testId);
  }

  get tabBarExploreButton(): Promise<AppiumElement> {
    return this.tabItem(TabBarSelectorIDs.EXPLORE, NATIVE_TAB_LABELS.EXPLORE);
  }

  get tabBarBrowserButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(TabBarSelectorIDs.BROWSER);
  }

  get tabBarWalletButton(): Promise<AppiumElement> {
    return this.tabItem(TabBarSelectorIDs.WALLET, NATIVE_TAB_LABELS.WALLET);
  }

  get tabBarActionButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(TabBarSelectorIDs.ACTIONS);
  }

  get tabBarAnyTradeButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      new RegExp(
        `(${TAB_BAR_FLOATING_TEST_IDS.TRADE_BUTTON}|${TabBarSelectorIDs.ACTIONS})`,
      ),
    );
  }

  get tabBarTradeButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(TabBarSelectorIDs.TRADE);
  }

  get tabBarSettingButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(TabBarSelectorIDs.SETTING);
  }

  get tabBarActivityButton(): Promise<AppiumElement> {
    return this.tabItem(TabBarSelectorIDs.ACTIVITY, NATIVE_TAB_LABELS.ACTIVITY);
  }

  get tabBarRewardsButton(): Promise<AppiumElement> {
    return this.tabItem(TabBarSelectorIDs.REWARDS, NATIVE_TAB_LABELS.REWARDS);
  }

  get tabBarMoneyButton(): Promise<AppiumElement> {
    return this.tabItem(TabBarSelectorIDs.MONEY, NATIVE_TAB_LABELS.MONEY);
  }

  get tabBarSocialButton(): Promise<AppiumElement> {
    return this.tabItem(TabBarSelectorIDs.SOCIAL, NATIVE_TAB_LABELS.SOCIAL);
  }

  get homeButton(): Promise<AppiumElement> {
    return this.tabItem(TabBarSelectorIDs.WALLET, NATIVE_TAB_LABELS.WALLET);
  }

  private async dismissStackedActivity(): Promise<void> {
    const isActivityVisible = await Utilities.isElementVisible(
      ActivitiesView.redesignedScreen,
      500,
    );
    if (isActivityVisible) {
      await ActivitiesView.tapBackButton();
    }
  }

  async tapHome(): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        await this.dismissStackedActivity();
        await Gestures.waitAndTap(this.homeButton, {
          elemDescription: 'Tab Bar - Home Button',
          timeout: 2000,
        });
        if (PlatformDetector.isIOS()) {
          await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(20_000));
        } else {
          await Assertions.expectElementToBeVisible(WalletView.container, {
            description: 'Wallet home screen',
            timeout: 500,
          });
        }
      },
      {
        maxRetries: 15,
        timeout: 45000,
        description: 'Tap Home Button with Validation',
      },
    );
  }

  async tapWallet(): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        await Gestures.waitAndTap(this.tabBarWalletButton, {
          elemDescription: 'Tab Bar - Wallet Button',
          timeout: 5_000,
        });

        if (PlatformDetector.isIOS()) {
          await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(20_000));
        } else {
          await Assertions.expectElementToBeVisible(WalletView.container, {
            description: 'Wallet home screen',
            timeout: 5_000,
          });
        }
      },
      {
        // Each attempt: ~2.5s (2s tap + 0.5s assertion). 15 retries ≈ ~37s total budget.
        maxRetries: 15,
        timeout: 45000,
        description: 'Tap Wallet Button with Validation',
      },
    );
  }

  async tapBrowser(): Promise<void> {
    await Gestures.waitAndTap(this.tabBarBrowserButton, {
      elemDescription: 'Tab Bar - Browser Button',
    });
  }

  async tapActions(): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        // TradeTabBarItem measures buttonLayout async; tap before layout is ready
        // opens TradeWalletActions with invalid params and the sheet dismisses.
        await sleep(500);
        // The floating tab bar replaces the trade tab item with its own button;
        // both open TradeWalletActions. Match either in one lookup: each query
        // on wallet home is slow on CI, so a layout probe first adds ~15s.
        await Gestures.waitAndTap(this.tabBarAnyTradeButton, {
          elemDescription: 'Tab Bar - Actions Button',
          timeout: 5000,
        });
        // TradeWalletActions (not legacy WalletActionsBottomSheet) exposes swap/perps/predict — not send.
        await Assertions.expectElementToBeVisible(
          WalletActionsBottomSheet.swapButton,
          { timeout: 10000 },
        );
      },
      {
        timeout: 45000,
        description: 'Open wallet actions bottom sheet',
      },
    );
  }

  async tapTrade(): Promise<void> {
    await Gestures.waitAndTap(this.tabBarTradeButton, {
      elemDescription: 'Tab Bar - Trade Button',
    });
  }

  async tapAccountsMenu(): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        await Gestures.waitAndTap(this.tabBarWalletButton, { timeout: 2000 });
        if (PlatformDetector.isIOS()) {
          await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(20_000));
        } else {
          await Assertions.expectElementToBeVisible(WalletView.container, {
            timeout: 500,
          });
        }
        await Gestures.waitAndTap(WalletView.hamburgerMenuButton);
        await Assertions.expectElementToBeVisible(AccountMenu.container, {
          timeout: 500,
        });
      },
      {
        timeout: 45000,
        description: 'Tap Accounts Menu Button',
      },
    );
  }

  async tapSettings(): Promise<void> {
    await this.tapAccountsMenu();
    await AccountMenu.tapSettings();
    await Assertions.expectElementToBeVisible(SettingsView.title);
  }

  async tapExploreButton(): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        // `explore-view-search-button` is also the wallet homepage search id.
        // Inner-tab scroll views stay mounted and hidden off the selected tab.
        // The browser button is on every Explore tab and is absent from wallet home.
        const exploreBrowserButton = () =>
          Matchers.getElementByID(TrendingViewSelectorsIDs.BROWSER_BUTTON);
        const alreadyOpen = await Utilities.isElementVisible(
          exploreBrowserButton(),
          500,
        );
        if (!alreadyOpen) {
          await Gestures.waitAndTap(this.tabBarExploreButton, {
            elemDescription: 'Tab Bar - Explore Button',
            timeout: 5_000,
          });
        }
        await Assertions.expectElementToBeVisible(exploreBrowserButton(), {
          description: 'Explore tab content should be visible',
          timeout: 8_000,
        });
      },
      {
        // Each attempt: tab tap plus the Explore browser button. Outer budget stays 45s.
        maxRetries: 15,
        timeout: 45000,
        description: 'Tap Explore Button with Validation',
      },
    );
  }

  /**
   * Social V1: Activity lives in the accounts menu. Callers are usually on
   * wallet home already, where a Wallet-tab tap costs a full tap cycle on CI;
   * only tap it when the wallet header is not showing.
   *
   * After MM Pay Perps/Predict confirm, degraded UiAutomator round-trips can
   * take 15–27s each under the default 3.5s implicit wait, so JS 5s/10s
   * budgets never fire and one tapActivity attempt burns until the Playwright
   * suite timeout. Run finds/taps under a short implicit wait so the existing
   * action timeouts and tapActivity executeWithRetry can advance. Dead sessions
   * still fail via recreateSessionOnDeviceHealth on tapActivity. Callers can
   * start off wallet home (browser close lands on Explore), so do not require
   * the wallet header before the Wallet-tab tap.
   */
  private async openActivityFromAccountsMenu(): Promise<void> {
    await withImplicitWait(SOCIAL_ACTIVITY_PROBE_IMPLICIT_WAIT_MS, async () => {
      const isWalletHeaderVisible = await Utilities.isElementVisible(
        WalletView.hamburgerMenuButton,
        500,
      );
      if (!isWalletHeaderVisible) {
        await Gestures.waitAndTap(this.tabBarWalletButton, {
          elemDescription: 'Tab Bar - Wallet Button',
          timeout: 5_000,
          checkForDisplayed: false,
        });
      }
      await Assertions.expectElementToExist(WalletView.hamburgerMenuButton, {
        description: 'Wallet hamburger menu button (Social V1 Activity)',
        timeout: 10_000,
      });
      await Gestures.waitAndTap(WalletView.hamburgerMenuButton, {
        elemDescription: 'Hamburger Menu Button',
        // Existence already proven; re-reading displayed/enabled on wallet home
        // costs tens of seconds on CI under a degraded UiAutomator session.
        checkForDisplayed: false,
        checkEnabled: false,
      });
      await AccountMenu.tapActivity();
    });
  }

  /**
   * Money builds replace the Activity tab with a header clock button. Re-query
   * that button after wallet chrome is showing so the tap is not a stale node.
   *
   * Child-indicator wallet readiness can return before the header clock mounts
   * after MM Pay Perps/Predict withdraw dismisses the stack. Wait for the
   * button to exist, then tap a fresh node, instead of probing a missing
   * header until the UiAutomator session dies.
   */
  // waitUntilInteractive needs 3 consecutive reads (~2.8s each on CI).
  private async openActivityFromWalletHeader(): Promise<void> {
    const isWalletActivityButtonVisible = await Utilities.isElementVisible(
      WalletView.activityButton,
      500,
    );
    if (!isWalletActivityButtonVisible) {
      await Gestures.waitAndTap(this.tabBarWalletButton, {
        timeout: INTERACTIVE_TAP_TIMEOUT_MS,
        elemDescription: 'Tab Bar - Wallet Button',
        waitForInteractive: true,
      });
    }
    await Assertions.expectElementToExist(WalletView.activityButton, {
      description: 'Wallet header Activity button after Money-tab settle',
      timeout: 10_000,
    });
    await Gestures.waitAndTap(WalletView.activityButton, {
      timeout: INTERACTIVE_TAP_TIMEOUT_MS,
      elemDescription: 'Wallet Activity button',
      waitForInteractive: true,
    });
  }

  async tapActivity(): Promise<void> {
    // Set only after the Money tab is actually shown. Standard builds keep
    // waiting on the Activity tab; a slow 500ms probe must not switch them
    // onto the header button, which those builds do not render.
    let moneyTabWasVisible = false;
    await Utilities.executeWithRetry(
      async () => {
        // Bound layout probes so absent Social/Money tabs cannot burn the
        // default 3.5s implicit wait before the Social open path runs.
        const { alreadyOnActivity, isSocialTabVisible, isMoneyTabVisible } =
          await withImplicitWait(
            SOCIAL_ACTIVITY_PROBE_IMPLICIT_WAIT_MS,
            async () => {
              const onActivity = await Utilities.isElementVisible(
                ActivitiesView.redesignedScreen,
                500,
              );
              // Layouts with a Social tab (Social V1) have no Activity tab or
              // header Activity button; Activity is in the accounts menu.
              // Checked before Money so this path costs one probe on wallet home.
              const socialVisible =
                !onActivity &&
                (await Utilities.isElementVisible(
                  this.tabBarSocialButton,
                  500,
                ));
              const moneyVisible =
                !onActivity &&
                !socialVisible &&
                (await Utilities.isElementVisible(this.tabBarMoneyButton, 500));
              return {
                alreadyOnActivity: onActivity,
                isSocialTabVisible: socialVisible,
                isMoneyTabVisible: moneyVisible,
              };
            },
          );
        if (isSocialTabVisible) {
          await this.openActivityFromAccountsMenu();
        } else if (!alreadyOnActivity) {
          if (isMoneyTabVisible) {
            moneyTabWasVisible = true;
          }
          if (moneyTabWasVisible) {
            // A header tap can cover the tab bar before Activity mounts. Money
            // builds have no Activity tab, so return home and use the header.
            await this.openActivityFromWalletHeader();
          } else {
            await Gestures.waitAndTap(this.tabBarActivityButton, {
              timeout: 2_000,
              elemDescription: 'Tab Bar - Activity Button',
              waitForInteractive: true,
            });
          }
        }
        await Assertions.expectElementToBeVisible(
          ActivitiesView.redesignedScreen,
          {
            description: 'Activity View Screen',
            timeout: 5_000,
          },
        );
        await Assertions.expectElementToBeVisible(ActivitiesView.container, {
          description: 'Activity List',
          timeout: 5_000,
        });
      },
      {
        // Header exist-wait (10s) + tap + activity-screen postcondition.
        // A dead-session attempt was observed at ~67s while probing a missing
        // header with no exist-wait. Once that probe is bounded, 60s covers
        // the exist-wait and the Activity screen postcondition.
        // After MM Pay Social Activity, a zombie UiAutomator session can hang
        // then socket-hang-up; recreate once in-process so Playwright attempt 0
        // can finish instead of counting as flaky.
        maxRetries: 15,
        timeout: 60_000,
        description: 'Tap Activity Button',
        recreateSessionOnDeviceHealth: true,
      },
    );
  }

  async tapRewards(): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        await Gestures.waitAndTap(this.tabBarRewardsButton, { timeout: 2000 });
      },
      {
        // Each attempt: ~2.5s (2s tap + 0.5s default delay) + 500ms retry interval ≈ 3s/cycle → ~15 retries within 45s.
        maxRetries: 15,
        timeout: 45000,
        description: 'Tap Rewards Button',
      },
    );
  }

  async tapMoney(): Promise<void> {
    await Gestures.waitAndTap(this.tabBarMoneyButton, {
      elemDescription: 'Tab Bar - Money Button',
      timeout: 5000,
    });
  }

  async tapSocial(): Promise<void> {
    await Gestures.waitAndTap(this.tabBarSocialButton, {
      elemDescription: 'Tab Bar - Social Button',
      timeout: 5000,
    });
  }
}

export default new TabBarComponent();
