import { ActivityDetailsSelectorsIDs } from '../../../app/components/Views/ActivityDetails/ActivityDetails.testIds';
import Matchers from '../../framework/Matchers';
import Assertions from '../../framework/Assertions';
import { type AppiumElement } from '../../framework';

class ActivityDetails {
  get screen(): Promise<AppiumElement> {
    return Matchers.getElementByID(ActivityDetailsSelectorsIDs.SCREEN);
  }

  get statusPill(): Promise<AppiumElement> {
    return Matchers.getElementByID(ActivityDetailsSelectorsIDs.STATUS_PILL);
  }

  /**
   * Assert the status pill shows the expected label.
   *
   * Prefer the STATUS_PILL testID + hierarchy/text polls over a screen-wide
   * `expectTextDisplayed("Confirmed")`. On iOS XCUITest the Confirmed label
   * can exist in the tree (getText succeeds) while `isDisplayed` stays false
   * for the short waitForDisplayed probe used by expectTextDisplayed.
   */
  async verifyStatus(status: string, timeout = 20000): Promise<void> {
    await Assertions.expectElementToExist(this.statusPill, {
      description: 'Activity details status pill should exist',
      timeout,
    });
    await Assertions.expectElementToHaveText(this.statusPill, status, {
      description: `Status pill should be ${status}`,
      timeout,
    });
  }
}

export default new ActivityDetails();
