import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { EthAccountType, SolAccountType } from '@metamask/keyring-api';
import type { InternalAccount } from '@metamask/keyring-internal-api';

import Engine from '../../../../Engine';
import { getMoneyAccountDepositAtomic } from '../../../../../components/UI/Money/utils/moneyAccountDepositAtomic';
import { replaceAccountInNestedTransactions } from '../../../../../components/Views/confirmations/utils/transaction-pay';
import { loadAssetsForAddresses } from '../../../../Assets/accountGroupAssetLoader';
import { handleUnapprovedTransactionAddedForMoneyAccount } from './money-account-override';

jest.mock('../../../../Engine', () => ({
  __esModule: true,
  default: {
    context: {
      TransactionPayController: {
        state: { transactionData: {} },
        setTransactionConfig: jest.fn(),
      },
      AccountsController: {
        getSelectedAccount: jest.fn(),
      },
      NetworkController: {
        findNetworkClientIdByChainId: jest.fn(
          (chainId: string) => `client-${chainId}`,
        ),
        state: {
          networkConfigurationsByChainId: {
            '0x1': {},
            '0x89': {},
          },
        },
      },
      AccountTrackerController: {
        refresh: jest.fn(),
      },
      TokenBalancesController: {
        updateBalances: jest.fn(),
      },
      BridgeStatusController: {
        state: { txHistory: {} },
      },
    },
  },
}));

const mockState = { engine: { backgroundState: {} } };

jest.mock('../../../../redux', () => ({
  __esModule: true,
  default: {
    store: {
      getState: () => mockState,
    },
  },
}));

jest.mock(
  '../../../../../components/Views/confirmations/utils/transaction-pay',
  () => ({
    replaceAccountInNestedTransactions: jest.fn(),
  }),
);

jest.mock(
  '../../../../../components/UI/Money/utils/moneyAccountDepositAtomic',
  () => ({
    getMoneyAccountDepositAtomic: jest.fn(),
  }),
);

jest.mock('../../../../Assets/accountGroupAssetLoader', () => ({
  loadAssetsForAddresses: jest.fn(),
}));

const TRANSACTION_ID_MOCK = 'tx-1';
const EVM_ADDRESS_MOCK = '0xabc0000000000000000000000000000000000001';
const EVM_ACCOUNT_ID_MOCK = 'evm-account-id';

const buildTransactionMeta = (
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta =>
  ({
    id: TRANSACTION_ID_MOCK,
    type: TransactionType.moneyAccountDeposit,
    txParams: { from: '0x123' },
    ...overrides,
  }) as TransactionMeta;

const evmAccountMock = {
  id: EVM_ACCOUNT_ID_MOCK,
  address: EVM_ADDRESS_MOCK,
  type: EthAccountType.Eoa,
} as unknown as InternalAccount;

const solanaAccountMock = {
  address: 'SoLaNaAddReSs',
  type: SolAccountType.DataAccount,
} as unknown as InternalAccount;

const setTransactionConfigMock = jest.mocked(
  Engine.context.TransactionPayController.setTransactionConfig,
);
const getSelectedAccountMock = jest.mocked(
  Engine.context.AccountsController.getSelectedAccount,
);
const replaceAccountInNestedTransactionsMock = jest.mocked(
  replaceAccountInNestedTransactions,
);
const loadAssetsForAddressesMock = jest.mocked(loadAssetsForAddresses);

describe('money-account-override', () => {
  const MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE =
    TransactionType.membershipSubscription;
  beforeEach(() => {
    jest.clearAllMocks();
    mockState.engine.backgroundState = {};
    Engine.context.TransactionPayController.state = { transactionData: {} };
    Engine.context.BridgeStatusController.state = {
      txHistory: {},
      quoteUpdateStatusStore: {},
    };
    Engine.context.NetworkController.state = {
      networkConfigurationsByChainId: { '0x1': {}, '0x89': {} },
    } as never;
    getSelectedAccountMock.mockReturnValue(evmAccountMock);
    loadAssetsForAddressesMock.mockResolvedValue(undefined);
  });

  describe('handleUnapprovedTransactionAddedForMoneyAccount', () => {
    it('sets non-atomic funding for a premium membership top-up', () => {
      jest.mocked(getMoneyAccountDepositAtomic).mockReturnValueOnce(false);
      const transaction = buildTransactionMeta({
        chainId: '0x8f',
        type: TransactionType.membershipSubscription,
      });
      const config: { atomic?: boolean } = {};

      handleUnapprovedTransactionAddedForMoneyAccount(transaction);
      setTransactionConfigMock.mock.calls[0][1](config);

      expect(getMoneyAccountDepositAtomic).toHaveBeenCalledWith({
        state: { engine: { backgroundState: {} } },
        transaction,
        isMaxAmount: false,
      });
      expect(config.atomic).toBe(false);
    });

    it.each([
      TransactionType.moneyAccountDeposit,
      MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
    ])(
      'sets accountOverride and isQuoteRequired for a %s transaction',
      (transactionType) => {
        const transactionMeta = buildTransactionMeta({ type: transactionType });

        handleUnapprovedTransactionAddedForMoneyAccount(transactionMeta);

        expect(setTransactionConfigMock).toHaveBeenCalledWith(
          TRANSACTION_ID_MOCK,
          expect.any(Function),
        );

        const callback = setTransactionConfigMock.mock.calls[0][1];
        const config: { accountOverride?: string; isQuoteRequired?: boolean } =
          {};
        callback(config);

        expect(config.accountOverride).toBe(EVM_ACCOUNT_ID_MOCK);
        expect(config.isQuoteRequired).toBe(true);
        expect(replaceAccountInNestedTransactionsMock).not.toHaveBeenCalled();
        expect(loadAssetsForAddressesMock).toHaveBeenCalledWith([
          EVM_ADDRESS_MOCK,
        ]);
      },
    );

    it('sets accountOverride but not isQuoteRequired for a moneyAccountWithdraw transaction', () => {
      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({ type: TransactionType.moneyAccountWithdraw }),
      );

      expect(setTransactionConfigMock).toHaveBeenCalled();

      const callback = setTransactionConfigMock.mock.calls[0][1];
      const config: { accountOverride?: string; isQuoteRequired?: boolean } =
        {};
      callback(config);

      expect(config.accountOverride).toBe(EVM_ACCOUNT_ID_MOCK);
      expect(config.isQuoteRequired).toBeUndefined();
    });

    it('marks a withdrawal to a bank account as post-quote, without an account override', () => {
      const depositAddress = '0x6666666666666666666666666666666666666666';
      mockState.engine.backgroundState = {
        RampsController: { withdrawalAutoramps: [{ depositAddress }] },
      };

      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({
          type: TransactionType.batch,
          nestedTransactions: [
            { type: TransactionType.moneyAccountWithdraw },
            {
              type: TransactionType.tokenMethodTransfer,
              data: `0xa9059cbb${depositAddress
                .slice(2)
                .padStart(64, '0')}${'5'.padStart(64, '0')}`,
            },
          ],
        }),
      );

      expect(setTransactionConfigMock).toHaveBeenCalledWith(
        TRANSACTION_ID_MOCK,
        expect.any(Function),
      );
      const config = {};
      setTransactionConfigMock.mock.calls[0][1](config);
      expect(config).toStrictEqual({ isPostQuote: true, refundTo: '0x123' });
    });

    it.each([
      {
        accountId: 'ledger-account-id',
        address: '0x3333333333333333333333333333333333333333',
        keyringType: 'Ledger Hardware',
      },
      {
        accountId: 'qr-account-id',
        address: '0x4444444444444444444444444444444444444444',
        keyringType: 'QR Hardware Wallet Device',
      },
      {
        accountId: 'onekey-account-id',
        address: '0x5555555555555555555555555555555555555555',
        keyringType: 'OneKey Hardware',
      },
    ])(
      'seeds accountOverride when selected EVM account is a $keyringType account on withdraw',
      ({ accountId, address, keyringType }) => {
        getSelectedAccountMock.mockReturnValue({
          address,
          id: accountId,
          metadata: { keyring: { type: keyringType }, name: keyringType },
          type: EthAccountType.Eoa,
        } as unknown as InternalAccount);

        handleUnapprovedTransactionAddedForMoneyAccount(
          buildTransactionMeta({ type: TransactionType.moneyAccountWithdraw }),
        );

        expect(setTransactionConfigMock).toHaveBeenCalledWith(
          TRANSACTION_ID_MOCK,
          expect.any(Function),
        );

        const callback = setTransactionConfigMock.mock.calls[0][1];
        const config: { accountOverride?: string; isQuoteRequired?: boolean } =
          {};
        callback(config);

        expect(config.accountOverride).toBe(accountId);
        expect(config.isQuoteRequired).toBeUndefined();
      },
    );

    it.each([
      TransactionType.moneyAccountDeposit,
      MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
    ])('sets accountOverride for a batch containing %s', (type) => {
      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({
          type: TransactionType.batch,
          nestedTransactions: [
            { type: TransactionType.tokenMethodApprove },
            { type },
          ],
        }),
      );

      expect(setTransactionConfigMock).toHaveBeenCalledWith(
        TRANSACTION_ID_MOCK,
        expect.any(Function),
      );
    });

    it('does nothing for a money deposit that is part of a bridge', () => {
      Engine.context.BridgeStatusController.state = {
        txHistory: {
          'bridge-1': { depositTxMeta: { batchId: '0xbatch' } } as never,
        },
        quoteUpdateStatusStore: {},
      };

      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({ batchId: '0xbatch' }),
      );

      expect(setTransactionConfigMock).not.toHaveBeenCalled();
    });

    it('does nothing for a money withdraw that is part of a bridge', () => {
      Engine.context.BridgeStatusController.state = {
        txHistory: {
          'bridge-1': { withdrawTxMeta: { batchId: '0xbatch' } } as never,
        },
        quoteUpdateStatusStore: {},
      };

      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({
          type: TransactionType.moneyAccountWithdraw,
          batchId: '0xbatch',
        }),
      );

      expect(setTransactionConfigMock).not.toHaveBeenCalled();
    });

    it('does nothing for non-money-account transactions', () => {
      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({ type: TransactionType.simpleSend }),
      );

      expect(setTransactionConfigMock).not.toHaveBeenCalled();
    });

    it('does nothing when transaction type is missing', () => {
      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({ type: undefined }),
      );

      expect(setTransactionConfigMock).not.toHaveBeenCalled();
    });

    it.each([
      TransactionType.moneyAccountDeposit,
      MEMBERSHIP_SUBSCRIPTION_TRANSACTION_TYPE,
    ])('does nothing when an accountOverride is already set for %s', (type) => {
      Engine.context.TransactionPayController.state = {
        transactionData: {
          [TRANSACTION_ID_MOCK]: {
            accountOverride: 'existing-account-id',
          } as never,
        },
      };

      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({ type }),
      );

      expect(setTransactionConfigMock).not.toHaveBeenCalled();
      expect(loadAssetsForAddressesMock).not.toHaveBeenCalled();
      expect(replaceAccountInNestedTransactionsMock).not.toHaveBeenCalled();
    });

    it('does nothing when the selected account is non-EVM', () => {
      getSelectedAccountMock.mockReturnValue(solanaAccountMock);

      handleUnapprovedTransactionAddedForMoneyAccount(buildTransactionMeta());

      expect(setTransactionConfigMock).not.toHaveBeenCalled();
    });

    it('does nothing when no account is selected', () => {
      getSelectedAccountMock.mockReturnValue(
        undefined as unknown as InternalAccount,
      );

      handleUnapprovedTransactionAddedForMoneyAccount(buildTransactionMeta());

      expect(setTransactionConfigMock).not.toHaveBeenCalled();
    });

    it('does not call replaceAccountInNestedTransactions for a moneyAccountWithdraw transaction', () => {
      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({ type: TransactionType.moneyAccountWithdraw }),
      );

      expect(replaceAccountInNestedTransactionsMock).not.toHaveBeenCalled();
    });

    it('does not call replaceAccountInNestedTransactions for a moneyAccountDeposit transaction', () => {
      handleUnapprovedTransactionAddedForMoneyAccount(buildTransactionMeta());

      expect(replaceAccountInNestedTransactionsMock).not.toHaveBeenCalled();
    });

    it('does not call replaceAccountInNestedTransactions for a batch containing only a nested moneyAccountDeposit', () => {
      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({
          type: TransactionType.batch,
          nestedTransactions: [
            { type: TransactionType.tokenMethodApprove },
            { type: TransactionType.moneyAccountDeposit },
          ],
        }),
      );

      expect(replaceAccountInNestedTransactionsMock).not.toHaveBeenCalled();
    });

    it('does not call replaceAccountInNestedTransactions when transaction is skipped', () => {
      handleUnapprovedTransactionAddedForMoneyAccount(
        buildTransactionMeta({ type: TransactionType.simpleSend }),
      );

      expect(replaceAccountInNestedTransactionsMock).not.toHaveBeenCalled();
    });

    describe('balance refresh on override', () => {
      it('loads assets for the override account', () => {
        handleUnapprovedTransactionAddedForMoneyAccount(
          buildTransactionMeta({ chainId: '0x1' }),
        );

        // Must target the override account explicitly: the balance controllers
        // narrow to the *selected* account on their own, which is why calling
        // them directly here never fetched anything.
        expect(loadAssetsForAddressesMock).toHaveBeenCalledWith([
          EVM_ADDRESS_MOCK,
        ]);
      });

      it('does not load assets when transaction is skipped', () => {
        handleUnapprovedTransactionAddedForMoneyAccount(
          buildTransactionMeta({ type: TransactionType.simpleSend }),
        );

        expect(loadAssetsForAddressesMock).not.toHaveBeenCalled();
      });

      it('does not load assets when an override is already set', () => {
        Engine.context.TransactionPayController.state = {
          transactionData: {
            [TRANSACTION_ID_MOCK]: {
              accountOverride: 'existing-account-id',
            } as never,
          },
        };

        handleUnapprovedTransactionAddedForMoneyAccount(
          buildTransactionMeta({ chainId: '0x1' }),
        );

        expect(loadAssetsForAddressesMock).not.toHaveBeenCalled();
      });

      it('does not throw when the asset load rejects', () => {
        loadAssetsForAddressesMock.mockRejectedValueOnce(new Error('fail'));

        expect(() =>
          handleUnapprovedTransactionAddedForMoneyAccount(
            buildTransactionMeta({ chainId: '0x1' }),
          ),
        ).not.toThrow();
      });
    });

    describe('card-link approve (MMM_CARD origin)', () => {
      it('does nothing for a card-link approve sent from the primary money account', () => {
        handleUnapprovedTransactionAddedForMoneyAccount(
          buildTransactionMeta({
            type: TransactionType.tokenMethodApprove,
            origin: 'MetaMask Mobile Card',
            txParams: { from: EVM_ADDRESS_MOCK },
          }),
        );

        expect(setTransactionConfigMock).not.toHaveBeenCalled();
        expect(loadAssetsForAddressesMock).not.toHaveBeenCalled();
        expect(replaceAccountInNestedTransactionsMock).not.toHaveBeenCalled();
      });
    });
  });
});
