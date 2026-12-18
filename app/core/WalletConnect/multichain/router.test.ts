import type { CaipChainId, Json } from '@metamask/utils';
import {
  createSnapCaller,
  METAMASK_CONNECT_UNKNOWN_ORIGIN,
  resolveSessionMetricsOrigin,
  WALLETCONNECT_UNKNOWN_ORIGIN,
} from './router';
import type { MultichainEngineCaller } from './types';

const SCOPE: CaipChainId = 'tron:728126428';

const createMockEngineCaller = ({
  resolves,
  rejects,
}: {
  resolves?: Json;
  rejects?: Error;
} = {}): MultichainEngineCaller =>
  jest.fn(async () => {
    if (rejects !== undefined) {
      throw rejects;
    }
    return resolves ?? {};
  });

interface TestSpec {
  signTransaction: {
    params: { foo: string };
    response: { signature: string };
  };
  test_method: {
    params: { foo: string };
    response: { signature: string };
  };
}

describe('createSnapCaller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('routes the mapped request through the injected engine caller', async () => {
    // The Snap-visible origin is decided inside the multichain engine.
    const callMultichainEngine = createMockEngineCaller({
      resolves: { signature: '0xsig' },
    });
    const callSnap = createSnapCaller<TestSpec>();

    const result = await callSnap({
      scope: SCOPE,
      request: { method: 'test_method', params: { foo: 'bar' } },
      callMultichainEngine,
    });

    expect(callMultichainEngine).toHaveBeenCalledTimes(1);
    expect(callMultichainEngine).toHaveBeenCalledWith({
      scope: SCOPE,
      request: { method: 'test_method', params: { foo: 'bar' } },
    });
    expect(result).toStrictEqual({ signature: '0xsig' });
  });

  it('passes engine outcomes through unchanged', async () => {
    // SEP-43 error envelopes are resolved results reported by the multichain
    // middleware before the caller sees them; pass them through unchanged.
    const result = {
      error: { code: -32000, data: { failurePhase: 'broadcast' } },
    };
    const callMultichainEngine = createMockEngineCaller({
      resolves: result as unknown as Json,
    });
    const callSnap = createSnapCaller<TestSpec>();

    await expect(
      callSnap({
        scope: SCOPE,
        request: { method: 'signTransaction', params: { foo: 'bar' } },
        callMultichainEngine,
      }),
    ).resolves.toBe(result);
  });

  it('rethrows engine errors unchanged without emitting analytics', async () => {
    const error = Object.assign(new Error('User rejected the request.'), {
      code: 4001,
    });
    const callMultichainEngine = createMockEngineCaller({ rejects: error });
    const callSnap = createSnapCaller<TestSpec>();

    await expect(
      callSnap({
        scope: SCOPE,
        request: { method: 'signTransaction', params: { foo: 'bar' } },
        callMultichainEngine,
      }),
    ).rejects.toBe(error);
  });
});

describe('resolveSessionMetricsOrigin', () => {
  it('reports only the origin of an http(s) self-reported URL', () => {
    expect(
      resolveSessionMetricsOrigin(
        'https://dapp.example/swap?referrer=x&token=secret#section',
        WALLETCONNECT_UNKNOWN_ORIGIN,
      ),
    ).toBe('https://dapp.example');
    expect(
      resolveSessionMetricsOrigin(
        'http://dapp.example/path',
        WALLETCONNECT_UNKNOWN_ORIGIN,
      ),
    ).toBe('http://dapp.example');
  });

  it('reports the transport constant for a non-http(s) URL', () => {
    expect(
      resolveSessionMetricsOrigin(
        'ftp://files.example.com/pub',
        WALLETCONNECT_UNKNOWN_ORIGIN,
      ),
    ).toBe(WALLETCONNECT_UNKNOWN_ORIGIN);
  });

  it('reports the transport constant for a missing or unparsable URL', () => {
    expect(resolveSessionMetricsOrigin('', WALLETCONNECT_UNKNOWN_ORIGIN)).toBe(
      WALLETCONNECT_UNKNOWN_ORIGIN,
    );
    expect(
      resolveSessionMetricsOrigin('not-a-url', METAMASK_CONNECT_UNKNOWN_ORIGIN),
    ).toBe(METAMASK_CONNECT_UNKNOWN_ORIGIN);
  });
});
