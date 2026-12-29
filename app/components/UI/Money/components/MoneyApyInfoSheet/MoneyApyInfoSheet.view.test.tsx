import '../../../../../../tests/component-view/mocks';
import { renderMoneyApyInfoSheet } from '../../../../../../tests/component-view/renderers/moneyApyInfoSheet';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import {
  findRouteParams,
  getRouteParamsProbeTestId,
} from '../../../../../../tests/component-view/render';
import { MoneyApyInfoSheetTestIds } from './MoneyApyInfoSheet.testIds';
import { fireEvent, waitFor } from '@testing-library/react-native';
import Routes from '../../../../../constants/navigation/Routes';
import { MetaMetricsEvents } from '../../../../../core/Analytics/MetaMetrics.events';
import { analytics } from '../../../../../util/analytics/analytics';
import {
  BOTTOM_SHEET_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { MoneyVaultStatus } from '../../utils/moneyVaultState';

describeForPlatforms('MoneyApyInfoSheet', () => {
  it.each([
    MoneyVaultStatus.Premium,
    MoneyVaultStatus.Upgrading,
    MoneyVaultStatus.Downgrading,
  ])('hides Learn more for the %s vault', async (vaultStatus) => {
    const { getByTestId, queryByTestId } = renderMoneyApyInfoSheet({
      vaultStatus,
    });

    await waitFor(() =>
      expect(getByTestId(MoneyApyInfoSheetTestIds.APY_TITLE)).toBeOnTheScreen(),
    );

    expect(
      queryByTestId(MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('hides Learn more when earnings history is disabled', async () => {
    const { getByTestId, queryByTestId } = renderMoneyApyInfoSheet({
      earningsHistoryEnabled: false,
    });

    await waitFor(() =>
      expect(getByTestId(MoneyApyInfoSheetTestIds.APY_TITLE)).toBeOnTheScreen(),
    );

    expect(
      queryByTestId(MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('tracks the complete Learn more analytics payload', async () => {
    const trackEventSpy = jest.spyOn(analytics, 'trackEvent');

    try {
      const { getByTestId } = renderMoneyApyInfoSheet();
      await waitFor(() =>
        expect(
          getByTestId(MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON),
        ).toBeOnTheScreen(),
      );
      trackEventSpy.mockClear();

      fireEvent.press(getByTestId(MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON));

      await waitFor(() =>
        expect(trackEventSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.MONEY_BUTTON_CLICKED.category,
            properties: {
              bottom_sheet_name: BOTTOM_SHEET_NAMES.MONEY_APY_INFO_SHEET,
              is_card_linked_to_money_account: false,
              is_card_holder: false,
              is_money_balance_loading: true,
              is_account_funded: null,
              button_type: MONEY_BUTTON_TYPES.TEXT,
              button_intent: MONEY_BUTTON_INTENTS.LEARN_MORE,
              label_en: 'Learn more',
              label_localized: 'Learn more',
              redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
              redirect_target_type: 'screen',
            },
          }),
        ),
      );
    } finally {
      trackEventSpy.mockRestore();
    }
  });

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
