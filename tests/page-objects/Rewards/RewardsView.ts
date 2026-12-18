import { REWARDS_VIEW_SELECTORS } from '../../../app/components/UI/Rewards/Views/RewardsView.constants';
import Matchers from '../../framework/Matchers';
import type { AppiumElement } from '../../framework/AppiumElement';

/**
 * Points dashboard (`RewardsDashboard`) content surface.
 *
 * Shown only when the Money flag is off. With the flag on, every account,
 * plain users included, lands on `RewardsMoneyView.dashboard`. Permanent
 * dashboard body content is still evolving, so performance gates should treat
 * the shell as "content ready".
 */
class RewardsView {
  get title(): Promise<AppiumElement> {
    return Matchers.getElementByID(REWARDS_VIEW_SELECTORS.TITLE);
  }

  get safeArea(): Promise<AppiumElement> {
    return Matchers.getElementByID(REWARDS_VIEW_SELECTORS.SAFE_AREA_VIEW);
  }

  get bottomSheetCloseButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      REWARDS_VIEW_SELECTORS.BOTTOM_SHEET_CLOSE_BUTTON,
    );
  }
}

export default new RewardsView();
