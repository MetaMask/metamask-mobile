import { merge, noop } from 'lodash';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import {
  simpleSendTransactionControllerMock,
  transactionIdMock,
} from '../../__mocks__/controllers/transaction-controller-mock';
import { useTransactionPayMetrics } from './useTransactionPayMetrics';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';
import {
  otherControllersMock,
  tokenAddress1Mock,
} from '../../__mocks__/controllers/other-controllers-mock';
import { useTransactionPayToken } from './useTransactionPayToken';
import { act } from '@testing-library/react-native';
import { updateConfirmationMetric } from '../../../../../core/redux/slices/confirmationMetrics';
import { TransactionType } from '@metamask/transaction-controller';
import {
  PaymentOverride,
  TransactionPayQuote,
  TransactionPayRequiredToken,
  TransactionPayStrategy,
} from '@metamask/transaction-pay-controller';
import { Json } from '@metamask/utils';
import {
  useIsTransactionPayQuoteLoading,
  useTransactionPayQuoteError,
  useTransactionPayQuotes,
  useTransactionPayQuotesRaw,
  useTransactionPayRequiredTokens,
  useTransactionPayFiatPayment,
} from './useTransactionPayData';
import { useTransactionPayAvailableTokens } from './useTransactionPayAvailableTokens';
import { useAccountTokens } from '../send/useAccountTokens';
import { useTransactionPaySelectedFiatPaymentMethod } from './useTransactionPaySelectedFiatPaymentMethod';
import { AssetType } from '../../types/token';
import { selectPaymentOverrideByTransactionId } from '../../../../../selectors/transactionPayController';
import { useIsPerpsBalanceSelected } from '../../../../UI/Perps/hooks/useIsPerpsBalanceSelected';
import { selectPredictSelectedPaymentToken } from '../../../../UI/Predict/selectors/predictController';
import { useIsMoneyAccountFlagDefault } from './useIsMoneyAccountFlagDefault';
import { PaymentMethod } from '@metamask/ramps-controller';
import { useFiatPaymentHighlightedActions } from './useFiatPaymentHighlightedActions';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useTransactionPayingAccount } from '../transactions/useTransactionPayingAccount';
import { getAddressAccountType } from '../../../../../util/address';
import { useParams } from '../../../../../util/navigation/navUtils';
import { PayWithOption } from '../../components/confirm/confirm-component';
import { buildPaymentTokenMock } from '../../__mocks__/pay-token.mock';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import Engine from '../../../../../core/Engine';
import { updateBgState } from '../../../../../core/redux/slices/engine';

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    state: {},
  },
}));

jest.mock('../../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../../util/navigation/navUtils'),
  useParams: jest.fn(),
}));

jest.mock('./useTransactionPayToken');
jest.mock('../transactions/useTransactionAccountOverride');
jest.mock('../transactions/useTransactionMetadataRequest', () => {
  const actual = jest.requireActual(
    '../transactions/useTransactionMetadataRequest',
  );
  return {
    useTransactionMetadataRequest: jest.fn(() =>
      actual.useTransactionMetadataRequest(),
    ),
  };
});
jest.mock('../transactions/useTransactionPayingAccount');
jest.mock('../useTokenAmount');
jest.mock('../../../../../selectors/transactionPayController');
jest.mock('../pay/useTransactionPayData');
jest.mock('./useTransactionPayAvailableTokens');
jest.mock('../send/useAccountTokens');
jest.mock('../../../../UI/Perps/hooks/useIsPerpsBalanceSelected');
jest.mock('../../../../UI/Predict/selectors/predictController');
jest.mock('./useIsMoneyAccountFlagDefault');
jest.mock('./useTransactionPaySelectedFiatPaymentMethod');
jest.mock('./useFiatPaymentHighlightedActions');
jest.mock('../../../../../util/address');

const mockSelectConfirmationMetricsById = jest.fn();

jest.mock('../../../../../core/redux/slices/confirmationMetrics', () => ({
  ...jest.requireActual('../../../../../core/redux/slices/confirmationMetrics'),
  updateConfirmationMetric: jest.fn(),
  selectConfirmationMetricsById: (...args: unknown[]) =>
    mockSelectConfirmationMetricsById(...args),
}));

const CHAIN_ID_MOCK = '0x1';
const TOKEN_AMOUNT_MOCK = '1.23';
const PAYING_ACCOUNT_MOCK = '0x1111111111111111111111111111111111111111';
const SECOND_PAYING_ACCOUNT_MOCK = '0x2222222222222222222222222222222222222222';

const PAY_TOKEN_ASSET_MOCK = {
  address: tokenAddress1Mock,
  chainId: CHAIN_ID_MOCK,
};

const PAY_TOKEN_MOCK = buildPaymentTokenMock({
  ...PAY_TOKEN_ASSET_MOCK,
  symbol: 'TST',
});

const QUOTE_MOCK = {
  dust: {
    fiat: '0.6',
    usd: '0.5',
  },
  strategy: TransactionPayStrategy.Relay,
} as TransactionPayQuote<Json>;

const NOOP_QUOTE_MOCK = {
  strategy: TransactionPayStrategy.None,
} as TransactionPayQuote<Json>;

function runHook({ type }: { type?: TransactionType } = {}) {
  const state = merge(
    {},
    simpleSendTransactionControllerMock,
    transactionApprovalControllerMock,
    otherControllersMock,
  );

  state.engine.backgroundState.TransactionController.transactions[0].type =
    type ?? TransactionType.perpsDeposit;

  return renderHookWithProvider(useTransactionPayMetrics, {
    state,
  });
}

describe('useTransactionPayMetrics', () => {
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const updateConfirmationMetricMock = jest.mocked(updateConfirmationMetric);
  const useTransactionPayQuotesMock = jest.mocked(useTransactionPayQuotes);
  const useTransactionPayQuotesRawMock = jest.mocked(
    useTransactionPayQuotesRaw,
  );

  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );

  const useTransactionPayAvailableTokensMock = jest.mocked(
    useTransactionPayAvailableTokens,
  );

  const useAccountTokensMock = jest.mocked(useAccountTokens);
  const selectPaymentOverrideMock = jest.mocked(
    selectPaymentOverrideByTransactionId,
  );
  const useIsPerpsBalanceSelectedMock = jest.mocked(useIsPerpsBalanceSelected);
  const selectPredictSelectedPaymentTokenMock = jest.mocked(
    selectPredictSelectedPaymentToken,
  );
  const useIsMoneyAccountFlagDefaultMock = jest.mocked(
    useIsMoneyAccountFlagDefault,
  );
  const useTransactionPayFiatPaymentMock = jest.mocked(
    useTransactionPayFiatPayment,
  );
  const useTransactionPaySelectedFiatPaymentMethodMock = jest.mocked(
    useTransactionPaySelectedFiatPaymentMethod,
  );
  const useFiatPaymentHighlightedActionsMock = jest.mocked(
    useFiatPaymentHighlightedActions,
  );
  const useTransactionAccountOverrideMock = jest.mocked(
    useTransactionAccountOverride,
  );
  const useTransactionMetadataRequestMock = jest.mocked(
    useTransactionMetadataRequest,
  );
  const useTransactionPayingAccountMock = jest.mocked(
    useTransactionPayingAccount,
  );
  const getAddressAccountTypeMock = jest.mocked(getAddressAccountType);
  const useParamsMock = jest.mocked(useParams);
  const useIsTransactionPayQuoteLoadingMock = jest.mocked(
    useIsTransactionPayQuoteLoading,
  );
  const useTransactionPayQuoteErrorMock = jest.mocked(
    useTransactionPayQuoteError,
  );

  afterEach(() => {
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    const actualTxMeta = jest.requireActual(
      '../transactions/useTransactionMetadataRequest',
    );
    useTransactionMetadataRequestMock.mockImplementation(() =>
      actualTxMeta.useTransactionMetadataRequest(),
    );

    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: noop as never,
    });

    useTransactionPayRequiredTokensMock.mockReturnValue([
      {
        amountHuman: TOKEN_AMOUNT_MOCK,
      } as TransactionPayRequiredToken,
    ]);

    updateConfirmationMetricMock.mockReturnValue({
      type: 'test',
    } as never);

    useTransactionPayQuotesMock.mockReturnValue([]);
    useTransactionPayQuotesRawMock.mockReturnValue([]);
    useAccountTokensMock.mockReturnValue([]);
    mockSelectConfirmationMetricsById.mockReturnValue(undefined);

    useTransactionPayAvailableTokensMock.mockReturnValue({
      availableTokens: [{}, {}, {}, {}, {}] as AssetType[],
      hasTokens: true,
    });

    selectPaymentOverrideMock.mockReturnValue(undefined);
    useIsPerpsBalanceSelectedMock.mockReturnValue(false);
    selectPredictSelectedPaymentTokenMock.mockReturnValue({
      address: '0x123',
      chainId: '0x1',
    });
    useIsMoneyAccountFlagDefaultMock.mockReturnValue(false);
    useTransactionPayFiatPaymentMock.mockReturnValue(undefined);
    useFiatPaymentHighlightedActionsMock.mockReturnValue([]);
    useTransactionPaySelectedFiatPaymentMethodMock.mockReturnValue(undefined);
    useTransactionPayingAccountMock.mockReturnValue(PAYING_ACCOUNT_MOCK);
    getAddressAccountTypeMock.mockReturnValue('MetaMask');
    useTransactionAccountOverrideMock.mockReturnValue(undefined);
    useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);
    useTransactionPayQuoteErrorMock.mockReturnValue(undefined);
    useParamsMock.mockReturnValue({});
  });

  it('includes available crypto method even before a pay token is selected', async () => {
    runHook();

    await act(async () => noop());

    expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
      id: transactionIdMock,
      params: {
        properties: {
          mm_pay_payment_method_available: ['crypto'],
          mm_pay_payment_token_list_size: 5,
        },
        sensitiveProperties: {},
      },
    });
  });

  it('includes UI-only properties when pay token is selected', async () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: noop,
    });

    runHook();

    await act(async () => noop());

    expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
      id: transactionIdMock,
      params: {
        properties: expect.objectContaining({
          mm_pay_token_presented: PAY_TOKEN_MOCK.symbol,
          mm_pay_chain_presented: PAY_TOKEN_ASSET_MOCK.chainId,
          mm_pay_payment_token_list_size: 5,
          mm_pay_quote_requested: false,
          mm_pay_quote_loaded: false,
          mm_pay_chain_highest_balance_caip: null,
        }),
        sensitiveProperties: {},
      },
    });
  });

  it('does not include builder-owned properties', async () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: noop,
    });

    useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);

    runHook();

    await act(async () => noop());

    const calledProps = (
      updateConfirmationMetricMock.mock.calls[0]?.[0] as {
        params: { properties: Record<string, unknown> };
      }
    )?.params?.properties;

    expect(calledProps).not.toHaveProperty('mm_pay');
    expect(calledProps).not.toHaveProperty('mm_pay_token_selected');
    expect(calledProps).not.toHaveProperty('mm_pay_chain_selected');
    expect(calledProps).not.toHaveProperty('mm_pay_use_case');
    expect(calledProps).not.toHaveProperty('mm_pay_sending_value_usd');
    expect(calledProps).not.toHaveProperty('mm_pay_receiving_value_usd');
    expect(calledProps).not.toHaveProperty('mm_pay_metamask_fee_usd');
    expect(calledProps).not.toHaveProperty('mm_pay_strategy');
    expect(calledProps).not.toHaveProperty('mm_pay_network_fee_usd');
    expect(calledProps).not.toHaveProperty('mm_pay_provider_fee_usd');
    expect(calledProps).not.toHaveProperty('mm_pay_transaction_step');
    expect(calledProps).not.toHaveProperty('mm_pay_transaction_step_total');
  });

  it('includes simulation_sending_assets_total_value for perps deposit', async () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: noop,
    });

    runHook();

    await act(async () => noop());

    expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
      id: transactionIdMock,
      params: {
        properties: expect.objectContaining({
          simulation_sending_assets_total_value: 1.23,
        }),
        sensitiveProperties: {},
      },
    });
  });

  it('includes simulation_sending_assets_total_value for predict deposit', async () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: noop,
    });

    runHook({ type: TransactionType.predictDeposit });

    await act(async () => noop());

    expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
      id: transactionIdMock,
      params: {
        properties: expect.objectContaining({
          simulation_sending_assets_total_value: 1.23,
        }),
        sensitiveProperties: {},
      },
    });
  });

  it('includes simulation_sending_assets_total_value for predict deposit and order', async () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: noop,
    });

    runHook({ type: TransactionType.predictDepositAndOrder });

    await act(async () => noop());

    expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
      id: transactionIdMock,
      params: {
        properties: expect.objectContaining({
          simulation_sending_assets_total_value: 1.23,
        }),
        sensitiveProperties: {},
      },
    });
  });

  it('includes simulation_sending_assets_total_value for predictKalshiDeposit', async () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: noop,
    });

    runHook({ type: TransactionType.predictKalshiDeposit });

    await act(async () => noop());

    expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
      id: transactionIdMock,
      params: {
        properties: expect.objectContaining({
          simulation_sending_assets_total_value: 1.23,
        }),
        sensitiveProperties: {},
      },
    });
  });

  it('includes simulation_sending_assets_total_value for money account deposit', async () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: noop,
    });

    runHook({ type: TransactionType.moneyAccountDeposit });

    await act(async () => noop());

    expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
      id: transactionIdMock,
      params: {
        properties: expect.objectContaining({
          simulation_sending_assets_total_value: 1.23,
        }),
        sensitiveProperties: {},
      },
    });
  });

  it('omits simulation_sending_assets_total_value for money account withdraw', async () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: noop,
    });

    runHook({ type: TransactionType.moneyAccountWithdraw });

    await act(async () => noop());

    const calledProps = (
      updateConfirmationMetricMock.mock.calls[0]?.[0] as {
        params: { properties: Record<string, unknown> };
      }
    )?.params?.properties;

    expect(calledProps).not.toHaveProperty(
      'simulation_sending_assets_total_value',
    );
  });

  describe('mm_pay_quote_requested', () => {
    it('is false initially', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_quote_requested: false,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is true when stored in metrics', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
      mockSelectConfirmationMetricsById.mockReturnValue({
        properties: { mm_pay_quote_requested: true },
      });

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_quote_requested: true,
          }),
          sensitiveProperties: {},
        },
      });
    });
  });

  describe('mm_pay_quote_loaded', () => {
    it('is true when has quotes', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
      useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_quote_loaded: true,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is false when no quotes', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
      useTransactionPayQuotesMock.mockReturnValue([]);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_quote_loaded: false,
          }),
          sensitiveProperties: {},
        },
      });
    });
  });

  describe('mm_pay_payment_method_available', () => {
    it('includes crypto and normalized fiat payment method types', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useFiatPaymentHighlightedActionsMock.mockReturnValue([
        { paymentType: 'debit-credit-card' },
        { paymentType: 'bank-transfer' },
        { paymentType: 'google-pay' },
      ] as ReturnType<typeof useFiatPaymentHighlightedActions>);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_payment_method_available: [
              'crypto',
              'debit_credit_card',
              'bank_transfer',
              'google_pay',
            ],
          }),
          sensitiveProperties: {},
        },
      });
    });

    it.each([
      ['sepa-bank-transfer', 'bank_transfer'],
      ['instant-bank-transfer', 'bank_transfer'],
      ['revolut-pay', 'rev_pay'],
      ['rev-pay', 'rev_pay'],
      ['apple-pay', 'apple_pay'],
    ])('normalizes %s to %s', async (paymentType, expected) => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useFiatPaymentHighlightedActionsMock.mockReturnValue([
        { paymentType },
      ] as ReturnType<typeof useFiatPaymentHighlightedActions>);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_payment_method_available: ['crypto', expected],
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('excludes crypto when all tokens are disabled even if hasTokens is true (post-quote)', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [
          { disabled: true },
          { disabled: true },
        ] as AssetType[],
        hasTokens: true,
      });

      useFiatPaymentHighlightedActionsMock.mockReturnValue([
        { paymentType: 'debit-credit-card' },
      ] as ReturnType<typeof useFiatPaymentHighlightedActions>);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_payment_method_available: ['debit_credit_card'],
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('excludes crypto when crypto tokens are unavailable', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [] as AssetType[],
        hasTokens: false,
      });

      useFiatPaymentHighlightedActionsMock.mockReturnValue([
        { paymentType: 'debit-credit-card' },
      ] as ReturnType<typeof useFiatPaymentHighlightedActions>);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_payment_method_available: ['debit_credit_card'],
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is an empty array when no payment methods are available', async () => {
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [] as AssetType[],
        hasTokens: false,
      });

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_payment_method_available: [],
            mm_pay_payment_token_list_size: 0,
          }),
          sensitiveProperties: {},
        },
      });
    });
  });

  describe('mm_pay_payment_method_presented', () => {
    it('is crypto when no fiat method is selected on load', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useTransactionPaySelectedFiatPaymentMethodMock.mockReturnValue(undefined);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_payment_method_presented: 'crypto',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is the fiat paymentType when a fiat method is auto-selected on load', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useTransactionPaySelectedFiatPaymentMethodMock.mockReturnValue({
        paymentType: 'debit-credit-card',
      } as PaymentMethod);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_payment_method_presented: 'debit_credit_card',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is the fiat paymentType when fiat is selected before crypto pay token loads', async () => {
      useTransactionPayAvailableTokensMock.mockReturnValue({
        availableTokens: [] as AssetType[],
        hasTokens: false,
      });

      useFiatPaymentHighlightedActionsMock.mockReturnValue([
        { paymentType: 'revolut-pay' },
      ] as ReturnType<typeof useFiatPaymentHighlightedActions>);

      useTransactionPaySelectedFiatPaymentMethodMock.mockReturnValue({
        paymentType: 'revolut-pay',
      } as PaymentMethod);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_payment_method_available: ['rev_pay'],
            mm_pay_payment_method_presented: 'rev_pay',
            mm_pay_payment_token_list_size: 0,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is omitted when no method has been selected yet', async () => {
      runHook();

      await act(async () => noop());

      const calledProps = (
        updateConfirmationMetricMock.mock.calls[0]?.[0] as {
          params: { properties: Record<string, unknown> };
        }
      )?.params?.properties;

      expect(calledProps).not.toHaveProperty('mm_pay_payment_method_presented');
    });
  });

  describe('mm_pay_chain_highest_balance_caip', () => {
    it('is null when no tokens', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
      useAccountTokensMock.mockReturnValue([]);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_chain_highest_balance_caip: null,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('returns CAIP chainId with highest balance', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
      useAccountTokensMock.mockReturnValue([
        { chainId: '0x1', fiat: { balance: 100 } },
        { chainId: '0x1', fiat: { balance: 50 } },
        { chainId: '0x38', fiat: { balance: 200 } },
        { chainId: '0x89', fiat: { balance: 30 } },
      ] as AssetType[]);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_chain_highest_balance_caip: 'eip155:56',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('preserves CAIP chainId if already in CAIP format', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
      useAccountTokensMock.mockReturnValue([
        {
          chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
          fiat: { balance: 500 },
        },
        { chainId: '0x1', fiat: { balance: 100 } },
      ] as AssetType[]);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_chain_highest_balance_caip:
              'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
          }),
          sensitiveProperties: {},
        },
      });
    });
  });

  describe('mm_pay_section_source', () => {
    beforeEach(() => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
    });

    it('tracks Ledger when a Ledger account pays', async () => {
      useTransactionAccountOverrideMock.mockReturnValue(PAYING_ACCOUNT_MOCK);
      getAddressAccountTypeMock.mockReturnValue('Ledger');

      runHook({ type: TransactionType.moneyAccountDeposit });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_source_presented: 'Ledger',
            mm_pay_account_type_source_selected: 'Ledger',
            mm_pay_source_mm_account_switch_count: 0,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is money-account when payment override is MoneyAccount', async () => {
      selectPaymentOverrideMock.mockReturnValue(PaymentOverride.MoneyAccount);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_source_presented: 'money-account',
            mm_pay_account_type_source_selected: 'money-account',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('uses the selected pay token when the money-account flag default has no override', async () => {
      useIsMoneyAccountFlagDefaultMock.mockReturnValue(true);

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_source_presented: 'metamask',
            mm_pay_account_type_source_selected: 'metamask',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is perps when perps balance selected for perpsDepositAndOrder', async () => {
      useIsPerpsBalanceSelectedMock.mockReturnValue(true);

      runHook({ type: TransactionType.perpsDepositAndOrder });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_source_presented: 'perps',
            mm_pay_account_type_source_selected: 'perps',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('uses the account type when perps balance is unused', async () => {
      useIsPerpsBalanceSelectedMock.mockReturnValue(true);

      runHook({ type: TransactionType.perpsDeposit });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_source_selected: 'metamask',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is predict when predict balance selected for predictDepositAndOrder', async () => {
      selectPredictSelectedPaymentTokenMock.mockReturnValue(null);

      runHook({ type: TransactionType.predictDepositAndOrder });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_source_presented: 'predict',
            mm_pay_account_type_source_selected: 'predict',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is bank-card when fiat payment is selected', async () => {
      useTransactionPayFiatPaymentMock.mockReturnValue({
        selectedPaymentMethodId: 'pm_123',
      });

      runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_source_presented: 'bank-card',
            mm_pay_account_type_source_selected: 'bank-card',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is not included when no pay token', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
        setPayToken: noop as never,
      });

      runHook();

      await act(async () => noop());

      const calledProps = (
        updateConfirmationMetricMock.mock.calls[0]?.[0] as {
          params: { properties: Record<string, unknown> };
        }
      )?.params?.properties;

      expect(calledProps).not.toHaveProperty(
        'mm_pay_account_type_source_presented',
      );
      expect(calledProps).not.toHaveProperty(
        'mm_pay_account_type_source_selected',
      );
      expect(calledProps).not.toHaveProperty(
        'mm_pay_source_mm_account_switch_count',
      );
    });

    it('increments switch count on section change', async () => {
      const { rerender } = runHook();

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_source_presented: 'metamask',
            mm_pay_account_type_source_selected: 'metamask',
            mm_pay_source_mm_account_switch_count: 0,
          }),
          sensitiveProperties: {},
        },
      });

      selectPaymentOverrideMock.mockReturnValue(PaymentOverride.MoneyAccount);

      rerender({});

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_source_presented: 'metamask',
            mm_pay_account_type_source_selected: 'money-account',
            mm_pay_source_mm_account_switch_count: 1,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it.each([
      TransactionType.moneyAccountDeposit,
      TransactionType.membershipSubscription,
    ] as const)(
      'increments switch count when payer changes between two MetaMask accounts on %s',
      async (type) => {
        useTransactionAccountOverrideMock.mockReturnValue(PAYING_ACCOUNT_MOCK);

        const { rerender } = runHook({ type });

        await act(async () => noop());

        useTransactionAccountOverrideMock.mockReturnValue(
          SECOND_PAYING_ACCOUNT_MOCK,
        );
        useTransactionPayingAccountMock.mockReturnValue(
          SECOND_PAYING_ACCOUNT_MOCK,
        );

        rerender({});

        await act(async () => noop());

        expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
          id: transactionIdMock,
          params: {
            properties: expect.objectContaining({
              mm_pay_account_type_source_presented: 'metamask',
              mm_pay_account_type_source_selected: 'metamask',
              mm_pay_source_mm_account_switch_count: 1,
            }),
            sensitiveProperties: {},
          },
        });
      },
    );

    it('money-account override takes priority over perps and predict', async () => {
      selectPaymentOverrideMock.mockReturnValue(PaymentOverride.MoneyAccount);
      useIsPerpsBalanceSelectedMock.mockReturnValue(true);
      selectPredictSelectedPaymentTokenMock.mockReturnValue(null);

      runHook({ type: TransactionType.perpsDepositAndOrder });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_source_selected: 'money-account',
          }),
          sensitiveProperties: {},
        },
      });
    });
  });

  describe('mm_pay_section_recipient', () => {
    beforeEach(() => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
    });

    it('is perps for perpsDeposit', async () => {
      runHook({ type: TransactionType.perpsDeposit });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_presented: 'perps',
            mm_pay_account_type_recipient_selected: 'perps',
            mm_pay_recipient_mm_account_switch_count: 0,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is perps for perpsDepositAndOrder', async () => {
      runHook({ type: TransactionType.perpsDepositAndOrder });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_presented: 'perps',
            mm_pay_account_type_recipient_selected: 'perps',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is predict for predictDeposit', async () => {
      runHook({ type: TransactionType.predictDeposit });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_presented: 'predict',
            mm_pay_account_type_recipient_selected: 'predict',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is money-account for moneyAccountDeposit', async () => {
      runHook({ type: TransactionType.moneyAccountDeposit });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_presented: 'money-account',
            mm_pay_account_type_recipient_selected: 'money-account',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('uses PayWithBottomSheet state for perpsWithdraw', async () => {
      runHook({ type: TransactionType.perpsWithdraw });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_presented: 'crypto',
            mm_pay_account_type_recipient_selected: 'crypto',
            mm_pay_recipient_mm_account_switch_count: 0,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('uses PayWithBottomSheet state for predictWithdraw', async () => {
      runHook({ type: TransactionType.predictWithdraw });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_selected: 'crypto',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('uses PayWithBottomSheet state for moneyAccountWithdraw', async () => {
      selectPaymentOverrideMock.mockReturnValue(PaymentOverride.MoneyAccount);

      runHook({ type: TransactionType.moneyAccountWithdraw });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_selected: 'money-account',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('tracks recipient switch count for withdrawals', async () => {
      const { rerender } = runHook({ type: TransactionType.perpsWithdraw });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_presented: 'crypto',
            mm_pay_account_type_recipient_selected: 'crypto',
            mm_pay_recipient_mm_account_switch_count: 0,
          }),
          sensitiveProperties: {},
        },
      });

      selectPaymentOverrideMock.mockReturnValue(PaymentOverride.MoneyAccount);

      rerender({});

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_presented: 'crypto',
            mm_pay_account_type_recipient_selected: 'money-account',
            mm_pay_recipient_mm_account_switch_count: 1,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('increments recipient switch count when recipient changes between two MetaMask accounts on moneyAccountWithdraw', async () => {
      useTransactionAccountOverrideMock.mockReturnValue(PAYING_ACCOUNT_MOCK);

      const { rerender } = runHook({
        type: TransactionType.moneyAccountWithdraw,
      });

      await act(async () => noop());

      useTransactionAccountOverrideMock.mockReturnValue(
        SECOND_PAYING_ACCOUNT_MOCK,
      );

      rerender({});

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_presented: 'crypto',
            mm_pay_account_type_recipient_selected: 'crypto',
            mm_pay_recipient_mm_account_switch_count: 1,
            mm_pay_source_mm_account_switch_count: 0,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('keeps recipient as money-account with zero recipient switches on membershipSubscription', async () => {
      const { rerender } = runHook({
        type: TransactionType.membershipSubscription,
      });

      await act(async () => noop());

      selectPaymentOverrideMock.mockReturnValue(PaymentOverride.MoneyAccount);
      rerender({});

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_account_type_recipient_presented: 'money-account',
            mm_pay_account_type_recipient_selected: 'money-account',
            mm_pay_recipient_mm_account_switch_count: 0,
          }),
          sensitiveProperties: {},
        },
      });
    });

    describe('recipient sub-account switch count', () => {
      it.each([
        [TransactionType.predictDeposit, 'predict'],
        [TransactionType.perpsDeposit, 'perps'],
        [TransactionType.perpsLighterDeposit, 'perps'],
      ] as const)(
        'counts recipient sub-account round trip as 2 for %s while keeping source switch count at 0',
        async (type, expectedSection) => {
          selectPaymentOverrideMock.mockReturnValue(
            PaymentOverride.MoneyAccount,
          );
          useTransactionMetadataRequestMock.mockReturnValue({
            id: transactionIdMock,
            type,
            txParams: { from: PAYING_ACCOUNT_MOCK },
          } as never);

          const { rerender } = runHook({ type });

          await act(async () => noop());

          const secondTxId =
            type === TransactionType.predictDeposit
              ? transactionIdMock
              : 'tx-2';
          useTransactionMetadataRequestMock.mockReturnValue({
            id: secondTxId,
            type,
            txParams: { from: SECOND_PAYING_ACCOUNT_MOCK },
          } as never);
          rerender({});

          await act(async () => noop());

          expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
            id: secondTxId,
            params: {
              properties: expect.objectContaining({
                mm_pay_account_type_recipient_presented: expectedSection,
                mm_pay_account_type_recipient_selected: expectedSection,
                mm_pay_recipient_mm_account_switch_count: 1,
                mm_pay_source_mm_account_switch_count: 0,
              }),
              sensitiveProperties: {},
            },
          });

          const thirdTxId =
            type === TransactionType.predictDeposit
              ? transactionIdMock
              : 'tx-3';
          useTransactionMetadataRequestMock.mockReturnValue({
            id: thirdTxId,
            type,
            txParams: { from: PAYING_ACCOUNT_MOCK },
          } as never);
          rerender({});

          await act(async () => noop());

          expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
            id: thirdTxId,
            params: {
              properties: expect.objectContaining({
                mm_pay_recipient_mm_account_switch_count: 2,
                mm_pay_source_mm_account_switch_count: 0,
              }),
              sensitiveProperties: {},
            },
          });
        },
      );

      it.each([
        TransactionType.perpsDeposit,
        TransactionType.perpsLighterDeposit,
      ] as const)(
        'carries recipient switch count onto replacement transaction via ApprovalController and TransactionController state for %s',
        async (type) => {
          selectPaymentOverrideMock.mockReturnValue(
            PaymentOverride.MoneyAccount,
          );

          const state = merge(
            {},
            simpleSendTransactionControllerMock,
            transactionApprovalControllerMock,
            otherControllersMock,
          );
          const baseTx =
            state.engine.backgroundState.TransactionController.transactions[0];
          baseTx.type = type;
          baseTx.txParams.from = PAYING_ACCOUNT_MOCK;

          const baseApproval =
            state.engine.backgroundState.ApprovalController.pendingApprovals[
              transactionIdMock
            ];

          const { rerender, store } = renderHookWithProvider(
            useTransactionPayMetrics,
            { state },
          );

          await act(async () => noop());

          expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
            id: transactionIdMock,
            params: {
              properties: expect.objectContaining({
                mm_pay_account_type_recipient_presented: 'perps',
                mm_pay_account_type_recipient_selected: 'perps',
                mm_pay_recipient_mm_account_switch_count: 0,
              }),
              sensitiveProperties: {},
            },
          });

          const secondTxId = 'perps-replacement-tx-2';
          const secondTx = merge({}, baseTx, {
            id: secondTxId,
            txParams: { ...baseTx.txParams, from: SECOND_PAYING_ACCOUNT_MOCK },
          });
          const secondApproval = merge({}, baseApproval, {
            id: secondTxId,
            requestData: { txId: secondTxId },
          });

          // Simulate PerpsAccountPickerRow: addTransaction creates tx-2 first,
          // then ApprovalController.rejectRequest removes tx-1.
          await act(async () => {
            Object.assign(Engine, {
              state: {
                TransactionController: {
                  ...state.engine.backgroundState.TransactionController,
                  transactions: [baseTx, secondTx],
                },
                ApprovalController: {
                  ...state.engine.backgroundState.ApprovalController,
                  pendingApprovals: {
                    [transactionIdMock]: baseApproval,
                    [secondTxId]: secondApproval,
                  },
                },
              },
            });
            store.dispatch(updateBgState({ key: 'TransactionController' }));
            store.dispatch(updateBgState({ key: 'ApprovalController' }));
          });

          // Reject old approval; new tx starts with no payToken yet.
          useTransactionPayTokenMock.mockReturnValue({
            payToken: undefined,
            setPayToken: noop,
          });
          await act(async () => {
            Object.assign(Engine, {
              state: {
                ...Engine.state,
                ApprovalController: {
                  ...state.engine.backgroundState.ApprovalController,
                  pendingApprovals: {
                    [secondTxId]: secondApproval,
                  },
                },
              },
            });
            store.dispatch(updateBgState({ key: 'ApprovalController' }));
          });

          // Automatic pay token selection populates payToken on tx-2.
          useTransactionPayTokenMock.mockReturnValue({
            payToken: PAY_TOKEN_MOCK,
            setPayToken: noop,
          });
          rerender({});

          await act(async () => noop());

          expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
            id: secondTxId,
            params: {
              properties: expect.objectContaining({
                mm_pay_account_type_recipient_presented: 'perps',
                mm_pay_account_type_recipient_selected: 'perps',
                mm_pay_recipient_mm_account_switch_count: 1,
                mm_pay_source_mm_account_switch_count: 0,
              }),
              sensitiveProperties: {},
            },
          });
        },
      );

      it.each([
        TransactionType.perpsDeposit,
        TransactionType.perpsLighterDeposit,
      ] as const)(
        'carries recipient switch count onto replacement transaction when hook remounts for %s',
        async (type) => {
          selectPaymentOverrideMock.mockReturnValue(
            PaymentOverride.MoneyAccount,
          );

          const state = merge(
            {},
            simpleSendTransactionControllerMock,
            transactionApprovalControllerMock,
            otherControllersMock,
          );
          const baseTx =
            state.engine.backgroundState.TransactionController.transactions[0];
          baseTx.type = type;
          baseTx.txParams.from = PAYING_ACCOUNT_MOCK;

          const baseApproval =
            state.engine.backgroundState.ApprovalController.pendingApprovals[
              transactionIdMock
            ];

          const firstRender = renderHookWithProvider(useTransactionPayMetrics, {
            state,
          });
          await act(async () => noop());

          expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
            id: transactionIdMock,
            params: {
              properties: expect.objectContaining({
                mm_pay_recipient_mm_account_switch_count: 0,
              }),
              sensitiveProperties: {},
            },
          });

          firstRender.unmount();

          const secondTxId = 'perps-replacement-tx-2';
          const secondTx = merge({}, baseTx, {
            id: secondTxId,
            txParams: { ...baseTx.txParams, from: SECOND_PAYING_ACCOUNT_MOCK },
          });
          const secondApproval = merge({}, baseApproval, {
            id: secondTxId,
            requestData: { txId: secondTxId },
          });

          const replacementState = merge({}, state);
          replacementState.engine.backgroundState.TransactionController.transactions =
            [secondTx];
          replacementState.engine.backgroundState.ApprovalController.pendingApprovals =
            {
              [secondTxId]: secondApproval,
            };

          mockSelectConfirmationMetricsById.mockImplementation(
            (_rootState: unknown, id: string) =>
              id === secondTxId
                ? {
                    properties: { mm_pay_recipient_mm_account_switch_count: 1 },
                  }
                : undefined,
          );
          useTransactionPayTokenMock.mockReturnValue({
            payToken: undefined,
            setPayToken: noop,
          });

          const secondRender = renderHookWithProvider(
            useTransactionPayMetrics,
            { state: replacementState },
          );
          await act(async () => noop());

          useTransactionPayTokenMock.mockReturnValue({
            payToken: PAY_TOKEN_MOCK,
            setPayToken: noop,
          });
          secondRender.rerender({});
          await act(async () => noop());

          expect(updateConfirmationMetricMock).toHaveBeenLastCalledWith({
            id: secondTxId,
            params: {
              properties: expect.objectContaining({
                mm_pay_account_type_recipient_presented: 'perps',
                mm_pay_account_type_recipient_selected: 'perps',
                mm_pay_recipient_mm_account_switch_count: 1,
                mm_pay_source_mm_account_switch_count: 0,
              }),
              sensitiveProperties: {},
            },
          });
        },
      );
    });

    it('is not included when no pay token', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
        setPayToken: noop as never,
      });

      runHook();

      await act(async () => noop());

      const calledProps = (
        updateConfirmationMetricMock.mock.calls[0]?.[0] as {
          params: { properties: Record<string, unknown> };
        }
      )?.params?.properties;

      expect(calledProps).not.toHaveProperty(
        'mm_pay_account_type_recipient_presented',
      );
      expect(calledProps).not.toHaveProperty(
        'mm_pay_account_type_recipient_selected',
      );
      expect(calledProps).not.toHaveProperty(
        'mm_pay_recipient_mm_account_switch_count',
      );
    });
  });

  describe('mm_pay_entry_point', () => {
    beforeEach(() => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
    });

    it('is perps for perpsDeposit', async () => {
      runHook({ type: TransactionType.perpsDeposit });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_entry_point: 'perps',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is perps for perpsDepositAndOrder', async () => {
      runHook({ type: TransactionType.perpsDepositAndOrder });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_entry_point: 'perps',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is perps for perpsWithdraw', async () => {
      runHook({ type: TransactionType.perpsWithdraw });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_entry_point: 'perps',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is predict for predictDeposit', async () => {
      runHook({ type: TransactionType.predictDeposit });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_entry_point: 'predict',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is predict for predictDepositAndOrder', async () => {
      runHook({ type: TransactionType.predictDepositAndOrder });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_entry_point: 'predict',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is predict for predictKalshiDeposit', async () => {
      runHook({ type: TransactionType.predictKalshiDeposit });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_entry_point: 'predict',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is money_account for moneyAccountDeposit', async () => {
      runHook({ type: TransactionType.moneyAccountDeposit });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_entry_point: 'money_account',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is money_account for moneyAccountWithdraw', async () => {
      runHook({ type: TransactionType.moneyAccountWithdraw });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_entry_point: 'money_account',
          }),
          sensitiveProperties: {},
        },
      });
    });

    it.each([
      TransactionType.perpsDeposit,
      TransactionType.perpsDepositAndOrder,
      TransactionType.predictDeposit,
      TransactionType.predictDepositAndOrder,
    ])(
      'is money_account for %s started from the Money account UI',
      async (type) => {
        useParamsMock.mockReturnValue({
          payWithOption: PayWithOption.MoneyAccount,
        });

        runHook({ type });

        await act(async () => noop());

        expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
          id: transactionIdMock,
          params: {
            properties: expect.objectContaining({
              mm_pay_entry_point: 'money_account',
            }),
            sensitiveProperties: {},
          },
        });
      },
    );

    it('is null for unrecognized transaction types', async () => {
      runHook({ type: TransactionType.simpleSend });

      await act(async () => noop());

      expect(updateConfirmationMetricMock).toHaveBeenCalledWith({
        id: transactionIdMock,
        params: {
          properties: expect.objectContaining({
            mm_pay_entry_point: null,
          }),
          sensitiveProperties: {},
        },
      });
    });

    it('is not included when no pay token', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
        setPayToken: noop as never,
      });

      runHook();

      await act(async () => noop());

      const calledProps = (
        updateConfirmationMetricMock.mock.calls[0]?.[0] as {
          params: { properties: Record<string, unknown> };
        }
      )?.params?.properties;

      expect(calledProps).not.toHaveProperty('mm_pay_entry_point');
    });
  });

  describe('timing metrics', () => {
    function timingDispatches(prop: string) {
      return updateConfirmationMetricMock.mock.calls.filter(
        (call) =>
          prop in
          (call[0] as { params: { properties: Record<string, unknown> } })
            .params.properties,
      );
    }

    it('does not dispatch confirmation_time_to_open_ms, which useConfirmationLoadMetrics owns', async () => {
      jest.spyOn(Date, 'now').mockReturnValue(1746696741463);

      runHook({ type: TransactionType.perpsDeposit });
      await act(async () => noop());

      expect(timingDispatches('confirmation_time_to_open_ms')).toHaveLength(0);
    });

    it('dispatches confirmation_time_to_load_info_ms when pay token loads', async () => {
      jest.spyOn(Date, 'now').mockReturnValue(1746696741463);

      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      runHook({ type: TransactionType.perpsDeposit });
      await act(async () => noop());

      const calls = timingDispatches('confirmation_time_to_load_info_ms');
      expect(calls).toHaveLength(1);
    });

    it('waits for account override on moneyAccountDeposit before dispatching load info', async () => {
      jest.spyOn(Date, 'now').mockReturnValue(1746696741463);

      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
      useTransactionAccountOverrideMock.mockReturnValue(undefined);

      const { rerender } = runHook({
        type: TransactionType.moneyAccountDeposit,
      });
      await act(async () => noop());

      expect(
        timingDispatches('confirmation_time_to_load_info_ms'),
      ).toHaveLength(0);

      useTransactionAccountOverrideMock.mockReturnValue('0xabc');
      rerender({});
      await act(async () => noop());

      expect(
        timingDispatches('confirmation_time_to_load_info_ms'),
      ).toHaveLength(1);
    });

    it('does not dispatch load info when pay token never loads', async () => {
      runHook();
      await act(async () => noop());

      expect(
        timingDispatches('confirmation_time_to_load_info_ms'),
      ).toHaveLength(0);
    });

    it('dispatches each metric exactly once across re-renders', async () => {
      jest.spyOn(Date, 'now').mockReturnValue(1746696741463);

      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      const { rerender } = runHook({ type: TransactionType.perpsDeposit });
      await act(async () => noop());

      rerender({});
      await act(async () => noop());

      expect(
        timingDispatches('confirmation_time_to_load_info_ms'),
      ).toHaveLength(1);
    });

    it('dispatches mm_pay_time_to_load_quote_ms when quote arrives after request', async () => {
      const requestTime = 1746696742000;
      const quoteArrivalTime = 1746696742600;

      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
      mockSelectConfirmationMetricsById.mockReturnValue({
        properties: { mm_pay_quote_requested: false },
      });
      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = runHook({ type: TransactionType.perpsDeposit });
      await act(async () => noop());

      expect(timingDispatches('mm_pay_time_to_load_quote_ms')).toHaveLength(0);

      jest.spyOn(Date, 'now').mockReturnValue(requestTime);
      mockSelectConfirmationMetricsById.mockReturnValue({
        properties: { mm_pay_quote_requested: true },
      });
      rerender({});
      await act(async () => noop());

      expect(timingDispatches('mm_pay_time_to_load_quote_ms')).toHaveLength(0);

      jest.spyOn(Date, 'now').mockReturnValue(quoteArrivalTime);
      useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);
      rerender({});
      await act(async () => noop());

      const calls = timingDispatches('mm_pay_time_to_load_quote_ms');
      expect(calls).toHaveLength(1);
      expect(calls[0][0]).toEqual({
        id: transactionIdMock,
        params: {
          properties: { mm_pay_time_to_load_quote_ms: 600 },
        },
      });
    });

    it('does not dispatch mm_pay_time_to_load_quote_ms without a prior quote request', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });
      useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);

      runHook({ type: TransactionType.perpsDeposit });
      await act(async () => noop());

      expect(timingDispatches('mm_pay_time_to_load_quote_ms')).toHaveLength(0);
    });
  });

  describe('mm_pay_quote_errors', () => {
    const lastProps = () =>
      (
        updateConfirmationMetricMock.mock.calls.at(-1)?.[0] as {
          params: { properties: Record<string, unknown> };
        }
      )?.params?.properties;

    it('is omitted when no quote errors have occurred', async () => {
      runHook();

      await act(async () => noop());

      expect(lastProps()).not.toHaveProperty('mm_pay_quote_errors');
    });

    it('appends one entry when a loading cycle ends with no quotes', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = runHook();

      await act(async () => noop());

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);

      rerender({});

      await act(async () => noop());

      expect(lastProps()?.mm_pay_quote_errors).toEqual([
        {
          pay_token: {
            symbol: PAY_TOKEN_MOCK.symbol,
            chainId: PAY_TOKEN_ASSET_MOCK.chainId,
            address: toChecksumHexAddress(PAY_TOKEN_ASSET_MOCK.address),
          },
          amount: Number(TOKEN_AMOUNT_MOCK),
          amount_input_type: null,
          error_message: 'unknown',
          error_reason: null,
          error_detail: null,
        },
      ]);
    });

    it('does NOT append when a cycle ends WITH quotes', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = runHook();

      await act(async () => noop());

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);
      useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);
      useTransactionPayQuotesRawMock.mockReturnValue([QUOTE_MOCK]);

      rerender({});

      await act(async () => noop());

      expect(lastProps()).not.toHaveProperty('mm_pay_quote_errors');
    });

    it('does NOT append when a cycle ends with only a no-op quote', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionPayQuotesRawMock.mockReturnValue([]);

      const { rerender } = runHook();

      await act(async () => noop());

      // A completed same-token / no-conversion route: the raw quotes list
      // holds a single no-op quote while the filtered list is empty. This is
      // a success, not a quote error.
      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionPayQuotesRawMock.mockReturnValue([NOOP_QUOTE_MOCK]);

      rerender({});

      await act(async () => noop());

      expect(lastProps()).not.toHaveProperty('mm_pay_quote_errors');
    });

    it('records amount_input_type from stored metric', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      mockSelectConfirmationMetricsById.mockReturnValue({
        properties: { mm_pay_amount_input_type: '50%' },
      });

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = runHook();

      await act(async () => noop());

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);

      rerender({});

      await act(async () => noop());

      const errors = lastProps()?.mm_pay_quote_errors as Record<
        string,
        unknown
      >[];
      expect(errors?.[0]).toMatchObject({
        amount_input_type: '50%',
      });
    });

    it('records amount_input_type as null when no amount input has been made', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      mockSelectConfirmationMetricsById.mockReturnValue({});

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = runHook();

      await act(async () => noop());

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);

      rerender({});

      await act(async () => noop());

      const errors = lastProps()?.mm_pay_quote_errors as Record<
        string,
        unknown
      >[];
      expect(errors?.[0]).toMatchObject({
        amount_input_type: null,
      });
    });

    it('accumulates multiple failed cycles oldest-first', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = runHook();

      await act(async () => noop());

      // Cycle 1: loading true
      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      rerender({});
      await act(async () => noop());

      // Cycle 1: loading false (no quotes)
      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);
      rerender({});
      await act(async () => noop());

      // Cycle 2: loading true
      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      rerender({});
      await act(async () => noop());

      // Cycle 2: loading false (no quotes)
      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);
      rerender({});
      await act(async () => noop());

      const errors = lastProps()?.mm_pay_quote_errors as unknown[];
      expect(errors).toHaveLength(2);
    });

    it('does not duplicate entries on subsequent non-loading re-renders', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = runHook();

      await act(async () => noop());

      // Drive a single failed cycle: loading true → false
      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      rerender({});
      await act(async () => noop());

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);
      rerender({});
      await act(async () => noop());

      // Re-render 3 more times while still non-loading (quotes still [])
      rerender({});
      await act(async () => noop());
      rerender({});
      await act(async () => noop());
      rerender({});
      await act(async () => noop());

      const errors = lastProps()?.mm_pay_quote_errors as unknown[];
      expect(errors).toHaveLength(1);
    });

    it('records null pay_token fields when no payToken is selected', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: undefined,
        setPayToken: noop as never,
      });

      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = runHook();

      await act(async () => noop());

      // Drive a failed cycle: loading true → false with no quotes
      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      rerender({});
      await act(async () => noop());

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);
      rerender({});
      await act(async () => noop());

      const errors = lastProps()?.mm_pay_quote_errors as Record<
        string,
        unknown
      >[];
      expect(errors).toHaveLength(1);
      expect(errors?.[0]).toMatchObject({
        pay_token: {
          symbol: null,
          chainId: null,
          address: null,
        },
      });
    });

    it('records quoteError message, reason and joined detail when available', async () => {
      useTransactionPayQuoteErrorMock.mockReturnValue({
        message: 'Insufficient balance',
        reason: 'insufficient-source-balance',
        detail: ['Required: 1.5 USDC', 'Current: 1 USDC'],
      });
      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = runHook();
      await act(async () => noop());

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);
      rerender({});
      await act(async () => noop());

      const errors = lastProps()?.mm_pay_quote_errors as
        | {
            error_message: string;
            error_reason: string | null;
            error_detail: string | null;
          }[]
        | undefined;
      expect(errors).toHaveLength(1);
      expect(errors?.[0].error_message).toBe('Insufficient balance');
      expect(errors?.[0].error_reason).toBe('insufficient-source-balance');
      expect(errors?.[0].error_detail).toBe(
        'Required: 1.5 USDC | Current: 1 USDC',
      );
    });

    it('does not append an entry when the amount is zero', async () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: noop,
      });

      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          amountHuman: '0',
        } as TransactionPayRequiredToken,
      ]);

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = runHook();

      await act(async () => noop());

      useIsTransactionPayQuoteLoadingMock.mockReturnValue(false);

      rerender({});

      await act(async () => noop());

      expect(lastProps()).not.toHaveProperty('mm_pay_quote_errors');
    });
  });
});
