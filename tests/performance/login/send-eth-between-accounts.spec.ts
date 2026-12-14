import { test } from '../../framework/fixtures/playwright';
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
        'Open Send flow and select ETH',
        undefined,
        currentDeviceDetails.platform,
      );
      await openSendTimer.measure(async () => {
        await WalletView.tapWalletSendButton();
        await SendView.selectEthereumToken();
      });

      const reviewSendTimer = new TimerHelper(
        'Enter amount, recipient, and open Send review',
        undefined,
        currentDeviceDetails.platform,
      );
      await reviewSendTimer.measure(async () => {
        await SendView.enterAmountViaNumpad('0.00001');
        await SendView.pressContinueButton();
        await SendView.inputRecipientAddress(RECIPIENT_ADDRESS);
        await SendView.pressReviewButton();
      });

      const confirmSendTimer = new TimerHelper(
        'Confirm ETH send and wait for transaction confirmation',
        undefined,
        currentDeviceDetails.platform,
      );
      await confirmSendTimer.measure(async () => {
        await FooterActions.tapConfirmButton();
        await TabBarComponent.tapActivity();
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
