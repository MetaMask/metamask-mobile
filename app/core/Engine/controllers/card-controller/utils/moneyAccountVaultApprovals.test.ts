import { TransactionStatus } from '@metamask/transaction-controller';

import { MoneyVaultKind } from '../../../../../components/UI/Money/utils/moneyVaultState';
import {
  MoneyAccountVault,
  matchMoneyAccountVaultChannels,
  observeApprovalTransaction,
  partitionMoneyAccountApprovals,
  bothVaultAllowancesAreReady,
  planAdmittedMoneyAccountLink,
  readMoneyAccountPositions,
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
  it('defers when positions have not been confirmed', () => {
    expect(
      planAdmittedMoneyAccountLink({
        positions: undefined,
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
      }),
    ).toEqual({ kind: 'defer', reason: 'positions_unavailable' });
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
    ).toEqual({ kind: 'defer', reason: 'both_funded' });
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

  it('uses the standard vault when only the base vault holds funds', () => {
    expect(
      planAdmittedMoneyAccountLink({
        positions: [{ vault_address: STANDARD, current_value_usd: '3' }],
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
      }),
    ).toEqual({ kind: 'both', fundedVault: MoneyAccountVault.Standard });
  });
});

describe('readMoneyAccountPositions', () => {
  it('keeps a confirmed cache, including an empty account', async () => {
    const fetchPositions = jest.fn();

    await expect(
      readMoneyAccountPositions({
        cached: [],
        fetchPositions,
      }),
    ).resolves.toEqual({ kind: 'ready', positions: [] });
    expect(fetchPositions).not.toHaveBeenCalled();
  });

  it('fetches a missing cache', async () => {
    const positions = [{ vault_address: PREMIUM, current_value_usd: '4' }];
    const fetchPositions = jest.fn().mockResolvedValue(positions);

    await expect(
      readMoneyAccountPositions({
        cached: undefined,
        fetchPositions,
      }),
    ).resolves.toEqual({ kind: 'ready', positions });
    expect(fetchPositions).toHaveBeenCalledTimes(1);
  });

  it('fetches a stale cache', async () => {
    const positions = [{ vault_address: PREMIUM, current_value_usd: '4' }];
    const fetchPositions = jest.fn().mockResolvedValue(positions);

    await expect(
      readMoneyAccountPositions({
        cached: [],
        stale: true,
        fetchPositions,
      }),
    ).resolves.toEqual({ kind: 'ready', positions });
    expect(fetchPositions).toHaveBeenCalledTimes(1);
  });

  it('is unavailable when the fetch returns nothing', async () => {
    await expect(
      readMoneyAccountPositions({
        cached: undefined,
        fetchPositions: async () => undefined,
      }),
    ).resolves.toEqual({ kind: 'unavailable' });
  });

  it('is unavailable when the fetch fails', async () => {
    await expect(
      readMoneyAccountPositions({
        cached: undefined,
        fetchPositions: async () => {
          throw new Error('offline');
        },
      }),
    ).resolves.toEqual({ kind: 'unavailable' });
  });
});

describe('bothVaultAllowancesAreReady', () => {
  const reading = (tokenAddress: string, allowance: string) => ({
    tokenAddress,
    spender: SPENDER,
    allowance,
  });

  it('is ready when both owner, token and spender readings are positive', () => {
    expect(
      bothVaultAllowancesAreReady({
        targets: targets(),
        allowances: [reading(STANDARD, '1'), reading(PREMIUM, '2')],
      }),
    ).toBe(true);
  });

  it('is not ready when one allowance is zero', () => {
    expect(
      bothVaultAllowancesAreReady({
        targets: targets(),
        allowances: [reading(STANDARD, '1'), reading(PREMIUM, '0')],
      }),
    ).toBe(false);
  });

  it('is not ready when an allowance reading is missing', () => {
    expect(
      bothVaultAllowancesAreReady({
        targets: targets(),
        allowances: [reading(STANDARD, '1')],
      }),
    ).toBe(false);
  });
});

describe('validateMoneyAccountApprovalTargets', () => {
  const both = (): [MoneyAccountApprovalTarget, MoneyAccountApprovalTarget] => {
    const [standard, premium] = targets();
    if (!standard || !premium) {
      throw new Error('Expected both vault fixtures');
    }
    return [standard, premium];
  };

  it('accepts the two vaults on one chain', () => {
    expect(validateMoneyAccountApprovalTargets(targets())).toBeNull();
  });

  it('rejects a single target', () => {
    expect(validateMoneyAccountApprovalTargets([both()[0]])).toMatch(/both/);
  });

  it('rejects a shared token', () => {
    const [standard, premium] = both();
    expect(
      validateMoneyAccountApprovalTargets([
        standard,
        { ...premium, tokenAddress: STANDARD },
      ]),
    ).toMatch(/different/);
  });

  it('rejects targets on different chains', () => {
    const [standard, premium] = both();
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

  it('finds a requested amount stored under a checksummed token key', () => {
    const checksummed = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
    const [, premium] = targets();
    if (!premium) {
      throw new Error('Expected the premium vault fixture');
    }
    const lowercaseStandard: MoneyAccountApprovalTarget = {
      vault: MoneyAccountVault.Standard,
      tokenAddress: checksummed.toLowerCase(),
      spender: SPENDER,
      decimals: 6,
      caipChainId: 'eip155:143',
    };
    const requestedAmount = 100n;
    const result = partitionMoneyAccountApprovals({
      targets: [lowercaseStandard, premium],
      requestedByToken: {
        [checksummed]: requestedAmount,
        [PREMIUM]: requestedAmount,
      },
      allowances: [
        {
          tokenAddress: checksummed.toLowerCase(),
          spender: SPENDER,
          allowance: '0',
        },
        { tokenAddress: PREMIUM, spender: SPENDER, allowance: '1' },
      ],
    });

    expect(result.submit).toEqual([lowercaseStandard]);
    expect(result.submit).toHaveLength(1);
  });
});

describe('observeApprovalTransaction', () => {
  const target = {
    tokenAddress: STANDARD,
    spender: SPENDER,
    from: PREMIUM,
    chainId: '0x8f',
    amount: '100',
  };
  const approveData = `0x095ea7b3${SPENDER.slice(2)
    .toLowerCase()
    .padStart(64, '0')}${100n.toString(16).padStart(64, '0')}`;
  const transaction = {
    id: 'tx',
    status: TransactionStatus.submitted,
    chainId: '0x8f',
    to: STANDARD,
    from: PREMIUM,
    data: approveData,
  };

  it('waits for an approve nested in its parent batch', () => {
    expect(
      observeApprovalTransaction(
        [
          {
            id: 'batch',
            status: TransactionStatus.submitted,
            chainId: '0x8f',
            to: PREMIUM,
            from: PREMIUM,
            data: '0xdeadbeef',
            nestedTransactions: [{ to: STANDARD, data: approveData }],
          },
        ],
        target,
      ),
    ).toEqual({ kind: 'pending', id: 'batch', amount: '100' });
  });

  it('waits for the newest pending approve of the requested amount', () => {
    expect(
      observeApprovalTransaction(
        [
          { ...transaction, id: 'old', status: TransactionStatus.failed },
          transaction,
        ],
        target,
      ),
    ).toEqual({ kind: 'pending', id: 'tx', amount: '100' });
  });

  it('reuses a confirmed approve that carries a hash', () => {
    expect(
      observeApprovalTransaction(
        [
          {
            ...transaction,
            id: 'done',
            status: TransactionStatus.confirmed,
            hash: '0xabc',
          },
        ],
        target,
      ),
    ).toEqual({ kind: 'confirmed', id: 'done', hash: '0xabc', amount: '100' });
  });

  it('does not treat a confirmed approve without a hash as finished', () => {
    expect(
      observeApprovalTransaction(
        [{ ...transaction, status: TransactionStatus.confirmed }],
        target,
      ),
    ).toEqual({ kind: 'unknown', status: TransactionStatus.confirmed });
  });

  it('ignores a transfer that happens to contain the spender address', () => {
    const transfer = `0xa9059cbb${SPENDER.slice(2)
      .toLowerCase()
      .padStart(64, '0')}${100n.toString(16).padStart(64, '0')}`;
    expect(
      observeApprovalTransaction([{ ...transaction, data: transfer }], target),
    ).toEqual({ kind: 'none' });
  });

  it('ignores an approve on a different chain', () => {
    expect(
      observeApprovalTransaction([{ ...transaction, chainId: '0x1' }], target),
    ).toEqual({ kind: 'none' });
  });

  it('ignores an approve for a different amount', () => {
    expect(
      observeApprovalTransaction([transaction], { ...target, amount: '1' }),
    ).toEqual({ kind: 'none' });
  });

  it('reports a failed approve instead of reusing it', () => {
    expect(
      observeApprovalTransaction(
        [{ ...transaction, status: TransactionStatus.dropped }],
        target,
      ),
    ).toEqual({ kind: 'failed' });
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

  it('leaves a vault unset when its channel is duplicated', () => {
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

  it('leaves a vault unset when its channel is missing', () => {
    expect(
      matchMoneyAccountVaultChannels([channel(STANDARD, 'standard-channel')], {
        standard: { chainId: '143', boringVault: STANDARD },
        premium: { chainId: '143', boringVault: PREMIUM },
      }),
    ).toEqual({
      standard: channel(STANDARD, 'standard-channel'),
      premium: null,
    });
  });
});

describe('resolveAdmittedDualLink', () => {
  const positions = [
    {
      vault_key: MoneyVaultKind.Premium,
      vault_address: PREMIUM,
      current_value_usd: '1',
    },
  ];

  it('stays on the single link when admission is unavailable', async () => {
    await expect(
      resolveAdmittedDualLink({ positions, premiumVaultAddress: PREMIUM }),
    ).resolves.toEqual({ kind: 'single' });
  });

  it('stays on the single link when admission is closed', async () => {
    await expect(
      resolveAdmittedDualLink({
        resolveCardOrangeWork: async () => false,
        positions,
        premiumVaultAddress: PREMIUM,
      }),
    ).resolves.toEqual({ kind: 'single' });
  });

  it('stays on the single link when admission throws', async () => {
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

  it('defers an admitted link until positions are confirmed', async () => {
    await expect(
      resolveAdmittedDualLink({
        resolveCardOrangeWork: async () => true,
        positions: undefined,
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
      }),
    ).resolves.toEqual({ kind: 'defer', reason: 'positions_unavailable' });
  });

  it('plans both vaults only after admission', async () => {
    await expect(
      resolveAdmittedDualLink({
        resolveCardOrangeWork: async () => true,
        positions,
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
      }),
    ).resolves.toEqual({
      kind: 'both',
      fundedVault: MoneyAccountVault.Premium,
    });
  });
});
