import { test } from '../../framework/fixtures/playwright';
import {
  Performance,
  PerformanceOnboarding,
  PerformanceAccountList,
} from '../../tags.performance.js';
import WalletView from '../../page-objects/wallet/WalletView';
import AccountListBottomSheet from '../../page-objects/wallet/AccountListBottomSheet';
import { AppiumAssertions } from '../../framework';
import TimerHelper from '../../framework/TimerHelper';
import { onboardingFlowImportSRPPlaywright } from '../../flows/wallet.flow';
import { enableHermesAppProfiling } from '../helpers/appProfiling';

/* Scenario 1: Imported wallet with 50+ accounts + account creation */
test.describe(`${Performance} ${PerformanceOnboarding} ${PerformanceAccountList}`, () => {
  test.skip(
    'Account creation with 50+ accounts, SRP 1 + SRP 2 + SRP 3',
    { tag: '@metamask-onboarding-team' },
    async ({ currentDeviceDetails, driver, performanceTracker }, testInfo) => {
      await onboardingFlowImportSRPPlaywright(process.env.TEST_SRP_2 ?? '');

      const screen1Timer = new TimerHelper('Account list tap → Account list');

      const screen3Timer = new TimerHelper('Add account tap → Token list');

      await enableHermesAppProfiling();
      await WalletView.tapIdenticon();
      await screen1Timer.measure(
        async () =>
          await AppiumAssertions.expectElementToBeVisible(
            AccountListBottomSheet.accountList,
          ),
      );

      await AccountListBottomSheet.tapAddAccountButton();
      await screen3Timer.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          WalletView.tokenRow('SOL'),
        );
      });

      performanceTracker.addTimers(screen1Timer, screen3Timer);
    },
  );
});
