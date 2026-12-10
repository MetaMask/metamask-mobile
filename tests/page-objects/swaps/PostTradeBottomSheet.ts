import Matchers from '../../framework/Matchers';
import Gestures from '../../framework/Gestures';
import Assertions from '../../framework/Assertions';
import { type AppiumElement } from '../../framework';
import { PostTradeBottomSheetTestIds } from '../../../app/components/UI/Bridge/components/PostTradeBottomSheet/PostTradeBottomSheet.testIds';

class PostTradeBottomSheet {
  get viewActivityButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      PostTradeBottomSheetTestIds.VIEW_ACTIVITY_BUTTON,
    );
  }

  async tapViewActivity(): Promise<void> {
    // Post-confirm sheet can mount after the confirm animation; exist-wait
    // before tapping so gasless/bridge smokes do not burn the suite budget on
    // a missing button while UiAutomator is still settling.
    await Assertions.expectElementToExist(this.viewActivityButton, {
      timeout: 30_000,
      description: 'View Activity button exists on Post Trade Bottom Sheet',
    });
    await Gestures.waitAndTap(this.viewActivityButton, {
      checkForDisplayed: false,
      timeout: 15_000,
      elemDescription: 'View Activity button in Post Trade Bottom Sheet',
    });
  }
}

export default new PostTradeBottomSheet();
