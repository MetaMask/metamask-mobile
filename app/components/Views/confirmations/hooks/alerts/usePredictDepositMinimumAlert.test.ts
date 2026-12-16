import { strings } from '../../../../../../locales/i18n';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { useConfirmationContext } from '../../context/confirmation-context';
import { Alert, Severity } from '../../types/alerts';
import { usePredictDepositMinimumAlert } from './usePredictDepositMinimumAlert';

jest.mock('../../context/confirmation-context');

const MINIMUM_ALERT = {
  key: AlertKeys.PredictDepositMinimum,
  field: RowAlertKey.Amount,
  title: strings('alert_system.fiat_buy_amount_limit.title'),
  message: 'Minimum deposit is $1.00',
  severity: Severity.Danger,
  isBlocking: true,
};

function runHook(
  minimum: number | undefined,
  pendingFiatAmount?: string,
  typedAmount?: string,
): Alert[] {
  jest.mocked(useConfirmationContext).mockReturnValue({
    pendingFiatAmount,
  } as ReturnType<typeof useConfirmationContext>);

  return renderHookWithProvider(() =>
    usePredictDepositMinimumAlert(minimum, typedAmount),
  ).result.current;
}

describe('usePredictDepositMinimumAlert', () => {
  it('blocks an amount above zero and below the minimum', () => {
    const alerts = runHook(1, '0.50');

    expect(alerts).toStrictEqual([MINIMUM_ALERT]);
  });

  it.each([
    ['1', '0.50', [MINIMUM_ALERT]],
    ['0.50', '1', []],
  ] as const)(
    'uses the typed amount instead of the context amount %s',
    (contextAmount, typedAmount, expectedAlerts) => {
      const alerts = runHook(1, contextAmount, typedAmount);

      expect(alerts).toStrictEqual(expectedAlerts);
    },
  );

  it.each(['1', '10', '0', '', undefined])(
    'returns no alert for a pending amount of %p',
    (amount) => {
      const alerts = runHook(1, amount);

      expect(alerts).toStrictEqual([]);
    },
  );

  it('returns no alert when the confirmation has no Predict minimum', () => {
    const alerts = runHook(undefined, '0.50');

    expect(alerts).toStrictEqual([]);
  });
});
