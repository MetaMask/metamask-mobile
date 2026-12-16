import BN from 'bnjs4';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { CaipAssetType } from '@metamask/utils';

import { getMaxSendableAmountMultichain } from '../../../utils/multichain-snaps';
import { getBitcoinMaxSendableAmount } from './getBitcoinMaxSendableAmount';

const BITCOIN_ACCOUNT = {
  id: 'bitcoin-account-id',
  address: 'bc1qsqvczpxkgvp3lw230p7jffuuqnw9pp4j5tawmf',
  metadata: { snap: { id: 'npm:@metamask/bitcoin-wallet-snap' } },
} as unknown as InternalAccount;

const BITCOIN_BALANCE = {
  rawBalanceBN: new BN('100000000'),
  decimals: 8,
  isNative: true,
};

const BITCOIN_ASSET_ID =
  'bip122:000000000019d6689c085ae165831e93/slip44:0' as CaipAssetType;

const BITCOIN_RECIPIENT = 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh';

jest.mock('../../../utils/multichain-snaps', () => ({
  getMaxSendableAmountMultichain: jest.fn(),
}));

const mockGetMaxSendableAmountMultichain = jest.mocked(
  getMaxSendableAmountMultichain,
);

describe('getBitcoinMaxSendableAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the amount quoted by the Snap', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '0.99' });

    const result = await getBitcoinMaxSendableAmount({
      fromAccount: BITCOIN_ACCOUNT,
      assetId: BITCOIN_ASSET_ID,
      balance: BITCOIN_BALANCE,
    });

    expect(result).toEqual({ amount: '0.99' });
    expect(mockGetMaxSendableAmountMultichain).toHaveBeenCalledWith(
      BITCOIN_ACCOUNT,
      {
        accountId: BITCOIN_ACCOUNT.id,
        assetId: BITCOIN_ASSET_ID,
      },
    );
  });

  it('forwards a Bitcoin mainnet recipient to the Snap', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '0.99' });

    await getBitcoinMaxSendableAmount({
      fromAccount: BITCOIN_ACCOUNT,
      assetId: BITCOIN_ASSET_ID,
      toAddress: BITCOIN_RECIPIENT,
      balance: BITCOIN_BALANCE,
    });

    expect(mockGetMaxSendableAmountMultichain).toHaveBeenCalledWith(
      BITCOIN_ACCOUNT,
      {
        accountId: BITCOIN_ACCOUNT.id,
        assetId: BITCOIN_ASSET_ID,
        toAddress: BITCOIN_RECIPIENT,
      },
    );
  });

  it('forwards a Bitcoin testnet recipient to the Snap', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '0.99' });

    await getBitcoinMaxSendableAmount({
      fromAccount: BITCOIN_ACCOUNT,
      assetId: BITCOIN_ASSET_ID,
      toAddress: 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',
      balance: BITCOIN_BALANCE,
    });

    expect(mockGetMaxSendableAmountMultichain).toHaveBeenCalledWith(
      BITCOIN_ACCOUNT,
      {
        accountId: BITCOIN_ACCOUNT.id,
        assetId: BITCOIN_ASSET_ID,
        toAddress: 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',
      },
    );
  });

  it('omits a recipient that is not a Bitcoin address', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '0.99' });

    await getBitcoinMaxSendableAmount({
      fromAccount: BITCOIN_ACCOUNT,
      assetId: BITCOIN_ASSET_ID,
      toAddress: '0x123',
      balance: BITCOIN_BALANCE,
    });

    expect(mockGetMaxSendableAmountMultichain).toHaveBeenCalledWith(
      BITCOIN_ACCOUNT,
      {
        accountId: BITCOIN_ACCOUNT.id,
        assetId: BITCOIN_ASSET_ID,
      },
    );
  });

  it('falls back to the full balance when the Snap returns zero', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '0' });

    const result = await getBitcoinMaxSendableAmount({
      fromAccount: BITCOIN_ACCOUNT,
      assetId: BITCOIN_ASSET_ID,
      balance: BITCOIN_BALANCE,
    });

    expect(result).toEqual({ amount: '1' });
  });

  it('falls back to the full balance when the Snap request fails', async () => {
    mockGetMaxSendableAmountMultichain.mockRejectedValue(
      new Error('Snap unavailable'),
    );

    const result = await getBitcoinMaxSendableAmount({
      fromAccount: BITCOIN_ACCOUNT,
      assetId: BITCOIN_ASSET_ID,
      balance: BITCOIN_BALANCE,
    });

    expect(result).toEqual({ amount: '1' });
  });
});
