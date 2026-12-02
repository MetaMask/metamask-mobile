import '../../../../../../tests/component-view/mocks';
import { fireEvent, waitFor } from '@testing-library/react-native';
import Routes from '../../../../../constants/navigation/Routes';
import {
  findRouteParams,
  getRouteParamsProbeTestId,
} from '../../../../../../tests/component-view/render';
import { renderMoneyApyInfoSheet } from '../../../../../../tests/component-view/renderers/moneyApyInfoSheet';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { MoneyApyInfoSheetTestIds } from './MoneyApyInfoSheet.testIds';

describeForPlatforms('MoneyApyInfoSheet', () => {
  it('opens the APY earnings tab when Learn more is pressed', async () => {
    const { findByTestId, getByTestId } = renderMoneyApyInfoSheet();

    await waitFor(() =>
      expect(
        getByTestId(MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON),
      ).toBeOnTheScreen(),
    );
    fireEvent.press(getByTestId(MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON));

    await waitFor(() =>
      expect(
        getByTestId(getRouteParamsProbeTestId(Routes.MONEY.EARNINGS)),
      ).toBeOnTheScreen(),
    );
    const routeParams = await findRouteParams(
      findByTestId,
      Routes.MONEY.EARNINGS,
    );

    expect(routeParams).toEqual({ activeTab: 'apy' });
  });
});
