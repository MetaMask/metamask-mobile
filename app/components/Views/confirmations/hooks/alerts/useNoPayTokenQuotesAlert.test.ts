import { cloneDeep, merge } from 'lodash';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';
import { simpleSendTransactionControllerMock } from '../../__mocks__/controllers/transaction-controller-mock';
import { Alert, Severity } from '../../types/alerts';
import { useNoPayTokenQuotesAlert } from './useNoPayTokenQuotesAlert';
import { RootState } from '../../../../../reducers';
import { useTransactionPayToken } from '../pay/useTransactionPayToken';
import { Hex, Json } from '@metamask/utils';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { strings } from '../../../../../../locales/i18n';
import {
  useIsTransactionPayLoading,
  useTransactionPayFiatPayment,
  useTransactionPayIsMaxAmount,
  useTransactionPayIsPostQuote,
  useTransactionPayQuoteError,
  useTransactionPayQuotesRaw,
  useTransactionPayRequiredTokens,
  useTransactionPaySourceAmounts,
  useTransactionPayTotals,
} from '../pay/useTransactionPayData';
import {
  TransactionPayQuote,
  TransactionPayRequiredToken,
  TransactionPayStrategy,
  TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useTransactionPayWithdraw } from '../pay/useTransactionPayWithdraw';
import {
  TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import { buildPaymentTokenMock } from '../../__mocks__/pay-token.mock';

jest.mock('../pay/useTransactionPayToken');
jest.mock('../pay/useTransactionPayData');
jest.mock('../pay/useTransactionPayWithdraw');
jest.mock('../transactions/useTransactionMetadataRequest');

const STATE_MOCK = merge(
  {},
  simpleSendTransactionControllerMock,
  transactionApprovalControllerMock,
) as unknown as RootState;

const ADDRESS_MOCK = '0x1234567890abcdef1234567890abcdef12345678' as Hex;
const CHAIN_ID_MOCK = '0x123' as Hex;

function runHook() {
  const state = cloneDeep(STATE_MOCK);

  return renderHookWithProvider(useNoPayTokenQuotesAlert, {
    state,
  });
}

describe('useNoPayTokenQuotesAlert', () => {
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPayQuotesRawMock = jest.mocked(
    useTransactionPayQuotesRaw,
  );
  const useIsTransactionPayLoadingMock = jest.mocked(
    useIsTransactionPayLoading,
  );
  const useTransactionPayIsPostQuoteMock = jest.mocked(
    useTransactionPayIsPostQuote,
  );
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const useTransactionPayWithdrawMock = jest.mocked(useTransactionPayWithdraw);

  beforeEach(() => {
    jest.resetAllMocks();

    useTransactionPayTokenMock.mockReturnValue({
      payToken: buildPaymentTokenMock({
        address: ADDRESS_MOCK,
        chainId: CHAIN_ID_MOCK,
      }),
    } as ReturnType<typeof useTransactionPayToken>);

    useIsTransactionPayLoadingMock.mockReturnValue(false);
    useTransactionPayQuotesRawMock.mockReturnValue(undefined);
    useTransactionPayIsPostQuoteMock.mockReturnValue(false);
    useTransactionPayRequiredTokensMock.mockReturnValue([
      {
        address: ADDRESS_MOCK,
        chainId: CHAIN_ID_MOCK,
        amountRaw: '10000',
        skipIfBalance: false,
      } as TransactionPayRequiredToken,
    ]);
    useTransactionPayWithdrawMock.mockReturnValue({
      isWithdraw: false,
      canSelectWithdrawToken: false,
    });
    jest.mocked(useTransactionPayFiatPayment).mockReturnValue(undefined);
    jest.mocked(useTransactionPayIsMaxAmount).mockReturnValue(false);
    jest.mocked(useTransactionPayQuoteError).mockReturnValue(undefined);
    jest.mocked(useTransactionPaySourceAmounts).mockReturnValue([]);
    jest.mocked(useTransactionPayTotals).mockReturnValue(undefined);
  });

  it('returns alert if pay token selected and no quotes available', () => {
    const { result } = runHook();

    expect(result.current).toEqual([
      {
        key: AlertKeys.NoPayTokenQuotes,
        field: RowAlertKey.PayWith,
        message: strings('alert_system.no_pay_token_quotes.message'),
        title: strings('alert_system.no_pay_token_quotes.title'),
        severity: Severity.Danger,
        isBlocking: true,
      },
    ]);
  });

  it('uses quoteError message and detail when present', () => {
    const quoteError = {
      message: 'Insufficient balance',
      reason: 'insufficient-source-balance' as const,
      detail: ['Required: 1.5 USDC', 'Current: 1 USDC', 'Missing: 0.5 USDC'],
    };
    jest.mocked(useTransactionPayQuoteError).mockReturnValue(quoteError);

    const { result } = runHook();

    expect(result.current).toHaveLength(1);
    const resultAlert = result.current[0] as Alert;
    expect(resultAlert.key).toBe(AlertKeys.NoPayTokenQuotes);
    expect(resultAlert.field).toBe(RowAlertKey.PayWith);
    expect(resultAlert.content).toBeDefined();
    expect(resultAlert.message).toBe('Insufficient balance');
    expect(resultAlert.title).toBe(
      strings('alert_system.no_pay_token_quotes.title'),
    );
    expect(resultAlert.severity).toBe(Severity.Danger);
    expect(resultAlert.isBlocking).toBe(true);
  });

  it('returns no alerts if quotes available', () => {
    useTransactionPayQuotesRawMock.mockReturnValue([
      {} as TransactionPayQuote<Json>,
    ]);

    const { result } = runHook();
    expect(result.current).toStrictEqual([]);
  });

  it('returns no alerts if quotes loading', () => {
    useIsTransactionPayLoadingMock.mockReturnValue(true);

    const { result } = runHook();

    expect(result.current).toStrictEqual([]);
  });

  it('returns alert for fiat when selected with valid amount and no quotes', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
    } as ReturnType<typeof useTransactionPayToken>);

    jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
      selectedPaymentMethodId: 'pm-card',
      amountFiat: '50.00',
    });

    useTransactionPayQuotesRawMock.mockReturnValue([]);

    const { result } = runHook();

    expect(result.current).toEqual([
      expect.objectContaining({
        key: AlertKeys.NoPayTokenQuotes,
        severity: Severity.Danger,
        isBlocking: true,
      }),
    ]);
  });

  it('returns no alerts for fiat when rampsQuote is present', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
    } as ReturnType<typeof useTransactionPayToken>);

    jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
      selectedPaymentMethodId: 'pm-card',
      amountFiat: '50.00',
      rampsQuote: { id: 'quote-1' },
    } as never);

    useTransactionPayQuotesRawMock.mockReturnValue([]);

    const { result } = runHook();

    expect(result.current).toStrictEqual([]);
  });

  it('returns no alerts for fiat when amount is not entered', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
    } as ReturnType<typeof useTransactionPayToken>);

    jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
      selectedPaymentMethodId: 'pm-card',
    });

    useTransactionPayQuotesRawMock.mockReturnValue([]);

    const { result } = runHook();

    expect(result.current).toStrictEqual([]);
  });

  describe('non-fiat input gating', () => {
    it('returns no alert when no required token amount has reached the controller', () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([]);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alert when the required token amount is zero', () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '0',
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alert when the only required token is skipped by balance', () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '10000',
          skipIfBalance: true,
        } as TransactionPayRequiredToken,
      ]);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns alert once a positive required token amount has reached the controller', () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '10000',
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);

      const { result } = runHook();

      expect(result.current).toEqual([
        expect.objectContaining({
          key: AlertKeys.NoPayTokenQuotes,
          severity: Severity.Danger,
          isBlocking: true,
        }),
      ]);
    });

    it('returns no alert when isMaxAmount is set but the amount has not yet reached the controller', () => {
      jest.mocked(useTransactionPayIsMaxAmount).mockReturnValue(true);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '0',
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns alert when isMaxAmount is set and a positive amount has reached the controller', () => {
      jest.mocked(useTransactionPayIsMaxAmount).mockReturnValue(true);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '10000',
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);

      const { result } = runHook();

      expect(result.current).toEqual([
        expect.objectContaining({
          key: AlertKeys.NoPayTokenQuotes,
          severity: Severity.Danger,
          isBlocking: true,
        }),
      ]);
    });
  });

  it('returns alert for post-quote when a required token has a positive amount and no quotes', () => {
    useTransactionPayIsPostQuoteMock.mockReturnValue(true);
    useTransactionPayQuotesRawMock.mockReturnValue([]);

    useTransactionPayRequiredTokensMock.mockReturnValue([
      {
        address: ADDRESS_MOCK,
        chainId: CHAIN_ID_MOCK,
        amountRaw: '10000',
        skipIfBalance: false,
      } as TransactionPayRequiredToken,
    ]);

    const { result } = runHook();

    expect(result.current).toEqual([
      expect.objectContaining({
        key: AlertKeys.NoPayTokenQuotes,
        severity: Severity.Danger,
        isBlocking: true,
      }),
    ]);
  });

  it('returns no alerts for post-quote when a no-op raw quote is present', () => {
    // A direct, same-token route returns a no-op quote rather than an empty
    // list. Raw quotes are non-empty, so the alert is suppressed even though
    // the filtered quote list would be empty.
    useTransactionPayIsPostQuoteMock.mockReturnValue(true);
    useTransactionPayQuotesRawMock.mockReturnValue([
      {} as TransactionPayQuote<Json>,
    ]);

    useTransactionPayRequiredTokensMock.mockReturnValue([
      {
        address: ADDRESS_MOCK,
        chainId: CHAIN_ID_MOCK,
        amountRaw: '10000',
        skipIfBalance: false,
      } as TransactionPayRequiredToken,
    ]);

    const { result } = runHook();

    expect(result.current).toStrictEqual([]);
  });

  it('returns alert for post-quote when isMaxAmount is true', () => {
    useTransactionPayIsPostQuoteMock.mockReturnValue(true);
    useTransactionPayQuotesRawMock.mockReturnValue([]);
    jest.mocked(useTransactionPayIsMaxAmount).mockReturnValue(true);

    useTransactionPayRequiredTokensMock.mockReturnValue([
      {
        address: ADDRESS_MOCK,
        chainId: CHAIN_ID_MOCK,
        amountRaw: '0',
        skipIfBalance: false,
      } as TransactionPayRequiredToken,
    ]);

    const { result } = runHook();

    expect(result.current).toEqual([
      expect.objectContaining({
        key: AlertKeys.NoPayTokenQuotes,
        severity: Severity.Danger,
        isBlocking: true,
      }),
    ]);
  });

  describe('quote-required transaction types', () => {
    beforeEach(() => {
      jest.resetAllMocks();
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
      } as ReturnType<typeof useTransactionPayToken>);
      useIsTransactionPayLoadingMock.mockReturnValue(false);
      useTransactionPayQuotesRawMock.mockReturnValue([]);
      useTransactionPayIsPostQuoteMock.mockReturnValue(false);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '10000',
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: false,
        canSelectWithdrawToken: false,
      });
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue(undefined);
      jest.mocked(useTransactionPayIsMaxAmount).mockReturnValue(false);
      jest.mocked(useTransactionPayQuoteError).mockReturnValue(undefined);
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        type: TransactionType.moneyAccountDeposit,
      } as never);
    });

    it('returns alert for moneyAccountDeposit with no quotes and positive required amount', () => {
      const { result } = runHook();

      expect(result.current).toEqual([
        expect.objectContaining({
          key: AlertKeys.NoPayTokenQuotes,
          severity: Severity.Danger,
          isBlocking: true,
        }),
      ]);
    });

    it('returns no alert for moneyAccountDeposit with no required amount', () => {
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        type: TransactionType.moneyAccountDeposit,
      } as never);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '0',
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alert for moneyAccountDeposit when Max is set before the amount lands', () => {
      // Max sets isMaxAmount synchronously before amountRaw / quote loading.
      // The quote-required branch must not treat isMaxAmount alone as ready —
      // and must not latch on isQuotesLoading pulses to infer settlement
      // (empty pre-fetch pulses would re-flash the alert).
      jest.mocked(useTransactionPayIsMaxAmount).mockReturnValue(true);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '0',
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alert for moneyAccountDeposit when quotes are present', () => {
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        type: TransactionType.moneyAccountDeposit,
      } as never);
      useTransactionPayQuotesRawMock.mockReturnValue([
        {} as TransactionPayQuote<Json>,
      ]);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alert for moneyAccountDeposit while quotes are loading', () => {
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        type: TransactionType.moneyAccountDeposit,
      } as never);
      useIsTransactionPayLoadingMock.mockReturnValue(true);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });
  });

  describe('withdraw initialisation', () => {
    const BLOCKING_ALERT = expect.objectContaining({
      key: AlertKeys.NoPayTokenQuotes,
      severity: Severity.Danger,
      isBlocking: true,
    });

    beforeEach(() => {
      useTransactionPayQuotesRawMock.mockReturnValue([]);
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: true,
      });
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '10000',
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);
    });

    it('returns alert when the pay config is not initialised', () => {
      useTransactionPayIsPostQuoteMock.mockReturnValue(false);

      const { result } = runHook();

      expect(result.current).toEqual([BLOCKING_ALERT]);
    });

    it('returns no alerts once the pay config is initialised, even with no destination token set', () => {
      // Withdraws with no preferred or last-used token intentionally leave
      // payToken unset and default to a direct, same-token transfer.
      useTransactionPayIsPostQuoteMock.mockReturnValue(true);
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
      } as ReturnType<typeof useTransactionPayToken>);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alerts when the destination token and pay config are set', () => {
      // A configured same-token withdraw resolves to a direct no-op route,
      // which is returned as a non-empty raw quote list.
      useTransactionPayIsPostQuoteMock.mockReturnValue(true);
      useTransactionPayQuotesRawMock.mockReturnValue([
        {} as TransactionPayQuote<Json>,
      ]);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alerts when withdraw token selection is disabled', () => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: false,
      });
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
      } as ReturnType<typeof useTransactionPayToken>);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alerts while quotes are loading', () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
      } as ReturnType<typeof useTransactionPayToken>);
      useIsTransactionPayLoadingMock.mockReturnValue(true);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });
  });

  describe('pay-token-required transaction types', () => {
    const BLOCKING_ALERT = expect.objectContaining({
      key: AlertKeys.NoPayTokenQuotes,
      severity: Severity.Danger,
      isBlocking: true,
    });

    beforeEach(() => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
      } as ReturnType<typeof useTransactionPayToken>);
      useTransactionPayQuotesRawMock.mockReturnValue([]);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '10000',
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);
      jest.mocked(useTransactionMetadataRequest).mockReturnValue({
        type: TransactionType.perpsDeposit,
      } as never);
    });

    it('returns alert for perps deposit when no payment token is set', () => {
      const { result } = runHook();

      expect(result.current).toEqual([BLOCKING_ALERT]);
    });

    it('returns no alerts when a fiat payment method is selected', () => {
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'debit-credit-card',
      } as never);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alerts when a payment token is set and quotes are available', () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: buildPaymentTokenMock({
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
        }),
      } as ReturnType<typeof useTransactionPayToken>);
      useTransactionPayQuotesRawMock.mockReturnValue([
        {} as TransactionPayQuote<Json>,
      ]);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alerts when the required amount is zero', () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
          amountRaw: '0',
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });
  });

  describe('direct route unavailable', () => {
    const NATIVE_TOKEN_ADDRESS =
      '0x0000000000000000000000000000000000000000' as Hex;

    function createDirectRouteTotals(
      networkFeeUsd = '0.25',
    ): TransactionPayTotals {
      return {
        estimatedDuration: 0,
        fees: {
          metaMask: { fiat: '0', usd: '0' },
          provider: { fiat: '0', usd: '0' },
          sourceNetwork: {
            estimate: {
              fiat: networkFeeUsd,
              human: networkFeeUsd,
              raw: '1',
              usd: networkFeeUsd,
            },
            max: {
              fiat: networkFeeUsd,
              human: networkFeeUsd,
              raw: '1',
              usd: networkFeeUsd,
            },
          },
          targetNetwork: { fiat: '0', usd: '0' },
        },
        sourceAmount: { fiat: '10', human: '10', raw: '10000', usd: '10' },
        targetAmount: { fiat: '10', usd: '10' },
        total: { fiat: '10.25', usd: '10.25' },
      };
    }

    function createDirectRouteMetadata(
      overrides: Partial<TransactionMeta> = {},
    ): TransactionMeta {
      return {
        chainId: CHAIN_ID_MOCK,
        id: 'tx-direct-route',
        networkClientId: 'mainnet',
        requiredAssets: [
          {
            address: ADDRESS_MOCK,
            amount: '0x2710',
            standard: 'erc20',
          },
        ],
        status: TransactionStatus.unapproved,
        time: 0,
        txParams: { from: ADDRESS_MOCK },
        type: TransactionType.moneyAccountDeposit,
        ...overrides,
      };
    }

    beforeEach(() => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: buildPaymentTokenMock({
          address: ADDRESS_MOCK,
          chainId: CHAIN_ID_MOCK,
        }),
      } as ReturnType<typeof useTransactionPayToken>);
      useTransactionPayQuotesRawMock.mockReturnValue([
        {
          strategy: TransactionPayStrategy.None,
        } as TransactionPayQuote<Json>,
      ]);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          amountRaw: '10000',
          amountUsd: '10',
          chainId: CHAIN_ID_MOCK,
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);
      jest
        .mocked(useTransactionPayTotals)
        .mockReturnValue(createDirectRouteTotals());
      jest
        .mocked(useTransactionMetadataRequest)
        .mockReturnValue(createDirectRouteMetadata());
    });

    it('returns no alerts on a direct no-op route when network fee and token rate are available', () => {
      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns blocking alert on a direct no-op route when totals are missing', () => {
      jest.mocked(useTransactionPayTotals).mockReturnValue(undefined);

      const { result } = runHook();

      expect(result.current).toEqual([
        expect.objectContaining({
          field: RowAlertKey.PayWith,
          isBlocking: true,
          key: AlertKeys.NoPayTokenQuotes,
          message: strings('alert_system.no_pay_token_quotes.message'),
          severity: Severity.Danger,
          title: strings('alert_system.no_pay_token_quotes.title'),
        }),
      ]);
    });

    it('returns blocking alert on a direct no-op route when network fees are zero', () => {
      jest
        .mocked(useTransactionPayTotals)
        .mockReturnValue(createDirectRouteTotals('0'));

      const { result } = runHook();

      expect(result.current).toEqual([
        expect.objectContaining({
          isBlocking: true,
          key: AlertKeys.NoPayTokenQuotes,
          severity: Severity.Danger,
        }),
      ]);
    });

    it('returns blocking alert on a direct no-op route when an ERC-20 required asset has no fiat rate', () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([]);

      const { result } = runHook();

      expect(result.current).toEqual([
        expect.objectContaining({
          isBlocking: true,
          key: AlertKeys.NoPayTokenQuotes,
          severity: Severity.Danger,
        }),
      ]);
    });

    it('returns blocking alert on a direct no-op route when a native required asset has no USD rate', () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([]);
      jest.mocked(useTransactionMetadataRequest).mockReturnValue(
        createDirectRouteMetadata({
          chainId: '0x1',
          requiredAssets: [
            {
              address: NATIVE_TOKEN_ADDRESS,
              amount: '0x2710',
              standard: 'native',
            },
          ],
        }),
      );

      const state = merge(cloneDeep(STATE_MOCK), {
        engine: {
          backgroundState: {
            AssetsController: {},
            CurrencyRateController: { currencyRates: {} },
            NetworkController: {},
          },
        },
      });

      const { result } = renderHookWithProvider(useNoPayTokenQuotesAlert, {
        state,
      });

      expect(result.current).toEqual([
        expect.objectContaining({
          isBlocking: true,
          key: AlertKeys.NoPayTokenQuotes,
          severity: Severity.Danger,
        }),
      ]);
    });

    it('returns blocking alert for post-quote Max direct withdraw when network fees are missing', () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
      } as ReturnType<typeof useTransactionPayToken>);
      useTransactionPayIsPostQuoteMock.mockReturnValue(true);
      jest.mocked(useTransactionPayIsMaxAmount).mockReturnValue(true);
      useTransactionPayWithdrawMock.mockReturnValue({
        canSelectWithdrawToken: true,
        isWithdraw: true,
      });
      useTransactionPayQuotesRawMock.mockReturnValue([]);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          amountRaw: '0',
          amountUsd: '10',
          chainId: CHAIN_ID_MOCK,
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);
      jest
        .mocked(useTransactionPayTotals)
        .mockReturnValue(createDirectRouteTotals('0'));
      jest.mocked(useTransactionMetadataRequest).mockReturnValue(
        createDirectRouteMetadata({
          requiredAssets: undefined,
          type: TransactionType.perpsWithdraw,
        }),
      );

      const { result } = runHook();

      expect(result.current).toEqual([
        expect.objectContaining({
          isBlocking: true,
          key: AlertKeys.NoPayTokenQuotes,
          severity: Severity.Danger,
        }),
      ]);
    });

    it('returns no alerts on a direct route while quotes are loading', () => {
      useIsTransactionPayLoadingMock.mockReturnValue(true);
      jest.mocked(useTransactionPayTotals).mockReturnValue(undefined);

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alerts for moneyAccountDeposit when Max is set before amountRaw or requiredAssets is positive', () => {
      jest.mocked(useTransactionPayIsMaxAmount).mockReturnValue(true);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: ADDRESS_MOCK,
          amountRaw: '0',
          chainId: CHAIN_ID_MOCK,
          skipIfBalance: false,
        } as TransactionPayRequiredToken,
      ]);
      jest
        .mocked(useTransactionPayTotals)
        .mockReturnValue(createDirectRouteTotals('0'));
      jest.mocked(useTransactionMetadataRequest).mockReturnValue(
        createDirectRouteMetadata({
          requiredAssets: undefined,
        }),
      );

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alerts when withdraw token selection is disabled even if fees are missing', () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
      } as ReturnType<typeof useTransactionPayToken>);
      useTransactionPayWithdrawMock.mockReturnValue({
        canSelectWithdrawToken: false,
        isWithdraw: true,
      });
      jest
        .mocked(useTransactionPayTotals)
        .mockReturnValue(createDirectRouteTotals('0'));
      jest.mocked(useTransactionMetadataRequest).mockReturnValue(
        createDirectRouteMetadata({
          type: TransactionType.predictWithdraw,
        }),
      );

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });

    it('returns no alerts for non-Pay transactions even when direct-route totals are missing', () => {
      jest.mocked(useTransactionPayTotals).mockReturnValue(undefined);
      jest.mocked(useTransactionMetadataRequest).mockReturnValue(
        createDirectRouteMetadata({
          type: TransactionType.simpleSend,
        }),
      );

      const { result } = runHook();

      expect(result.current).toStrictEqual([]);
    });
  });
});
