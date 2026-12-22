import '../../../../../../tests/component-view/mocks';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import {
  BankWithdrawRendererTestIds,
  renderBankWithdrawPlaceholder,
} from '../../../../../../tests/component-view/renderers/bankWithdraw';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { BankWithdrawPlaceholderTestIds } from './BankWithdrawPlaceholder.testIds';

describeForPlatforms('BankWithdrawPlaceholder', () => {
  it('shows the withdraw title and that the step is coming soon', async () => {
    const { getByTestId, getByText } = renderBankWithdrawPlaceholder();

    fireEvent.press(getByTestId(BankWithdrawRendererTestIds.OPEN_WITHDRAW));

    await waitFor(() =>
      expect(getByText(strings('bank_withdraw.title'))).toBeOnTheScreen(),
    );
    expect(getByText(strings('bank_withdraw.placeholder'))).toBeOnTheScreen();
  });

  it('leaves the withdraw screen when the back button is pressed', async () => {
    const { findByTestId, getByTestId, queryByText } =
      renderBankWithdrawPlaceholder();

    fireEvent.press(getByTestId(BankWithdrawRendererTestIds.OPEN_WITHDRAW));
    fireEvent.press(
      await findByTestId(BankWithdrawPlaceholderTestIds.BACK_BUTTON),
    );

    await waitFor(() =>
      expect(queryByText(strings('bank_withdraw.title'))).not.toBeOnTheScreen(),
    );
  });
});
