import { ethers } from 'ethers';

import type { DelegationSettingsResponse } from '../../../../../components/UI/Card/types';
import {
  receiptConfirmsApprovals,
  premiumFirstPriority,
  reorderFundedVaultPriority,
  resolveBaanxVaultTokens,
} from './baanxVaultTokens';

const VEDA = '0x1111111111111111111111111111111111111111';
const PVMUSD = '0x2222222222222222222222222222222222222222';
const SPENDER = '0x3333333333333333333333333333333333333333';
const OWNER = '0x000000000000000000000000000000000000dEaD';

const settings = (
  tokens: DelegationSettingsResponse['networks'][number]['tokens'],
): DelegationSettingsResponse => ({
  count: 1,
  _links: { self: '/v1/delegation/settings' },
  networks: [
    {
      network: 'monad',
      environment: 'production',
      chainId: '143',
      delegationContract: SPENDER,
      tokens,
    },
  ],
});

describe('resolveBaanxVaultTokens', () => {
  it('reads both tokens from the Monad delegation row', () => {
    const resolved = resolveBaanxVaultTokens(
      settings({
        veda: { symbol: 'veda', address: VEDA, decimals: 6 },
        pvmusd: { symbol: 'pvmusd', address: PVMUSD, decimals: 6 },
      }),
    );

    expect(resolved.ok).toBe(true);
    if (!resolved.ok) {
      return;
    }
    expect(resolved.standard).toMatchObject({
      currency: 'veda',
      address: VEDA,
      spender: SPENDER,
      caipChainId: 'eip155:143',
    });
    expect(resolved.premium.address).toBe(PVMUSD);
  });

  it('defers a veda-only row and a vault-config mismatch', () => {
    expect(
      resolveBaanxVaultTokens(
        settings({
          veda: { symbol: 'veda', address: VEDA, decimals: 6 },
        }),
      ).ok,
    ).toBe(false);
    expect(
      resolveBaanxVaultTokens(
        settings({
          veda: { symbol: 'veda', address: VEDA, decimals: 6 },
          pvmusd: { symbol: 'pvmusd', address: PVMUSD, decimals: 6 },
        }),
        { standard: PVMUSD },
      ).ok,
    ).toBe(false);
  });

  const bothTokens = {
    veda: { symbol: 'veda', address: VEDA, decimals: 6 },
    pvmusd: { symbol: 'pvmusd', address: PVMUSD, decimals: 6 },
  };

  it('does not approve both vaults when either expected address is missing', () => {
    expect(
      resolveBaanxVaultTokens(settings(bothTokens), { standard: VEDA }).ok,
    ).toBe(false);
    expect(
      resolveBaanxVaultTokens(settings(bothTokens), { premium: PVMUSD }).ok,
    ).toBe(false);
    expect(resolveBaanxVaultTokens(settings(bothTokens), {}).ok).toBe(false);
  });

  it('rejects a delegation chain that is not the configured vault chain', () => {
    expect(
      resolveBaanxVaultTokens(settings(bothTokens), {
        standard: VEDA,
        premium: PVMUSD,
        chainId: '0x1',
      }).ok,
    ).toBe(false);
    expect(
      resolveBaanxVaultTokens(settings(bothTokens), {
        standard: VEDA,
        premium: PVMUSD,
        chainId: '0x8f',
        premiumChainId: '0x1',
      }).ok,
    ).toBe(false);
  });

  it('accepts the configured chain written as a hex chain id', () => {
    expect(
      resolveBaanxVaultTokens(settings(bothTokens), {
        standard: VEDA,
        premium: PVMUSD,
        chainId: '0x8f',
        premiumChainId: 'eip155:143',
      }).ok,
    ).toBe(true);
  });

  it('rejects a missing contract, a bad chain, identical tokens, and bad decimals', () => {
    const missingContract = settings(bothTokens);
    missingContract.networks[0].delegationContract = 'not-an-address';
    expect(resolveBaanxVaultTokens(missingContract).ok).toBe(false);
    const badChain = settings(bothTokens);
    badChain.networks[0].chainId = '0x0';
    expect(resolveBaanxVaultTokens(badChain).ok).toBe(false);
    expect(
      resolveBaanxVaultTokens(
        settings({
          veda: { symbol: 'veda', address: VEDA, decimals: 6 },
          pvmusd: { symbol: 'pvmusd', address: VEDA, decimals: 6 },
        }),
      ).ok,
    ).toBe(false);
    expect(
      resolveBaanxVaultTokens(
        settings({
          veda: { symbol: 'veda', address: VEDA, decimals: 1.5 },
          pvmusd: { symbol: 'pvmusd', address: PVMUSD, decimals: 6 },
        }),
      ).ok,
    ).toBe(false);
  });
});

describe('receiptConfirmsApprovals', () => {
  const iface = new ethers.utils.Interface([
    'event Approval(address indexed owner, address indexed spender, uint256 value)',
  ]);
  const log = (
    token: string,
    amount: string,
  ): { address: string; topics: string[]; data: string } => {
    const encoded = iface.encodeEventLog('Approval', [OWNER, SPENDER, amount]);
    return { address: token, topics: encoded.topics, data: encoded.data };
  };

  it('accepts one receipt that approves both tokens', () => {
    expect(
      receiptConfirmsApprovals(
        { status: '0x1', logs: [log(VEDA, '10'), log(PVMUSD, '10')] },
        {
          owner: OWNER,
          approvals: [
            { tokenAddress: VEDA, spender: SPENDER, amount: '10' },
            { tokenAddress: PVMUSD, spender: SPENDER, amount: '10' },
          ],
        },
      ),
    ).toBe(true);
  });

  it('rejects a receipt that is not a successful approval log', () => {
    expect(
      receiptConfirmsApprovals(null, {
        owner: OWNER,
        approvals: [{ tokenAddress: VEDA, spender: SPENDER, amount: '10' }],
      }),
    ).toBe(false);
    expect(
      receiptConfirmsApprovals(
        { status: '0x0', logs: [log(VEDA, '10')] },
        {
          owner: OWNER,
          approvals: [{ tokenAddress: VEDA, spender: SPENDER, amount: '10' }],
        },
      ),
    ).toBe(false);
    expect(
      receiptConfirmsApprovals(
        {
          status: '0x1',
          logs: [{ address: VEDA, topics: ['0xdead'], data: '0x' }, 'nope'],
        },
        {
          owner: OWNER,
          approvals: [{ tokenAddress: VEDA, spender: SPENDER, amount: '10' }],
        },
      ),
    ).toBe(false);
  });

  it('rejects a receipt that approved only one token', () => {
    expect(
      receiptConfirmsApprovals(
        { status: '0x1', logs: [log(VEDA, '10')] },
        {
          owner: OWNER,
          approvals: [
            { tokenAddress: VEDA, spender: SPENDER, amount: '10' },
            { tokenAddress: PVMUSD, spender: SPENDER, amount: '10' },
          ],
        },
      ),
    ).toBe(false);
  });
});

describe('reorderFundedVaultPriority', () => {
  it('puts the funded vault in the first Money Account slot', () => {
    expect(
      reorderFundedVaultPriority(
        [
          { id: 1, currency: 'usdc', priority: 1 },
          { id: 2, currency: 'veda', priority: 2 },
          { id: 3, currency: 'eth', priority: 3 },
          { id: 4, currency: 'pvmusd', priority: 4 },
        ],
        'pvmusd',
      ),
    ).toEqual([
      { id: 1, priority: 1 },
      { id: 2, priority: 4 },
      { id: 3, priority: 3 },
      { id: 4, priority: 2 },
    ]);
  });

  it('returns null when a vault row is missing or has no id', () => {
    expect(
      reorderFundedVaultPriority(
        [{ id: 2, currency: 'veda', priority: 1 }],
        'pvmusd',
      ),
    ).toBeNull();
    expect(
      reorderFundedVaultPriority(
        [
          { id: 0, currency: 'veda', priority: 2 },
          { id: 4, currency: 'pvmusd', priority: 1 },
        ],
        'pvmusd',
      ),
    ).toBeNull();
  });

  it('leaves an already ordered funded vault alone', () => {
    expect(
      reorderFundedVaultPriority(
        [
          { id: 2, currency: 'veda', priority: 1 },
          { id: 4, currency: 'pvmusd', priority: 2 },
        ],
        'veda',
      ),
    ).toBeNull();
  });
});

describe('premiumFirstPriority', () => {
  const MONEY_ACCOUNT = '0xAbC';
  const wallet = (
    id: number,
    currency: string,
    priority: number,
    address = MONEY_ACCOUNT,
  ) => ({ id, currency, priority, address });

  it('puts premium first, standard second and keeps the rest in order', () => {
    const order = premiumFirstPriority(
      [
        wallet(1, 'usdc', 1, '0xeoa'),
        wallet(2, 'veda', 2),
        wallet(3, 'usdt', 3, '0xeoa'),
        wallet(4, 'pvmusd', 4, '0xabc'),
      ],
      MONEY_ACCOUNT,
    );

    expect(order).toEqual([
      { id: 4, priority: 1 },
      { id: 2, priority: 2 },
      { id: 1, priority: 3 },
      { id: 3, priority: 4 },
    ]);
  });

  it('returns null while the premium token is not listed', () => {
    const order = premiumFirstPriority(
      [wallet(1, 'usdc', 1, '0xeoa'), wallet(2, 'veda', 2)],
      MONEY_ACCOUNT,
    );

    expect(order).toBeNull();
  });

  it('ignores vault tokens of another Money Account', () => {
    const order = premiumFirstPriority(
      [wallet(2, 'veda', 1), wallet(4, 'pvmusd', 2, '0xother')],
      MONEY_ACCOUNT,
    );

    expect(order).toBeNull();
  });
});
