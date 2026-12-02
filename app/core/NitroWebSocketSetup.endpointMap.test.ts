import { NitroWebSocket } from 'react-native-nitro-websockets';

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

const mockRewrite = jest.fn((url: string) =>
  url.replace('.cx.metamask.io', '.cx.edge.example.com'),
);

jest.mock('./EndpointMap', () => ({
  endpointMapService: { rewrite: (url: string) => mockRewrite(url) },
}));

import { installProductionNitroWebSocket } from './NitroWebSocketSetup';

const MockNitroWebSocket = jest.mocked(NitroWebSocket);
const originalGlobalWebSocket = global.WebSocket;

describe('NitroWebSocketSetup — endpoint map', () => {
  let MockBuiltInWebSocket: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    MockBuiltInWebSocket = jest.fn();
    global.WebSocket = MockBuiltInWebSocket as unknown as typeof WebSocket;
    installProductionNitroWebSocket();
  });

  afterAll(() => {
    global.WebSocket = originalGlobalWebSocket;
  });

  it('connects the Nitro socket to the rewritten gateway URL', () => {
    new global.WebSocket('wss://gateway.api.cx.metamask.io/v1');

    expect(mockRewrite).toHaveBeenCalledWith(
      'wss://gateway.api.cx.metamask.io/v1',
    );
    expect(MockNitroWebSocket).toHaveBeenCalledWith(
      'wss://gateway.api.cx.edge.example.com/v1',
      undefined,
      undefined,
    );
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
