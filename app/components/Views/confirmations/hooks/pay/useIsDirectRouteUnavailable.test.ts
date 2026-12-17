import {
  TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  TransactionFiatPayment,
  TransactionPayQuote,
  TransactionPayRequiredToken,
  TransactionPaySourceAmount,
  TransactionPayStrategy,
  TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import { Hex, Json } from '@metamask/utils';
import { merge } from 'lodash';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';
import { otherControllersMock } from '../../__mocks__/controllers/other-controllers-mock';
import { simpleSendTransactionControllerMock } from '../../__mocks__/controllers/transaction-controller-mock';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import {
  DirectRouteAvailability,
  useIsDirectRouteUnavailable,
} from './useIsDirectRouteUnavailable';
import { useIsPaidByMetaMask } from './useIsPaidByMetaMask';
import {
  useTransactionPayFiatPayment,
  useTransactionPayQuotes,
  useTransactionPayQuotesRaw,
  useTransactionPayRequiredTokens,
  useTransactionPaySourceAmounts,
  useTransactionPayTotals,
} from './useTransactionPayData';

jest.mock('./useIsPaidByMetaMask');
jest.mock('./useTransactionPayData');
jest.mock('../transactions/useTransactionMetadataRequest');

const CHAIN_ID_MOCK = '0x1' as Hex;
const TOKEN_ADDRESS_MOCK = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as Hex;

function buildTotalsMock(
  overrides: {
    sourceNetworkUsd?: string;
    targetNetworkUsd?: string;
  } = {},
): TransactionPayTotals {
  return {
    estimatedDuration: 30,
    fees: {
      metaMask: { fiat: '0', usd: '0' },
      provider: { fiat: '0', usd: '0' },
      sourceNetwork: {
        estimate: {
          fiat: '0',
          human: '0',
          raw: '0',
          usd: overrides.sourceNetworkUsd ?? '0.20',
        },
        max: { fiat: '0', human: '0', raw: '0', usd: '0.20' },
      },
      targetNetwork: {
        fiat: '0',
        usd: overrides.targetNetworkUsd ?? '0',
      },
    },
    sourceAmount: { fiat: '0', human: '0', raw: '0', usd: '0' },
    targetAmount: { fiat: '0', usd: '0' },
    total: { fiat: '10', usd: '10' },
  };
}

function buildTransactionMetaMock(
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta {
  return {
    chainId: CHAIN_ID_MOCK,
    id: 'tx-1',
    networkClientId: 'mainnet',
    status: TransactionStatus.unapproved,
    time: 0,
    txParams: { from: '0x1234' },
    type: TransactionType.perpsDeposit,
    ...overrides,
  };
}

function buildRequiredTokenMock(
  overrides: Partial<TransactionPayRequiredToken> = {},
): TransactionPayRequiredToken {
  return {
    address: TOKEN_ADDRESS_MOCK,
    allowUnderMinimum: false,
    amountFiat: '10',
    amountHuman: '10',
    amountRaw: '10000000',
    amountUsd: '10',
    balanceFiat: '100',
    balanceHuman: '100',
    balanceRaw: '100000000',
    balanceUsd: '100',
    chainId: CHAIN_ID_MOCK,
    decimals: 6,
    skipIfBalance: false,
    symbol: 'USDC',
    ...overrides,
  };
}

function setup(
  options: {
    fiatPayment?: TransactionFiatPayment;
    nativeUsdRate?: number;
    paidByMetaMask?: boolean;
    quotes?: TransactionPayQuote<Json>[];
    rawQuotes?: TransactionPayQuote<Json>[];
    requiredTokens?: TransactionPayRequiredToken[];
    sourceAmounts?: TransactionPaySourceAmount[];
    totals?: TransactionPayTotals;
    transactionMeta?: TransactionMeta;
  } = {},
): ReturnType<
  typeof renderHookWithProvider<DirectRouteAvailability, undefined>
> {
  jest.resetAllMocks();

  jest
    .mocked(useTransactionPayFiatPayment)
    .mockReturnValue(options.fiatPayment);
  jest
    .mocked(useIsPaidByMetaMask)
    .mockReturnValue(options.paidByMetaMask ?? false);
  jest.mocked(useTransactionPayQuotes).mockReturnValue(options.quotes);
  jest.mocked(useTransactionPayQuotesRaw).mockReturnValue(options.rawQuotes);
  jest
    .mocked(useTransactionPayRequiredTokens)
    .mockReturnValue(options.requiredTokens ?? [buildRequiredTokenMock()]);
  jest
    .mocked(useTransactionPaySourceAmounts)
    .mockReturnValue(options.sourceAmounts ?? []);
  jest
    .mocked(useTransactionPayTotals)
    .mockReturnValue('totals' in options ? options.totals : buildTotalsMock());
  jest
    .mocked(useTransactionMetadataRequest)
    .mockReturnValue(options.transactionMeta ?? buildTransactionMetaMock());

  const state = merge(
    {},
    simpleSendTransactionControllerMock,
    transactionApprovalControllerMock,
    otherControllersMock,
    options.nativeUsdRate !== undefined
      ? {
          engine: {
            backgroundState: {
              CurrencyRateController: {
                currencyRates: {
                  ETH: {
                    usdConversionRate: options.nativeUsdRate,
                  },
                },
              },
            },
          },
        }
      : undefined,
  );

  return renderHookWithProvider(useIsDirectRouteUnavailable, { state });
}

describe('useIsDirectRouteUnavailable', () => {
  it('returns false for both flags when a quoted route has fees and priced tokens', () => {
    const { result } = setup({
      quotes: [
        { strategy: TransactionPayStrategy.Relay } as TransactionPayQuote<Json>,
      ],
    });

    expect(result.current).toEqual({
      isDirectRouteUnavailable: false,
      isUnavailable: false,
    });
  });

  it('returns true for both flags on a direct route when totals are missing', () => {
    const { result } = setup({
      quotes: [],
      rawQuotes: [
        { strategy: TransactionPayStrategy.None } as TransactionPayQuote<Json>,
      ],
      totals: undefined,
    });

    expect(result.current).toEqual({
      isDirectRouteUnavailable: true,
      isUnavailable: true,
    });
  });

  it('returns true for both flags on a direct route when network fee is zero', () => {
    const { result } = setup({
      quotes: [],
      rawQuotes: [
        { strategy: TransactionPayStrategy.None } as TransactionPayQuote<Json>,
      ],
      totals: buildTotalsMock({ sourceNetworkUsd: '0', targetNetworkUsd: '0' }),
    });

    expect(result.current).toEqual({
      isDirectRouteUnavailable: true,
      isUnavailable: true,
    });
  });

  it('derives direct-route state from rawQuotes when useTransactionPayQuotes is undefined', () => {
    const { result } = setup({
      quotes: undefined,
      rawQuotes: [
        { strategy: TransactionPayStrategy.None } as TransactionPayQuote<Json>,
      ],
      totals: buildTotalsMock({ sourceNetworkUsd: '0', targetNetworkUsd: '0' }),
    });

    expect(result.current).toEqual({
      isDirectRouteUnavailable: true,
      isUnavailable: true,
    });
  });

  it('returns true for both flags on a direct route when a non-zero required asset lacks a fiat rate', () => {
    const { result } = setup({
      quotes: [],
      requiredTokens: [],
      transactionMeta: buildTransactionMetaMock({
        requiredAssets: [
          {
            address: TOKEN_ADDRESS_MOCK,
            amount: '0x989680',
            standard: 'erc20',
          },
        ],
      }),
    });

    expect(result.current).toEqual({
      isDirectRouteUnavailable: true,
      isUnavailable: true,
    });
  });

  it('returns false for a direct native transfer when nativeUsdRate and network fee are positive', () => {
    const { result } = setup({
      nativeUsdRate: 2500,
      quotes: [],
      requiredTokens: [],
      transactionMeta: buildTransactionMetaMock({
        txParams: { from: '0x1234', value: '0x1' },
      }),
    });

    expect(result.current).toEqual({
      isDirectRouteUnavailable: false,
      isUnavailable: false,
    });
  });

  it('returns false when gas is sponsored without source amounts on a direct route', () => {
    const { result } = setup({
      quotes: [],
      totals: buildTotalsMock({ sourceNetworkUsd: '0', targetNetworkUsd: '0' }),
      transactionMeta: buildTransactionMetaMock({ isGasFeeSponsored: true }),
    });

    expect(result.current).toEqual({
      isDirectRouteUnavailable: false,
      isUnavailable: false,
    });
  });

  it('returns false when paidByMetaMask is true on a direct route with zero fees', () => {
    const { result } = setup({
      paidByMetaMask: true,
      quotes: [],
      totals: buildTotalsMock({ sourceNetworkUsd: '0', targetNetworkUsd: '0' }),
    });

    expect(result.current).toEqual({
      isDirectRouteUnavailable: false,
      isUnavailable: false,
    });
  });

  it('returns false for direct-route unavailability when a fiat payment method is selected', () => {
    const { result } = setup({
      fiatPayment: { selectedPaymentMethodId: 'pm-card' },
      quotes: [],
      requiredTokens: [],
      totals: buildTotalsMock({ sourceNetworkUsd: '0', targetNetworkUsd: '0' }),
      transactionMeta: buildTransactionMetaMock({
        requiredAssets: [
          {
            address: TOKEN_ADDRESS_MOCK,
            amount: '0x989680',
            standard: 'erc20',
          },
        ],
      }),
    });

    expect(result.current).toEqual({
      isDirectRouteUnavailable: false,
      isUnavailable: false,
    });
  });

  it('marks rows unavailable without firing direct-route alert when a quoted route lacks totals', () => {
    const { result } = setup({
      quotes: [
        { strategy: TransactionPayStrategy.Relay } as TransactionPayQuote<Json>,
      ],
      totals: undefined,
    });

    expect(result.current).toEqual({
      isDirectRouteUnavailable: false,
      isUnavailable: true,
    });
  });
});
