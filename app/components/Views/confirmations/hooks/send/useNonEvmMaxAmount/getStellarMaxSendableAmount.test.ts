import BN from 'bnjs4';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { CaipAssetType } from '@metamask/utils';

import { getMaxSendableAmountMultichain } from '../../../utils/multichain-snaps';
import { getStellarMaxSendableAmount } from './getStellarMaxSendableAmount';

const STELLAR_ACCOUNT = {
  id: 'stellar-account-id',
  address: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NYMPL5AFHTDXUDT7JOZZYNQLEI',
  metadata: { snap: { id: 'npm:@metamask/stellar-wallet-snap' } },
} as unknown as InternalAccount;

const STELLAR_BALANCE = {
  rawBalanceBN: new BN('100000000'),
  decimals: 7,
  isNative: true,
};

const STELLAR_ASSET_ID = 'stellar:pubnet/slip44:148' as CaipAssetType;

const STELLAR_RECIPIENT =
  'GCEZWKCA5VLDNRLD3HRGYFMXLE3ZPZF6NPSQ2GDBZKTYISBDMZCFLPTB';

jest.mock('../../../utils/multichain-snaps', () => ({
  getMaxSendableAmountMultichain: jest.fn(),
}));

const mockGetMaxSendableAmountMultichain = jest.mocked(
  getMaxSendableAmountMultichain,
);

describe('getStellarMaxSendableAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the amount quoted by the Snap', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '9.5' });

    const result = await getStellarMaxSendableAmount({
      fromAccount: STELLAR_ACCOUNT,
      assetId: STELLAR_ASSET_ID,
      balance: STELLAR_BALANCE,
    });

    expect(result).toEqual({ amount: '9.5' });
    expect(mockGetMaxSendableAmountMultichain).toHaveBeenCalledWith(
      STELLAR_ACCOUNT,
      {
        accountId: STELLAR_ACCOUNT.id,
        assetId: STELLAR_ASSET_ID,
      },
    );
  });

  it('forwards a Stellar recipient to the Snap', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '9.5' });

    await getStellarMaxSendableAmount({
      fromAccount: STELLAR_ACCOUNT,
      assetId: STELLAR_ASSET_ID,
      toAddress: STELLAR_RECIPIENT,
      balance: STELLAR_BALANCE,
    });

    expect(mockGetMaxSendableAmountMultichain).toHaveBeenCalledWith(
      STELLAR_ACCOUNT,
      {
        accountId: STELLAR_ACCOUNT.id,
        assetId: STELLAR_ASSET_ID,
        toAddress: STELLAR_RECIPIENT,
      },
    );
  });

  it('omits a recipient that is not a Stellar address', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '9.5' });

    await getStellarMaxSendableAmount({
      fromAccount: STELLAR_ACCOUNT,
      assetId: STELLAR_ASSET_ID,
      toAddress: '0x123',
      balance: STELLAR_BALANCE,
    });

    expect(mockGetMaxSendableAmountMultichain).toHaveBeenCalledWith(
      STELLAR_ACCOUNT,
      {
        accountId: STELLAR_ACCOUNT.id,
        assetId: STELLAR_ASSET_ID,
      },
    );
  });

  it('falls back to the full balance when the Snap returns zero', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue({ amount: '0' });

    const result = await getStellarMaxSendableAmount({
      fromAccount: STELLAR_ACCOUNT,
      assetId: STELLAR_ASSET_ID,
      balance: STELLAR_BALANCE,
    });

    expect(result).toEqual({ amount: '10' });
  });

  it('falls back to the full balance when the Snap returns no amount', async () => {
    mockGetMaxSendableAmountMultichain.mockResolvedValue(undefined);

    const result = await getStellarMaxSendableAmount({
      fromAccount: STELLAR_ACCOUNT,
      assetId: STELLAR_ASSET_ID,
      balance: STELLAR_BALANCE,
    });

    expect(result).toEqual({ amount: '10' });
  });

  it('falls back to the full balance when the Snap request fails', async () => {
    mockGetMaxSendableAmountMultichain.mockRejectedValue(
      new Error('Snap unavailable'),
    );

    const result = await getStellarMaxSendableAmount({
      fromAccount: STELLAR_ACCOUNT,
      assetId: STELLAR_ASSET_ID,
      balance: STELLAR_BALANCE,
    });

    expect(result).toEqual({ amount: '10' });
  });
});
