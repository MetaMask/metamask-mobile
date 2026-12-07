import connectWithWC from '../connectWithWC';
import WC2Manager from '../../../WalletConnect/WalletConnectV2';

jest.mock('../../../WalletConnect/WalletConnectV2');
jest.mock('../../utils/extractURLParams');

describe('handleWCProtocol', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('calls handled and connects to WalletConnect with the correct parameters', async () => {
    const handledMock = jest.fn();
    const wcURL = 'wc:test';
    const origin = 'testOrigin';
    const params = { redirect: 'testRedirect' } as Parameters<
      typeof connectWithWC
    >[0]['params'];

    const connectMock = jest.fn().mockResolvedValue(null);
    WC2Manager.getInstance = jest.fn().mockResolvedValue({
      connect: connectMock,
    });

    await connectWithWC({
      handled: handledMock,
      wcURL,
      origin,
      params,
    });

    expect(handledMock).toHaveBeenCalled();
    expect(WC2Manager.getInstance).toHaveBeenCalled();
    expect(connectMock).toHaveBeenCalledWith({
      wcUri: wcURL,
      origin,
      redirectUrl: params.redirect,
    });
  });

  it.each(['metamask', 'MetaMask', 'METAMASK MOBILE'])(
    'rejects the internal origin "%s" as a channel id',
    (channelId) => {
      const connectMock = jest.fn().mockResolvedValue(null);
      WC2Manager.getInstance = jest.fn().mockResolvedValue({
        connect: connectMock,
      });
      const params = { channelId } as Parameters<
        typeof connectWithWC
      >[0]['params'];

      expect(() =>
        connectWithWC({
          handled: jest.fn(),
          wcURL: 'wc:test',
          origin: 'testOrigin',
          params,
        }),
      ).toThrow('External transactions cannot use internal origins');
      expect(connectMock).not.toHaveBeenCalled();
    },
  );
});
