import Assertions from '../../framework/Assertions';
import Matchers from '../../framework/Matchers';
import { PredictConnectionErrorSelectorsIDs } from '../../../app/components/UI/Predict/Predict.testIds';
import { type AppiumElement } from '../../framework';

class PredictConnectionErrorView {
  get title(): Promise<AppiumElement> {
    return Matchers.getElementByText(
      PredictConnectionErrorSelectorsIDs.TITLE_TEXT,
    );
  }

  get retryButton(): Promise<AppiumElement> {
    return Matchers.getElementByText(
      PredictConnectionErrorSelectorsIDs.RETRY_TEXT,
    );
  }

  async expectVisible(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.title, {
      description: 'Predict connection error toast title visible',
    });
    await Assertions.expectElementToBeVisible(this.retryButton, {
      description: 'Predict connection error Try again visible',
    });
  }
}

export default new PredictConnectionErrorView();
