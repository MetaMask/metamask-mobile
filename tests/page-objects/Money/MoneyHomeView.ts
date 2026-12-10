import { MoneyActionButtonRowTestIds } from '../../../app/components/UI/Money/components/MoneyActionButtonRow/MoneyActionButtonRow.testIds';
import { MoneyActivityListTestIds } from '../../../app/components/UI/Money/components/MoneyActivityList/MoneyActivityList.testIds';
import { MoneyActivityLoadingTestIds } from '../../../app/components/UI/Money/components/MoneyActivityLoading/MoneyActivityLoading.testIds';
import { MoneyBalanceSummaryTestIds } from '../../../app/components/UI/Money/components/MoneyBalanceSummary/MoneyBalanceSummary.testIds';
import { MoneyCondensedInfoCardsTestIds } from '../../../app/components/UI/Money/components/MoneyCondensedInfoCards/MoneyCondensedInfoCards.testIds';
import { MoneyEarningsTestIds } from '../../../app/components/UI/Money/components/MoneyEarnings/MoneyEarnings.testIds';
import { MoneyOnboardingCardTestIds } from '../../../app/components/UI/Money/components/MoneyOnboardingCard/MoneyOnboardingCard.testIds';
import { MoneyHomeViewTestIds } from '../../../app/components/UI/Money/Views/MoneyHomeView/MoneyHomeView.testIds';
import Assertions from '../../framework/Assertions';
import type { AppiumElement } from '../../framework/AppiumElement';
import Gestures from '../../framework/Gestures';
import Matchers from '../../framework/Matchers';
import { PlatformDetector } from '../../framework/PlatformLocator';
import type { ScrollContainer } from '../../framework/types';
import Utilities from '../../framework/Utilities';

const MONEY_HOME_LOAD_TIMEOUT_MS = 60_000;
const BALANCE_TEXT_POLL_INTERVAL_MS = 200;

export function parseMoneyBalance(balanceText: string): number {
  const normalized = balanceText.replace(/[^0-9.,-]/gu, '');
  if (!/\d/u.test(normalized)) {
    throw new Error(
      `Unable to parse Money Home balance text "${balanceText}".`,
    );
  }
  const numericValue = Number(normalized.replace(/,/gu, ''));

  if (!Number.isFinite(numericValue)) {
    throw new Error(
      `Unable to parse Money Home balance text "${balanceText}".`,
    );
  }

  return numericValue;
}

class MoneyHomeView {
  // Balance summary elements
  get balance(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyBalanceSummaryTestIds.BALANCE);
  }

  get balancePressable(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE,
    );
  }

  get apy(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyBalanceSummaryTestIds.APY);
  }

  get unavailableBalance(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE,
    );
  }

  get noAccountBalance(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      MoneyBalanceSummaryTestIds.BALANCE_NO_ACCOUNT,
    );
  }

  // Earnings elements
  get earnings(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyEarningsTestIds.CONTAINER);
  }

  get monthlyEarningsLabel(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyEarningsTestIds.MONTHLY_LABEL);
  }

  get monthlyEarningsValue(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyEarningsTestIds.LAST_30_DAYS_VALUE);
  }

  get lifetimeEarningsLabel(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyEarningsTestIds.LIFETIME_LABEL);
  }

  get lifetimeEarningsValue(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyEarningsTestIds.SINCE_INCEPTION_VALUE);
  }

  // Onboarding elements
  get onboardingCardTitle(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyOnboardingCardTestIds.TITLE);
  }

  // Action elements
  get addButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyActionButtonRowTestIds.ADD_BUTTON);
  }

  get sendButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyActionButtonRowTestIds.TRANSFER_BUTTON);
  }

  get transferButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyActionButtonRowTestIds.TRANSFER_BUTTON);
  }

  async expectMoneyHomeVisible(
    timeout = MONEY_HOME_LOAD_TIMEOUT_MS,
  ): Promise<void> {
    await Assertions.expectElementToBeVisible(this.addButton, {
      description: 'Money Home Add action should be visible',
      timeout,
    });
    await this.waitForMoneyAccountReady(timeout);
  }

  // The Money account is created asynchronously on Money screen focus. Either a
  // resolved balance or the balance-unavailable state proves the account now
  // exists, which is all the add/transfer sheets require to render.
  private async waitForMoneyAccountReady(timeout: number): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        // Appium's implicit timeout is session-global. Running these probes in
        // parallel lets each helper overwrite the other's timeout and can pair
        // one selector with the other selector's response.
        const hasBalance = await Utilities.isElementVisible(this.balance);
        const isUnavailable = hasBalance
          ? false
          : await Utilities.isElementVisible(this.unavailableBalance);
        if (!hasBalance && !isUnavailable) {
          throw new Error('Money account not ready yet');
        }
      },
      {
        timeout,
        description: 'Money account should be created (balance resolved)',
      },
    );
  }

  async tapAdd(): Promise<void> {
    await Gestures.waitAndTap(this.addButton, {
      elemDescription: 'Money Home Add button',
    });
  }

  get scrollView(): ScrollContainer {
    return Matchers.scrollContainer(MoneyHomeViewTestIds.SCROLL_VIEW);
  }

  get scrollViewElement(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyHomeViewTestIds.SCROLL_VIEW);
  }

  get activityList(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyActivityListTestIds.CONTAINER);
  }

  get activityLoading(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyActivityLoadingTestIds.CONTAINER);
  }

  get condensedInfoCards(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyCondensedInfoCardsTestIds.CONTAINER);
  }

  async scrollToActivitySection(): Promise<void> {
    await Gestures.scrollToElement(this.activityList, this.scrollView, {
      elemDescription: 'Money home activity section',
      direction: 'down',
    });
  }

  async scrollToTop(maxSwipes = 3): Promise<void> {
    for (let swipe = 0; swipe < maxSwipes; swipe += 1) {
      if (await this.isElementDisplayed(this.balance)) {
        return;
      }
      await Gestures.swipe(this.scrollViewElement, 'down', { percentage: 0.8 });
    }
  }

  async verifyActivityItemLabelAndAmount(
    label: string,
    amount: string,
  ): Promise<void> {
    const labelElement = Matchers.getElementByText(label);
    await Assertions.expectElementToBeVisible(labelElement, {
      description: `Money home activity row "${label}" should be visible`,
      timeout: MONEY_HOME_LOAD_TIMEOUT_MS,
    });
    await Gestures.scrollIntoView(labelElement, { direction: 'down' });
    await Assertions.expectElementToBeVisible(
      Matchers.getElementByText(amount),
      {
        description: `Money home activity row amount "${amount}" should be visible`,
        timeout: MONEY_HOME_LOAD_TIMEOUT_MS,
      },
    );
  }

  async tapActivityItemByLabel(label: string): Promise<void> {
    const labelElement = Matchers.getElementByText(label);
    await Gestures.scrollIntoView(labelElement, { direction: 'down' });
    await Gestures.waitAndTap(labelElement, {
      elemDescription: `Money home activity item "${label}"`,
    });
  }

  async tapTransfer(): Promise<void> {
    await Gestures.waitAndTap(this.transferButton, {
      elemDescription: 'Money Home Transfer button',
    });
  }

  // Readiness checks used during performance measurement
  async waitForEmptyBalanceLoaded(
    timeout = MONEY_HOME_LOAD_TIMEOUT_MS,
  ): Promise<void> {
    const balanceText = await this.waitForBalanceText(timeout);
    const balance = this.parseBalance(balanceText);

    if (balance !== 0) {
      throw new Error(
        `Expected Money Home to resolve an empty balance, received "${balanceText}".`,
      );
    }
  }

  async waitForFundedBalanceLoaded(
    timeout = MONEY_HOME_LOAD_TIMEOUT_MS,
  ): Promise<void> {
    const balanceText = await this.waitForBalanceText(timeout);
    const balance = this.parseBalance(balanceText);

    if (balance <= 0) {
      throw new Error(
        `Expected Money Home to resolve a funded balance, received "${balanceText}".`,
      );
    }
  }

  async waitForApyLoaded(timeout = MONEY_HOME_LOAD_TIMEOUT_MS): Promise<void> {
    await Assertions.expectElementToExist(this.apy, {
      description: 'Money Home APY should be present',
      timeout,
    });
  }

  async waitForEarningsValuesLoaded(
    timeout = MONEY_HOME_LOAD_TIMEOUT_MS,
  ): Promise<void> {
    await Assertions.expectElementToExist(this.lifetimeEarningsValue, {
      description: 'Money Home Lifetime earnings value should be populated',
      timeout,
    });
    await Assertions.expectElementToExist(this.monthlyEarningsValue, {
      description: 'Money Home Monthly earnings value should be populated',
      timeout,
    });
  }

  async waitForActivityLoaded(
    timeout = MONEY_HOME_LOAD_TIMEOUT_MS,
  ): Promise<boolean> {
    if (await this.isElementExisting(this.activityList)) {
      return false;
    }

    // On Android UiAutomator2, MoneyOnboardingCard pushes the activity slot
    // below the viewport in Animated.ScrollView, so it may be clipped from the
    // accessibility hierarchy until scrolled into view. Also, MoneyHomeView
    // omits MoneyActivityList entirely when settled with 0 items, leaving
    // MoneyCondensedInfoCards directly below MoneyEarnings.
    let scrollsPerformed = 0;
    const maxScrolls = 2;

    await Utilities.executeWithRetry(
      async () => {
        if (await this.isElementExisting(this.activityList)) {
          return;
        }
        const isSettling = await this.isElementExisting(this.activityLoading);
        if (isSettling) {
          throw new Error('Money Home activity list is still settling');
        }
        if (
          scrollsPerformed > 0 &&
          (await this.isElementExisting(this.condensedInfoCards))
        ) {
          return;
        }
        if (scrollsPerformed < maxScrolls) {
          await Gestures.swipe(this.scrollViewElement, 'up', {
            percentage: 0.6,
          });
          scrollsPerformed += 1;
        }
        if (await this.isElementExisting(this.activityList)) {
          return;
        }
        if (
          !(await this.isElementExisting(this.activityLoading)) &&
          (await this.isElementExisting(this.condensedInfoCards))
        ) {
          return;
        }
        throw new Error('Money Home activity section not settled yet');
      },
      {
        timeout,
        interval: 300,
        description: 'Money Home activity list should be populated or settled',
      },
    );

    return scrollsPerformed > 0;
  }

  private async isElementExisting(
    elem: Promise<AppiumElement>,
  ): Promise<boolean> {
    try {
      const resolved = await elem;
      return await resolved.unwrap().isExisting();
    } catch {
      return false;
    }
  }

  private async isElementDisplayed(
    elem: Promise<AppiumElement>,
  ): Promise<boolean> {
    try {
      const resolved = await elem;
      return await resolved.isVisible();
    } catch {
      return false;
    }
  }

  // Post-load state assertions
  async expectEarningsSectionVisible(
    timeout = MONEY_HOME_LOAD_TIMEOUT_MS,
  ): Promise<void> {
    await Assertions.expectElementToExist(this.earnings, {
      description: 'Money Home Earnings section should exist',
      timeout,
    });
    await Assertions.expectElementToExist(this.monthlyEarningsLabel, {
      description: 'Money Home Monthly earnings label should exist',
      timeout,
    });
    await Assertions.expectElementToExist(this.lifetimeEarningsLabel, {
      description: 'Money Home Lifetime earnings label should exist',
      timeout,
    });
  }

  async expectEarningsSectionNotVisible(
    timeout = MONEY_HOME_LOAD_TIMEOUT_MS,
  ): Promise<void> {
    await Assertions.expectElementToNotBeVisible(this.earnings, {
      description: 'Money Home Earnings section should not be visible',
      timeout,
    });
    await Assertions.expectElementToNotBeVisible(this.monthlyEarningsLabel, {
      description: 'Money Home Monthly earnings label should not be visible',
      timeout,
    });
    await Assertions.expectElementToNotBeVisible(this.lifetimeEarningsLabel, {
      description: 'Money Home Lifetime earnings label should not be visible',
      timeout,
    });
  }

  async expectOnboardingCardTitleVisible(
    timeout = MONEY_HOME_LOAD_TIMEOUT_MS,
  ): Promise<void> {
    await Assertions.expectElementToExist(this.onboardingCardTitle, {
      description: 'Money onboarding card title should be present',
      timeout,
    });
  }

  async expectSendButtonDisabled(
    timeout = MONEY_HOME_LOAD_TIMEOUT_MS,
  ): Promise<void> {
    await Utilities.waitForElementToBeDisabled(this.sendButton, timeout);
  }

  async expectSendButtonEnabled(
    timeout = MONEY_HOME_LOAD_TIMEOUT_MS,
  ): Promise<void> {
    await Utilities.waitForElementToBeEnabled(this.sendButton, timeout);
  }

  // Balance resolution helpers
  private async waitForBalanceText(timeout: number): Promise<string> {
    const startedAt = Date.now();
    try {
      await Assertions.expectElementToBeVisible(this.balance, {
        description: 'Money Home fresh balance should be visible',
        timeout,
      });
    } catch (error) {
      await this.throwIfBalanceUnavailable();
      throw error;
    }

    const remainingTimeout = Math.max(
      1_000,
      timeout - (Date.now() - startedAt),
    );
    return Utilities.executeWithRetry(
      async () => {
        const text = await this.readResolvedBalanceText();
        if (!text) {
          throw new Error('Money Home balance text is still empty');
        }
        return text;
      },
      {
        timeout: remainingTimeout,
        interval: BALANCE_TEXT_POLL_INTERVAL_MS,
        description: 'Money Home balance text to resolve',
      },
    );
  }

  /**
   * AnimatedBalanceText renders under `BALANCE` with `accessible={false}` when
   * wrapped in `BALANCE_PRESSABLE`, moving the formatted balance string to
   * `BALANCE_PRESSABLE`'s accessibilityLabel (`content-desc` on Android,
   * `label` on iOS). Check `BALANCE_PRESSABLE` first, then fall back to the
   * `BALANCE` element itself for non-animated/non-pressable renders.
   */
  private async readResolvedBalanceText(): Promise<string> {
    const labelAttr = PlatformDetector.isAndroid() ? 'content-desc' : 'label';

    const pressableLabel = await this.readElementAttribute(
      this.balancePressable,
      labelAttr,
    );
    if (pressableLabel) {
      return pressableLabel;
    }

    const balanceText = await this.readElementText(this.balance);
    if (balanceText) {
      return balanceText;
    }

    return this.readElementAttribute(this.balance, labelAttr);
  }

  private async readElementAttribute(
    elem: Promise<AppiumElement>,
    attribute: string,
  ): Promise<string> {
    try {
      const el = await elem;
      return (await el.getAttribute(attribute))?.trim() ?? '';
    } catch {
      return '';
    }
  }

  private async readElementText(elem: Promise<AppiumElement>): Promise<string> {
    try {
      return (await Utilities.getElementText(elem)).trim();
    } catch {
      return '';
    }
  }

  private async throwIfBalanceUnavailable(): Promise<void> {
    const [isUnavailable, hasNoAccount] = await Promise.all([
      Utilities.isElementVisible(this.unavailableBalance),
      Utilities.isElementVisible(this.noAccountBalance),
    ]);

    if (isUnavailable) {
      throw new Error(
        'Money Home balance request resolved without a fresh balance.',
      );
    }

    if (hasNoAccount) {
      throw new Error('Money Home did not create or select a Money account.');
    }
  }

  private parseBalance(balanceText: string): number {
    return parseMoneyBalance(balanceText);
  }
}

export default new MoneyHomeView();
