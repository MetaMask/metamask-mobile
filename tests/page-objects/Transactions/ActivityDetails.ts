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

  async verifyStatus(status: string, timeout = 20000): Promise<void> {
    await Assertions.expectElementToHaveText(this.statusPill, status, {
      description: `Activity details status pill should be ${status}`,
      timeout,
    });
  }
}

export default new ActivityDetails();
