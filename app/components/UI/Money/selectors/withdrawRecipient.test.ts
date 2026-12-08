import { InternalAccount } from '@metamask/keyring-internal-api';
import { BtcAccountType, SolAccountType } from '@metamask/keyring-api';
import { RootState } from '../../../../reducers';
import {
  createMockInternalAccount,
  createMockSnapInternalAccount,
} from '../../../../util/test/accountsControllerTestUtils';
import { selectMoneyWithdrawRecipient } from './withdrawRecipient';

const WALLET_ID = 'entropy:wallet1';
const GROUP_ID = 'entropy:wallet1/0';

const evmAccount: InternalAccount = {
  ...createMockInternalAccount(
    '0x1234567890abcdef1234567890abcdef12345678',
    'EVM',
  ),
  id: 'evm-account',
  scopes: ['eip155:0'],
};

const bitcoinAccount: InternalAccount = {
  ...createMockSnapInternalAccount(
    'bc1qbitcoin',
    'Bitcoin',
    BtcAccountType.P2wpkh,
  ),
  id: 'btc-account',
  scopes: ['bip122:000000000019d6689c085ae165831e93'],
};

const solanaAccount: InternalAccount = {
  ...createMockSnapInternalAccount(
    'solana123',
    'Solana',
    SolAccountType.DataAccount,
  ),
  id: 'sol-account',
  scopes: ['solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'],
};

const buildState = ({
  groupAccounts,
  selectedAccount,
  selectedAccountGroup = GROUP_ID,
}: {
  groupAccounts: InternalAccount[];
  selectedAccount: InternalAccount;
  selectedAccountGroup?: string;
}): RootState =>
  ({
    engine: {
      backgroundState: {
        AccountTreeController: {
          accountTree: {
            wallets: {
              [WALLET_ID]: {
                id: WALLET_ID,
                metadata: { name: 'Wallet 1' },
                groups: {
                  [GROUP_ID]: {
                    accounts: groupAccounts.map((account) => account.id),
                  },
                },
              },
            },
          },
          selectedAccountGroup,
        },
        AccountsController: {
          internalAccounts: {
            accounts: Object.fromEntries(
              groupAccounts.map((account) => [account.id, account]),
            ),
            selectedAccount: selectedAccount.id,
          },
        },
      },
    },
  }) as unknown as RootState;

describe('selectMoneyWithdrawRecipient', () => {
  it('returns the group EVM address when a Bitcoin account is selected', () => {
    const state = buildState({
      groupAccounts: [bitcoinAccount, evmAccount],
      selectedAccount: bitcoinAccount,
    });

    const result = selectMoneyWithdrawRecipient(state);

    expect(result).toBe(evmAccount.address);
  });

  it('returns the group EVM address when a Solana account is selected', () => {
    const state = buildState({
      groupAccounts: [solanaAccount, evmAccount],
      selectedAccount: solanaAccount,
    });

    const result = selectMoneyWithdrawRecipient(state);

    expect(result).toBe(evmAccount.address);
  });

  it('returns the group EVM address when the EVM account is selected', () => {
    const state = buildState({
      groupAccounts: [evmAccount, bitcoinAccount],
      selectedAccount: evmAccount,
    });

    const result = selectMoneyWithdrawRecipient(state);

    expect(result).toBe(evmAccount.address);
  });

  it('returns undefined when the selected group has no EVM account', () => {
    const state = buildState({
      groupAccounts: [bitcoinAccount],
      selectedAccount: bitcoinAccount,
    });

    const result = selectMoneyWithdrawRecipient(state);

    expect(result).toBeUndefined();
  });

  it('returns undefined when no account group is selected', () => {
    const state = buildState({
      groupAccounts: [evmAccount],
      selectedAccount: evmAccount,
      selectedAccountGroup: '',
    });

    const result = selectMoneyWithdrawRecipient(state);

    expect(result).toBeUndefined();
  });
});
