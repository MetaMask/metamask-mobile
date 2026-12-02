import { Assertions, Utilities } from '../framework';
import { withImplicitWait } from '../framework/AppiumUtilities';
import TransactionPayConfirmation from '../page-objects/Confirmation/TransactionPayConfirmation';
import FooterActions from '../page-objects/Browser/Confirmations/FooterActions';
import PredictHome from '../page-objects/Predict/PredictHome';
import TabBarComponent from '../page-objects/wallet/TabBarComponent';
import WalletActionsBottomSheet from '../page-objects/wallet/WalletActionsBottomSheet';

/**
 * Opens Predict Home from wallet via Trade actions.
 * Prefer this over homepage Predictions-section scroll — the section can sit
 * below the short scroll budget or under the tab bar after returning from
 * market details (same shape as openPerpsHomeFromWallet).
 */
export const openPredictHomeFromWallet = async (
  options: { description?: string } = {},
): Promise<void> => {
  await TabBarComponent.tapActions();
  await WalletActionsBottomSheet.tapPredictButton();
  await PredictHome.waitForScreenToDisplay({
    description: options.description ?? 'Predict home should be visible',
  });
};

export const openPredictWithdrawPayConfirmation = async (): Promise<void> => {
  await openPredictHomeFromWallet();
  await PredictHome.expectPrimaryValueVisible();

  await Utilities.executeWithRetry(
    async () => {
      await PredictHome.tapWithdraw();
      await Assertions.expectElementToBeVisible(
        TransactionPayConfirmation.keyboardContainer,
        {
          description: 'Predict withdraw confirmation should be visible',
          timeout: 5000,
        },
      );
    },
    {
      description: 'Open Predict withdraw confirmation',
      interval: 1000,
      timeout: 30000,
    },
  );
};

/**
 * Legacy Safe Predict withdraw (disablePay / withdraw-any-token off).
 *
 * After Done, review chrome can lag: TotalRow may stay on a skeleton (no
 * `total` / `receive` testID) while pay loading settles, or Done may not have
 * left the keypad stage. Re-tap Done while the continue control still exists,
 * then accept total, receive, or confirm-button in the hierarchy before the
 * enabled confirm poll. Use the same 60s budget as Safe gas-fee-token enable
 * (`usePredictWithdrawGasFeeToken`) — CI sometimes needs >30s under load.
 */
export const confirmLegacyPredictWithdraw = async (
  amount = '5',
  confirmTimeoutMs = 60_000,
): Promise<void> => {
  await TransactionPayConfirmation.enterAmountAndContinue(amount);

  await Utilities.executeWithRetry(
    async () =>
      withImplicitWait(300, async () => {
        const keyboardStillOpen = await (
          await TransactionPayConfirmation.keyboardContinueButton
        )
          .unwrap()
          .isExisting();
        if (keyboardStillOpen) {
          await TransactionPayConfirmation.tapKeyboardContinueButton({
            timeout: 5_000,
          });
        }

        const totalExists = await (await TransactionPayConfirmation.total)
          .unwrap()
          .isExisting();
        if (totalExists) {
          return;
        }

        const receiveExists = await (await TransactionPayConfirmation.receive)
          .unwrap()
          .isExisting();
        if (receiveExists) {
          return;
        }

        const confirmExists = await (await FooterActions.confirmButton)
          .unwrap()
          .isExisting();
        if (confirmExists) {
          return;
        }

        throw new Error(
          'Predict withdraw review not ready after amount commit (no total/receive/confirm-button)',
        );
      }),
    {
      timeout: confirmTimeoutMs,
      interval: 1000,
      description: 'Predict withdraw review after amount commit',
    },
  );

  await FooterActions.tapConfirmButton(confirmTimeoutMs);
};
