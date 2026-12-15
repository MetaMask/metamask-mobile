import { Assertions, PlatformDetector, Utilities } from '../framework';
import { withImplicitWait } from '../framework/AppiumUtilities';
import { resolveE2EWaitTimeoutMs } from '../framework/Constants';
import TransactionPayConfirmation from '../page-objects/Confirmation/TransactionPayConfirmation';
import FooterActions from '../page-objects/Browser/Confirmations/FooterActions';
import PredictHome from '../page-objects/Predict/PredictHome';
import PredictPositions from '../page-objects/Predict/PredictPositions';
import TabBarComponent from '../page-objects/wallet/TabBarComponent';
import WalletActionsBottomSheet from '../page-objects/wallet/WalletActionsBottomSheet';
import {
  dismissToWalletHomePlaywright,
  waitForWalletHomePlaywright,
} from './wallet.flow';
import {
  logSentinelMockDiagnosticsBeforeConfirm,
  resetSentinelMockDiagnostics,
} from '../api-mocking/mock-request-log';
import {
  attachPredictWithdrawReviewFailureDiagnostics,
  logPredictWithdrawReviewAttempt,
} from './predict-withdraw-diagnostics';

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

/**
 * Opens Predict Positions from wallet via Trade -> Predict Home -> Positions.
 * Prefer this over wallet-home Predictions-section scroll (MMQA-2676).
 */
export const openPredictPositionsFromWallet = async (
  options: { homeDescription?: string; positionsDescription?: string } = {},
): Promise<void> => {
  await openPredictHomeFromWallet({
    description: options.homeDescription,
  });
  await PredictHome.tapPositions();
  await PredictPositions.waitForScreenToDisplay({
    description: options.positionsDescription,
  });
};

/**
 * Leaves Predict Home and settles on wallet home.
 * Nested Predict chrome can linger on Android after home back (L50), so
 * Android uses `dismissToWalletHomePlaywright` (~30s) while iOS keeps
 * `waitForWalletHomePlaywright` (~20s).
 */
export const returnToWalletHomeFromPredictHome = async (): Promise<void> => {
  await PredictHome.tapBackButton();
  if (PlatformDetector.isAndroid()) {
    await dismissToWalletHomePlaywright(resolveE2EWaitTimeoutMs(30_000));
  } else {
    await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(20_000));
  }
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
 * then require `total`, `receive`, or a non-skeleton `total-row` /
 * `receive-row` before the enabled confirm poll.
 *
 * Do not treat `confirm-button` presence alone as ready — CustomAmountConfirm
 * mounts it while still disabled (ShowTotals pending / gas-fee-token check /
 * blocking alerts). Safe gas-fee-token enable
 * (`usePredictWithdrawGasFeeToken`) uses the same 60s budget.
 */
export const confirmLegacyPredictWithdraw = async (
  amount = '5',
  confirmTimeoutMs = 60_000,
): Promise<void> => {
  resetSentinelMockDiagnostics();
  await TransactionPayConfirmation.enterAmountAndContinue(amount);

  let attempt = 0;
  try {
    await Utilities.executeWithRetry(
      async () =>
        withImplicitWait(300, async () => {
          attempt += 1;
          await logPredictWithdrawReviewAttempt(attempt);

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

          // Android often omits empty `total` Text nodes; durable chrome is the
          // parent row once the skeleton is gone.
          const skeletonExists = await (
            await TransactionPayConfirmation.totalRowSkeleton
          )
            .unwrap()
            .isExisting();
          if (!skeletonExists) {
            const totalRowExists = await (
              await TransactionPayConfirmation.totalRow
            )
              .unwrap()
              .isExisting();
            if (totalRowExists) {
              return;
            }

            const receiveRowExists = await (
              await TransactionPayConfirmation.receiveRow
            )
              .unwrap()
              .isExisting();
            if (receiveRowExists) {
              return;
            }
          }

          throw new Error(
            'Predict withdraw review not ready after amount commit (no total/receive/row)',
          );
        }),
      {
        timeout: confirmTimeoutMs,
        interval: 1000,
        description: 'Predict withdraw review after amount commit',
      },
    );
  } catch (error) {
    await attachPredictWithdrawReviewFailureDiagnostics();
    throw error;
  }

  logSentinelMockDiagnosticsBeforeConfirm();
  await FooterActions.tapConfirmButton(confirmTimeoutMs);
};
