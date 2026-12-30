import type { ImmersveFundingChannel } from '../../../../selectors/featureFlagController/card/types';
import { encodeErc20ApproveCalldata } from './utils/encodeErc20ApproveCalldata';
import {
  buildBaanxSharedHashHarness,
  buildCardMoneyLinkHarness,
} from '../../../../../tests/integration/harnesses/card/card-money-link';

const STANDARD = '0x1111111111111111111111111111111111111111';
const PREMIUM = '0x2222222222222222222222222222222222222222';
const SPENDER = '0x3333333333333333333333333333333333333333';
const MONEY = '0x000000000000000000000000000000000000dEaD';

const channel = (
  tokenAddress: string,
  fundingChannelId: string,
): ImmersveFundingChannel => ({
  source: 'moneyAccount',
  fundingChannelId,
  assetId: `eip155:143/erc20:${tokenAddress}`,
  spenderAddress: SPENDER,
  caipChainId: 'eip155:143',
  network: 'monad-mainnet',
  tokenAddress,
  decimals: 6,
  rpcUrl: 'https://rpc.example',
  cardProgramId: 'program-1',
});

describe('Card Money Account dual link', () => {
  it('confirms two sponsored approvals and keeps one source', async () => {
    const { controller, batches, posts, confirm } = buildCardMoneyLinkHarness({
      moneyAccountAddress: MONEY,
      channels: {
        standard: channel(STANDARD, 'standard-channel'),
        premium: channel(PREMIUM, 'premium-channel'),
      },
    });

    const link = controller.linkMoneyAccountCard({
      moneyAccountAddress: MONEY,
      delegationAmountHuman: '1',
      approveBothVaults: true,
      fundedVault: 'premium',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    confirm('tx-1', '0xfirst');
    await new Promise((resolve) => setTimeout(resolve, 0));
    confirm('tx-2', '0xsecond');
    await link;
    expect(batches).toHaveLength(2);
    for (const batch of batches) {
      expect(batch).toEqual(
        expect.objectContaining({
          requireApproval: false,
          isGasFeeSponsored: true,
        }),
      );
    }
    expect(posts.filter(([path]) => path === '/api/funding-sources')).toEqual([
      [
        '/api/funding-sources',
        expect.objectContaining({ fundingChannelId: 'premium-channel' }),
      ],
    ]);

    await controller.resolveMoneyAccountFundingSourceId(MONEY, {
      fundingChannelId: 'standard-channel',
    });

    const single = controller.linkMoneyAccountCard({
      moneyAccountAddress: MONEY,
      delegationAmountHuman: '1',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    confirm('tx-3', '0xthird');
    await single;

    const fundingPosts = posts.filter(
      ([path]) => path === '/api/funding-sources',
    );
    const last = batches.at(-1) as {
      transactions: { params: { to: string } }[];
    };
    expect(fundingPosts).toHaveLength(1);
    expect(last.transactions[0]?.params.to).toBe(PREMIUM);
  });

  it('keeps the card source after a server switch', async () => {
    const { controller, posts } = buildCardMoneyLinkHarness({
      moneyAccountAddress: MONEY,
      channels: {
        standard: channel(STANDARD, 'standard-channel'),
        premium: channel(PREMIUM, 'premium-channel'),
      },
      sources: [
        {
          id: 'fs-standard',
          fundingChannelId: 'standard-channel',
          fundingAddress: MONEY,
        },
        {
          id: 'fs-premium',
          fundingChannelId: 'premium-channel',
          fundingAddress: MONEY,
        },
      ],
    });

    await expect(
      controller.resolveMoneyAccountFundingSourceId(MONEY, {
        existingId: 'fs-premium',
      }),
    ).resolves.toBe('fs-premium');
    expect(posts.filter(([path]) => path === '/api/funding-sources')).toEqual(
      [],
    );
  });

  it('does not create a funding source while a source cannot be reused', async () => {
    const { controller, posts } = buildCardMoneyLinkHarness({
      moneyAccountAddress: MONEY,
      channels: {
        standard: channel(STANDARD, 'standard-channel'),
        premium: channel(PREMIUM, 'premium-channel'),
      },
    });

    await expect(
      controller.resolveMoneyAccountFundingSourceId(MONEY, { reuseOnly: true }),
    ).rejects.toThrow(/unavailable/);
    expect(posts.filter(([path]) => path === '/api/funding-sources')).toEqual(
      [],
    );
  });

  it('creates the funded source once a vault is known', async () => {
    const { controller, posts } = buildCardMoneyLinkHarness({
      moneyAccountAddress: MONEY,
      channels: {
        standard: channel(STANDARD, 'standard-channel'),
        premium: channel(PREMIUM, 'premium-channel'),
      },
    });

    await expect(
      controller.resolveMoneyAccountFundingSourceId(MONEY, {
        fundedVault: 'premium',
      }),
    ).resolves.toBe('fs-premium');
    expect(posts.filter(([path]) => path === '/api/funding-sources')).toEqual([
      [
        '/api/funding-sources',
        expect.objectContaining({ fundingChannelId: 'premium-channel' }),
      ],
    ]);
  });

  it('reuses the only source on the other vault and approves both', async () => {
    const premiumSpender = '0x4444444444444444444444444444444444444444';
    const { controller, batches, posts, confirm } = buildCardMoneyLinkHarness({
      moneyAccountAddress: MONEY,
      channels: {
        standard: channel(STANDARD, 'standard-channel'),
        premium: {
          ...channel(PREMIUM, 'premium-channel'),
          spenderAddress: premiumSpender,
        },
      },
      sources: [
        {
          id: 'fs-standard',
          fundingChannelId: 'standard-channel',
          fundingAddress: MONEY,
        },
      ],
      prerequisites: [
        {
          status: 'action-required',
          actionType: 'smart_contract_write',
          params: { params: { _spender: SPENDER } },
        },
      ],
    });

    const link = controller.linkMoneyAccountCard({
      moneyAccountAddress: MONEY,
      delegationAmountHuman: '1',
      approveBothVaults: true,
      fundedVault: 'premium',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    confirm('tx-1', '0xfirst');
    await new Promise((resolve) => setTimeout(resolve, 0));
    confirm('tx-2', '0xsecond');
    await link;

    expect(posts.filter(([path]) => path === '/api/funding-sources')).toEqual(
      [],
    );
    expect(batches).toHaveLength(2);
    expect(
      batches.map(
        (batch) =>
          (batch as { transactions: { params: { to: string } }[] })
            .transactions[0]?.params.to,
      ),
    ).toEqual([STANDARD, PREMIUM]);
  });

  it('rejects the other vault source when its spender disagrees', async () => {
    const premiumSpender = '0x4444444444444444444444444444444444444444';
    const { controller, batches, posts } = buildCardMoneyLinkHarness({
      moneyAccountAddress: MONEY,
      channels: {
        standard: channel(STANDARD, 'standard-channel'),
        premium: {
          ...channel(PREMIUM, 'premium-channel'),
          spenderAddress: premiumSpender,
        },
      },
      sources: [
        {
          id: 'fs-standard',
          fundingChannelId: 'standard-channel',
          fundingAddress: MONEY,
        },
      ],
      prerequisites: [
        {
          status: 'action-required',
          actionType: 'smart_contract_write',
          params: { params: { _spender: premiumSpender } },
        },
      ],
    });

    await expect(
      controller.linkMoneyAccountCard({
        moneyAccountAddress: MONEY,
        delegationAmountHuman: '1',
        approveBothVaults: true,
        fundedVault: 'premium',
      }),
    ).rejects.toThrow(/does not match the funding channel/);
    expect(batches).toHaveLength(0);
    expect(posts.filter(([path]) => path === '/api/funding-sources')).toEqual(
      [],
    );
  });

  it('does not approve when the funded spender does not match', async () => {
    const { controller, batches } = buildCardMoneyLinkHarness({
      moneyAccountAddress: MONEY,
      channels: {
        standard: channel(STANDARD, 'standard-channel'),
        premium: channel(PREMIUM, 'premium-channel'),
      },
      prerequisites: [
        {
          status: 'action-required',
          actionType: 'smart_contract_write',
          params: {
            params: {
              _spender: '0x4444444444444444444444444444444444444444',
            },
          },
        },
      ],
    });

    await expect(
      controller.linkMoneyAccountCard({
        moneyAccountAddress: MONEY,
        delegationAmountHuman: '1',
        approveBothVaults: true,
        fundedVault: 'premium',
      }),
    ).rejects.toThrow('does not match the funding channel');
    expect(batches).toHaveLength(0);
  });

  it('waits on a pending nested batch instead of submitting another', async () => {
    const owner = '0x0000000000000000000000000000000000000001';
    const { controller, batches } = buildCardMoneyLinkHarness({
      moneyAccountAddress: owner,
      channels: {
        standard: channel(STANDARD, 'standard-channel'),
        premium: channel(PREMIUM, 'premium-channel'),
      },
      sources: [
        {
          id: 'fs-premium',
          fundingChannelId: 'premium-channel',
          fundingAddress: owner,
        },
      ],
      pendingTransactions: [
        {
          id: 'pending-batch',
          status: 'submitted',
          chainId: '0x8f',
          txParams: { from: owner },
          nestedTransactions: [
            {
              to: STANDARD,
              data: encodeErc20ApproveCalldata(SPENDER, '1000000'),
            },
            {
              to: PREMIUM,
              data: encodeErc20ApproveCalldata(SPENDER, '1000000'),
            },
          ],
        },
      ],
    });

    const link = controller.linkMoneyAccountCard({
      moneyAccountAddress: owner,
      delegationAmountHuman: '1',
      approveBothVaults: true,
      fundedVault: 'premium',
    });
    const settled = jest.fn();
    link.then(settled, settled);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(batches).toHaveLength(0);
    expect(settled).not.toHaveBeenCalled();
  });
});

describe('Exodus shared-hash link', () => {
  const HASH = `0x${'cd'.repeat(32)}`;

  it('submits one atomic batch and reports both tokens with that hash', async () => {
    const { controller, batches, posts, confirm } = buildBaanxSharedHashHarness(
      {
        moneyAccountAddress: MONEY,
        standardToken: STANDARD,
        premiumToken: PREMIUM,
        delegationContract: '0x4444444444444444444444444444444444444444',
      },
    );

    const link = controller.linkMoneyAccountCard({
      moneyAccountAddress: MONEY,
      delegationAmountHuman: '1',
      approveBothVaults: true,
      fundedVault: 'premium',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(batches).toHaveLength(1);
    expect(batches[0]).toEqual(
      expect.objectContaining({
        atomic: true,
        disableSequential: true,
        requireApproval: false,
        isGasFeeSponsored: true,
      }),
    );
    confirm('tx-1', HASH);
    await link;

    const approvals = posts.filter(
      ([path]) => path === '/v1/delegation/evm/post-approval',
    );
    expect(
      approvals.map(([, body]) => (body as { currency: string }).currency),
    ).toEqual(['veda', 'pvmusd']);
    expect(
      approvals.every(
        ([, body]) => (body as { txHash: string }).txHash === HASH,
      ),
    ).toBe(true);
  });
});
