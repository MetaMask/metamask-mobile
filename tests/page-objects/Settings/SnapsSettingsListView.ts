import {
  Assertions,
  Gestures,
  Matchers,
  type AppiumElement,
} from '../../framework';

const SNAPS_SETTINGS_LIST_HEADER = 'snaps-settings-list-header';
const SNAPS_SETTINGS_LIST_BACK_BUTTON = 'snaps-settings-list-back-button';

class SnapsSettingsListView {
  get container(): Promise<AppiumElement> {
    return Matchers.getElementByID(SNAPS_SETTINGS_LIST_HEADER);
  }

  get backButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(SNAPS_SETTINGS_LIST_BACK_BUTTON);
  }

  async expectVisible(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.container, {
      description: 'Snaps settings list should be visible',
    });
  }

  async tapBackButton(): Promise<void> {
    await Gestures.tap(this.backButton, {
      elemDescription: 'Snaps settings list back button',
    });
  }
}

export default new SnapsSettingsListView();
