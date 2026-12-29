import { ManualBackUpStepsSelectorsIDs } from '../../../app/components/Views/ManualBackupStep1/ManualBackUpSteps.testIds';
import { isOptionalElementVisible } from '../../framework/AppiumUtilities';
import Assertions from '../../framework/Assertions';
import Gestures from '../../framework/Gestures';
import Matchers from '../../framework/Matchers';
import { type AppiumElement } from '../../framework';
import { SRP_WORD_COUNT } from './ManualBackupStep1View';

const MISSING_WORD_COUNT = 3;

class ManualBackupStep2View {
  async getEmptySlot(index: number): Promise<AppiumElement> {
    return Matchers.getElementByID(
      `${ManualBackUpStepsSelectorsIDs.GRID_ITEM_EMPTY}-${index}`,
    );
  }

  async getMissingWordButton(optionIndex: number): Promise<AppiumElement> {
    return Matchers.getElementByID(
      `${ManualBackUpStepsSelectorsIDs.MISSING_WORDS}-${optionIndex}`,
    );
  }

  async getMissingWordText(optionIndex: number): Promise<AppiumElement> {
    return Matchers.getElementByID(
      `${ManualBackUpStepsSelectorsIDs.WORD_ITEM_MISSING}-${optionIndex}`,
    );
  }

  async expectScreenVisible(timeout = 15_000): Promise<void> {
    await Assertions.expectElementToBeVisible(this.getMissingWordButton(0), {
      description:
        'Manual Backup Step 2 missing word options should be visible',
      timeout,
    });
  }

  async completeMissingWords(seedWords: string[]): Promise<void> {
    const emptySlotIndices: number[] = [];
    for (let index = 0; index < SRP_WORD_COUNT; index += 1) {
      const isEmpty = await isOptionalElementVisible(
        async () => this.getEmptySlot(index),
        400,
      );
      if (isEmpty) {
        emptySlotIndices.push(index);
      }
      if (emptySlotIndices.length === MISSING_WORD_COUNT) {
        break;
      }
    }

    if (emptySlotIndices.length !== MISSING_WORD_COUNT) {
      throw new Error(
        `ManualBackupStep2View: expected ${MISSING_WORD_COUNT} empty slots, found ${emptySlotIndices.length}`,
      );
    }

    const optionTexts: string[] = [];
    for (
      let optionIndex = 0;
      optionIndex < MISSING_WORD_COUNT;
      optionIndex += 1
    ) {
      const textElement = await this.getMissingWordText(optionIndex);
      optionTexts.push((await textElement.getText()).trim());
    }

    const usedOptionIndices = new Set<number>();
    for (const slotIndex of emptySlotIndices) {
      const expectedWord = seedWords[slotIndex];
      const optionIndex = optionTexts.findIndex(
        (word, idx) => word === expectedWord && !usedOptionIndices.has(idx),
      );
      if (optionIndex === -1) {
        throw new Error(
          `ManualBackupStep2View: could not find missing word option for slot ${slotIndex + 1}`,
        );
      }
      usedOptionIndices.add(optionIndex);
      await Gestures.waitAndTap(this.getMissingWordButton(optionIndex), {
        elemDescription: `Missing word option for slot ${slotIndex + 1}`,
        timeout: 15_000,
      });
    }
  }
}

export default new ManualBackupStep2View();
