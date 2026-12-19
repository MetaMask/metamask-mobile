import { renderHook } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import { PREDICT_DEPOSIT_MOCK } from '../../__mocks__/predict-deposit.mock';
import { AlertKeys } from '../../constants/alerts';
import { Severity } from '../../types/alerts';
import { usePredictDepositAccountAlert } from './usePredictDepositAccountAlert';

describe('usePredictDepositAccountAlert', () => {
  it('blocks the deposit when the Funding Wallet needs MFA', () => {
    const { result } = renderHook(() =>
      usePredictDepositAccountAlert({
        ...PREDICT_DEPOSIT_MOCK,
        isAccountSupported: false,
      }),
    );

    expect(result.current).toStrictEqual([
      {
        key: AlertKeys.PredictDepositAccountUnsupported,
        title: strings(
          'alert_system.predict_deposit_account_unsupported.title',
        ),
        message: strings(
          'alert_system.predict_deposit_account_unsupported.message',
        ),
        severity: Severity.Danger,
        isBlocking: true,
      },
    ]);
  });

  it('returns no alert for a supported Funding Wallet', () => {
    const { result } = renderHook(() =>
      usePredictDepositAccountAlert(PREDICT_DEPOSIT_MOCK),
    );

    expect(result.current).toStrictEqual([]);
  });

  it('returns no alert for a confirmation that is not a Predict deposit', () => {
    const { result } = renderHook(() =>
      usePredictDepositAccountAlert({ isPredictDeposit: false }),
    );

    expect(result.current).toStrictEqual([]);
  });
});
