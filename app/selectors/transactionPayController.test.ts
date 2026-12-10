import { TransactionPayStrategy } from '@metamask/transaction-pay-controller';
import { RootState } from '../reducers';
import {
  selectIsTransactionPaySubmitReadyByTransactionId,
  selectTransactionDataByTransactionId,
  selectTransactionPayTotalsByTransactionId,
  selectIsTransactionPayLoadingByTransactionId,
  selectTransactionPayQuotesByTransactionId,
  selectTransactionPayQuotesLastUpdatedByTransactionId,
  selectTransactionPayTokensByTransactionId,
  selectTransactionPaymentTokenByTransactionId,
  selectTransactionPaySourceAmountsByTransactionId,
  selectTransactionPayIsMaxAmountByTransactionId,
  selectTransactionPayIsPostQuoteByTransactionId,
  selectTransactionPayIsTrueExactOutputByTransactionId,
  selectTransactionPayFiatPaymentByTransactionId,
  selectTransactionPayTransactionData,
  selectAccountOverrideByTransactionId,
  selectAccountOverrideAddressByTransactionId,
  selectPaymentOverrideByTransactionId,
} from './transactionPayController';

const TRANSACTION_ID_MOCK = 'tx-1';

function createMockRootState(
  transactionData: Record<string, Record<string, unknown>> = {},
  accounts: Record<string, { id: string; address: string }> = {},
): RootState {
  return {
    engine: {
      backgroundState: {
        AccountsController: {
          internalAccounts: { accounts, selectedAccount: '' },
        },
        TransactionPayController: {
          transactionData,
        },
      },
    },
  } as unknown as RootState;
}

describe('transactionPayController selectors', () => {
  describe('selectTransactionDataByTransactionId', () => {
    it('returns transaction data for a given transaction ID', () => {
      const txData = { totals: { fiat: '100' } };
      const state = createMockRootState({ [TRANSACTION_ID_MOCK]: txData });

      const result = selectTransactionDataByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(txData);
    });

    it('returns undefined when transaction ID does not exist', () => {
      const state = createMockRootState({});

      const result = selectTransactionDataByTransactionId(state, 'nonexistent');

      expect(result).toBeUndefined();
    });

    it('returns empty transactionData when TransactionPayController is missing', () => {
      const state = {
        engine: { backgroundState: {} },
      } as unknown as RootState;

      const result = selectTransactionDataByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBeUndefined();
    });
  });

  describe('selectTransactionPayTotalsByTransactionId', () => {
    it('returns totals from transaction data', () => {
      const totals = { fiat: '100', token: '50' };
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { totals },
      });

      const result = selectTransactionPayTotalsByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(totals);
    });

    it('returns undefined when transaction data has no totals', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {},
      });

      const result = selectTransactionPayTotalsByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBeUndefined();
    });
  });

  describe('selectIsTransactionPayLoadingByTransactionId', () => {
    it('returns true when isLoading is true', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { isLoading: true },
      });

      const result = selectIsTransactionPayLoadingByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(true);
    });

    it('returns false when isLoading is not set', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {},
      });

      const result = selectIsTransactionPayLoadingByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });
  });

  describe('selectTransactionPayQuotesByTransactionId', () => {
    it('returns quotes from transaction data', () => {
      const quotes = [{ id: 'q1' }];
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { quotes },
      });

      const result = selectTransactionPayQuotesByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toStrictEqual(quotes);
    });
  });

  describe('selectTransactionPayQuotesLastUpdatedByTransactionId', () => {
    it('returns the quote update timestamp from transaction data', () => {
      const quotesLastUpdated = 123;
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { quotesLastUpdated },
      });

      const result = selectTransactionPayQuotesLastUpdatedByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(quotesLastUpdated);
    });
  });

  describe('selectTransactionPayTokensByTransactionId', () => {
    it('returns tokens from transaction data', () => {
      const tokens = [{ address: '0x1' }];
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { tokens },
      });

      const result = selectTransactionPayTokensByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(tokens);
    });

    it('returns empty array when tokens are not set', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {},
      });

      const result = selectTransactionPayTokensByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toEqual([]);
    });
  });

  describe('selectTransactionPaymentTokenByTransactionId', () => {
    it('returns payment token from transaction data', () => {
      const paymentToken = { assetId: 'eip155:1/erc20:0xToken' };
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { paymentToken },
      });

      const result = selectTransactionPaymentTokenByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(paymentToken);
    });
  });

  describe('selectTransactionPaySourceAmountsByTransactionId', () => {
    it('returns source amounts from transaction data', () => {
      const sourceAmounts = { token: '100' };
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { sourceAmounts },
      });

      const result = selectTransactionPaySourceAmountsByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(sourceAmounts);
    });
  });

  describe('selectTransactionPayIsMaxAmountByTransactionId', () => {
    it('returns true when isMaxAmount is true', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { isMaxAmount: true },
      });

      const result = selectTransactionPayIsMaxAmountByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(true);
    });

    it('returns false when isMaxAmount is not set', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {},
      });

      const result = selectTransactionPayIsMaxAmountByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });
  });

  describe('selectTransactionPayIsPostQuoteByTransactionId', () => {
    it('returns true when isPostQuote is true', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { isPostQuote: true },
      });

      const result = selectTransactionPayIsPostQuoteByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(true);
    });

    it('returns false when isPostQuote is not set', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {},
      });

      const result = selectTransactionPayIsPostQuoteByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });
  });

  describe('selectTransactionPayFiatPaymentByTransactionId', () => {
    it('returns fiat payment from transaction data', () => {
      const fiatPayment = { method: 'card', amount: '50' };
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { fiatPayment },
      });

      const result = selectTransactionPayFiatPaymentByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(fiatPayment);
    });
  });

  describe('selectTransactionPayTransactionData', () => {
    it('returns the full transactionData object', () => {
      const transactionData = {
        'tx-1': { totals: {} },
        'tx-2': { totals: {} },
      };
      const state = createMockRootState(transactionData);

      const result = selectTransactionPayTransactionData(state);

      expect(result).toBe(transactionData);
    });
  });

  describe('selectAccountOverrideByTransactionId', () => {
    it('returns accountOverride from transaction data', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { accountOverride: 'override-account-id' },
      });

      const result = selectAccountOverrideByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe('override-account-id');
    });

    it('returns undefined when accountOverride is not set', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {},
      });

      const result = selectAccountOverrideByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBeUndefined();
    });

    it('returns undefined when transaction ID does not exist', () => {
      const state = createMockRootState({});

      const result = selectAccountOverrideByTransactionId(state, 'nonexistent');

      expect(result).toBeUndefined();
    });
  });

  describe('selectAccountOverrideAddressByTransactionId', () => {
    it('returns the address of the account override', () => {
      const state = createMockRootState(
        { [TRANSACTION_ID_MOCK]: { accountOverride: 'override-account-id' } },
        {
          'override-account-id': {
            id: 'override-account-id',
            address: '0xOverrideAddress',
          },
        },
      );

      const result = selectAccountOverrideAddressByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe('0xOverrideAddress');
    });

    it('returns undefined when the account override is not a known account', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { accountOverride: 'unknown-account-id' },
      });

      const result = selectAccountOverrideAddressByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBeUndefined();
    });

    it('returns undefined when accountOverride is not set', () => {
      const state = createMockRootState({ [TRANSACTION_ID_MOCK]: {} });

      const result = selectAccountOverrideAddressByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBeUndefined();
    });
  });

  describe('selectPaymentOverrideByTransactionId', () => {
    it('returns paymentOverride from transaction data', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { paymentOverride: 'MoneyAccount' },
      });

      const result = selectPaymentOverrideByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe('MoneyAccount');
    });

    it('returns undefined when paymentOverride is not set', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {},
      });

      const result = selectPaymentOverrideByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBeUndefined();
    });

    it('returns undefined when transaction ID does not exist', () => {
      const state = createMockRootState({});

      const result = selectPaymentOverrideByTransactionId(state, 'nonexistent');

      expect(result).toBeUndefined();
    });
  });

  describe('selectIsTransactionPaySubmitReadyByTransactionId', () => {
    const REQUIRED_TOKEN = {
      address: '0xRequiredToken',
      chainId: '0xa4b1',
      skipIfBalance: false,
    };

    const MATCHING_PAYMENT_TOKEN = {
      assetId: 'eip155:42161/erc20:0xrequiredtoken',
    };

    const OTHER_PAYMENT_TOKEN = {
      assetId: 'eip155:1/erc20:0xOtherToken',
    };

    it('returns true when an executable quote is in state', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {
          quotes: [{ strategy: TransactionPayStrategy.Relay }],
        },
      });

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(true);
    });

    it('returns false when no pay state exists for the transaction', () => {
      const state = createMockRootState({});

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });

    it('returns false when the payment token is not set and there are no quotes', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {
          quotes: [],
          tokens: [REQUIRED_TOKEN],
        },
      });

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });

    it('returns false when paying with a different token and only a no-op quote exists', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {
          quotes: [{ strategy: TransactionPayStrategy.None }],
          tokens: [REQUIRED_TOKEN],
          paymentToken: OTHER_PAYMENT_TOKEN,
        },
      });

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });

    it('returns true for a direct route paying with the required token and a matching no-op quote', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {
          quotes: [
            {
              request: { sourceAssetId: MATCHING_PAYMENT_TOKEN.assetId },
              strategy: TransactionPayStrategy.None,
            },
          ],
          tokens: [REQUIRED_TOKEN],
          paymentToken: MATCHING_PAYMENT_TOKEN,
          sourceAmounts: [],
        },
      });

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(true);
    });

    it('returns false when paying with the required token but no matching no-op quote exists yet', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {
          quotes: [],
          tokens: [REQUIRED_TOKEN],
          paymentToken: MATCHING_PAYMENT_TOKEN,
          sourceAmounts: [],
        },
      });

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });

    it('returns false when a no-op quote is for a different asset than the selected payment token', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {
          quotes: [
            {
              request: { sourceAssetId: OTHER_PAYMENT_TOKEN.assetId },
              strategy: TransactionPayStrategy.None,
            },
          ],
          tokens: [REQUIRED_TOKEN],
          paymentToken: MATCHING_PAYMENT_TOKEN,
          sourceAmounts: [],
        },
      });

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });

    it('returns false when a required conversion is pending without a quote', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {
          quotes: [],
          tokens: [REQUIRED_TOKEN],
          paymentToken: MATCHING_PAYMENT_TOKEN,
          sourceAmounts: [{ targetTokenAddress: REQUIRED_TOKEN.address }],
        },
      });

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });

    it('returns false when an optional conversion is pending without a quote', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {
          quotes: [
            {
              request: { sourceAssetId: MATCHING_PAYMENT_TOKEN.assetId },
              strategy: TransactionPayStrategy.None,
            },
          ],
          tokens: [
            REQUIRED_TOKEN,
            {
              address: '0x0000000000000000000000000000000000000000',
              chainId: '0xa4b1',
              skipIfBalance: true,
            },
          ],
          paymentToken: MATCHING_PAYMENT_TOKEN,
          sourceAmounts: [
            {
              targetTokenAddress: '0x0000000000000000000000000000000000000000',
            },
          ],
        },
      });

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });

    it('returns false for a fiat-funded deposit without an executable quote', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {
          quotes: [],
          fiatPayment: {
            orderId: 'order-1',
            selectedPaymentMethodId: 'pm-1',
          },
        },
      });

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });

    it('returns true for a fiat-funded deposit with an executable fiat quote', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: {
          quotes: [{ strategy: TransactionPayStrategy.Fiat }],
          fiatPayment: {
            orderId: 'order-1',
            selectedPaymentMethodId: 'pm-1',
          },
        },
      });

      const result = selectIsTransactionPaySubmitReadyByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(true);
    });

    it.each([
      { isHyperliquidSource: true },
      { isPolymarketDepositWallet: true },
      { isQuoteRequired: true },
      { paymentOverride: 'money-account' },
    ])(
      'returns false when %j is active without an executable quote',
      (override) => {
        const state = createMockRootState({
          [TRANSACTION_ID_MOCK]: {
            paymentToken: MATCHING_PAYMENT_TOKEN,
            quotes: [
              {
                request: { sourceAssetId: MATCHING_PAYMENT_TOKEN.assetId },
                strategy: TransactionPayStrategy.None,
              },
            ],
            tokens: [REQUIRED_TOKEN],
            ...override,
          },
        });

        const result = selectIsTransactionPaySubmitReadyByTransactionId(
          state,
          TRANSACTION_ID_MOCK,
        );

        expect(result).toBe(false);
      },
    );
  });

  describe('selectTransactionPayIsTrueExactOutputByTransactionId', () => {
    it('returns true when the transaction asks for an exact output', () => {
      const state = createMockRootState({
        [TRANSACTION_ID_MOCK]: { isTrueExactOutput: true },
      });

      const result = selectTransactionPayIsTrueExactOutputByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(true);
    });

    it('returns false when the transaction has no pay data', () => {
      const state = createMockRootState({});

      const result = selectTransactionPayIsTrueExactOutputByTransactionId(
        state,
        TRANSACTION_ID_MOCK,
      );

      expect(result).toBe(false);
    });
  });
});
