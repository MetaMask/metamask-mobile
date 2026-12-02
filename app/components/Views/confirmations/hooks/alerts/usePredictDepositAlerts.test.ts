import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { strings } from '../../../../../../locales/i18n';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import {
  usePredictDepositConfirmation,
  type PredictDepositConfirmation,
} from '../../../../UI/PredictNext';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { useConfirmationContext } from '../../context/confirmation-context';
import { Severity } from '../../types/alerts';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import {
  usePredictDepositAccountAlert,
  usePredictDepositMinimumAlert,
  usePredictDepositPlanExpiringAlert,
} from './usePredictDepositAlerts';

jest.mock('../transactions/useTransactionMetadataRequest');
jest.mock('../../context/confirmation-context');
jest.mock('../../../../UI/PredictNext', () => ({
  usePredictDepositConfirmation: jest.fn(),
}));

const PREDICT_DEPOSIT: PredictDepositConfirmation = {
  isPredictDeposit: true,
  isAccountSupported: true,
  minimumAmountUsd: 1,
  submit: 'not_ready',
};

describe('usePredictDepositAlerts', () => {
  const usePredictDepositConfirmationMock = jest.mocked(
    usePredictDepositConfirmation,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(useTransactionMetadataRequest).mockReturnValue({
      txParams: { from: '0x0' },
      type: TransactionType.predictKalshiDeposit,
    } as unknown as TransactionMeta);
    jest.mocked(useConfirmationContext).mockReturnValue({
      pendingFiatAmount: undefined,
    } as unknown as ReturnType<typeof useConfirmationContext>);
    usePredictDepositConfirmationMock.mockReturnValue(PREDICT_DEPOSIT);
  });

  describe('usePredictDepositAccountAlert', () => {
    it('blocks Continue when the Funding Wallet is not supported', () => {
      usePredictDepositConfirmationMock.mockReturnValue({
        ...PREDICT_DEPOSIT,
        isAccountSupported: false,
      });

      const { result } = renderHookWithProvider(() =>
        usePredictDepositAccountAlert(),
      );

      expect(result.current).toEqual([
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

    it('raises no alert for a supported Funding Wallet', () => {
      const { result } = renderHookWithProvider(() =>
        usePredictDepositAccountAlert(),
      );

      expect(result.current).toEqual([]);
    });

    it('ignores any confirmation that is not a PredictNext deposit', () => {
      usePredictDepositConfirmationMock.mockReturnValue({
        isPredictDeposit: false,
      });

      const { result } = renderHookWithProvider(() =>
        usePredictDepositAccountAlert(),
      );

      expect(result.current).toEqual([]);
    });

    it('ignores a plain tokenMethodTransfer even if the hook mock returns unsupported', () => {
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        txParams: { from: '0x0' },
        type: TransactionType.tokenMethodTransfer,
      } as unknown as TransactionMeta);
      usePredictDepositConfirmationMock.mockReturnValue({
        ...PREDICT_DEPOSIT,
        isAccountSupported: false,
      });

      const { result } = renderHookWithProvider(() =>
        usePredictDepositAccountAlert(),
      );

      expect(result.current).toEqual([]);
    });
  });

  describe('usePredictDepositMinimumAlert', () => {
    it('blocks Continue for an amount under the minimum', () => {
      const { result } = renderHookWithProvider(() =>
        usePredictDepositMinimumAlert({ pendingAmount: '0.5' }),
      );

      expect(result.current).toEqual([
        {
          key: AlertKeys.FiatBuyAmountLimit,
          field: RowAlertKey.Amount,
          title: strings('alert_system.fiat_buy_amount_limit.title'),
          message: 'Minimum deposit is $1.00',
          severity: Severity.Danger,
          isBlocking: true,
        },
      ]);
    });

    it('reads the keypad amount from the confirmation context', () => {
      jest.mocked(useConfirmationContext).mockReturnValue({
        pendingFiatAmount: '0.99',
      } as unknown as ReturnType<typeof useConfirmationContext>);

      const { result } = renderHookWithProvider(() =>
        usePredictDepositMinimumAlert(),
      );

      expect(result.current).toHaveLength(1);
    });

    it.each(['0', '1', '25.50'])('allows an amount of %s', (pendingAmount) => {
      const { result } = renderHookWithProvider(() =>
        usePredictDepositMinimumAlert({ pendingAmount }),
      );

      expect(result.current).toEqual([]);
    });

    it('ignores any confirmation that is not a PredictNext deposit', () => {
      usePredictDepositConfirmationMock.mockReturnValue({
        isPredictDeposit: false,
      });

      const { result } = renderHookWithProvider(() =>
        usePredictDepositMinimumAlert({ pendingAmount: '0.5' }),
      );

      expect(result.current).toEqual([]);
    });
  });

  describe('usePredictDepositPlanExpiringAlert', () => {
    it('blocks Add funds while the Funding Plan is about to expire', () => {
      usePredictDepositConfirmationMock.mockReturnValue({
        ...PREDICT_DEPOSIT,
        submit: 'expiring',
      });

      const { result } = renderHookWithProvider(() =>
        usePredictDepositPlanExpiringAlert(),
      );

      expect(result.current).toEqual([
        {
          key: AlertKeys.PredictDepositPlanExpiring,
          field: RowAlertKey.Amount,
          message: strings(
            'alert_system.predict_deposit_plan_expiring.message',
          ),
          severity: Severity.Danger,
          isBlocking: true,
        },
      ]);
    });

    it.each(['not_ready', 'ready'] as const)(
      'raises no alert while the transfer is %s',
      (submit) => {
        usePredictDepositConfirmationMock.mockReturnValue({
          ...PREDICT_DEPOSIT,
          submit,
        });

        const { result } = renderHookWithProvider(() =>
          usePredictDepositPlanExpiringAlert(),
        );

        expect(result.current).toEqual([]);
      },
    );
  });
});
