import type { ImmersveFundingChannel } from '../../../../selectors/featureFlagController/card/types';
import { buildCardMoneyLinkHarness } from '../../../../../tests/integration/harnesses/card/card-money-link';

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
      initialSources: [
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
      initialSources: [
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

  it('does not submit approvals when the reported spender does not match', async () => {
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
    ).rejects.toThrow(/does not match the funding channel/);
    expect(batches).toHaveLength(0);
  });
});
