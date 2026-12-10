import { renderHook } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import { PREDICT_DEPOSIT_MOCK } from '../../__mocks__/predict-deposit.mock';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { Severity } from '../../types/alerts';
import { usePredictDepositPlanAlert } from './usePredictDepositPlanAlert';

describe('usePredictDepositPlanAlert', () => {
  it.each([
    ['expiring', 'alert_system.predict_deposit_plan_expiring.message'],
    [
      'invalidated',
      'alert_system.predict_deposit_plan_expiring.invalidated_message',
    ],
  ] as const)(
    'returns a blocking amount-row alert when the plan is %s',
    (submit, messageKey) => {
      const { result } = renderHook(() =>
        usePredictDepositPlanAlert({ ...PREDICT_DEPOSIT_MOCK, submit }),
      );

      expect(result.current).toStrictEqual([
        {
          key: AlertKeys.PredictDepositPlanExpiring,
          field: RowAlertKey.Amount,
          message: strings(messageKey),
          severity: Severity.Danger,
          isBlocking: true,
        },
      ]);
    },
  );

  it.each(['ready', 'not_ready'] as const)(
    'returns no alert while the transfer is %s',
    (submit) => {
      const { result } = renderHook(() =>
        usePredictDepositPlanAlert({ ...PREDICT_DEPOSIT_MOCK, submit }),
      );

      expect(result.current).toStrictEqual([]);
    },
  );

  it('returns no alert for a confirmation that is not a Predict deposit', () => {
    const { result } = renderHook(() =>
      usePredictDepositPlanAlert({ isPredictDeposit: false }),
    );

    expect(result.current).toStrictEqual([]);
  });
});
