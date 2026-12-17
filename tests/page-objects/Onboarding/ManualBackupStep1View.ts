import { ManualBackUpStepsSelectorsIDs } from '../../../app/components/Views/ManualBackupStep1/ManualBackUpSteps.testIds';
import Assertions from '../../framework/Assertions';
import Matchers from '../../framework/Matchers';
import Gestures from '../../framework/Gestures';
import { type AppiumElement } from '../../framework';

export const SRP_WORD_COUNT = 12;

class ManualBackupStep1View {
  get container(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      ManualBackUpStepsSelectorsIDs.STEP_1_CONTAINER,
    );
  }

  get blurButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(ManualBackUpStepsSelectorsIDs.BLUR_BUTTON);
  }

  get continueButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      ManualBackUpStepsSelectorsIDs.CONTINUE_BUTTON,
    );
  }

  get remindMeLaterButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      ManualBackUpStepsSelectorsIDs.REMIND_ME_LATER_BUTTON,
    );
  }

  async getWord(index: number): Promise<AppiumElement> {
    return Matchers.getElementByID(
      `${ManualBackUpStepsSelectorsIDs.WORD_ITEM}-${index}`,
    );
  }

  async expectScreenVisible(timeout = 20_000): Promise<void> {
    await Assertions.expectElementToBeVisible(this.container, {
      description: 'Manual Backup Step 1 screen should be visible',
      timeout,
    });
  }

  async tapRevealPhrase(): Promise<void> {
    await Gestures.waitAndTap(this.blurButton, {
      elemDescription: 'Reveal Secret Recovery Phrase button',
      timeout: 15_000,
    });
  }

  async readSeedPhraseWords(): Promise<string[]> {
    const words: string[] = [];
    for (let index = 0; index < SRP_WORD_COUNT; index += 1) {
      const wordElement = await this.getWord(index);
      const text = (await wordElement.getText()).trim();
      words.push(text);
    }
    return words;
  }

  async tapContinue(): Promise<void> {
    await Gestures.waitAndTap(this.continueButton, {
      elemDescription: 'Continue button on Manual Backup Step 1',
      timeout: 15_000,
    });
  }

  async tapOnRemindMeLaterButton(): Promise<void> {
    await Gestures.waitAndTap(this.remindMeLaterButton, {
      elemDescription: 'Remind me later button',
    });
  }
}

export default new ManualBackupStep1View();
