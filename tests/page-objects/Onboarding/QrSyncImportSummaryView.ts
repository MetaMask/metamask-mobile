import { ImportFromSeedSelectorsIDs } from '../../../app/components/Views/ImportFromSecretRecoveryPhrase/ImportFromSeed.testIds';
import Matchers from '../../framework/Matchers';
import Assertions from '../../framework/Assertions';
import Gestures from '../../framework/Gestures';
import type { AppiumElement } from '../../framework/AppiumElement';

class QrSyncImportSummaryView {
  get container(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      ImportFromSeedSelectorsIDs.QR_SYNC_SUMMARY_ID,
    );
  }

  get createPasswordButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      ImportFromSeedSelectorsIDs.QR_SYNC_SUMMARY_CREATE_PASSWORD_ID,
    );
  }

  async expectScreenVisible(timeout = 30_000): Promise<void> {
    await Assertions.expectElementToBeVisible(this.container, {
      description: 'QR sync import summary should be visible',
      timeout,
    });
  }

  async tapCreatePassword(): Promise<void> {
    await Gestures.waitAndTap(this.createPasswordButton, {
      elemDescription: 'QR sync import summary Create password button',
      timeout: 15_000,
    });
  }
}

export default new QrSyncImportSummaryView();
