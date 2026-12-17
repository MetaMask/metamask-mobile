import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { BigNumber } from 'bignumber.js';
import I18n, { strings } from '../../../../../../../locales/i18n';
import formatFiat from '../../../../../../util/formatFiat';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { merge } from 'lodash';
import { simpleSendTransactionControllerMock } from '../../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../../__mocks__/controllers/approval-controller-mock';
import {
  useIsTransactionPayLoading,
  useTransactionPayFiatPayment,
  useTransactionPayIsMaxAmount,
  useTransactionPayQuotes,
  useTransactionPayQuotesRaw,
  useTransactionPayRequiredTokens,
  useTransactionPaySourceAmounts,
  useTransactionPayTotals,
} from '../../../hooks/pay/useTransactionPayData';
import { useIsPaidByMetaMask } from '../../../hooks/pay/useIsPaidByMetaMask';
import { useTransactionPayWithdraw } from '../../../hooks/pay/useTransactionPayWithdraw';
import {
  TransactionPayQuote,
  TransactionPayStrategy,
  TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import { TransactionType } from '@metamask/transaction-controller';
import { Hex, Json } from '@metamask/utils';
import { otherControllersMock } from '../../../__mocks__/controllers/other-controllers-mock';
import { MoneyMusdInfoSheetTestIds } from '../../modals/money-musd-info-sheet';
import { TotalRow } from './total-row';

jest.mock('../../../hooks/pay/useIsPaidByMetaMask');
jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/pay/useTransactionPayWithdraw');
jest.mock('../../../../../UI/Money/hooks/useMoneyVaultApy', () => ({
  __esModule: true,
  default: () => ({
    apyDecimal: 0.062,
    apyPercent: 6.2,
    vaultApyQuery: { isLoading: false },
  }),
}));

const TOTAL_FIAT_MOCK = '$123.46';
const RECEIVE_FIAT_MOCK = '$99.38';

function createTotalsMock(
  overrides: Partial<TransactionPayTotals> = {},
): TransactionPayTotals {
  return {
    estimatedDuration: 30,
    fees: {
      metaMask: { fiat: '0', usd: '0' },
      provider: { fiat: '0', usd: '0' },
      sourceNetwork: {
        estimate: { fiat: '0', human: '0', raw: '0', usd: '0' },
        max: { fiat: '0', human: '0', raw: '0', usd: '0' },
      },
      targetNetwork: { fiat: '0', usd: '0' },
    },
    sourceAmount: { fiat: '100', human: '100', raw: '100', usd: '100' },
    targetAmount: { fiat: '99.38', usd: '99.38' },
    total: { fiat: '123.456', usd: '123.456' },
    ...overrides,
  };
}

function render(
  options: {
    isGasFeeSponsored?: boolean;
    requiredAssets?: { address: Hex; amount: Hex; standard: string }[];
    type?: TransactionType;
  } = {},
) {
  const state = merge(
    {},
    simpleSendTransactionControllerMock,
    transactionApprovalControllerMock,
    otherControllersMock,
    options.type && {
      engine: {
        backgroundState: {
          TransactionController: {
            transactions: [{ type: options.type }],
          },
        },
      },
    },
  );

  const tx = state.engine.backgroundState.TransactionController
    .transactions[0] as {
    isGasFeeSponsored?: boolean;
    requiredAssets?: { address: Hex; amount: Hex; standard: string }[];
  };

  if (options.isGasFeeSponsored !== undefined) {
    tx.isGasFeeSponsored = options.isGasFeeSponsored;
  }

  if (options.requiredAssets) {
    tx.requiredAssets = options.requiredAssets;
  }

  return renderWithProvider(<TotalRow />, { state });
}

describe('TotalRow', () => {
  const useTransactionPayTotalsMock = jest.mocked(useTransactionPayTotals);
  const useIsTransactionPayLoadingMock = jest.mocked(
    useIsTransactionPayLoading,
  );
  const useTransactionPayIsMaxAmountMock = jest.mocked(
    useTransactionPayIsMaxAmount,
  );
  const useIsPaidByMetaMaskMock = jest.mocked(useIsPaidByMetaMask);
  const useTransactionPayWithdrawMock = jest.mocked(useTransactionPayWithdraw);
  const useTransactionPayQuotesMock = jest.mocked(useTransactionPayQuotes);
  const useTransactionPayQuotesRawMock = jest.mocked(
    useTransactionPayQuotesRaw,
  );
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const useTransactionPaySourceAmountsMock = jest.mocked(
    useTransactionPaySourceAmounts,
  );
  const useTransactionPayFiatPaymentMock = jest.mocked(
    useTransactionPayFiatPayment,
  );

  beforeEach(() => {
    jest.clearAllMocks();

    useTransactionPayTotalsMock.mockReturnValue(createTotalsMock());
    useTransactionPayQuotesMock.mockReturnValue([
      { strategy: TransactionPayStrategy.Relay } as TransactionPayQuote<Json>,
    ]);
    useTransactionPaySourceAmountsMock.mockReturnValue([]);
    useTransactionPayFiatPaymentMock.mockReturnValue(undefined);

    useIsTransactionPayLoadingMock.mockReturnValue(false);
    useIsPaidByMetaMaskMock.mockReturnValue(false);

    // Default: deposit/payment flow so the total is shown.
    useTransactionPayWithdrawMock.mockReturnValue({
      isWithdraw: false,
      canSelectWithdrawToken: false,
    });
    useTransactionPayIsMaxAmountMock.mockReturnValue(false);
  });

  describe('total cost', () => {
    it('renders the total amount', () => {
      const { getByTestId, getByText } = render();

      expect(getByTestId('total-row')).toBeOnTheScreen();
      expect(getByText(TOTAL_FIAT_MOCK)).toBeDefined();
    });

    it('renders the total amount for predictDepositAndOrder output-based quotes', () => {
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({ isInputBased: false }),
      );

      const { getByTestId, getByText } = render({
        type: TransactionType.predictDepositAndOrder,
      });

      expect(getByTestId('total-row')).toBeOnTheScreen();
      expect(getByText(TOTAL_FIAT_MOCK)).toBeDefined();
    });

    it('renders the total row for target-based non-subsidized moneyAccountDeposit', () => {
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({ isInputBased: false }),
      );

      const { getByTestId, getByText, queryByTestId, queryByText } = render({
        type: TransactionType.moneyAccountDeposit,
      });

      expect(getByTestId('total-row')).toBeOnTheScreen();
      expect(getByText('Total')).toBeOnTheScreen();
      expect(getByText(TOTAL_FIAT_MOCK)).toBeOnTheScreen();
      expect(queryByTestId('receive-row')).toBeNull();
      expect(queryByText("You'll receive")).toBeNull();
    });

    it('renders the total row for target-based non-subsidized membershipSubscription', () => {
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({ isInputBased: false }),
      );

      const { getByTestId, getByText, queryByTestId, queryByText } = render({
        type: TransactionType.membershipSubscription,
      });

      expect(getByTestId('total-row')).toBeOnTheScreen();
      expect(getByText('Total')).toBeOnTheScreen();
      expect(getByText(TOTAL_FIAT_MOCK)).toBeOnTheScreen();
      expect(queryByTestId('receive-row')).toBeNull();
      expect(queryByText("You'll receive")).toBeNull();
    });

    it('renders the total row for target-based non-subsidized perpsDeposit', () => {
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({ isInputBased: false }),
      );

      const { getByTestId, getByText, queryByTestId, queryByText } = render({
        type: TransactionType.perpsDeposit,
      });

      expect(getByTestId('total-row')).toBeOnTheScreen();
      expect(getByText('Total')).toBeOnTheScreen();
      expect(queryByTestId('receive-row')).toBeNull();
      expect(queryByText("You'll receive")).toBeNull();
    });

    it('renders skeleton when quotes are loading', () => {
      useIsTransactionPayLoadingMock.mockReturnValue(true);

      const { getByTestId } = render();

      expect(getByTestId('total-row-skeleton')).toBeDefined();
    });

    it('renders the total row when Max is selected on a withdraw flow', () => {
      // Withdraw flows with the feature flag disabled still show the total,
      // even when Max is selected (Max only forces the receive row for
      // non-withdraw flows). isWithdraw is derived from the transaction type.
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: false,
      });
      useTransactionPayIsMaxAmountMock.mockReturnValue(true);

      const { getByTestId, queryByTestId } = render({
        type: TransactionType.perpsWithdraw,
      });

      expect(getByTestId('total-row')).toBeOnTheScreen();
      expect(queryByTestId('receive-row')).toBeNull();
    });

    it('renders the total row when paid by MetaMask on a withdraw flow with token selection disabled', () => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: false,
      });
      useIsPaidByMetaMaskMock.mockReturnValue(true);

      const { getByTestId, queryByTestId } = render({
        type: TransactionType.moneyAccountWithdraw,
      });

      expect(getByTestId('total-row')).toBeOnTheScreen();
      expect(queryByTestId('receive-row')).toBeNull();
    });
  });

  describe('receive amount', () => {
    it('renders the receive row for withdraw flows', () => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: true,
      });

      const { getByTestId, getByText, queryByTestId } = render();

      expect(getByTestId('receive-row')).toBeOnTheScreen();
      expect(getByText(RECEIVE_FIAT_MOCK)).toBeOnTheScreen();
      expect(queryByTestId('total-row')).toBeNull();
    });

    it('renders the receive row for plain predict deposits that stay input-based', () => {
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          isInputBased: true,
          targetAmount: { fiat: '99.38', usd: '99.38' },
          total: { fiat: '100', usd: '100' },
        }),
      );

      const { getByTestId, getByText, queryByTestId } = render({
        type: TransactionType.predictDeposit,
      });

      expect(getByTestId('receive-row')).toBeOnTheScreen();
      expect(getByText(RECEIVE_FIAT_MOCK)).toBeOnTheScreen();
      expect(queryByTestId('total-row')).toBeNull();
    });

    it('renders the receive row for input-based non-subsidized moneyAccountDeposit', () => {
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          isInputBased: true,
          total: { fiat: '100', usd: '100' },
        }),
      );

      const { getByTestId, getByText, queryByTestId } = render({
        type: TransactionType.moneyAccountDeposit,
      });

      expect(getByTestId('receive-row')).toBeOnTheScreen();
      expect(getByText("You'll receive")).toBeOnTheScreen();
      expect(getByText(RECEIVE_FIAT_MOCK)).toBeOnTheScreen();
      expect(queryByTestId('total-row')).toBeNull();
    });

    it('renders the receive row for subsidized perpsDeposit', () => {
      useIsPaidByMetaMaskMock.mockReturnValue(true);
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          isInputBased: false,
          targetAmount: { fiat: '100', usd: '100' },
          total: { fiat: '100', usd: '100' },
        }),
      );

      const { getByTestId, getByText, queryByTestId } = render({
        type: TransactionType.perpsDeposit,
      });

      expect(getByTestId('receive-row')).toBeOnTheScreen();
      expect(getByText("You'll receive")).toBeOnTheScreen();
      expect(getByText('$100')).toBeOnTheScreen();
      expect(queryByTestId('total-row')).toBeNull();
      expect(queryByTestId('receive-pressable')).toBeNull();
    });

    it('renders the receive row for subsidized predictDeposit', () => {
      useIsPaidByMetaMaskMock.mockReturnValue(true);
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          isInputBased: false,
          targetAmount: { fiat: '100', usd: '100' },
          total: { fiat: '100', usd: '100' },
        }),
      );

      const { getByTestId, getByText, queryByTestId } = render({
        type: TransactionType.predictDeposit,
      });

      expect(getByTestId('receive-row')).toBeOnTheScreen();
      expect(getByText("You'll receive")).toBeOnTheScreen();
      expect(getByText('$100')).toBeOnTheScreen();
      expect(queryByTestId('total-row')).toBeNull();
      expect(queryByTestId('receive-pressable')).toBeNull();
    });

    it('renders the receive row for non-withdraw flows when Max is selected', () => {
      useTransactionPayIsMaxAmountMock.mockReturnValue(true);

      const { getByTestId, getByText, queryByTestId } = render();

      expect(getByTestId('receive-row')).toBeOnTheScreen();
      expect(getByText(RECEIVE_FIAT_MOCK)).toBeOnTheScreen();
      expect(queryByTestId('total-row')).toBeNull();
    });

    it('renders the receive skeleton when quotes are loading', () => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: true,
      });
      useIsTransactionPayLoadingMock.mockReturnValue(true);

      const { getByTestId } = render();

      expect(getByTestId('receive-row-skeleton')).toBeDefined();
    });

    it('renders the target amount even when it is zero', () => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: true,
      });
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          targetAmount: { fiat: '0', usd: '0' },
          total: { fiat: '123.456', usd: '123.456' },
        }),
      );

      const { getByText } = render();

      expect(getByText('$0')).toBeOnTheScreen();
    });
  });

  describe('no-op quote routes', () => {
    beforeEach(() => {
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: true,
      });
      // A no-op quote is excluded from totals, so targetAmount stays at 0.
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          targetAmount: { fiat: '0', usd: '0' },
          total: { fiat: '123.456', usd: '123.456' },
        }),
      );
      useTransactionPayRequiredTokensMock.mockReturnValue([
        { amountUsd: '27.51', skipIfBalance: false },
      ] as unknown as ReturnType<typeof useTransactionPayRequiredTokens>);
    });

    it('falls back to the required token amount when the route needs no conversion', () => {
      useTransactionPayQuotesRawMock.mockReturnValue([
        { strategy: TransactionPayStrategy.None },
      ] as unknown as ReturnType<typeof useTransactionPayQuotesRaw>);

      const { getByText } = render();

      expect(getByText('$27.51')).toBeOnTheScreen();
    });

    it('falls back regardless of the required token address and chain', () => {
      // The no-op quote itself is the signal that nothing is converted, so the
      // row must not re-derive routing by comparing token address and chain.
      useTransactionPayQuotesRawMock.mockReturnValue([
        { strategy: TransactionPayStrategy.None },
      ] as unknown as ReturnType<typeof useTransactionPayQuotesRaw>);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        {
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          amountUsd: '27.51',
          chainId: '0x1',
          skipIfBalance: false,
        },
      ] as unknown as ReturnType<typeof useTransactionPayRequiredTokens>);

      const { getByText } = render();

      expect(getByText('$27.51')).toBeOnTheScreen();
    });

    it('skips required tokens that are covered by balance', () => {
      useTransactionPayQuotesRawMock.mockReturnValue([
        { strategy: TransactionPayStrategy.None },
      ] as unknown as ReturnType<typeof useTransactionPayQuotesRaw>);
      useTransactionPayRequiredTokensMock.mockReturnValue([
        { amountUsd: '99.99', skipIfBalance: true },
        { amountUsd: '27.51', skipIfBalance: false },
      ] as unknown as ReturnType<typeof useTransactionPayRequiredTokens>);

      const { getByText } = render();

      expect(getByText('$27.51')).toBeOnTheScreen();
    });

    it('does not show the required amount when the route needs a conversion', () => {
      // A conversion route with no usable quote must not present the source
      // amount as the amount received.
      useTransactionPayQuotesRawMock.mockReturnValue([
        { strategy: TransactionPayStrategy.Relay },
      ] as unknown as ReturnType<typeof useTransactionPayQuotesRaw>);

      const { getByText, queryByText } = render();

      expect(getByText('$0')).toBeOnTheScreen();
      expect(queryByText('$27.51')).toBeNull();
    });

    it('does not show the required amount when there are no quotes at all', () => {
      useTransactionPayQuotesRawMock.mockReturnValue(
        undefined as unknown as ReturnType<typeof useTransactionPayQuotesRaw>,
      );

      const { getByText, queryByText } = render();

      expect(getByText('$0')).toBeOnTheScreen();
      expect(queryByText('$27.51')).toBeNull();
    });

    it('prefers the quote-derived target amount when one is available', () => {
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          targetAmount: { fiat: '99.38', usd: '99.38' },
          total: { fiat: '123.456', usd: '123.456' },
        }),
      );
      useTransactionPayQuotesRawMock.mockReturnValue([
        { strategy: TransactionPayStrategy.None },
        { strategy: TransactionPayStrategy.Relay },
      ] as unknown as ReturnType<typeof useTransactionPayQuotesRaw>);

      const { getByText, queryByText } = render();

      expect(getByText(RECEIVE_FIAT_MOCK)).toBeOnTheScreen();
      expect(queryByText('$27.51')).toBeNull();
    });
  });

  describe('moneyAccountDeposit receive row', () => {
    it("renders You'll receive with two decimals and opens confirmation-local MoneyMusdInfoSheet on press for subsidized moneyAccountDeposit", () => {
      useIsPaidByMetaMaskMock.mockReturnValue(true);
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          isInputBased: false,
          targetAmount: { fiat: '100', usd: '100' },
          total: { fiat: '100', usd: '100' },
        }),
      );

      const { getByTestId, getByText, queryByTestId } = render({
        type: TransactionType.moneyAccountDeposit,
      });

      expect(getByTestId('receive-row')).toBeOnTheScreen();
      expect(getByText("You'll receive")).toBeOnTheScreen();
      expect(queryByTestId('total-row')).toBeNull();
      expect(getByText('$100.00')).toBeOnTheScreen();
      expect(queryByTestId(MoneyMusdInfoSheetTestIds.CONTAINER)).toBeNull();

      fireEvent.press(getByTestId('receive-pressable'));

      expect(
        getByTestId(MoneyMusdInfoSheetTestIds.CONTAINER),
      ).toBeOnTheScreen();
      expect(getByTestId(MoneyMusdInfoSheetTestIds.TITLE)).toHaveTextContent(
        "You'll receive $100 of MetaMask USD",
      );
    });

    it('falls back to requiredTokens amountUsd when targetAmount is zero on subsidized moneyAccountDeposit', () => {
      useIsPaidByMetaMaskMock.mockReturnValue(true);
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          targetAmount: { fiat: '0', usd: '0' },
          total: { fiat: '100', usd: '100' },
        }),
      );
      useTransactionPayRequiredTokensMock.mockReturnValue([
        { amountUsd: '100', skipIfBalance: false },
      ] as unknown as ReturnType<typeof useTransactionPayRequiredTokens>);

      const { getByText } = render({
        type: TransactionType.moneyAccountDeposit,
      });

      expect(getByText('$100.00')).toBeOnTheScreen();
    });

    it('does not wrap receive value in a pressable for non-moneyAccountDeposit flows', () => {
      useTransactionPayIsMaxAmountMock.mockReturnValue(true);

      const { queryByTestId } = render({
        type: TransactionType.perpsDeposit,
      });

      expect(queryByTestId('receive-pressable')).toBeNull();
    });

    it('formats receive row and sheet amounts using locale formatting via useFiatFormatter', () => {
      const originalLocale = I18n.locale;
      I18n.locale = 'pt-BR';

      try {
        useIsPaidByMetaMaskMock.mockReturnValue(true);
        useTransactionPayTotalsMock.mockReturnValue(
          createTotalsMock({
            targetAmount: { fiat: '1000', usd: '1000' },
            total: { fiat: '1000', usd: '1000' },
          }),
        );

        const { getByTestId } = render({
          type: TransactionType.moneyAccountDeposit,
        });

        const receiveText = getByTestId('receive');
        expect(receiveText).toHaveTextContent(
          formatFiat(new BigNumber(1000), 'usd', 2),
        );

        fireEvent.press(getByTestId('receive-pressable'));

        expect(getByTestId(MoneyMusdInfoSheetTestIds.TITLE)).toHaveTextContent(
          strings('confirm.money_deposit.musd_info_sheet.title', {
            amount: formatFiat(new BigNumber(1000), 'usd'),
          }),
        );
      } finally {
        I18n.locale = originalLocale;
      }
    });
  });

  describe('missing fiat rate and unavailable total', () => {
    const USDC_MAINNET_ADDRESS =
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as Hex;

    it('hides the row instead of rendering $0 or Unknown when a non-zero required asset has no fiat rate', () => {
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          total: { fiat: '0', usd: '0' },
        }),
      );
      useTransactionPayRequiredTokensMock.mockReturnValue([]);

      const { queryByTestId, queryByText } = render({
        requiredAssets: [
          {
            address: USDC_MAINNET_ADDRESS,
            amount: '0x989680',
            standard: 'erc20',
          },
        ],
      });

      expect(queryByTestId('total-row')).toBeNull();
      expect(queryByText('$0')).toBeNull();
      expect(queryByText('Unknown')).toBeNull();
    });

    it('hides the row instead of rendering fee-only total when a non-zero required asset has no fiat rate', () => {
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          fees: {
            metaMask: { fiat: '0', usd: '0' },
            provider: { fiat: '0', usd: '0' },
            sourceNetwork: {
              estimate: { fiat: '0', human: '0', raw: '0', usd: '0' },
              max: { fiat: '0', human: '0', raw: '0', usd: '0' },
            },
            targetNetwork: { fiat: '0.50', usd: '0.50' },
          },
          total: { fiat: '0.50', usd: '0.50' },
        }),
      );
      useTransactionPayRequiredTokensMock.mockReturnValue([]);

      const { queryByTestId, queryByText } = render({
        requiredAssets: [
          {
            address: USDC_MAINNET_ADDRESS,
            amount: '0x989680',
            standard: 'erc20',
          },
        ],
      });

      expect(queryByTestId('total-row')).toBeNull();
      expect(queryByText('$0.50')).toBeNull();
    });

    it('hides ReceiveRow for a no-op route when a non-zero required asset has no fiat rate', () => {
      useTransactionPayIsMaxAmountMock.mockReturnValue(true);
      useTransactionPayQuotesRawMock.mockReturnValue([
        { strategy: TransactionPayStrategy.None },
      ] as unknown as ReturnType<typeof useTransactionPayQuotesRaw>);
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          targetAmount: { fiat: '0', usd: '0' },
          total: { fiat: '0', usd: '0' },
        }),
      );
      useTransactionPayRequiredTokensMock.mockReturnValue([]);

      const { queryByTestId, queryByText } = render({
        requiredAssets: [
          {
            address: USDC_MAINNET_ADDRESS,
            amount: '0x989680',
            standard: 'erc20',
          },
        ],
      });

      expect(queryByTestId('receive-row')).toBeNull();
      expect(queryByText('$0')).toBeNull();
    });

    it('hides the row when totals are unavailable and not loading', () => {
      useTransactionPayTotalsMock.mockReturnValue(undefined);

      const { queryByTestId } = render();

      expect(queryByTestId('total-row')).toBeNull();
    });

    it('hides the row instead of rendering the asset total on a direct route when network fees are zero', () => {
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          total: { fiat: '10', usd: '10' },
        }),
      );

      const { queryByTestId, queryByText } = render();

      expect(queryByTestId('total-row')).toBeNull();
      expect(queryByText('$10')).toBeNull();
    });

    it('hides ReceiveRow on a direct route when network fees are zero', () => {
      useTransactionPayIsMaxAmountMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          targetAmount: { fiat: '10', usd: '10' },
          total: { fiat: '10', usd: '10' },
        }),
      );

      const { queryByTestId, queryByText } = render();

      expect(queryByTestId('receive-row')).toBeNull();
      expect(queryByText('$10')).toBeNull();
    });

    it('hides the row when network fee fields are missing on totals', () => {
      const totals = createTotalsMock({ total: { fiat: '10', usd: '10' } });
      Reflect.deleteProperty(totals.fees.sourceNetwork.estimate, 'usd');
      useTransactionPayTotalsMock.mockReturnValue(totals);

      const { queryByTestId, queryByText } = render();

      expect(queryByTestId('total-row')).toBeNull();
      expect(queryByText('$10')).toBeNull();
    });

    it('renders skeleton while loading even when totals are unavailable', () => {
      useIsTransactionPayLoadingMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionPayTotalsMock.mockReturnValue(undefined);

      const { getByTestId } = render();

      expect(getByTestId('total-row-skeleton')).toBeOnTheScreen();
    });

    it('renders the total on a direct route when a non-zero network fee is present', () => {
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          fees: {
            metaMask: { fiat: '0', usd: '0' },
            provider: { fiat: '0', usd: '0' },
            sourceNetwork: {
              estimate: { fiat: '0', human: '0', raw: '0', usd: '0' },
              max: { fiat: '0', human: '0', raw: '0', usd: '0' },
            },
            targetNetwork: { fiat: '0.50', usd: '0.50' },
          },
          total: { fiat: '10.50', usd: '10.50' },
        }),
      );

      const { getByText } = render();

      expect(getByText('$10.50')).toBeOnTheScreen();
    });

    it('renders the total for fiat payment on a direct route with zero network fee', () => {
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionPayFiatPaymentMock.mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
      });
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          total: { fiat: '10', usd: '10' },
        }),
      );

      const { getByText } = render();

      expect(getByText('$10')).toBeOnTheScreen();
    });

    it('renders the total when gas fee is sponsored without source amounts and network fee is zero', () => {
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          total: { fiat: '10', usd: '10' },
        }),
      );

      const { getByText } = render({ isGasFeeSponsored: true });

      expect(getByText('$10')).toBeOnTheScreen();
    });

    it('renders the row for legacy withdraw flows without Pay totals', () => {
      useTransactionPayQuotesMock.mockReturnValue(undefined);
      useTransactionPayTotalsMock.mockReturnValue(undefined);
      useTransactionPayWithdrawMock.mockReturnValue({
        canSelectWithdrawToken: false,
        isWithdraw: true,
      });

      const { getByTestId } = render({
        type: TransactionType.predictWithdraw,
      });

      expect(getByTestId('total-row')).toBeOnTheScreen();
    });

    it('renders the total when paid by MetaMask on a withdraw flow with zero network fee', () => {
      useTransactionPayQuotesMock.mockReturnValue([]);
      useTransactionPayWithdrawMock.mockReturnValue({
        isWithdraw: true,
        canSelectWithdrawToken: false,
      });
      useIsPaidByMetaMaskMock.mockReturnValue(true);
      useTransactionPayTotalsMock.mockReturnValue(
        createTotalsMock({
          total: { fiat: '10', usd: '10' },
        }),
      );

      const { getByText } = render({
        type: TransactionType.moneyAccountWithdraw,
      });

      expect(getByText('$10')).toBeOnTheScreen();
    });
  });
});
