import { IconName, TextColor } from '@metamask/design-system-react-native';
import {
  CardTransactionStatus,
  CardTransactionType,
  type CardTransaction,
} from '../../../../core/Engine/controllers/card-controller/provider-types';
import {
  cardTransactionDisplayInfo,
  cardTransactionListDisplayInfo,
  cardTransactionMoneyDetailsDisplayInfo,
  formatCardTransactionDate,
  formatCardTransactionStatus,
  getCardTransactionHeroCopy,
  getCardTransactionStatusColor,
  getCardTransactionTypeLabel,
} from './cardTransactionDisplayInfo';

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
  default: { locale: 'en-US' },
}));

jest.mock('../../../../util/intl', () => ({
  getIntlDateTimeFormatter: (
    _locale: string,
    options?: Intl.DateTimeFormatOptions,
  ) => ({
    format: () => (options?.year ? '15 Jan 2025' : '15 Jan'),
  }),
  getIntlNumberFormatter: (
    _locale: string,
    options?: Intl.NumberFormatOptions,
  ) => ({
    format: (value: number) => {
      if (options?.currency === 'BRL') {
        return `R$${value.toFixed(2)}`;
      }
      if (options?.currency === 'USD') {
        return `$${value.toFixed(2)}`;
      }
      return `${value} ${options?.currency ?? ''}`;
    },
  }),
}));

function createTransaction(
  overrides: Partial<CardTransaction> = {},
): CardTransaction {
  return {
    id: 'tx-1',
    providerId: 'baanx',
    timestamp: Date.now(),
    status: CardTransactionStatus.Completed,
    type: CardTransactionType.Purchase,
    isDebit: true,
    billingAmount: { value: '10.00', currency: 'USD' },
    fundingSources: [],
    ...overrides,
  };
}

describe('cardTransactionDisplayInfo', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-07-27T12:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('formatCardTransactionDate', () => {
    it('returns today label for timestamps on the current day', () => {
      const result = formatCardTransactionDate(
        new Date('2026-07-27T08:00:00.000Z').getTime(),
      );

      expect(result).toBe('card.transactions.today');
    });

    it('returns yesterday label for timestamps on the previous day', () => {
      const result = formatCardTransactionDate(
        new Date('2026-07-26T08:00:00.000Z').getTime(),
      );

      expect(result).toBe('card.transactions.yesterday');
    });

    it.each([
      [
        'after the clocks go back (25 hour day)',
        new Date(2026, 10, 2, 12, 0),
        new Date(2026, 10, 1, 0, 30),
      ],
      [
        'after the clocks go forward (23 hour day)',
        new Date(2026, 2, 9, 12, 0),
        new Date(2026, 2, 8, 23, 30),
      ],
    ])(
      'returns yesterday label for the previous day %s',
      (_, now, transactionDate) => {
        jest.setSystemTime(now);

        const result = formatCardTransactionDate(transactionDate.getTime());

        expect(result).toBe('card.transactions.yesterday');
      },
    );

    it('returns an absolute date for older timestamps', () => {
      const result = formatCardTransactionDate(
        new Date('2026-07-10T08:00:00.000Z').getTime(),
      );

      expect(result).toBe('15 Jan');
    });

    it('includes the year for timestamps outside the current year', () => {
      const result = formatCardTransactionDate(
        new Date('2025-04-30T08:00:00.000Z').getTime(),
      );

      expect(result).toBe('15 Jan 2025');
    });
  });

  describe('cardTransactionDisplayInfo', () => {
    it('uses the purchase type label and merchant name as description', () => {
      const display = cardTransactionDisplayInfo(
        createTransaction({
          merchant: { name: 'Coffee Shop' },
        }),
      );

      expect(display.label).toBe('money.transaction.purchase');
      expect(display.description).toBe('Coffee Shop');
      expect(display.icon).toBe(IconName.Card);
    });

    it('formats debit amounts with a currency symbol and minus sign', () => {
      const display = cardTransactionDisplayInfo(
        createTransaction({
          isDebit: true,
          billingAmount: { value: '42.50', currency: 'USD' },
        }),
      );

      expect(display.primaryAmount).toBe('-$42.50');
      expect(display.fiatAmount).toBe('');
      expect(display.showPrimaryAmount).toBe(true);
      expect(display.isIncoming).toBe(false);
    });

    it('shows merchant original amount as primary when currency differs from billing', () => {
      const display = cardTransactionDisplayInfo(
        createTransaction({
          billingAmount: { value: '11.95', currency: 'USD' },
          originalAmount: { value: '61.35', currency: 'BRL' },
        }),
      );

      expect(display.primaryAmount).toBe('-R$61.35');
      expect(display.fiatAmount).toBe('-$11.95');
      expect(display.showPrimaryAmount).toBe(true);
    });

    it('shows only the USD billing amount for a Money activity list row', () => {
      const transaction = createTransaction({
        billingAmount: { value: '11.95', currency: 'USD' },
        originalAmount: { value: '61.35', currency: 'BRL' },
      });

      const list = cardTransactionListDisplayInfo(transaction);
      const details = cardTransactionDisplayInfo(transaction);

      expect(list.fiatAmount).toBe('-$11.95');
      expect(list.showPrimaryAmount).toBe(false);
      expect(list.isFiatAmountMuted).toBe(false);
      expect(details.primaryAmount).toBe('-R$61.35');
      expect(details.fiatAmount).toBe('-$11.95');
    });

    it('keeps the attempted USD billing amount when an authorisation fails', () => {
      const list = cardTransactionListDisplayInfo(
        createTransaction({
          status: CardTransactionStatus.Failed,
          isDebit: true,
          billingAmount: { value: '6.57', currency: 'USD' },
          originalAmount: { value: '30.00', currency: 'BRL' },
        }),
      );

      expect(list.status).toBe('failed');
      expect(list.fiatAmount).toBe('-$6.57');
      expect(list.showPrimaryAmount).toBe(false);
      expect(list.isIncoming).toBe(false);
    });

    it('omits secondary amount when original currency matches billing', () => {
      const display = cardTransactionDisplayInfo(
        createTransaction({
          billingAmount: { value: '10.00', currency: 'USD' },
          originalAmount: { value: '10.00', currency: 'USD' },
        }),
      );

      expect(display.fiatAmount).toBe('');
    });

    it('uses merchant name as description for pending transactions', () => {
      const display = cardTransactionDisplayInfo(
        createTransaction({
          status: CardTransactionStatus.Pending,
          merchant: { name: 'Pending Cafe' },
        }),
      );

      expect(display.description).toBe('Pending Cafe');
      expect(display.status).toBe('pending');
    });

    it('uses merchant name as description for failed transactions', () => {
      const display = cardTransactionDisplayInfo(
        createTransaction({
          status: CardTransactionStatus.Failed,
          merchant: { name: 'Failed Store' },
          declineReason: { message: 'Insufficient funds' },
        }),
      );

      expect(display.description).toBe('Failed Store');
      expect(display.status).toBe('failed');
    });

    it('falls back to formatted date when merchant name is missing', () => {
      const display = cardTransactionDisplayInfo(
        createTransaction({
          timestamp: new Date('2026-07-27T08:00:00.000Z').getTime(),
        }),
      );

      expect(display.description).toBe('card.transactions.today');
    });

    it('falls back to provider description when merchant name is missing', () => {
      const display = cardTransactionDisplayInfo(
        createTransaction({
          description: 'Provider note',
          merchant: undefined,
        }),
      );

      expect(display.description).toBe('Provider note');
    });

    it('marks credit transactions as incoming with a plus sign', () => {
      const display = cardTransactionDisplayInfo(
        createTransaction({
          type: CardTransactionType.Refund,
          isDebit: false,
          billingAmount: { value: '5.00', currency: 'USD' },
        }),
      );

      expect(display.label).toBe('money.transaction.refund');
      expect(display.isIncoming).toBe(true);
      expect(display.primaryAmount).toBe('+$5.00');
      expect(display.status).toBe('confirmed');
    });

    it('maps reversed status to confirmed for activity rows', () => {
      const display = cardTransactionDisplayInfo(
        createTransaction({
          status: CardTransactionStatus.Reversed,
        }),
      );

      expect(display.status).toBe('confirmed');
    });
  });

  describe('getCardTransactionTypeLabel', () => {
    it('maps deposit and adjustment types to their i18n keys', () => {
      expect(getCardTransactionTypeLabel(CardTransactionType.Deposit)).toBe(
        'money.transaction.deposited',
      );
      expect(getCardTransactionTypeLabel(CardTransactionType.Adjustment)).toBe(
        'money.transaction.card_transaction',
      );
    });
  });

  describe('formatCardTransactionStatus', () => {
    it('localizes each card transaction status', () => {
      expect(formatCardTransactionStatus(CardTransactionStatus.Pending)).toBe(
        'card.transactions.pending',
      );
      expect(formatCardTransactionStatus(CardTransactionStatus.Failed)).toBe(
        'money.transaction.failed',
      );
      expect(formatCardTransactionStatus(CardTransactionStatus.Reversed)).toBe(
        'card.transactions.reversed',
      );
      expect(formatCardTransactionStatus(CardTransactionStatus.Completed)).toBe(
        'card.transactions.completed',
      );
    });
  });

  describe('getCardTransactionHeroCopy', () => {
    it('maps purchase and refund types to their hero copy keys', () => {
      expect(
        getCardTransactionHeroCopy(
          createTransaction({ type: CardTransactionType.Purchase }),
        ),
      ).toBe('money.api_activity_details.you_spent');
      expect(
        getCardTransactionHeroCopy(
          createTransaction({
            type: CardTransactionType.Refund,
            isDebit: false,
          }),
        ),
      ).toBe('money.api_activity_details.you_were_refunded');
    });

    it('maps deposit and withdrawal types to card-specific hero copy', () => {
      expect(
        getCardTransactionHeroCopy(
          createTransaction({
            type: CardTransactionType.Deposit,
            isDebit: false,
          }),
        ),
      ).toBe('card.transactions.you_deposited');
      expect(
        getCardTransactionHeroCopy(
          createTransaction({ type: CardTransactionType.Withdrawal }),
        ),
      ).toBe('card.transactions.you_withdrew');
    });

    it('falls back to debit/credit copy for transfer and adjustment', () => {
      expect(
        getCardTransactionHeroCopy(
          createTransaction({
            type: CardTransactionType.Transfer,
            isDebit: true,
          }),
        ),
      ).toBe('money.api_activity_details.you_spent');
      expect(
        getCardTransactionHeroCopy(
          createTransaction({
            type: CardTransactionType.Adjustment,
            isDebit: false,
          }),
        ),
      ).toBe('card.transactions.you_received');
    });
  });

  describe('getCardTransactionStatusColor', () => {
    it('maps each status to a non-success color where appropriate', () => {
      expect(
        getCardTransactionStatusColor(CardTransactionStatus.Completed),
      ).toBe(TextColor.SuccessDefault);
      expect(getCardTransactionStatusColor(CardTransactionStatus.Pending)).toBe(
        TextColor.WarningDefault,
      );
      expect(getCardTransactionStatusColor(CardTransactionStatus.Failed)).toBe(
        TextColor.ErrorDefault,
      );
      expect(
        getCardTransactionStatusColor(CardTransactionStatus.Reversed),
      ).toBe(TextColor.TextAlternative);
    });
  });
});

describe('cardTransactionMoneyDetailsDisplayInfo', () => {
  it('shows the USD billing amount as the big amount with no secondary line', () => {
    const transaction = createTransaction({
      billingAmount: { value: '42.50', currency: 'USD' },
    });

    const details = cardTransactionMoneyDetailsDisplayInfo(transaction);
    const list = cardTransactionListDisplayInfo(transaction);

    expect(details.primaryAmount).toBe('-$42.50');
    expect(details.fiatAmount).toBe('');
    expect(details.primaryAmount).toBe(list.fiatAmount);
  });

  it('shows the USD billing amount as primary and the merchant amount as secondary', () => {
    const transaction = createTransaction({
      billingAmount: { value: '11.95', currency: 'USD' },
      originalAmount: { value: '61.35', currency: 'BRL' },
    });

    const details = cardTransactionMoneyDetailsDisplayInfo(transaction);
    const list = cardTransactionListDisplayInfo(transaction);

    expect(details.primaryAmount).toBe('-$11.95');
    expect(details.fiatAmount).toBe('-R$61.35');
    expect(details.primaryAmount).toBe(list.fiatAmount);
  });

  it('keeps the plus sign on a refund', () => {
    const details = cardTransactionMoneyDetailsDisplayInfo(
      createTransaction({
        type: CardTransactionType.Refund,
        isDebit: false,
        billingAmount: { value: '5.00', currency: 'USD' },
      }),
    );

    expect(details.primaryAmount).toBe('+$5.00');
  });

  it('falls back to the raw billing label when the billing value is not numeric', () => {
    const details = cardTransactionMoneyDetailsDisplayInfo(
      createTransaction({
        billingAmount: { value: 'n/a', currency: 'USD' },
      }),
    );

    expect(details.primaryAmount).toBe('-n/a USD');
    expect(details.fiatAmount).toBe('');
  });
});
