import BN from 'bnjs4';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { CaipAssetType } from '@metamask/utils';

import { getMaxSendableAmountMultichain } from '../../../utils/multichain-snaps';
import { getSolanaMaxSendableAmount } from './getSolanaMaxSendableAmount';

const SOLANA_ACCOUNT = {
  id: 'solana-account-id',
  address: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
  metadata: { snap: { id: 'npm:@metamask/solana-wallet-snap' } },
} as unknown as InternalAccount;

const SOLANA_BALANCE = {
  rawBalanceBN: new BN('1500000000'),
  decimals: 9,
  isNative: true,
};

const SOLANA_ASSET_ID =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501' as CaipAssetType;

const SOLANA_RECIPIENT = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';

jest.mock('../../../utils/multichain-snaps', () => ({
  getMaxSendableAmountMultichain: jest.fn(),
}));

const mockGetMaxSendableAmountMultichain = jest.mocked(
  getMaxSendableAmountMultichain,
);

describe('getSolanaMaxSendableAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the amount quoted by the Snap', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '9.5' });

    const result = await getSolanaMaxSendableAmount({
      fromAccount: SOLANA_ACCOUNT,
      assetId: SOLANA_ASSET_ID,
      balance: SOLANA_BALANCE,
    });

    expect(result).toEqual({ amount: '9.5' });
    expect(mockGetMaxSendableAmountMultichain).toHaveBeenCalledWith(
      SOLANA_ACCOUNT,
      {
        accountId: SOLANA_ACCOUNT.id,
        assetId: SOLANA_ASSET_ID,
      },
    );
  });

  it('forwards a Solana recipient to the Snap', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '9.5' });

    await getSolanaMaxSendableAmount({
      fromAccount: SOLANA_ACCOUNT,
      assetId: SOLANA_ASSET_ID,
      toAddress: SOLANA_RECIPIENT,
      balance: SOLANA_BALANCE,
    });

    expect(mockGetMaxSendableAmountMultichain).toHaveBeenCalledWith(
      SOLANA_ACCOUNT,
      {
        accountId: SOLANA_ACCOUNT.id,
        assetId: SOLANA_ASSET_ID,
        toAddress: SOLANA_RECIPIENT,
      },
    );
  });

  it('omits a recipient that is not a Solana address', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '9.5' });

    await getSolanaMaxSendableAmount({
      fromAccount: SOLANA_ACCOUNT,
      assetId: SOLANA_ASSET_ID,
      toAddress: '0x123',
      balance: SOLANA_BALANCE,
    });

    expect(mockGetMaxSendableAmountMultichain).toHaveBeenCalledWith(
      SOLANA_ACCOUNT,
      {
        accountId: SOLANA_ACCOUNT.id,
        assetId: SOLANA_ASSET_ID,
      },
    );
  });

  it('falls back to the full balance when the Snap returns zero', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '0' });

    const result = await getSolanaMaxSendableAmount({
      fromAccount: SOLANA_ACCOUNT,
      assetId: SOLANA_ASSET_ID,
      balance: SOLANA_BALANCE,
    });

    expect(result).toEqual({ amount: '1.5' });
  });

  it('falls back to the full balance when the Snap returns no amount', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue(undefined);

    const result = await getSolanaMaxSendableAmount({
      fromAccount: SOLANA_ACCOUNT,
      assetId: SOLANA_ASSET_ID,
      balance: SOLANA_BALANCE,
    });

    expect(result).toEqual({ amount: '1.5' });
  });

  it('falls back to the full balance when the Snap request fails', async () => {
    mockGetMaxSendableAmountMultichain.mockRejectedValue(
      new Error('Snap unavailable'),
    );

    const result = await getSolanaMaxSendableAmount({
      fromAccount: SOLANA_ACCOUNT,
      assetId: SOLANA_ASSET_ID,
      balance: SOLANA_BALANCE,
    });

    expect(result).toEqual({ amount: '1.5' });
  });

  it('returns zero when the balance is negative', async () => {
    mockGetMaxSendableAmountMultichain.mockRejectedValue(
      new Error('Snap unavailable'),
    );

    const result = await getSolanaMaxSendableAmount({
      fromAccount: SOLANA_ACCOUNT,
      assetId: SOLANA_ASSET_ID,
      balance: { ...SOLANA_BALANCE, rawBalanceBN: new BN('-1') },
    });

    expect(result).toEqual({ amount: '0' });
  });
});
