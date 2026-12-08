import type { MoneyAccount } from '@metamask/money-account-controller';
import {
  BtcAccountType,
  BtcScope,
  SolAccountType,
  SolScope,
} from '@metamask/keyring-api';
import ExtendedKeyringTypes from '../../../app/constants/keyringTypes';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';

export const MONEY_TEST_ACCOUNT_ADDRESS =
  '0x1111111111111111111111111111111111111111';
export const MONEY_TEST_KEYRING_ID = 'entropy-source-1';
const MONEY_TEST_KEYRING_ACCOUNT = '0x0000000000000000000000000000000000000001';
export const MONAD_MAINNET_CHAIN_ID = '0x8f';

export const MONAD_VAULT = {
  chainId: MONAD_MAINNET_CHAIN_ID,
  boringVault: '0xb4563bcD3B7764CCBf497f515585f70B6C3EA5Ae',
  tellerAddress: '0x2D49EA58A4C70b62c8B56DE971310d9e999c8117',
  accountantAddress: '0x7382c5b8B51B8C4f127B3123C1039581BAA5A06B',
  lensAddress: '0xA816ECd922de94c6879AD23B9A884dB257F20947',
} as const;

export function moneyAccount(): MoneyAccount {
  return {
    id: 'money-1',
    address: MONEY_TEST_ACCOUNT_ADDRESS,
    type: 'eip155:eoa',
    scopes: [],
    methods: [],
    options: {
      entropy: {
        type: 'mnemonic',
        id: MONEY_TEST_KEYRING_ID,
        derivationPath: "m/44'/60'/0'/0/0",
        groupIndex: 0,
      },
      exportable: false,
    },
  };
}

export function withMoneyAccountOverrides(
  account: MoneyAccount,
  {
    includeGeolocation = false,
    includeMoneyAccount = true,
  }: {
    includeGeolocation?: boolean;
    includeMoneyAccount?: boolean;
  } = {},
) {
  return {
    engine: {
      backgroundState: {
        ...(includeGeolocation
          ? { GeolocationController: { location: 'US' } }
          : {}),
        KeyringController: {
          keyrings: [
            {
              type: ExtendedKeyringTypes.hd,
              accounts: [MONEY_TEST_KEYRING_ACCOUNT],
              metadata: { id: MONEY_TEST_KEYRING_ID },
            },
          ],
        },
        MoneyAccountController: {
          moneyAccounts: includeMoneyAccount ? { [account.id]: account } : {},
        },
      },
    },
  };
}

export type MoneyAccountSelection = 'evm' | 'bitcoin' | 'solana';

// The EVM account and group created by `withMinimalAccounts()`.
const EVM_TEST_ACCOUNT_ID = 'acc-1';
export const MONEY_TEST_EVM_ACCOUNT_ADDRESS =
  '0x0000000000000000000000000000000000000001';
const ACCOUNT_GROUP_ID = 'entropy:wallet1/0';
const WALLET_ID = 'entropy:wallet1';

const NON_EVM_TEST_ACCOUNTS = {
  bitcoin: {
    id: 'money-test-bitcoin',
    address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    type: BtcAccountType.P2wpkh,
    scopes: [BtcScope.Mainnet],
  },
  solana: {
    id: 'money-test-solana',
    address: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
    type: SolAccountType.DataAccount,
    scopes: [SolScope.Mainnet],
  },
} as const;

/**
 * Overrides for a Money transfer sheet whose selected group holds an EVM
 * account. `evm` leaves the fixture's selected account alone; `bitcoin` and
 * `solana` select a non-EVM account in the same group. `vaultConfig` of `null`
 * models a missing vault config flag.
 */
export function withMoneyWithdrawState({
  selection = 'evm',
  vaultConfig = MONAD_VAULT,
}: {
  selection?: MoneyAccountSelection;
  vaultConfig?: typeof MONAD_VAULT | null;
} = {}): DeepPartial<RootState> {
  const account =
    selection === 'evm' ? undefined : NON_EVM_TEST_ACCOUNTS[selection];

  return {
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: {
          remoteFeatureFlags: {
            moneyAccountVaultConfig: vaultConfig,
          },
        },
        ...(account
          ? {
              MultichainNetworkController: {
                isEvmSelected: false,
                selectedMultichainNetworkChainId: account.scopes[0],
              },
              AccountsController: {
                internalAccounts: {
                  accounts: {
                    [EVM_TEST_ACCOUNT_ID]: {
                      id: EVM_TEST_ACCOUNT_ID,
                      address: MONEY_TEST_EVM_ACCOUNT_ADDRESS,
                      metadata: { name: 'Account 1' },
                      options: {},
                      methods: [],
                      type: 'eip155:eoa',
                      scopes: ['eip155:0'],
                    },
                    [account.id]: {
                      id: account.id,
                      address: account.address,
                      metadata: { name: account.id },
                      options: {},
                      methods: [],
                      type: account.type,
                      scopes: account.scopes,
                    },
                  },
                  selectedAccount: account.id,
                },
              },
              AccountTreeController: {
                accountTree: {
                  wallets: {
                    [WALLET_ID]: {
                      groups: {
                        [ACCOUNT_GROUP_ID]: {
                          accounts: [EVM_TEST_ACCOUNT_ID, account.id],
                        },
                      },
                    },
                  },
                },
                selectedAccountGroup: ACCOUNT_GROUP_ID,
              },
            }
          : {}),
      },
    },
  } as unknown as DeepPartial<RootState>;
}
