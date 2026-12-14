jest.mock('../../Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      call: jest.fn(),
    },
  },
}));

jest.mock('../../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: jest.fn(),
  },
}));

import Engine from '../../Engine';
import { analytics } from '../../../util/analytics/analytics';
import { getWalletConnectSessionId } from '../wc-analytics';
import { createSnapCaller } from './router';

const mockedCall = Engine.controllerMessenger.call as jest.Mock;
const mockTrackEvent = jest.mocked(analytics.trackEvent);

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

describe('createSnapCaller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('forwards the per-session origin to the MultichainRoutingService', async () => {
    // Security invariant: the Snap-visible origin must be the unspoofable
    // per-session channel id, so each WalletConnect session remains a
    // distinct principal. It must never be replaced by a shared constant or
    // the dapp's self-reported URL.
    mockedCall.mockResolvedValue({ signature: '0xsig' });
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
    mockedCall.mockResolvedValue({ signature: '0xsig' });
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

    const origins = mockedCall.mock.calls.map(([, args]) => args.origin);
    expect(origins).toStrictEqual(['channel-id-1', 'channel-id-2']);
  });

  it('omits params when the request has none', async () => {
    mockedCall.mockResolvedValue({ signature: '0xsig' });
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
    const error = { code: 4001, message: 'User rejected the request.' };
    mockedCall.mockRejectedValue(error);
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

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    const event = mockTrackEvent.mock.calls[0][0];
    expect(event.name).toBe('Dapp Transaction Failed');
    expect(event.properties).toStrictEqual({
      failure_phase: 'confirmation',
      error_code: 'user_rejected',
      origin: 'https://metamask.io',
      chain_id_caip: 'tron:728126428',
      method: 'signTransaction',
      client: 'mobile',
    });
    // The Snap-visible origin stays the unspoofable channel id.
    expect(mockedCall).toHaveBeenCalledWith(
      'MultichainRoutingService:handleRequest',
      expect.objectContaining({ origin: 'channel-id-1' }),
    );
  });

  it('does not emit for non-transaction methods', async () => {
    const error = { code: -32000, message: 'boom' };
    mockedCall.mockRejectedValue(error);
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

    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('emits once for an error envelope and returns the result unchanged', async () => {
    const result = {
      error: { code: -32000, data: { failure_phase: 'broadcast' } },
    };
    mockedCall.mockResolvedValue(result);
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

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    const event = mockTrackEvent.mock.calls[0][0];
    expect(event.properties).toMatchObject({
      failure_phase: 'broadcast',
      error_code: '-32000',
      origin: 'https://metamask.io',
      chain_id_caip: 'tron:728126428',
      method: 'signTransaction',
      client: 'mobile',
    });
  });

  it('reports the hashed session id when the session carries no self-reported URL', async () => {
    const error = { code: -32000, message: 'boom' };
    mockedCall.mockRejectedValue(error);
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

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockTrackEvent.mock.calls[0][0].properties).toMatchObject({
      origin: getWalletConnectSessionId('channel-id-1'),
    });
  });

  it('reports the hashed session id for a non-http self-reported URL', async () => {
    const error = { code: -32000, message: 'boom' };
    mockedCall.mockRejectedValue(error);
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

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockTrackEvent.mock.calls[0][0].properties).toMatchObject({
      origin: getWalletConnectSessionId('channel-id-1'),
    });
  });

  it('reports only the origin of a self-reported URL that carries a path, query, or fragment', async () => {
    const error = { code: -32000, message: 'boom' };
    mockedCall.mockRejectedValue(error);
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

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockTrackEvent.mock.calls[0][0].properties).toMatchObject({
      origin: 'https://dapp.example',
    });
  });
});
