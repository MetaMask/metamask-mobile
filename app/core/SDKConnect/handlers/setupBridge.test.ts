import { OriginatorInfo } from '@metamask/sdk-communication-layer';
import BackgroundBridge from '../../BackgroundBridge/BackgroundBridge';
import { Connection } from '../Connection';
import {
  getOriginProvenance,
  removeOriginProvenance,
  RemoteTransport,
} from '../../OriginProvenance';
import DevLogger from '../utils/DevLogger';
import getRpcMethodMiddleware from '../../RPCMethods/RPCMethodMiddleware';
import setupBridge from './setupBridge';

jest.mock('../../BackgroundBridge/BackgroundBridge');
jest.mock('../Connection');
jest.mock('../utils/DevLogger');
jest.mock('./handleSendMessage');
jest.mock('../../../util/Logger');
jest.mock('../../AppConstants');
jest.mock('../../../constants/deeplinks');
jest.mock('../../RPCMethods/RPCMethodMiddleware', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockedGetRpcMethodMiddleware = getRpcMethodMiddleware as jest.Mock;
const MockedBackgroundBridge = BackgroundBridge as unknown as jest.Mock;

describe('setupBridge', () => {
  let originatorInfo = {} as OriginatorInfo;
  let connection = {} as unknown as Connection;

  beforeEach(() => {
    jest.clearAllMocks();
    originatorInfo = {
      url: 'https://example.com',
      dappId: 'https://example.com',
      title: 'Test Title',
      platform: 'testPlatform',
    };
    connection = {
      origin: 'testOrigin',
      trigger: 'testTrigger',
    } as unknown as Connection;
  });

  it('should returns existing backgroundBridge if it already exists', () => {
    const existingBridge = new BackgroundBridge();
    connection.backgroundBridge = existingBridge;

    const result = setupBridge({ originatorInfo, connection });

    expect(result).toBe(existingBridge);
    expect(DevLogger.log).toHaveBeenCalledWith(
      `setupBridge:: backgroundBridge already exists`,
    );
  });

  it.each([
    'MetaMask Mobile',
    'Metamask Mobile',
    'METAMASK MOBILE',
    ' metamask mobile ',
    'metamask',
  ])('throws when the url matches an internal origin "%s"', (selfReported) => {
    connection.backgroundBridge = undefined;
    const localOriginatorInfo = { ...originatorInfo, url: selfReported };

    expect(() =>
      setupBridge({ originatorInfo: localOriginatorInfo, connection }),
    ).toThrow('Connections from metamask origin are not allowed');
    expect(BackgroundBridge).not.toHaveBeenCalled();
  });

  it('throws when the title matches an internal origin', () => {
    connection.backgroundBridge = undefined;
    const localOriginatorInfo = {
      ...originatorInfo,
      title: 'Metamask Mobile',
    };

    expect(() =>
      setupBridge({ originatorInfo: localOriginatorInfo, connection }),
    ).toThrow('Connections from metamask origin are not allowed');
    expect(BackgroundBridge).not.toHaveBeenCalled();
  });

  it('should creates a new backgroundBridge if it does not exist', () => {
    connection.backgroundBridge = undefined;

    const result = setupBridge({ originatorInfo, connection });

    expect(result).toBeInstanceOf(BackgroundBridge);
    expect(BackgroundBridge).toHaveBeenCalledWith(expect.any(Object));
  });

  it('should setup backgroundBridge with correct url and isRemoteConn', () => {
    connection.backgroundBridge = undefined;
    const expectedUrl = originatorInfo.url;
    setupBridge({ originatorInfo, connection });
    expect(BackgroundBridge).toHaveBeenCalledWith(
      expect.objectContaining({
        url: expectedUrl,
        isRemoteConn: true,
      }),
    );
  });

  it('should setup backgroundBridge with correct sendMessage', () => {
    connection.backgroundBridge = undefined;

    setupBridge({ originatorInfo, connection });

    expect(BackgroundBridge).toHaveBeenCalledWith(
      expect.objectContaining({
        sendMessage: expect.any(Function),
      }),
    );
  });

  it('should setup backgroundBridge with correct getApprovedHosts', () => {
    connection.backgroundBridge = undefined;

    setupBridge({ originatorInfo, connection });

    expect(BackgroundBridge).toHaveBeenCalledWith(
      expect.objectContaining({
        getApprovedHosts: expect.any(Function),
      }),
    );
  });

  it('should setup backgroundBridge with correct getRpcMethodMiddleware', () => {
    connection.backgroundBridge = undefined;

    setupBridge({ originatorInfo, connection });

    expect(BackgroundBridge).toHaveBeenCalledWith(
      expect.objectContaining({
        getRpcMethodMiddleware: expect.any(Function),
      }),
    );
  });

  describe('origin provenance', () => {
    afterEach(() => {
      removeOriginProvenance('sdk-channel-1');
    });

    it('stamps the connection provenance keyed by the unspoofable channel id', () => {
      connection.backgroundBridge = undefined;
      (connection as { channelId?: string }).channelId = 'sdk-channel-1';

      setupBridge({ originatorInfo, connection });

      expect(getOriginProvenance('sdk-channel-1')).toStrictEqual({
        connectionId: 'sdk-channel-1',
        transport: RemoteTransport.SDKv1,
        isVerified: false,
        selfReported: {
          url: 'https://example.com',
          name: 'Test Title',
          icon: undefined,
        },
      });
    });

    it('does not stamp provenance when the connection is rejected', () => {
      connection.backgroundBridge = undefined;
      (connection as { channelId?: string }).channelId = 'sdk-channel-1';
      originatorInfo.url = 'metamask';

      expect(() => setupBridge({ originatorInfo, connection })).toThrow(
        'Connections from metamask origin are not allowed',
      );
      expect(getOriginProvenance('sdk-channel-1')).toBeUndefined();
    });
  });

  it('should setup backgroundBridge with correct params', () => {
    connection.backgroundBridge = undefined;

    setupBridge({ originatorInfo, connection });

    expect(BackgroundBridge).toHaveBeenCalledWith(
      expect.objectContaining({
        webview: null,
        isMMSDK: true,
      }),
    );
  });

  it('should throw error when originatorInfo.url is "metamask"', () => {
    connection.backgroundBridge = undefined;
    originatorInfo.url = 'metamask';

    expect(() => setupBridge({ originatorInfo, connection })).toThrow(
      'Connections from metamask origin are not allowed',
    );
    expect(BackgroundBridge).not.toHaveBeenCalled();
  });

  it('should throw error when originatorInfo.title is "metamask"', () => {
    connection.backgroundBridge = undefined;
    originatorInfo.url = 'https://example.com';
    originatorInfo.title = 'metamask';

    expect(() => setupBridge({ originatorInfo, connection })).toThrow(
      'Connections from metamask origin are not allowed',
    );
    expect(BackgroundBridge).not.toHaveBeenCalled();
  });

  it('should allow connection when originatorInfo contains "metamask" as substring', () => {
    connection.backgroundBridge = undefined;
    originatorInfo.url = 'https://my-metamask-dapp.com';
    originatorInfo.title = 'My MetaMask App';

    expect(() => setupBridge({ originatorInfo, connection })).not.toThrow();
    expect(BackgroundBridge).toHaveBeenCalled();
  });

  it('should allow connection when originatorInfo has valid url and title', () => {
    connection.backgroundBridge = undefined;
    originatorInfo.url = 'https://example.com';
    originatorInfo.title = 'Example Dapp';

    expect(() => setupBridge({ originatorInfo, connection })).not.toThrow();
    expect(BackgroundBridge).toHaveBeenCalled();
  });

  describe('analytics.remote_session_id', () => {
    const invokeRpcMiddleware = () => {
      const { getRpcMethodMiddleware: middlewareFactory } =
        MockedBackgroundBridge.mock.calls[0][0];
      middlewareFactory({ getProviderState: jest.fn() });
    };

    it('passes originatorInfo.anonId as remote_session_id when present', () => {
      connection.backgroundBridge = undefined;
      originatorInfo.anonId = 'anon-id-123';

      setupBridge({ originatorInfo, connection });
      invokeRpcMiddleware();

      expect(mockedGetRpcMethodMiddleware).toHaveBeenCalledWith(
        expect.objectContaining({
          analytics: expect.objectContaining({
            remote_session_id: 'anon-id-123',
          }),
        }),
      );
    });

    it('falls back to empty string when originatorInfo.anonId is missing', () => {
      connection.backgroundBridge = undefined;
      delete (originatorInfo as Partial<OriginatorInfo>).anonId;

      setupBridge({ originatorInfo, connection });
      invokeRpcMiddleware();

      expect(mockedGetRpcMethodMiddleware).toHaveBeenCalledWith(
        expect.objectContaining({
          analytics: expect.objectContaining({
            remote_session_id: '',
          }),
        }),
      );
    });
  });
});
