import React from 'react';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { BridgeTimeRow } from './bridge-time-row';
import { merge } from 'lodash';
import { simpleSendTransactionControllerMock } from '../../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../../__mocks__/controllers/approval-controller-mock';
import {
  useIsTransactionPayLoading,
  useTransactionPayQuotes,
  useTransactionPayTotals,
} from '../../../hooks/pay/useTransactionPayData';
import {
  TransactionPayQuote,
  TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import { TransactionType } from '@metamask/transaction-controller';
import { Json } from '@metamask/type-utils';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPaySelectedFiatPaymentMethod } from '../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod';
import { type PaymentMethod } from '@metamask/ramps-controller';
import { buildPaymentTokenMock } from '../../../__mocks__/pay-token.mock';

jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/pay/useTransactionPayToken');
jest.mock('../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod');

function render(options: { type?: TransactionType } = {}) {
  const state = merge(
    {},
    simpleSendTransactionControllerMock,
    transactionApprovalControllerMock,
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

  return renderWithProvider(<BridgeTimeRow />, { state });
}

describe('BridgeTimeRow', () => {
  const useTransactionPayTotalsMock = jest.mocked(useTransactionPayTotals);
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPayQuotesMock = jest.mocked(useTransactionPayQuotes);

  const useIsTransactionPayLoadingMock = jest.mocked(
    useIsTransactionPayLoading,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    useIsTransactionPayLoadingMock.mockReturnValue(false);

    useTransactionPayQuotesMock.mockReturnValue([
      {} as TransactionPayQuote<Json>,
    ]);

    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
    } as ReturnType<typeof useTransactionPayToken>);

    jest
      .mocked(useTransactionPaySelectedFiatPaymentMethod)
      .mockReturnValue(undefined);
  });

  it.each([
    ['less than 30 seconds', 29, '< 1 min'],
    ['exactly 30 seconds', 30, '< 1 min'],
    ['less than 60 seconds', 59, '1 min'],
    ['exactly 60 seconds', 60, '1 min'],
    ['greater than 60 seconds', 61, '2 min'],
    ['greater than 120 seconds', 121, '3 min'],
  ])(
    'renders total estimated time if %s',
    async (_title: string, estimatedDuration: number, expected: string) => {
      useTransactionPayTotalsMock.mockReturnValue({
        estimatedDuration,
      } as TransactionPayTotals);

      const { getByText } = render();

      expect(getByText(expected)).toBeDefined();
    },
  );

  it('renders total estimated time if payment token on same chain', async () => {
    useTransactionPayTotalsMock.mockReturnValue({
      estimatedDuration: 120,
    } as TransactionPayTotals);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: buildPaymentTokenMock({
        address: '0x0000000000000000000000000000000000000000',
        chainId: '0x1',
      }),
    } as ReturnType<typeof useTransactionPayToken>);

    const { getByText } = render();

    expect(getByText('< 10 sec')).toBeDefined();
  });

  it('renders estimated time for same-chain payment without quotes', () => {
    useTransactionPayQuotesMock.mockReturnValue([]);
    useTransactionPayTotalsMock.mockReturnValue({
      estimatedDuration: 0,
    } as TransactionPayTotals);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: buildPaymentTokenMock({
        address: '0x0000000000000000000000000000000000000000',
        chainId: '0x1',
      }),
    } as ReturnType<typeof useTransactionPayToken>);

    const { getByText } = render();

    expect(getByText('< 10 sec')).toBeOnTheScreen();
  });

  it('renders skeleton if quotes loading', async () => {
    useIsTransactionPayLoadingMock.mockReturnValue(true);

    const { getByTestId } = render();

    expect(getByTestId(`bridge-time-row-skeleton`)).toBeDefined();
  });

  it('does not render when fiat payment method is selected', () => {
    useTransactionPayTotalsMock.mockReturnValue({
      estimatedDuration: 60,
    } as TransactionPayTotals);

    jest
      .mocked(useTransactionPaySelectedFiatPaymentMethod)
      .mockReturnValue({ id: 'pm-card' } as PaymentMethod);

    const { queryByText } = render();

    expect(queryByText('1 min')).toBeNull();
  });

  it.each([
    TransactionType.moneyAccountDeposit,
    TransactionType.membershipSubscription,
  ])(
    'renders "Less than 1 min" for %s when duration is up to 30 seconds or same-chain',
    (type) => {
      useTransactionPayTotalsMock.mockReturnValue({
        estimatedDuration: 20,
      } as TransactionPayTotals);

      const { getByText } = render({ type });

      expect(getByText('Less than 1 min')).toBeOnTheScreen();
    },
  );
});
