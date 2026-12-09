import { strings } from '../../../../../../locales/i18n';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import type { PredictDepositConfirmation } from '../../../../UI/PredictNext';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { useConfirmationContext } from '../../context/confirmation-context';
import { Severity } from '../../types/alerts';
import { usePredictDepositAlerts } from './usePredictDepositAlerts';

jest.mock('../../context/confirmation-context');

const DEPOSIT: PredictDepositConfirmation = {
  isPredictDeposit: true,
  isAccountSupported: true,
  minimumAmountUsd: 1,
  depositToken: {
    chainId: '0x2105',
    tokenAddress: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
    symbol: 'USDC',
    name: 'USD Coin',
    decimals: 6,
  },
  submit: 'not_ready',
};

const ACCOUNT_ALERT = {
  key: AlertKeys.PredictDepositAccountUnsupported,
  title: strings('alert_system.predict_deposit_account_unsupported.title'),
  message: strings('alert_system.predict_deposit_account_unsupported.message'),
  severity: Severity.Danger,
  isBlocking: true,
};

const MINIMUM_ALERT = {
  key: AlertKeys.FiatBuyAmountLimit,
  field: RowAlertKey.Amount,
  title: strings('alert_system.fiat_buy_amount_limit.title'),
  message: 'Minimum deposit is $1.00',
  severity: Severity.Danger,
  isBlocking: true,
};

const PLAN_EXPIRING_ALERT = {
  key: AlertKeys.PredictDepositPlanExpiring,
  field: RowAlertKey.Amount,
  message: strings('alert_system.predict_deposit_plan_expiring.message'),
  severity: Severity.Danger,
  isBlocking: true,
};

function runHook(
  deposit: PredictDepositConfirmation,
  pendingFiatAmount?: string,
): ReturnType<typeof usePredictDepositAlerts> {
  jest.mocked(useConfirmationContext).mockReturnValue({
    pendingFiatAmount,
  } as ReturnType<typeof useConfirmationContext>);
  return renderHookWithProvider(() => usePredictDepositAlerts(deposit)).result
    .current;
}

describe('usePredictDepositAlerts', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('raises no alert for a supported account, a valid amount and a ready plan', () => {
    expect(runHook({ ...DEPOSIT, submit: 'ready' }, '10')).toEqual({
      keypad: [],
      review: [],
    });
  });

  describe('minimum', () => {
    it('blocks the keypad for an amount above 0 and below the minimum', () => {
      expect(runHook(DEPOSIT, '0.50')).toEqual({
        keypad: [MINIMUM_ALERT],
        review: [],
      });
    });

    it.each(['1', '10', '0', '', undefined])(
      'allows a keypad amount of %p',
      (pendingFiatAmount) => {
        expect(runHook(DEPOSIT, pendingFiatAmount).keypad).toEqual([]);
      },
    );
  });

  describe('plan expiry', () => {
    it('blocks the review while the Funding Plan is about to expire', () => {
      expect(runHook({ ...DEPOSIT, submit: 'expiring' }, '10')).toEqual({
        keypad: [],
        review: [PLAN_EXPIRING_ALERT],
      });
    });

    it.each(['ready', 'not_ready'] as const)(
      'raises no alert while the transfer is %s',
      (submit) => {
        expect(runHook({ ...DEPOSIT, submit }, '10').review).toEqual([]);
      },
    );
  });

  describe('account', () => {
    it('blocks the keypad and the review when the Funding Wallet needs MFA', () => {
      expect(runHook({ ...DEPOSIT, isAccountSupported: false }, '10')).toEqual({
        keypad: [ACCOUNT_ALERT],
        review: [ACCOUNT_ALERT],
      });
    });

    it('puts the account alert before the amount and plan alerts', () => {
      expect(
        runHook(
          { ...DEPOSIT, isAccountSupported: false, submit: 'expiring' },
          '0.50',
        ),
      ).toEqual({
        keypad: [ACCOUNT_ALERT, MINIMUM_ALERT],
        review: [ACCOUNT_ALERT, PLAN_EXPIRING_ALERT],
      });
    });
  });

  it('raises no alert for a confirmation that is not a PredictNext deposit', () => {
    expect(runHook({ isPredictDeposit: false }, '0.50')).toEqual({
      keypad: [],
      review: [],
    });
  });
});
