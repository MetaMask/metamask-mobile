import type { CaipChainId, Json } from '@metamask/utils';
import { getWalletConnectSessionId } from '../wc-analytics';
import { createSnapCaller, resolveSessionMetricsOrigin } from './router';
import type { MultichainEngineCaller } from './types';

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

describe('createSnapCaller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('routes the mapped request through the injected engine caller', async () => {
    // The Snap-visible origin is decided inside the multichain engine (its
    // origin middleware stamps the unspoofable per-session channel id), so
    // the caller only carries the scope and the mapped request.
    const callMultichainEngine = createMockEngineCaller({
      resolves: { signature: '0xsig' },
    });
    const callSnap = createSnapCaller<TestSpec>();

    const result = await callSnap({
      scope: SCOPE,
      request: { method: 'test_method', params: { foo: 'bar' } },
      callMultichainEngine,
    });

    expect(callMultichainEngine).toHaveBeenCalledWith({
      scope: SCOPE,
      request: { method: 'test_method', params: { foo: 'bar' } },
    });
    expect(result).toStrictEqual({ signature: '0xsig' });
  });

  it('passes engine outcomes through unchanged', async () => {
    // SEP-43 style error envelopes are resolved results; the multichain
    // middleware reports them on `Dapp Transaction Failed` before the caller
    // ever sees them, so the caller must not transform or re-wrap them.
    const result = {
      error: { code: -32000, data: { failure_phase: 'broadcast' } },
    };
    const envelopeCaller = createMockEngineCaller({ resolves: result });
    const callSnap = createSnapCaller<TestSpec>();

    await expect(
      callSnap({
        scope: SCOPE,
        request: { method: 'signTransaction', params: { foo: 'bar' } },
        callMultichainEngine: envelopeCaller,
      }),
    ).resolves.toBe(result);

    const error = Object.assign(new Error('User rejected the request.'), {
      code: 4001,
    });
    const rejectingCaller = createMockEngineCaller({ rejects: error });

    await expect(
      callSnap({
        scope: SCOPE,
        request: { method: 'signTransaction', params: { foo: 'bar' } },
        callMultichainEngine: rejectingCaller,
      }),
    ).rejects.toBe(error);
  });
});

describe('resolveSessionMetricsOrigin', () => {
  it('reports only the scheme://host[:port] origin of an http(s) URL', () => {
    // The URL is dapp self-reported, so its path, query, and fragment must
    // never reach analytics.
    expect(
      resolveSessionMetricsOrigin(
        'https://dapp.example/swap?referrer=x&token=secret#section',
        'channel-id-1',
      ),
    ).toBe('https://dapp.example');
    expect(
      resolveSessionMetricsOrigin('http://localhost:3000/app', 'channel-id-1'),
    ).toBe('http://localhost:3000');
  });

  it('falls back to the hashed session id when the URL is unusable', () => {
    // Missing, unparsable, and non-http(s) URLs all fall back, so the raw
    // channel id never enters analytics.
    expect(resolveSessionMetricsOrigin('', 'channel-id-1')).toBe(
      getWalletConnectSessionId('channel-id-1'),
    );
    expect(resolveSessionMetricsOrigin('not a url', 'channel-id-1')).toBe(
      getWalletConnectSessionId('channel-id-1'),
    );
    expect(
      resolveSessionMetricsOrigin(
        'ftp://files.example.com/pub',
        'channel-id-1',
      ),
    ).toBe(getWalletConnectSessionId('channel-id-1'));
  });
});
