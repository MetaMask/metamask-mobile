import { Mockttp } from 'mockttp';
import { test as appiumTest } from '../../../framework/fixtures/playwright/index.js';
import { withFixtures } from '../../../framework/fixtures/FixtureHelper.js';
import FixtureBuilder from '../../../framework/fixtures/FixtureBuilder.js';
import {
  PREDEFINED_TOKENS,
  type TokenHolding,
} from '../../../framework/fixtures/mmpay-token-holdings-registry.js';
import { SmokeConfirmations } from '../../../tags.js';
import {
  dismissToWalletHomePlaywright,
  loginToAppPlaywright,
  waitForWalletHomePlaywright,
} from '../../../flows/wallet.flow.js';
import { resolveE2EWaitTimeoutMs } from '../../../framework/Constants.js';
import { Assertions } from '../../../framework/index.js';
import TransactionPayConfirmation from '../../../page-objects/Confirmation/TransactionPayConfirmation.js';
import PayWithModal from '../../../page-objects/Confirmation/PayWithModal.js';
import PayWithModalTokenPicker from '../../../page-objects/Confirmation/PayWithModalTokenPicker.js';
import FooterActions from '../../../page-objects/Browser/Confirmations/FooterActions.js';
import TabBarComponent from '../../../page-objects/wallet/TabBarComponent.js';
import WalletActionsBottomSheet from '../../../page-objects/wallet/WalletActionsBottomSheet.js';
import PredictHome from '../../../page-objects/Predict/PredictHome.js';
import ActivitiesView from '../../../page-objects/Transactions/ActivitiesView.js';
import ActivityDetails from '../../../page-objects/Transactions/ActivityDetails.js';
import { setupRemoteFeatureFlagsMock } from '../../../api-mocking/helpers/remoteFeatureFlagsHelper.js';
import { predictDepositFlags } from '../../../api-mocking/mock-responses/pay/feature-flag-mocks.js';
import { PREDICT_DEPOSIT_MOCKS } from '../../../api-mocking/mock-responses/pay/predict-deposit-mocks.js';
import { applyTokenHoldingsMocks } from '../../../api-mocking/mock-responses/pay/holdings-mocks.js';

const PREDICT_HOLDINGS: TokenHolding[] = [
  { ...PREDEFINED_TOKENS.ETHEREUM.USDC, amount: '500' },
  { ...PREDEFINED_TOKENS.ETHEREUM.ETH, amount: '1' },
  // Keep these to have fiat rates to be available
  { ...PREDEFINED_TOKENS.POLYGON.POL, amount: '0' },
  { ...PREDEFINED_TOKENS.POLYGON.PUSD, amount: '0' },
];

// Skipped on all platforms: opening the Predict deposit Activity details
// crashes the app with "Invalid CAIP account ID".
appiumTest.describe.skip(SmokeConfirmations('MM Pay - Predict deposit'), () => {
  appiumTest.describe.configure({ timeout: 250_000 });

  appiumTest(
    'deposits $50 with Mainnet USDC, verifies the MM Pay quote, confirms the transaction, and sees it in predict activity',
    async ({ driver: _driver, currentDeviceDetails }) => {
      await withFixtures(
        {
          fixture: new FixtureBuilder()
            .withPolygon()
            .withDisabledSmartTransactions()
            .withTokenHoldings(PREDICT_HOLDINGS)
            .build(),
          currentDeviceDetails,
          restartDevice: true,
          disableLocalNodes: true,
          testSpecificMock: async (mockServer: Mockttp) => {
            await setupRemoteFeatureFlagsMock(
              mockServer,
              predictDepositFlags(),
            );
            await applyTokenHoldingsMocks(mockServer, PREDICT_HOLDINGS);
            await PREDICT_DEPOSIT_MOCKS(mockServer);
          },
        },
        async () => {
          await loginToAppPlaywright({ scenarioType: 'e2e' });

          await TabBarComponent.tapActions();
          await WalletActionsBottomSheet.tapPredictButton();
          await PredictHome.waitForScreenToDisplay({
            description: 'Predict home should be visible',
          });
          await PredictHome.tapAddFunds();

          await TransactionPayConfirmation.expectKeyboardLoaded();
          await TransactionPayConfirmation.expectPayWithRowLoaded();
          await TransactionPayConfirmation.tapPayWithRow();

          await PayWithModal.tapOtherAssets();
          await PayWithModalTokenPicker.tapAssetOnNetwork('USDC', '0x1');

          await TransactionPayConfirmation.enterAmountAndContinue('50');
          await TransactionPayConfirmation.verifyTransactionFeeVisible();
          await FooterActions.tapConfirmAndExpectConfirmationUnmount();

          await PredictHome.tapBackButton();
          // Android may leave nested Predict nav after back; mirror pay withdraw.
          if (currentDeviceDetails.platform === 'android') {
            await dismissToWalletHomePlaywright(
              resolveE2EWaitTimeoutMs(30_000),
            );
          } else {
            await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(20_000));
          }
          await TabBarComponent.tapActivity();

          await ActivitiesView.tapTypeFilterChip();
          await ActivitiesView.tapTypeFilterOption('predictions');

          await ActivitiesView.tapOnActivityItemByLabel('Account funded');

          await Assertions.expectElementToBeVisible(ActivityDetails.screen, {
            description: 'Activity details screen should be visible',
          });

          await ActivityDetails.verifyStatus('Confirmed');
        },
      );
    },
  );
});
