import { TransactionStatus } from '@metamask/transaction-controller';

import { MoneyVaultKind } from '../../../../../components/UI/Money/utils/moneyVaultState';
import {
  MoneyAccountVault,
  matchMoneyAccountVaultChannels,
  observeApprovalTransaction,
  partitionMoneyAccountApprovals,
  planAdmittedMoneyAccountLink,
  resolveAdmittedDualLink,
  validateMoneyAccountApprovalTargets,
  type MoneyAccountApprovalTarget,
  type VaultFundingChannelLike,
} from './moneyAccountVaultApprovals';

const STANDARD = '0x1111111111111111111111111111111111111111';
const PREMIUM = '0x2222222222222222222222222222222222222222';
const SPENDER = '0x3333333333333333333333333333333333333333';

const targets = (): MoneyAccountApprovalTarget[] => [
  {
    vault: MoneyAccountVault.Standard,
    tokenAddress: STANDARD,
    spender: SPENDER,
    decimals: 6,
    caipChainId: 'eip155:143',
  },
  {
    vault: MoneyAccountVault.Premium,
    tokenAddress: PREMIUM,
    spender: SPENDER,
    decimals: 6,
    caipChainId: 'eip155:143',
  },
];

describe('planAdmittedMoneyAccountLink', () => {
  it('keeps the ordinary link when positions have not loaded', () => {
    expect(
      planAdmittedMoneyAccountLink({
        positions: undefined,
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
      }),
    ).toEqual({ kind: 'single' });
  });

  it('defers when both vaults hold funds', () => {
    expect(
      planAdmittedMoneyAccountLink({
        positions: [
          { vault_address: STANDARD, current_value_usd: '1' },
          { vault_address: PREMIUM, current_value_usd: '2' },
        ],
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
      }),
    ).toEqual({ kind: 'defer' });
  });

  it('uses the vault that holds the funds', () => {
    expect(
      planAdmittedMoneyAccountLink({
        positions: [
          {
            vault_key: MoneyVaultKind.Premium,
            vault_address: PREMIUM,
            current_value_usd: '4',
          },
        ],
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
      }),
    ).toEqual({ kind: 'both', fundedVault: MoneyAccountVault.Premium });
  });

  it('uses the standard vault when neither vault holds funds', () => {
    expect(
      planAdmittedMoneyAccountLink({
        positions: [],
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
      }),
    ).toEqual({ kind: 'both', fundedVault: MoneyAccountVault.Standard });
  });
});

describe('validateMoneyAccountApprovalTargets', () => {
  it('accepts the two vaults on one chain', () => {
    expect(validateMoneyAccountApprovalTargets(targets())).toBeNull();
  });

  it('rejects one target, a shared token, or two chains', () => {
    const [standard, premium] = targets();
    if (!standard || !premium) {
      throw new Error('Expected both vault fixtures');
    }
    expect(validateMoneyAccountApprovalTargets([standard])).toMatch(/both/);
    expect(
      validateMoneyAccountApprovalTargets([
        standard,
        { ...premium, tokenAddress: STANDARD },
      ]),
    ).toMatch(/different/);
    expect(
      validateMoneyAccountApprovalTargets([
        standard,
        { ...premium, caipChainId: 'eip155:1' },
      ]),
    ).toMatch(/same chain/);
  });
});

describe('partitionMoneyAccountApprovals', () => {
  const requested = {
    [STANDARD.toLowerCase()]: 100n,
    [PREMIUM.toLowerCase()]: 100n,
  };

  it('submits only a zero allowance and keeps a smaller spending limit', () => {
    const result = partitionMoneyAccountApprovals({
      targets: targets(),
      requestedByToken: requested,
      allowances: [
        { tokenAddress: STANDARD, spender: SPENDER, allowance: '0' },
        { tokenAddress: PREMIUM, spender: SPENDER, allowance: '40' },
      ],
    });

    expect(result.submit.map((target) => target.vault)).toEqual([
      MoneyAccountVault.Standard,
    ]);
    expect(result.satisfied.map((target) => target.vault)).toEqual([
      MoneyAccountVault.Premium,
    ]);
  });

  it('does not submit when the allowance cannot be read', () => {
    expect(() =>
      partitionMoneyAccountApprovals({
        targets: targets(),
        requestedByToken: requested,
        allowances: [
          { tokenAddress: STANDARD, spender: SPENDER, allowance: '1' },
        ],
      }),
    ).toThrow(/Missing allowance/);
  });
});

describe('observeApprovalTransaction', () => {
  const target = { tokenAddress: STANDARD, spender: SPENDER, from: PREMIUM };
  const data = `0x095ea7b3${SPENDER.slice(2).toLowerCase().padStart(64, '0')}`;

  it('waits for a pending approve and reuses a confirmed hash', () => {
    expect(
      observeApprovalTransaction(
        [
          {
            id: 'old',
            status: TransactionStatus.failed,
            to: STANDARD,
            from: PREMIUM,
            data,
          },
          {
            id: 'new',
            status: TransactionStatus.submitted,
            to: STANDARD,
            from: PREMIUM,
            data,
          },
        ],
        target,
      ),
    ).toEqual({ kind: 'pending', id: 'new' });

    expect(
      observeApprovalTransaction(
        [
          {
            id: 'done',
            status: TransactionStatus.confirmed,
            hash: '0xabc',
            to: STANDARD,
            from: PREMIUM,
            data,
          },
        ],
        target,
      ),
    ).toEqual({ kind: 'confirmed', id: 'done', hash: '0xabc' });
  });

  it('does not treat a confirmed approve without a hash as finished', () => {
    expect(
      observeApprovalTransaction(
        [
          {
            id: 'done',
            status: TransactionStatus.confirmed,
            to: STANDARD,
            from: PREMIUM,
            data,
          },
        ],
        target,
      ),
    ).toEqual({ kind: 'unknown', status: TransactionStatus.confirmed });
  });
});

describe('matchMoneyAccountVaultChannels', () => {
  const channel = (
    tokenAddress: string,
    fundingChannelId: string,
  ): VaultFundingChannelLike => ({
    source: 'moneyAccount' as const,
    fundingChannelId,
    tokenAddress,
    caipChainId: 'eip155:143',
  });

  it('matches one money-account channel to each vault on the same chain', () => {
    expect(
      matchMoneyAccountVaultChannels(
        [
          channel(STANDARD, 'standard-channel'),
          channel(PREMIUM, 'premium-channel'),
        ],
        {
          standard: { chainId: '0x8f', boringVault: STANDARD },
          premium: { chainId: '0x8f', boringVault: PREMIUM },
        },
      ),
    ).toEqual({
      standard: channel(STANDARD, 'standard-channel'),
      premium: channel(PREMIUM, 'premium-channel'),
    });
  });

  it('leaves a vault unset when its channel is missing or duplicated', () => {
    const premium = channel(PREMIUM, 'premium-channel');
    expect(
      matchMoneyAccountVaultChannels(
        [channel(STANDARD, 'one'), channel(STANDARD, 'two'), premium],
        {
          standard: { chainId: '143', boringVault: STANDARD },
          premium: { chainId: '143', boringVault: PREMIUM },
        },
      ),
    ).toEqual({ standard: null, premium });
  });
});

describe('resolveAdmittedDualLink', () => {
  it('stays on the single link when admission is missing, closed, or throws', async () => {
    const positions = [
      { current_value_usd: '1', vault_kind: MoneyVaultKind.Premium },
    ];
    await expect(
      resolveAdmittedDualLink({
        positions,
        premiumVaultAddress: PREMIUM,
      }),
    ).resolves.toEqual({ kind: 'single' });
    await expect(
      resolveAdmittedDualLink({
        resolveCardOrangeWork: async () => false,
        positions,
        premiumVaultAddress: PREMIUM,
      }),
    ).resolves.toEqual({ kind: 'single' });
    await expect(
      resolveAdmittedDualLink({
        resolveCardOrangeWork: async () => {
          throw new Error('closed');
        },
        positions,
        premiumVaultAddress: PREMIUM,
      }),
    ).resolves.toEqual({ kind: 'single' });
  });

  it('plans both vaults only after admission', async () => {
    await expect(
      resolveAdmittedDualLink({
        resolveCardOrangeWork: async () => true,
        positions: [],
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
      }),
    ).resolves.toEqual({
      kind: 'both',
      fundedVault: MoneyAccountVault.Standard,
    });
  });
});
