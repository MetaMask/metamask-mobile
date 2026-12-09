import { InternalAccount } from '@metamask/keyring-internal-api';
import { CaipAssetType } from '@metamask/utils';

// eslint-disable-next-line import-x/no-namespace
import * as SnapUtils from '../../../../core/Snaps/utils';
import { isTronAddress } from '../../../../core/Multichain/utils';
import {
  getMaxSendableAmountMultichain,
  sendMultichainTransactionForReview,
  TRON_FALLBACK_TO_ADDRESS,
  validateAmountMultichain,
} from './multichain-snaps';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('sendMultichainTransactionForReview', () => {
  it('call handleSnapRequest with correct parameters', () => {
    const mockHandleSnapRequest = jest
      .spyOn(SnapUtils, 'handleSnapRequest')
      .mockImplementation(() => Promise.resolve());

    sendMultichainTransactionForReview(
      { metadata: { snap: { id: '123' } } } as unknown as InternalAccount,
      {
        amount: '0.97544',
        assetId:
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        fromAccountId: '58f25c62-ba95-4eee-99e1-a974ebdbdb70',
        toAddress: '4Nd1mYdGQJkQ1tDk1H6rQhzX8ZcA5m9D7nFDJw3YcCVf',
      },
    );
    expect(mockHandleSnapRequest).toHaveBeenCalled();
  });
});

describe('validateAmountMultichain', () => {
  it('call handleSnapRequest with correct parameters', () => {
    const mockHandleSnapRequest = jest
      .spyOn(SnapUtils, 'handleSnapRequest')
      .mockImplementation(() => Promise.resolve());

    validateAmountMultichain(
      { metadata: { snap: { id: '123' } } } as unknown as InternalAccount,
      {
        value: '0.97544',
        assetId:
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        accountId: '58f25c62-ba95-4eee-99e1-a974ebdbdb70',
      },
    );
    expect(mockHandleSnapRequest).toHaveBeenCalled();
  });
});

describe('validateAmountMultichain - Tron destination fallback', () => {
  const TRON_ASSET_ID =
    'tron:728126428/trc20:TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' as const;
  const TRON_PARAMS = {
    value: '1',
    assetId: TRON_ASSET_ID,
    accountId: '58f25c62-ba95-4eee-99e1-a974ebdbdb70',
  };

  let mockHandleSnapRequest: jest.SpyInstance;

  const getSentParams = (): Record<string, unknown> =>
    (
      mockHandleSnapRequest.mock.calls[0][1] as {
        request: { params: Record<string, unknown> };
      }
    ).request.params;

  beforeEach(() => {
    mockHandleSnapRequest = jest
      .spyOn(SnapUtils, 'handleSnapRequest')
      .mockResolvedValue(undefined);
  });

  it('sends the fallback Tron address when the send has no recipient yet', async () => {
    await validateAmountMultichain(
      { metadata: { snap: { id: '123' } } } as unknown as InternalAccount,
      TRON_PARAMS,
    );

    expect(getSentParams()).toEqual(expect.objectContaining(TRON_PARAMS));
    expect(getSentParams().toAddress).toBe(TRON_FALLBACK_TO_ADDRESS);
    expect(isTronAddress(TRON_FALLBACK_TO_ADDRESS)).toBe(true);
  });

  it('keeps the recipient when one is already known', async () => {
    const toAddress = 'TDepositWallet1234567890abcdefghij';

    await validateAmountMultichain(
      { metadata: { snap: { id: '123' } } } as unknown as InternalAccount,
      { ...TRON_PARAMS, toAddress },
    );

    expect(getSentParams().toAddress).toBe(toAddress);
  });

  it('does not add a destination when there is no asset id to route on', async () => {
    await validateAmountMultichain(
      { metadata: { snap: { id: '123' } } } as unknown as InternalAccount,
      { value: '1', accountId: '58f25c62-ba95-4eee-99e1-a974ebdbdb70' } as {
        value: string;
        accountId: string;
        assetId: CaipAssetType;
      },
    );

    expect(getSentParams()).not.toHaveProperty('toAddress');
  });

  it('does not add a destination for chains whose Snap does not take one', async () => {
    await validateAmountMultichain(
      { metadata: { snap: { id: '123' } } } as unknown as InternalAccount,
      {
        value: '1',
        assetId:
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        accountId: '58f25c62-ba95-4eee-99e1-a974ebdbdb70',
      },
    );

    expect(getSentParams()).not.toHaveProperty('toAddress');
  });
});

describe('getMaxSendableAmountMultichain', () => {
  it('requests getMaxSendableAmount from the account Snap with the params', async () => {
    const mockHandleSnapRequest = jest
      .spyOn(SnapUtils, 'handleSnapRequest')
      .mockResolvedValue({ amount: '9.5' });
    const params = {
      accountId: 'account-id',
      assetId: 'tron:728126428/slip44:195' as const,
      toAddress: 'TDepositWallet1234567890abcdefghij',
    };

    const result = await getMaxSendableAmountMultichain(
      { metadata: { snap: { id: '123' } } } as unknown as InternalAccount,
      params,
    );

    expect(result).toEqual({ amount: '9.5' });
    expect(mockHandleSnapRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        snapId: '123',
        request: { method: 'getMaxSendableAmount', params },
      }),
    );
  });
});
