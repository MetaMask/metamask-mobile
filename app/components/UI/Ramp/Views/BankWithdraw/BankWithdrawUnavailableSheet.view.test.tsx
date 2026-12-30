import '../../../../../../tests/component-view/mocks';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import {
  BankWithdrawRendererTestIds,
  renderBankWithdrawUnavailableSheet,
} from '../../../../../../tests/component-view/renderers/bankWithdraw';
import { BankWithdrawUnavailableSheetTestIds } from './BankWithdrawUnavailableSheet.testIds';

describeForPlatforms('BankWithdrawUnavailableSheet', () => {
  it.each(['pending', 'blocked', 'unavailable'] as const)(
    'explains a %s payout ability',
    async (reason) => {
      const { getByTestId, getByText } =
        renderBankWithdrawUnavailableSheet(reason);

      fireEvent.press(
        getByTestId(BankWithdrawRendererTestIds.OPEN_UNAVAILABLE),
      );

      await waitFor(() =>
        expect(
          getByText(strings('bank_withdraw.unavailable.title')),
        ).toBeOnTheScreen(),
      );
      expect(
        getByText(strings(`bank_withdraw.unavailable.${reason}`)),
      ).toBeOnTheScreen();
    },
  );

  it.each([
    ['button', strings('bank_withdraw.unavailable.button')],
    ['close icon', strings('navigation.close')],
  ])('closes when the %s is pressed', async (_, name) => {
    const { findByLabelText, getByTestId, queryByTestId } =
      renderBankWithdrawUnavailableSheet('pending');

    fireEvent.press(getByTestId(BankWithdrawRendererTestIds.OPEN_UNAVAILABLE));
    fireEvent.press(await findByLabelText(name));

    await waitFor(() =>
      expect(
        queryByTestId(BankWithdrawUnavailableSheetTestIds.SHEET),
      ).not.toBeOnTheScreen(),
    );
  });
});
