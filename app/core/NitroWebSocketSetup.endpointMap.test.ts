import { NitroWebSocket } from 'react-native-nitro-websockets';
import { endpointMapService } from './EndpointMap';
import { installProductionNitroWebSocket } from './NitroWebSocketSetup';

jest.mock('react-native-nitro-websockets', () => ({
  NitroWebSocket: jest.fn().mockImplementation((url: string) => ({
    url,
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    readyState: 'CONNECTING',
    send: jest.fn(),
    close: jest.fn(),
  })),
}));

jest.mock('./EndpointMap/config', () => ({
  ...jest.requireActual('./EndpointMap/config'),
  CIRRUSWAY_KEY: 'test-filter',
  readEndpointMapEnv: (): { force: string } => ({ force: 'china' }),
}));

const MockNitroWebSocket = jest.mocked(NitroWebSocket);
const originalGlobalWebSocket = global.WebSocket;

describe('NitroWebSocketSetup — endpoint map', () => {
  let MockBuiltInWebSocket: jest.Mock;

  beforeAll(() => endpointMapService.start());

  beforeEach(() => {
    jest.clearAllMocks();
    MockBuiltInWebSocket = jest.fn();
    global.WebSocket = MockBuiltInWebSocket as unknown as typeof WebSocket;
    installProductionNitroWebSocket();
  });

  afterAll(() => {
    endpointMapService.stop();
    global.WebSocket = originalGlobalWebSocket;
  });

  it('connects the Nitro socket to the rewritten gateway URL', () => {
    new global.WebSocket(
      'wss://gateway.api.cx.metamask.io/v1?client=mobile',
      'v1',
    );

    expect(MockNitroWebSocket).toHaveBeenCalledWith(
      'wss://gateway-cx.cirrusway.com/v1?client=mobile&cw_key=test-filter',
      'v1',
      undefined,
    );
  });

  it('keys a direct URL object on the built-in transport without mutating it', () => {
    const url = new URL('wss://gateway-cx.cirrusway.com/v1?client=mobile');

    new global.WebSocket(url, ['v1']);

    expect(MockBuiltInWebSocket).toHaveBeenCalledWith(
      'wss://gateway-cx.cirrusway.com/v1?client=mobile&cw_key=test-filter',
      ['v1'],
      undefined,
    );
    expect(url.search).toBe('?client=mobile');
  });

  it('leaves unrelated hosts unchanged', () => {
    new global.WebSocket('wss://api.hyperliquid.xyz/ws');

    expect(MockNitroWebSocket).toHaveBeenCalledWith(
      'wss://api.hyperliquid.xyz/ws',
      undefined,
      undefined,
    );
  });

  it('applies the rewrite before routing built-in hosts', () => {
    new global.WebSocket('wss://relay.walletconnect.org/?auth=jwt');

    expect(MockBuiltInWebSocket).toHaveBeenCalledWith(
      'wss://relay.walletconnect.org/?auth=jwt',
      undefined,
      undefined,
    );
    expect(MockNitroWebSocket).not.toHaveBeenCalled();
  });
});
