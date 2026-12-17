import { test } from '../../framework/fixtures/playwright';
import { Assertions } from '../../framework';
import TimerHelper from '../../framework/TimerHelper';
import { Performance, System } from '../../tags.performance.js';
import { loginToAppPlaywright } from '../../flows/wallet.flow';
import WalletView from '../../page-objects/wallet/WalletView';
import TabBarComponent from '../../page-objects/wallet/TabBarComponent';
import SendView from '../../page-objects/Send/SendView';
import FooterActions from '../../page-objects/Browser/Confirmations/FooterActions';
import ActivitiesView from '../../page-objects/Transactions/ActivitiesView';
import { enableHermesAppProfiling } from '../helpers/appProfiling';

const RECIPIENT_ADDRESS = '0xb1D018BE7a9cFD7AC6c5Cce00835a8F2386173d8';

/* Performance & System test: Send ETH from Account 1 to Account 2 on the same SRP */
test.describe(`${Performance} ${System}`, () => {
  test.setTimeout(5 * 60 * 1000);

  test(
    'Send ETH from Account 1 to Account 2 on the same SRP',
    { tag: '@confirmations-team' },
    async ({ currentDeviceDetails, performanceTracker }) => {
      await loginToAppPlaywright();
      await enableHermesAppProfiling();

      const openSendTimer = new TimerHelper(
        'Send tap → ETH token visible',
        undefined,
        currentDeviceDetails.platform,
      );
      await WalletView.tapWalletSendButton();
      await openSendTimer.measure(async () => {
        await Assertions.expectElementToBeVisible(SendView.ethTokenAssetButton);
      });

      await SendView.selectEthereumToken();
      await SendView.enterAmountViaNumpad('0.00001');
      await SendView.pressContinueButton();
      await SendView.inputRecipientAddress(RECIPIENT_ADDRESS);

      const reviewSendTimer = new TimerHelper(
        'Review tap → Confirmation screen',
        undefined,
        currentDeviceDetails.platform,
      );
      await SendView.pressReviewButton();
      await reviewSendTimer.measure(async () => {
        await FooterActions.waitForConfirmButton();
      });

      await FooterActions.tapConfirmButton();
      await TabBarComponent.tapActivity();

      const confirmSendTimer = new TimerHelper(
        'Activity open → Transaction confirmed',
        undefined,
        currentDeviceDetails.platform,
      );
      await confirmSendTimer.measure(async () => {
        await ActivitiesView.waitForTransactionConfirmed();
      });

      performanceTracker.addTimers(
        openSendTimer,
        reviewSendTimer,
        confirmSendTimer,
      );
    },
  );
});
