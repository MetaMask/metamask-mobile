import { getTokenDetails } from '../../../../util/address';
import { memoizedGetTokenStandardAndDetails as MemoizedFn } from './token';

jest.mock('../../../../util/address', () => ({
  getTokenDetails: jest.fn(),
}));

const TOKEN = '0x581c3C1A2A4EBDE2A0Df29B5cf4c116E42945947';
const USER = '0x5cfe73b6021e818b776b421b1c4db2474086a7e1';
const getTokenDetailsMock = jest.mocked(getTokenDetails);

describe('memoizedGetTokenStandardAndDetails', () => {
  let memoizedGetTokenStandardAndDetails: typeof MemoizedFn;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      memoizedGetTokenStandardAndDetails = require('./token')
        .memoizedGetTokenStandardAndDetails;
    });
    getTokenDetailsMock.mockResolvedValue({ standard: 'ERC20' } as never);
  });

  it('fetches once for repeated calls with equal arguments', async () => {
    const args = { tokenAddress: TOKEN, networkClientId: 'mainnet' };

    await memoizedGetTokenStandardAndDetails({ ...args });
    await memoizedGetTokenStandardAndDetails({ ...args });

    expect(getTokenDetailsMock).toHaveBeenCalledTimes(1);
  });

  it('shares one in-flight request between concurrent calls', async () => {
    const args = { tokenAddress: TOKEN, networkClientId: 'mainnet' };

    await Promise.all([
      memoizedGetTokenStandardAndDetails({ ...args }),
      memoizedGetTokenStandardAndDetails({ ...args }),
    ]);

    expect(getTokenDetailsMock).toHaveBeenCalledTimes(1);
  });

  it('matches the token address case-insensitively', async () => {
    await memoizedGetTokenStandardAndDetails({
      tokenAddress: TOKEN,
      networkClientId: 'mainnet',
    });
    await memoizedGetTokenStandardAndDetails({
      tokenAddress: TOKEN.toLowerCase(),
      networkClientId: 'mainnet',
    });

    expect(getTokenDetailsMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['network client', { networkClientId: 'linea' }],
    ['user address', { userAddress: USER }],
    ['token id', { tokenId: '1' }],
  ])('fetches again when the %s differs', async (_name, override) => {
    await memoizedGetTokenStandardAndDetails({
      tokenAddress: TOKEN,
      networkClientId: 'mainnet',
    });
    await memoizedGetTokenStandardAndDetails({
      tokenAddress: TOKEN,
      networkClientId: 'mainnet',
      ...override,
    });

    expect(getTokenDetailsMock).toHaveBeenCalledTimes(2);
  });

  it('does not reuse results when there is no network client id', async () => {
    await memoizedGetTokenStandardAndDetails({ tokenAddress: TOKEN });
    await memoizedGetTokenStandardAndDetails({ tokenAddress: TOKEN });

    expect(getTokenDetailsMock).toHaveBeenCalledTimes(2);
  });

  it('does not share an in-flight lookup when there is no network client id', async () => {
    const resolvers: ((value: never) => void)[] = [];
    getTokenDetailsMock.mockImplementation(
      () => new Promise((resolve) => resolvers.push(resolve)),
    );

    const first = memoizedGetTokenStandardAndDetails({ tokenAddress: TOKEN });
    const second = memoizedGetTokenStandardAndDetails({ tokenAddress: TOKEN });
    resolvers.forEach((resolve) => resolve({ standard: 'ERC20' } as never));
    await Promise.all([first, second]);

    expect(getTokenDetailsMock).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failed lookup', async () => {
    const args = { tokenAddress: TOKEN, networkClientId: 'mainnet' };
    getTokenDetailsMock.mockRejectedValueOnce(new Error('rpc down'));

    expect(await memoizedGetTokenStandardAndDetails({ ...args })).toStrictEqual(
      {},
    );
    expect(await memoizedGetTokenStandardAndDetails({ ...args })).toStrictEqual(
      { standard: 'ERC20' },
    );
    expect(getTokenDetailsMock).toHaveBeenCalledTimes(2);
  });

  it('returns an empty object without calling the lookup when the address is missing', async () => {
    expect(await memoizedGetTokenStandardAndDetails({})).toStrictEqual({});
    expect(getTokenDetailsMock).not.toHaveBeenCalled();
  });
});
