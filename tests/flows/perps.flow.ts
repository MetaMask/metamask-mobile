import { Assertions, Gestures, Matchers, Utilities } from '../framework';
import { computeProLimitPriceForPercentPreset } from '../helpers/perps/perps-smoke-helpers';
import { PerpsOrderViewSelectorsIDs } from '../../app/components/UI/Perps/Perps.testIds';
import { PostTradeShareBottomSheetSelectorsIDs } from '../../app/components/Views/SocialLeaderboard/PostTradeShareBottomSheet/PostTradeShareBottomSheet.testIds';
import PerpsHomeView from '../page-objects/Perps/PerpsHomeView';
import PerpsMarketDetailsView from '../page-objects/Perps/PerpsMarketDetailsView';
import PerpsMarketListView from '../page-objects/Perps/PerpsMarketListView';
import PerpsModeSelectionBottomSheet from '../page-objects/Perps/PerpsModeSelectionBottomSheet';
import PerpsOnboarding from '../page-objects/Perps/PerpsOnboarding';
import PerpsOrderView from '../page-objects/Perps/PerpsOrderView';
import PerpsProMarketView from '../page-objects/Perps/PerpsProMarketView';
import TransactionPayConfirmation from '../page-objects/Confirmation/TransactionPayConfirmation';
import TabBarComponent from '../page-objects/wallet/TabBarComponent';
import WalletActionsBottomSheet from '../page-objects/wallet/WalletActionsBottomSheet';

/** Presence probe for optional Perps UI (tutorial / tooltip). Keep short — smoke fixtures pre-grant notifications and usually skip GTM. */
const PERPS_OPTIONAL_UI_PROBE_MS = 1_000;
const PERPS_GTM_MODAL_FALLBACK_WAIT_MS = 10_000;

/**
 * Resolves whether the Perps GTM onboarding tutorial should be handled.
 * Uses feature flags when available; otherwise polls the tutorial for up to 10s.
 */
export const resolvePerpsGtmOnboardingModalEnabled = async (
  productionFeatureFlags: Record<string, unknown> | null,
): Promise<boolean> => {
  const flagsSayEnabled =
    productionFeatureFlags != null &&
    (
      productionFeatureFlags.perpsPerpGtmOnboardingModalEnabled as {
        enabled?: boolean;
      }
    )?.enabled === true;

  if (flagsSayEnabled) {
    return true;
  }

  // Flags missing or disabled — tutorial may still appear; detect in UI.
  try {
    await Assertions.expectElementToBeVisible(PerpsOnboarding.tutorialTitle, {
      timeout: PERPS_GTM_MODAL_FALLBACK_WAIT_MS,
      description: 'Perps GTM onboarding tutorial',
    });
    return true;
  } catch {
    return false;
  }
};

/**
 * Skips the Perps onboarding tutorial when it is on screen. No-op if not shown.
 */
export const dismissPerpsOnboardingTutorialIfPresent =
  async (): Promise<void> => {
    if (
      !(await Utilities.isElementVisible(
        PerpsOnboarding.skipButton,
        PERPS_OPTIONAL_UI_PROBE_MS,
      ))
    ) {
      return;
    }

    try {
      await Gestures.waitAndTap(PerpsOnboarding.skipButton, {
        checkForDisplayed: true,
        checkEnabled: true,
        timeout: 10_000,
      });
      await Assertions.expectElementToNotBeVisible(PerpsOnboarding.skipButton, {
        timeout: 10_000,
        description: 'Perps onboarding skip button should close',
      });
    } catch {
      // Tutorial shown but dismiss failed — leave for caller / next attempt.
    }
  };

/**
 * Completes the one-time "Choose how you trade" chooser with Lite when shown.
 * Trade → Perps opens it when perpsProModeEnabled is on and no selection is
 * stored; app data is wiped per test, so this fires on every SmokePerps run.
 * Pro specs select a market in Lite first, then switch via
 * switchToPerpsProMode(). No-op (short probe) when pro mode is disabled.
 */
export const completePerpsModeSelectionIfPresent = async (): Promise<void> => {
  if (
    !(await PerpsModeSelectionBottomSheet.isChooserPresent(
      PERPS_OPTIONAL_UI_PROBE_MS,
    ))
  ) {
    return; // Chooser not shown.
  }

  // Throws on failure: callers run this inside executeWithRetry, which
  // re-enters the whole Trade → Perps path for the next attempt.
  await PerpsModeSelectionBottomSheet.selectLiteMode();
};

/**
 * Dismisses the post-order "Turn on notifications" bottom sheet when shown.
 * Blocks navigation until closed (first successful perps order with push disabled).
 * Smoke specs that set `PERPS_SMOKE_PERMISSIONS` should no-op within the short probe.
 */
export const dismissPerpsNotificationTooltipIfPresent =
  async (): Promise<void> => {
    const turnOnEl = Matchers.getElementByID(
      PerpsOrderViewSelectorsIDs.TURN_ON_NOTIFICATION_BUTTON,
    );
    if (
      !(await Utilities.isElementVisible(turnOnEl, PERPS_OPTIONAL_UI_PROBE_MS))
    ) {
      return;
    }

    try {
      await Gestures.waitAndTap(turnOnEl, {
        checkForDisplayed: true,
        timeout: 10_000,
      });
      await Assertions.expectElementToNotBeVisible(turnOnEl, {
        timeout: 10_000,
        description: 'Perps notification tooltip should close',
      });
    } catch {
      // Tooltip shown but dismiss failed — leave for caller / next attempt.
    }
  };

/**
 * Social V1 opens the post-trade share sheet ("Order complete") over market
 * details after a market order fills. Close it so the test continues on
 * market details.
 */
export const dismissPostTradeShareSheetIfPresent = async (): Promise<void> => {
  // Probe the close button: a probe on the sheet container did not find the
  // open sheet on the Android emulator.
  const closeButton = Matchers.getElementByID(
    PostTradeShareBottomSheetSelectorsIDs.CLOSE_BUTTON,
  );
  if (
    !(await Utilities.isElementVisible(closeButton, PERPS_OPTIONAL_UI_PROBE_MS))
  ) {
    return;
  }
  await Gestures.waitAndTap(closeButton, {
    elemDescription: 'Post-trade share sheet close button',
  });
  await Assertions.expectElementToNotBeVisible(
    Matchers.getElementByID(PostTradeShareBottomSheetSelectorsIDs.CLOSE_BUTTON),
    { description: 'Post-trade share sheet should close' },
  );
};

/**
 * Checks if the position is open by checking if the close button is visible.
 * @returns {Promise<boolean>} True if the position is open, false otherwise.
 */
export const isPositionOpen = async (timeout = 5000): Promise<boolean> =>
  Utilities.isElementVisible(PerpsMarketDetailsView.closeButton, timeout);

export const waitForPositionOpen = async (
  timeout = 20000,
  interval = 1000,
): Promise<void> => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await isPositionOpen()) return;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  throw new Error(`Position not open after ${timeout}ms`);
};

/**
 * Checks if the place order button is visible.
 * @returns {Promise<boolean>} True if the place order button is visible.
 */
export const isPlaceOrderButtonVisible = async (): Promise<boolean> =>
  Utilities.isElementVisible(PerpsOrderView.placeOrderButton, 5000);

/**
 * Waits for the order screen to be visible.
 * @param timeout - The timeout in milliseconds.
 * @param interval - The interval in milliseconds.
 * @returns {Promise<void>} Resolves when the order screen is visible.
 */
export const waitForOrderScreenVisible = async (
  timeout = 45000,
  interval = 1000,
): Promise<void> => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await isPlaceOrderButtonVisible()) return;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  throw new Error(`Order screen not visible after ${timeout}ms`);
};

/**
 * Opens Perps from the wallet and waits until the Perps home search control is
 * visible.
 *
 * Uses Trade → Perps (same actions-sheet entry as Predict withdraw / deposit
 * smokes). Unlike Predict, the Perps button is gated by the one-time Lite/Pro
 * chooser when perpsProModeEnabled is on and no selection is stored — completed
 * with Lite here; Pro callers switch afterwards via switchToPerpsProMode().
 * Homepage Perps section scroll alone is insufficient: AB placement and
 * deferred mount can leave the section below a short scroll budget, so #37617
 * retries kept repeating the same 2-scroll miss
 * (`Element not found within scroll limit of 2 scrolls`).
 */
export const openPerpsHomeFromWallet = async (): Promise<void> => {
  await Utilities.executeWithRetry(
    async () => {
      if (
        await Utilities.isElementVisible(
          PerpsMarketListView.homeSearchToggle,
          1_000,
        )
      ) {
        return;
      }

      await TabBarComponent.tapActions();
      await WalletActionsBottomSheet.tapPerpsButton();
      await completePerpsModeSelectionIfPresent();
      await dismissPerpsOnboardingTutorialIfPresent();
      await Assertions.expectElementToBeVisible(
        PerpsMarketListView.homeSearchToggle,
        {
          description: 'Perps home search control is visible',
          timeout: 10_000,
        },
      );
    },
    {
      timeout: 60_000,
      interval: 1_000,
      description: 'open Perps home from wallet',
      elemDescription: 'Perps home search control',
    },
  );
};

export type PerpsPositionDirection = 'long' | 'short';

export type PerpsLimitPricePreset = 'Mid' | 'Bid' | 'Ask' | number;

/**
 * Opens Perps from the wallet home, selects a watchlist market, and taps Long/Short.
 */
export const navigateToPerpsOrderEntry = async (
  symbol: string,
  direction: PerpsPositionDirection,
): Promise<void> => {
  await openPerpsHomeFromWallet();
  await PerpsMarketListView.selectMarketAndTapOrderSide(symbol, direction);
};

/**
 * Opens Perps from the wallet home and taps the Withdraw CTA, retrying until the
 * MetaMask Pay custom-amount confirmation is reached. The first tap can land
 * while Perps is still settling; reaching this confirmation (instead of the
 * legacy PerpsWithdrawView) is what proves the withdraw-to-any-token flow.
 *
 * Requires the `confirmations_pay_post_quote` → `perpsWithdraw` flag enabled.
 */
export const openPerpsWithdrawPayConfirmation = async (): Promise<void> => {
  await openPerpsHomeFromWallet();
  await dismissPerpsOnboardingTutorialIfPresent();
  await PerpsHomeView.waitForWithdrawButton();

  await Utilities.executeWithRetry(
    async () => {
      // Idempotent guard: a previous tap may already have opened the
      // confirmation while it was still settling — re-tapping would dismiss it.
      if (
        await Utilities.isElementVisible(
          TransactionPayConfirmation.keyboardContainer,
          1500,
        )
      ) {
        return;
      }
      await PerpsHomeView.tapVisibleWithdrawButton();
      await Assertions.expectElementToBeVisible(
        TransactionPayConfirmation.keyboardContainer,
        {
          description:
            'MetaMask Pay withdraw confirmation reached after tapping Withdraw',
          timeout: 15000,
        },
      );
    },
    { interval: 1000, timeout: 30000 },
  );
};

/**
 * Navigates to order entry, selects Limit, applies a price preset, confirms, and places the order.
 */
export const placeLimitOrderAtPreset = async (
  symbol: string,
  direction: PerpsPositionDirection,
  preset: PerpsLimitPricePreset = 'Mid',
): Promise<void> => {
  await navigateToPerpsOrderEntry(symbol, direction);
  await waitForOrderScreenVisible();
  await PerpsOrderView.openOrderTypeSelector();
  await PerpsOrderView.selectLimitOrderType();

  if (typeof preset === 'number') {
    await PerpsOrderView.setLimitPricePresetPercent(preset);
  } else if (preset === 'Mid') {
    await PerpsOrderView.setLimitPricePreset(preset);
  } else {
    await PerpsOrderView.setLimitPricePresetNamed(preset);
  }

  await PerpsOrderView.confirmLimitPrice();
  await PerpsOrderView.tapPlaceOrderButton();
  await dismissPerpsNotificationTooltipIfPresent();
  await PerpsMarketDetailsView.waitForScreenReady();
  await PerpsMarketDetailsView.expectCompactOpenOrderVisible({ direction });
};

/**
 * Taps Place order on the order screen, closes the optional post-order sheets
 * and waits for market details to show the open position.
 */
export const placeOrderAndWaitForOpenPosition = async (): Promise<void> => {
  await PerpsOrderView.tapPlaceOrderButton();
  // The share sheet sits over the notification tooltip; a tooltip tap while
  // the sheet is open can land on the sheet and open Activity instead.
  await dismissPostTradeShareSheetIfPresent();
  await dismissPerpsNotificationTooltipIfPresent();
  await PerpsMarketDetailsView.waitForScreenReady();
  await PerpsMarketDetailsView.expectClosePositionButtonVisible();
};

export const openPosition = async (
  symbol: string,
  direction: PerpsPositionDirection,
): Promise<void> => {
  await navigateToPerpsOrderEntry(symbol, direction);
  // Wait for order screen + fees row before tap
  await waitForOrderScreenVisible();
  await PerpsOrderView.waitForFeesReady();
  await placeOrderAndWaitForOpenPosition();
};

/**
 * From Perps home (Lite mode), switches to Pro mode and waits for the Pro view.
 * Handles the optional mode-selection bottom sheet confirmation.
 */
export const switchToPerpsProMode = async (): Promise<void> => {
  await PerpsProMarketView.switchToProMode();
};

/**
 * Opens Perps from the wallet home, selects the market in Lite, then switches
 * to Pro. Selecting first avoids landing on the default Pro market (BTC) and
 * trying to tap a list row that is not on screen.
 */
export const navigateToPerpsProEntry = async (
  symbol: string,
): Promise<void> => {
  await openPerpsHomeFromWallet();
  await dismissPerpsOnboardingTutorialIfPresent();
  await PerpsMarketListView.selectMarket(symbol);
  await switchToPerpsProMode();
  await PerpsProMarketView.waitForProViewReady();
};

/**
 * Places a market order in Pro mode and waits for the position to appear in
 * the Pro positions panel.
 */
export const openPositionInPro = async (
  symbol: string,
  direction: PerpsPositionDirection,
): Promise<void> => {
  await PerpsProMarketView.selectDirection(direction);
  await PerpsProMarketView.enterSize('500');
  await PerpsProMarketView.waitForFeesReady();
  await PerpsProMarketView.tapPlaceOrderButton();
  await dismissPerpsNotificationTooltipIfPresent();
  await PerpsProMarketView.waitForPositionRow(symbol);
};

/**
 * Places a limit order at Mid price in Pro mode and verifies the order row
 * appears in the Orders tab of the Pro positions panel.
 */
export const placeLimitOrderInPro = async (
  symbol: string,
  direction: PerpsPositionDirection,
  preset: PerpsLimitPricePreset = 'Mid',
): Promise<void> => {
  await PerpsProMarketView.selectDirection(direction);
  await PerpsProMarketView.enterSize('500');
  await PerpsProMarketView.tapOrderTypeButton();
  await PerpsProMarketView.selectLimitOrderType();

  if (preset === 'Mid') {
    await PerpsProMarketView.tapMidPriceButton();
  } else if (typeof preset === 'number') {
    await PerpsProMarketView.enterLimitPrice(
      computeProLimitPriceForPercentPreset(preset),
    );
  }

  await PerpsProMarketView.tapPlaceOrderButton();
  await dismissPerpsNotificationTooltipIfPresent();
  await PerpsProMarketView.tapOrdersTab();
  await PerpsProMarketView.waitForOrderRow(symbol, 0);
};
