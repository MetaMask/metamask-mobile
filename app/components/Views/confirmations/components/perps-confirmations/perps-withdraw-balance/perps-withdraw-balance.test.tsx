import React from 'react';
import { type AccountState } from '@metamask/perps-controller';
import { TransactionType } from '@metamask/transaction-controller';

import I18n, { strings } from '../../../../../../../locales/i18n';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { useStyles } from '../../../../../../component-library/hooks';
import { usePerpsLiveAccount } from '../../../../../UI/Perps/hooks/stream/usePerpsLiveAccount';
import { useLighterAccountState } from '../../../hooks/pay/useLighterAccountState';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { PerpsWithdrawBalance } from './perps-withdraw-balance';

jest.mock('../../../../../../component-library/hooks', () => ({
  useStyles: jest.fn(),
}));
jest.mock('../../../../../UI/Perps/hooks/stream/usePerpsLiveAccount');
jest.mock('../../../hooks/pay/useLighterAccountState');
jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');

const mockUseStyles = jest.mocked(useStyles);
const mockUsePerpsLiveAccount = jest.mocked(usePerpsLiveAccount);
const mockUseLighterAccountState = jest.mocked(useLighterAccountState);
const mockUseTransactionMetadataRequest = jest.mocked(
  useTransactionMetadataRequest,
);

const ORIGINAL_LOCALE = I18n.locale;

function renderComponent() {
  return renderWithProvider(<PerpsWithdrawBalance />);
}

describe('PerpsWithdrawBalance', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'tx-1',
      type: TransactionType.perpsWithdraw,
    } as never);
    mockUseStyles.mockReturnValue({
      styles: {
        container: {},
      },
    } as never);
    mockUsePerpsLiveAccount.mockReturnValue({
      account: {
        spendableBalance: '$1,232.39',
        withdrawableBalance: '$1,232.39',
      },
      isInitialLoading: false,
    } as never);
    mockUseLighterAccountState.mockReturnValue({
      accountState: undefined,
      error: undefined,
      status: 'idle',
    });
  });

  afterEach(() => {
    I18n.locale = ORIGINAL_LOCALE;
    jest.resetAllMocks();
  });

  it('renders the formatted Perps balance', () => {
    const { getByText } = renderComponent();

    expect(
      getByText(`${strings('confirm.available_balance')}$1,232.39`),
    ).toBeOnTheScreen();
  });

  it('truncates 3+ decimal balances down to 2 decimals so the displayed value matches the Max button', () => {
    // Without truncation, Intl.NumberFormat rounds half-up and would show
    // $50.39 for an underlying 50.389 balance, one cent higher than the
    // Max button computed via BigNumber.ROUND_DOWN.
    mockUsePerpsLiveAccount.mockReturnValue({
      account: { withdrawableBalance: '50.389' },
      isInitialLoading: false,
    } as never);

    const { getByText } = renderComponent();

    expect(
      getByText(`${strings('confirm.available_balance')}$50.38`),
    ).toBeOnTheScreen();
  });

  it('renders a zero balance when the live account has no available balance', () => {
    mockUsePerpsLiveAccount.mockReturnValue({
      account: null,
      isInitialLoading: false,
    } as never);

    const { getByText } = renderComponent();

    expect(
      getByText(`${strings('confirm.available_balance')}$0`),
    ).toBeOnTheScreen();
  });

  it('puts the "$" before the amount with the locale decimal separator in a non-English locale', () => {
    I18n.locale = 'de-DE';
    mockUsePerpsLiveAccount.mockReturnValue({
      account: { withdrawableBalance: '50.389' },
      isInitialLoading: false,
    } as never);

    const { getByText } = renderComponent();

    expect(
      getByText(`${strings('confirm.available_balance')}$50,38`),
    ).toBeOnTheScreen();
  });

  describe('for a Lighter withdraw', () => {
    beforeEach(() => {
      mockUseTransactionMetadataRequest.mockReturnValue({
        id: 'tx-1',
        txParams: { from: '0xabc' },
        type: TransactionType.perpsLighterWithdraw,
      } as never);
    });

    it('renders the Lighter withdrawable balance instead of the Hyperliquid one', () => {
      mockUseLighterAccountState.mockReturnValue({
        accountState: { withdrawableBalance: '5.579' } as AccountState,
        error: undefined,
        status: 'ready',
      });

      const { getByText } = renderComponent();

      expect(
        getByText(`${strings('confirm.available_balance')}$5.57`),
      ).toBeOnTheScreen();
      expect(mockUseLighterAccountState).toHaveBeenCalledWith({
        address: '0xabc',
        enabled: true,
      });
    });

    it('renders a loading placeholder instead of zero until the Lighter balance loads', () => {
      mockUseLighterAccountState.mockReturnValue({
        accountState: undefined,
        error: undefined,
        status: 'loading',
      });

      const { getByText } = renderComponent();

      expect(
        getByText(`${strings('confirm.available_balance')}--`),
      ).toBeOnTheScreen();
    });

    it.each(['unavailable', 'error'] as const)(
      'renders Unavailable instead of zero when Lighter state is %s',
      (status) => {
        mockUseLighterAccountState.mockReturnValue({
          accountState: undefined,
          error: new Error(status),
          status,
        });

        const { getByText } = renderComponent();

        expect(
          getByText(
            `${strings('confirm.available_balance')}${strings('transactions.unavailable')}`,
          ),
        ).toBeOnTheScreen();
      },
    );
  });
});
