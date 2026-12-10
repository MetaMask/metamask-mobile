import { renderHook } from '@testing-library/react-native';
import { usePendingAmountAlerts } from './usePendingAmountAlerts';
import { useInsufficientPayTokenBalanceAlert } from './useInsufficientPayTokenBalanceAlert';
import { usePredictDepositMinimumAlert } from './usePredictDepositMinimumAlert';
import { AlertKeys } from '../../constants/alerts';
import { Severity } from '../../types/alerts';

jest.mock('../transactions/useTransactionMetadataRequest', () => ({
  useTransactionMetadataRequest: jest.fn(),
}));
jest.mock('../../../../UI/PredictNext', () => ({
  usePredictDepositConfirmation: () => ({ isPredictDeposit: false }),
}));
jest.mock('./usePredictDepositMinimumAlert', () => ({
  usePredictDepositMinimumAlert: jest.fn(() => []),
}));

jest.mock('./useInsufficientPayTokenBalanceAlert', () => ({
  useInsufficientPayTokenBalanceAlert: jest.fn(() => [{ id: 'alert-3' }]),
}));

jest.mock('./useAccountNoFundsAlert', () => ({
  useAccountNoFundsAlert: () => [{ id: 'alert-6' }],
}));

jest.mock('./useFiatBuyLimitAlert', () => ({
  useFiatBuyLimitAlert: () => [{ id: 'alert-8' }],
}));

jest.mock('./useTransactionDepositLimitAlert', () => ({
  useTransactionDepositLimitAlert: () => [
    {
      id: 'alert-9',
    },
  ],
}));

jest.mock('./useLighterDepositMinimumAlert', () => ({
  useLighterDepositMinimumAlert: () => [{ id: 'alert-10' }],
}));

jest.mock('./useLighterWithdrawMinimumAlert', () => ({
  useLighterWithdrawMinimumAlert: () => [{ id: 'alert-11' }],
}));

const useInsufficientPayTokenBalanceAlertMock = jest.mocked(
  useInsufficientPayTokenBalanceAlert,
);

describe('usePendingAmountAlerts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(usePredictDepositMinimumAlert).mockReturnValue([]);
    useInsufficientPayTokenBalanceAlertMock.mockReturnValue([
      { id: 'alert-3' } as never,
    ]);
  });

  it('returns alerts', () => {
    const { result } = renderHook(() => usePendingAmountAlerts({}));

    expect(result.current).toStrictEqual([
      { id: 'alert-3' },
      { id: 'alert-8' },
      { id: 'alert-9' },
      { id: 'alert-10' },
      { id: 'alert-11' },
      { id: 'alert-6' },
    ]);
  });

  it('passes pendingFiatAmount as pendingAmountUsd when available', () => {
    const minimumAlert = {
      key: AlertKeys.PredictDepositMinimum,
      message: 'Minimum deposit is $1.00',
      severity: Severity.Danger,
      isBlocking: true,
    };
    jest.mocked(usePredictDepositMinimumAlert).mockReturnValue([minimumAlert]);
    const { result } = renderHook(() =>
      usePendingAmountAlerts({
        pendingFiatAmount: '0.34',
      }),
    );

    expect(useInsufficientPayTokenBalanceAlertMock).toHaveBeenCalledWith({
      pendingAmountUsd: '0.34',
    });
    expect(usePredictDepositMinimumAlert).toHaveBeenCalledWith(
      expect.anything(),
      '0.34',
    );
    expect(result.current).toContain(minimumAlert);
  });

  it('falls back to zero when pendingFiatAmount is undefined', () => {
    renderHook(() => usePendingAmountAlerts({}));

    expect(useInsufficientPayTokenBalanceAlertMock).toHaveBeenCalledWith({
      pendingAmountUsd: '0',
    });
  });
});
