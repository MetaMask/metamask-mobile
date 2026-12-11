import {
  Assertions,
  Gestures,
  Matchers,
  type AppiumElement,
} from '../../framework';
import { resolveE2EWaitTimeoutMs } from '../../framework/Constants';
import { PredictPositionsViewSelectorsIDs } from '../../../app/components/UI/Predict/Predict.testIds';

class PredictPositions {
  get container(): Promise<AppiumElement> {
    return Matchers.getElementByID(PredictPositionsViewSelectorsIDs.CONTAINER);
  }

  get backButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      PredictPositionsViewSelectorsIDs.BACK_BUTTON,
    );
  }

  get claimButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(PredictPositionsViewSelectorsIDs.CLAIM_CTA);
  }

  get availableBalanceValue(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      PredictPositionsViewSelectorsIDs.AVAILABLE_BALANCE_VALUE,
    );
  }

  async waitForScreenToDisplay(
    options: { timeout?: number; description?: string } = {},
  ): Promise<void> {
    const {
      timeout = resolveE2EWaitTimeoutMs(20_000),
      description = 'Predict Positions screen should be visible',
    } = options;

    await Assertions.expectElementToBeVisible(this.container, {
      timeout,
      description,
    });
  }

  async tapClaimButton(): Promise<void> {
    await Gestures.waitAndTap(this.claimButton, {
      elemDescription: 'Predict Positions claim winnings button',
    });
  }

  async tapBackButton(): Promise<void> {
    await Gestures.waitAndTap(this.backButton, {
      elemDescription: 'Back button on Predict Positions',
    });
  }

  async expectAvailableBalance(amount: string): Promise<void> {
    await Assertions.expectElementToHaveText(
      this.availableBalanceValue,
      amount,
      {
        description: `Predict available balance should be ${amount}`,
      },
    );
  }

  /**
   * Opens market details for an open position by title text. Prefer this over
   * wallet-home `scrollAndTapPredictionsPosition` — homepage position rows sit
   * below the short scroll budget on Android (MMQA-2676 family).
   */
  async tapOpenPositionByName(
    positionName: string,
    options: { timeout?: number } = {},
  ): Promise<void> {
    const timeout = options.timeout ?? resolveE2EWaitTimeoutMs(20_000);
    await Gestures.waitAndTap(Matchers.getElementByText(positionName), {
      elemDescription: `Predict Positions open position: ${positionName}`,
      timeout,
      waitForInteractive: true,
    });
  }
}

export default new PredictPositions();
