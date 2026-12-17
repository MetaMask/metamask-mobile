jest.mock('../../Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      call: jest.fn(),
    },
  },
}));

import Engine from '../../Engine';
import { getWalletConnectSessionId } from '../wc-analytics';
import { createSnapCaller } from './router';

const mockedCall = Engine.controllerMessenger.call as jest.Mock;

const MOCK_ORIGIN_METADATA = {
  transport: 'WalletConnect',
  selfReportedOrigin: 'https://metamask.io',
};

interface TestSpec {
  signTransaction: {
    params: { foo: string };
    response: { signature: string };
  };
  test_method: {
    params: { foo: string };
    response: { signature: string };
  };
  test_method_no_params: {
    params: undefined;
    response: { signature: string };
  };
}

/**
 * Route only the routing-service call to the given outcome; the
 * `AnalyticsController:trackEvent` action is synchronous void on mobile, so it
 * resolves with undefined. Rejecting it instead would produce an unhandled
 * rejection the real controller cannot produce.
 */
const mockRoutingCall = ({
  resolves,
  rejects,
}: {
  resolves?: unknown;
  rejects?: Error;
}) => {
  mockedCall.mockImplementation(
    (action: string): Promise<unknown> | undefined => {
      if (action === 'MultichainRoutingService:handleRequest') {
        if (rejects !== undefined) {
          return Promise.reject(rejects);
        }
        return Promise.resolve(resolves);
      }
      return undefined;
    },
  );
};

const getTrackedEvents = () =>
  mockedCall.mock.calls
    .filter(([action]) => action === 'AnalyticsController:trackEvent')
    .map(([, event]) => event);

describe('createSnapCaller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('forwards the per-session origin to the MultichainRoutingService', async () => {
    // Security invariant: the Snap-visible origin must be the unspoofable
    // per-session channel id, so each WalletConnect session remains a
    // distinct principal. It must never be replaced by a shared constant or
    // the dapp's self-reported URL.
    mockRoutingCall({ resolves: { signature: '0xsig' } });
    const callSnap = createSnapCaller<TestSpec>();

    const result = await callSnap({
      origin: 'channel-id-1',
      originMetadata: MOCK_ORIGIN_METADATA,
      connectedAddresses: ['tron:728126428:TAddr'],
      scope: 'tron:728126428',
      requestId: 42,
      request: { method: 'test_method', params: { foo: 'bar' } },
    });

    expect(mockedCall).toHaveBeenCalledWith(
      'MultichainRoutingService:handleRequest',
      {
        connectedAddresses: ['tron:728126428:TAddr'],
        origin: 'channel-id-1',
        originMetadata: MOCK_ORIGIN_METADATA,
        scope: 'tron:728126428',
        request: {
          jsonrpc: '2.0',
          id: 42,
          method: 'test_method',
          params: { foo: 'bar' },
        },
      },
    );
    expect(result).toStrictEqual({ signature: '0xsig' });
  });

  it('keeps distinct sessions as distinct Snap origins', async () => {
    mockRoutingCall({ resolves: { signature: '0xsig' } });
    const callSnap = createSnapCaller<TestSpec>();

    await callSnap({
      origin: 'channel-id-1',
      originMetadata: MOCK_ORIGIN_METADATA,
      connectedAddresses: ['tron:728126428:TAddr'],
      scope: 'tron:728126428',
      requestId: 1,
      request: { method: 'test_method', params: { foo: 'bar' } },
    });
    await callSnap({
      origin: 'channel-id-2',
      originMetadata: MOCK_ORIGIN_METADATA,
      connectedAddresses: ['tron:728126428:TAddr'],
      scope: 'tron:728126428',
      requestId: 1,
      request: { method: 'test_method', params: { foo: 'bar' } },
    });

    const origins = mockedCall.mock.calls
      .filter(([action]) => action === 'MultichainRoutingService:handleRequest')
      .map(([, args]) => args.origin);
    expect(origins).toStrictEqual(['channel-id-1', 'channel-id-2']);
  });

  it('omits params when the request has none', async () => {
    mockRoutingCall({ resolves: { signature: '0xsig' } });
    const callSnap = createSnapCaller<TestSpec>();

    await callSnap({
      origin: 'channel-id-1',
      originMetadata: MOCK_ORIGIN_METADATA,
      connectedAddresses: [],
      scope: 'tron:728126428',
      requestId: 7,
      request: { method: 'test_method_no_params', params: undefined },
    });

    expect(mockedCall).toHaveBeenCalledWith(
      'MultichainRoutingService:handleRequest',
      expect.objectContaining({
        request: {
          jsonrpc: '2.0',
          id: 7,
          method: 'test_method_no_params',
        },
      }),
    );
  });

  it('emits one Dapp Transaction Failed event and rethrows when a transaction method rejects', async () => {
    const error = Object.assign(new Error('User rejected the request.'), {
      code: 4001,
    });
    mockRoutingCall({ rejects: error });
    const callSnap = createSnapCaller<TestSpec>();

    await expect(
      callSnap({
        origin: 'channel-id-1',
        originMetadata: MOCK_ORIGIN_METADATA,
        connectedAddresses: ['tron:728126428:TAddr'],
        scope: 'tron:728126428',
        requestId: 42,
        request: { method: 'signTransaction', params: { foo: 'bar' } },
      }),
    ).rejects.toBe(error);

    const events = getTrackedEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toStrictEqual({
      name: 'Dapp Transaction Failed',
      properties: {
        anonymous: true,
        failure_phase: 'confirmation',
        error_code: 'user_rejected',
        origin: 'https://metamask.io',
        chain_id_caip: 'tron:728126428',
        method: 'signTransaction',
      },
      sensitiveProperties: {},
      saveDataRecording: false,
      hasProperties: true,
    });
    // The Snap-visible origin stays the unspoofable channel id.
    expect(mockedCall).toHaveBeenCalledWith(
      'MultichainRoutingService:handleRequest',
      expect.objectContaining({ origin: 'channel-id-1' }),
    );
  });

  it('does not emit for non-transaction methods', async () => {
    const error = Object.assign(new Error('boom'), { code: -32000 });
    mockRoutingCall({ rejects: error });
    const callSnap = createSnapCaller<TestSpec>();

    await expect(
      callSnap({
        origin: 'channel-id-1',
        originMetadata: MOCK_ORIGIN_METADATA,
        connectedAddresses: ['tron:728126428:TAddr'],
        scope: 'tron:728126428',
        requestId: 42,
        request: { method: 'test_method', params: { foo: 'bar' } },
      }),
    ).rejects.toBe(error);

    expect(getTrackedEvents()).toHaveLength(0);
  });

  it('emits once for an error envelope and returns the result unchanged', async () => {
    const result = {
      error: { code: -32000, data: { failurePhase: 'broadcast' } },
    };
    mockRoutingCall({ resolves: result });
    const callSnap = createSnapCaller<TestSpec>();

    await expect(
      callSnap({
        origin: 'channel-id-1',
        originMetadata: MOCK_ORIGIN_METADATA,
        connectedAddresses: ['tron:728126428:TAddr'],
        scope: 'tron:728126428',
        requestId: 42,
        request: { method: 'signTransaction', params: { foo: 'bar' } },
      }),
    ).resolves.toBe(result);

    const events = getTrackedEvents();
    expect(events).toHaveLength(1);
    expect(events[0].name).toBe('Dapp Transaction Failed');
    expect(events[0].properties).toMatchObject({
      failure_phase: 'broadcast',
      error_code: '-32000',
      origin: 'https://metamask.io',
      chain_id_caip: 'tron:728126428',
      method: 'signTransaction',
      anonymous: true,
    });
  });

  it('reports the hashed session id when the session carries no self-reported URL', async () => {
    const error = Object.assign(new Error('boom'), { code: -32000 });
    mockRoutingCall({ rejects: error });
    const callSnap = createSnapCaller<TestSpec>();

    await expect(
      callSnap({
        origin: 'channel-id-1',
        originMetadata: { transport: 'WalletConnect', selfReportedOrigin: '' },
        connectedAddresses: ['tron:728126428:TAddr'],
        scope: 'tron:728126428',
        requestId: 42,
        request: { method: 'signTransaction', params: { foo: 'bar' } },
      }),
    ).rejects.toBe(error);

    const events = getTrackedEvents();
    expect(events).toHaveLength(1);
    expect(events[0].properties).toMatchObject({
      origin: getWalletConnectSessionId('channel-id-1'),
    });
  });

  it('reports the hashed session id for a non-http self-reported URL', async () => {
    const error = Object.assign(new Error('boom'), { code: -32000 });
    mockRoutingCall({ rejects: error });
    const callSnap = createSnapCaller<TestSpec>();

    await expect(
      callSnap({
        origin: 'channel-id-1',
        originMetadata: {
          transport: 'WalletConnect',
          selfReportedOrigin: 'ftp://files.example.com/pub',
        },
        connectedAddresses: ['tron:728126428:TAddr'],
        scope: 'tron:728126428',
        requestId: 42,
        request: { method: 'signTransaction', params: { foo: 'bar' } },
      }),
    ).rejects.toBe(error);

    const events = getTrackedEvents();
    expect(events).toHaveLength(1);
    expect(events[0].properties).toMatchObject({
      origin: getWalletConnectSessionId('channel-id-1'),
    });
  });

  it('reports only the origin of a self-reported URL that carries a path, query, or fragment', async () => {
    const error = Object.assign(new Error('boom'), { code: -32000 });
    mockRoutingCall({ rejects: error });
    const callSnap = createSnapCaller<TestSpec>();

    await expect(
      callSnap({
        origin: 'channel-id-1',
        originMetadata: {
          transport: 'WalletConnect',
          selfReportedOrigin:
            'https://dapp.example/swap?referrer=x&token=secret#section',
        },
        connectedAddresses: ['tron:728126428:TAddr'],
        scope: 'tron:728126428',
        requestId: 42,
        request: { method: 'signTransaction', params: { foo: 'bar' } },
      }),
    ).rejects.toBe(error);

    const events = getTrackedEvents();
    expect(events).toHaveLength(1);
    expect(events[0].properties).toMatchObject({
      origin: 'https://dapp.example',
    });
  });

  it('emits nothing when a transaction method succeeds without an error envelope', async () => {
    mockRoutingCall({ resolves: { signature: '0xsig' } });
    const callSnap = createSnapCaller<TestSpec>();

    const result = await callSnap({
      origin: 'channel-id-1',
      originMetadata: MOCK_ORIGIN_METADATA,
      connectedAddresses: ['tron:728126428:TAddr'],
      scope: 'tron:728126428',
      requestId: 42,
      request: { method: 'signTransaction', params: { foo: 'bar' } },
    });

    expect(result).toStrictEqual({ signature: '0xsig' });
    expect(getTrackedEvents()).toHaveLength(0);
  });
});
