import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { AlertKeys } from '../../constants/alerts';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { Severity } from '../../types/alerts';
import I18n, { strings } from '../../../../../../locales/i18n';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { useConfirmationContext } from '../../context/confirmation-context';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useLighterDepositMinimumAlert } from './useLighterDepositMinimumAlert';

jest.mock('../transactions/useTransactionMetadataRequest');
jest.mock('../../context/confirmation-context');

const ORIGINAL_LOCALE = I18n.locale;

function runHook({
  pendingAmount,
  contextPendingFiatAmount,
}: { pendingAmount?: string; contextPendingFiatAmount?: string } = {}) {
  jest.mocked(useConfirmationContext).mockReturnValue({
    pendingFiatAmount: contextPendingFiatAmount,
  } as unknown as ReturnType<typeof useConfirmationContext>);

  return renderHookWithProvider(() =>
    useLighterDepositMinimumAlert({ pendingAmount }),
  );
}

describe('useLighterDepositMinimumAlert', () => {
  const useTransactionMetadataRequestMock = jest.mocked(
    useTransactionMetadataRequest,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    useTransactionMetadataRequestMock.mockReturnValue({
      txParams: { from: '0x0' },
      type: TransactionType.perpsLighterDeposit,
    } as unknown as TransactionMeta);
  });

  afterEach(() => {
    I18n.locale = ORIGINAL_LOCALE;
  });

  it('returns the fiat buy amount limit alert when the amount is below 1 USDC', () => {
    const { result } = runHook({ pendingAmount: '0.5' });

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

  it('puts the "$" before the minimum amount in a non-English locale', () => {
    I18n.locale = 'de-DE';

    const { result } = runHook({ pendingAmount: '0.5' });

    expect(result.current).toEqual([
      expect.objectContaining({
        message: strings('fiat_on_ramp.min_deposit_limit', {
          amount: '$1,00',
        }),
      }),
    ]);
  });

  it('returns no alert when the amount equals the minimum', () => {
    const { result } = runHook({ pendingAmount: '1' });

    expect(result.current).toStrictEqual([]);
  });

  it('returns no alert when the amount is above the minimum', () => {
    const { result } = runHook({ pendingAmount: '25' });

    expect(result.current).toStrictEqual([]);
  });

  it('returns no alert when the amount is zero', () => {
    const { result } = runHook({ pendingAmount: '0' });

    expect(result.current).toStrictEqual([]);
  });

  it('returns no alert when no amount is available', () => {
    const { result } = runHook();

    expect(result.current).toStrictEqual([]);
  });

  it('returns no alert when the amount is not a number', () => {
    const { result } = runHook({ pendingAmount: 'abc' });

    expect(result.current).toStrictEqual([]);
  });

  it('falls back to the pending keypad amount from confirmation context', () => {
    const { result } = runHook({ contextPendingFiatAmount: '0.99' });

    expect(result.current).toHaveLength(1);
    expect(result.current[0].key).toBe(AlertKeys.FiatBuyAmountLimit);
  });

  it('prefers an explicit pendingAmount over the context amount', () => {
    const { result } = runHook({
      pendingAmount: '5',
      contextPendingFiatAmount: '0.5',
    });

    expect(result.current).toStrictEqual([]);
  });

  it.each([
    TransactionType.perpsDeposit,
    TransactionType.perpsLighterDepositAndOrder,
    TransactionType.simpleSend,
  ])('returns no alert for transaction type %s', (type) => {
    useTransactionMetadataRequestMock.mockReturnValue({
      txParams: { from: '0x0' },
      type,
    } as unknown as TransactionMeta);

    const { result } = runHook({ pendingAmount: '0.5' });

    expect(result.current).toStrictEqual([]);
  });
});
