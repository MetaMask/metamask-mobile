import React from 'react';
import {
  InitializationState,
  type ExchangeAccountStatusState,
  type PerpsControllerState,
} from '@metamask/perps-controller';
import { TransactionType } from '@metamask/transaction-controller';

import I18n, { strings } from '../../../../../../../locales/i18n';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { useStyles } from '../../../../../../component-library/hooks';
import { usePerpsLiveAccount } from '../../../../../UI/Perps/hooks/stream/usePerpsLiveAccount';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { PerpsWithdrawBalance } from './perps-withdraw-balance';

jest.mock('../../../../../../component-library/hooks', () => ({
  useStyles: jest.fn(),
}));
jest.mock('../../../../../UI/Perps/hooks/stream/usePerpsLiveAccount');
jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');

const mockUseStyles = jest.mocked(useStyles);
const mockUsePerpsLiveAccount = jest.mocked(usePerpsLiveAccount);
const mockUseTransactionMetadataRequest = jest.mocked(
  useTransactionMetadataRequest,
);

const ORIGINAL_LOCALE = I18n.locale;

function renderComponent({
  exchangeAccountStatuses = {},
  initializationState = InitializationState.Initialized,
  perpsBalances = {},
}: {
  exchangeAccountStatuses?: { lighter?: ExchangeAccountStatusState };
  initializationState?: InitializationState;
  perpsBalances?: {
    lighter?: Partial<
      NonNullable<PerpsControllerState['perpsBalances']['lighter']>
    >;
  };
} = {}) {
  return renderWithProvider(<PerpsWithdrawBalance />, {
    state: {
      engine: {
        backgroundState: {
          ...backgroundState,
          AccountsController: {
            ...backgroundState.AccountsController,
            internalAccounts: {
              selectedAccount: 'acc-1',
              accounts: {
                'acc-1': {
                  address: '0xabc',
                  id: 'acc-1',
                  metadata: {
                    name: 'Account 1',
                    keyring: { type: 'HD Key Tree' },
                  },
                  options: {},
                  methods: [],
                  type: 'eip155:eoa',
                },
              },
            },
          },
          PerpsController: {
            ...backgroundState.PerpsController,
            exchangeAccountStatuses,
            initializationState,
            perpsBalances,
          },
        },
      },
    },
  });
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
        type: TransactionType.perpsLighterWithdraw,
      } as never);
    });

    it('renders the Lighter withdrawable balance instead of the Hyperliquid one', () => {
      const { getByText } = renderComponent({
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: '0xabc',
            registered: true,
            status: 'ready',
            updatedAt: 1,
          },
        },
        perpsBalances: {
          lighter: { withdrawableBalance: '5.579' },
        },
      });

      expect(
        getByText(`${strings('confirm.available_balance')}$5.57`),
      ).toBeOnTheScreen();
    });

    it('renders a loading placeholder instead of zero until the Lighter balance loads', () => {
      const { getByText } = renderComponent({
        exchangeAccountStatuses: {
          lighter: { accountAddress: '0xabc', status: 'loading' },
        },
      });

      expect(
        getByText(`${strings('confirm.available_balance')}--`),
      ).toBeOnTheScreen();
    });

    it('renders Unavailable instead of zero when confirmed withdrawableBalance is absent', () => {
      const { getByText } = renderComponent({
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: '0xabc',
            registered: true,
            status: 'ready',
            updatedAt: 1,
          },
        },
        perpsBalances: {
          lighter: { totalBalance: '5.579' },
        },
      });

      expect(
        getByText(
          `${strings('confirm.available_balance')}${strings('transactions.unavailable')}`,
        ),
      ).toBeOnTheScreen();
    });

    it('renders Unavailable instead of zero when Lighter status is error', () => {
      const { getByText } = renderComponent({
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: '0xabc',
            error: 'PROVIDER_NOT_FOUND',
            status: 'error',
          },
        },
      });

      expect(
        getByText(
          `${strings('confirm.available_balance')}${strings('transactions.unavailable')}`,
        ),
      ).toBeOnTheScreen();
    });

    it('renders Unavailable when transaction from does not match selected account', () => {
      mockUseTransactionMetadataRequest.mockReturnValue({
        id: 'tx-1',
        txParams: { from: '0x2222222222222222222222222222222222222222' },
        type: TransactionType.perpsLighterWithdraw,
      } as never);

      const { getByText } = renderComponent({
        perpsBalances: {
          lighter: { withdrawableBalance: '5.579' },
        },
      });

      expect(
        getByText(
          `${strings('confirm.available_balance')}${strings('transactions.unavailable')}`,
        ),
      ).toBeOnTheScreen();
    });
  });
});
