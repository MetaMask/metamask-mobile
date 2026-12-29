import { Mockttp } from 'mockttp';
import { PerpsMarketBalanceActionsSelectorsIDs } from '../../../app/components/UI/Perps/Perps.testIds.js';
import { setupRemoteFeatureFlagsMock } from '../../api-mocking/helpers/remoteFeatureFlagsHelper.js';
import Assertions from '../../framework/Assertions.js';
import Gestures from '../../framework/Gestures.js';
import Matchers from '../../framework/Matchers.js';
import Utilities from '../../framework/Utilities.js';
import FixtureBuilder from '../../framework/fixtures/FixtureBuilder.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { TestSuiteParams } from '../../framework/types.js';
import {
  PREDEFINED_TOKENS,
  type TokenHolding,
} from '../../framework/fixtures/mmpay-token-holdings-registry.js';
import TransactionPayConfirmation from '../../page-objects/Confirmation/TransactionPayConfirmation.js';
import { beginPerpsSmokeTestPlaywright } from '../../helpers/perps/perps-smoke-helpers.js';
import { perpsDepositFlags } from '../../api-mocking/mock-responses/pay/feature-flag-mocks.js';
import { PERPS_DEPOSIT_MOCKS } from '../../api-mocking/mock-responses/pay/perps-deposit-mocks.js';
import { applyTokenHoldingsMocks } from '../../api-mocking/mock-responses/pay/holdings-mocks.js';
import PerpsE2EModifiers from '../../helpers/perps/perps-modifiers.js';
import PerpsDepositView from '../../page-objects/Perps/PerpsDepositView.js';
import PerpsHomeView from '../../page-objects/Perps/PerpsHomeView.js';
import ToastModal from '../../page-objects/wallet/ToastModal.js';
import WalletView from '../../page-objects/wallet/WalletView.js';
import { SmokePerps } from '../../tags.js';

const PERPS_HOLDINGS: TokenHolding[] = [
  { ...PREDEFINED_TOKENS.ETHEREUM.USDC, amount: '500' },
  { ...PREDEFINED_TOKENS.ETHEREUM.ETH, amount: '1' },
  { ...PREDEFINED_TOKENS.ARBITRUM.USDC, amount: '0' },
  { ...PREDEFINED_TOKENS.ARBITRUM.ETH, amount: '0' },
];

appiumTest.describe(
  SmokePerps('Perps - Add funds (has funds, not first time)'),
  () => {
    appiumTest(
      'deposits $80 from Add funds and verifies updated balance',
      async ({ driver: _driver, currentDeviceDetails }) => {
        await withFixtures(
          {
            fixture: new FixtureBuilder()
              .withPerpsProfile('no-positions')
              .withPerpsFirstTimeUser(false)
              .withDisabledSmartTransactions()
              .withNetworkController({
                type: 'rpc',
                chainId: '0xa4b1',
                rpcUrl: 'https://arb1.arbitrum.io/rpc',
                nickname: 'Arbitrum One',
                ticker: 'ETH',
              })
              .withTokenHoldings(PERPS_HOLDINGS)
              .withDetectedGeolocation('FR')
              .build(),
            restartDevice: true,
            currentDeviceDetails,
            testSpecificMock: async (mockServer: Mockttp) => {
              await setupRemoteFeatureFlagsMock(
                mockServer,
                perpsDepositFlags(),
              );
              await applyTokenHoldingsMocks(mockServer, PERPS_HOLDINGS);
              await PERPS_DEPOSIT_MOCKS(mockServer);
            },
            useCommandQueueServer: true,
          },
          async ({ commandQueueServer }: TestSuiteParams) => {
            if (!commandQueueServer) {
              throw new Error('Command queue server not found');
            }

            await beginPerpsSmokeTestPlaywright();

            await WalletView.scrollAndTapPerpsSection();
            await PerpsHomeView.tapExploreCryptoIfVisible();

            const addFundsButton = Matchers.getElementByID(
              PerpsMarketBalanceActionsSelectorsIDs.ADD_FUNDS_BUTTON,
            );
            const balanceValueElement = Matchers.getElementByID(
              PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE,
            );

            await Utilities.executeWithRetry(
              async () => {
                const isAddFundsVisible = await Utilities.isElementVisible(
                  addFundsButton,
                  2000,
                );
                if (!isAddFundsVisible) {
                  throw new Error('Perps Add funds CTA is not visible yet');
                }
              },
              { interval: 1000, timeout: 20000 },
            );

            const initialBalanceText =
              (await Utilities.getElementText(balanceValueElement)) || '0';
            const initialBalance =
              parseFloat(initialBalanceText.replace(/[^0-9.-]/g, '')) || 0;

            await Utilities.executeWithRetry(
              async () => {
                await Gestures.waitAndTap(addFundsButton, {
                  elemDescription: 'Perps Add Funds Button',
                });
                await Assertions.expectElementToBeVisible(
                  PerpsDepositView.amountInput,
                  {
                    description:
                      'Deposit amount input visible after tapping Add funds',
                    timeout: 5000,
                  },
                );
              },
              { interval: 1000, timeout: 30000 },
            );

            await Assertions.expectElementToNotBeVisible(
              ToastModal.designSystemContainer,
              {
                description: 'No toast visible before entering amount',
                timeout: 10000,
              },
            );

            await PerpsDepositView.expectLoaded();
            await PerpsDepositView.focusAmount();
            await PerpsDepositView.typeUSD('80');
            await PerpsDepositView.tapContinue();
            await TransactionPayConfirmation.verifyTransactionFeeVisible();
            await PerpsDepositView.tapAddFunds();

            await PerpsE2EModifiers.applyDepositUSDServer(
              commandQueueServer,
              '80',
            );
            await Utilities.executeWithRetry(
              async () => {
                const currentText =
                  (await Utilities.getElementText(balanceValueElement)) || '0';
                const current =
                  parseFloat(currentText.replace(/[^0-9.-]/g, '')) || 0;
                await Assertions.checkIfValueIsDefined(
                  current === initialBalance + 80,
                );
              },
              { interval: 1000, timeout: 60000 },
            );
          },
        );
      },
    );
  },
);
