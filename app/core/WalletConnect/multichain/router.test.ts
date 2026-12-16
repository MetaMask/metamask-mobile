import type { CaipChainId, Json } from '@metamask/utils';
import { createSnapCaller } from './router';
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
const SOLANA_SCOPE: CaipChainId = 'solana:5eyk';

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

  it('keeps distinct sessions on the scopes they request', async () => {
    const tronScope = createMockEngineCaller({ resolves: {} });
    const solanaScope = createMockEngineCaller({ resolves: {} });
    const callSnap = createSnapCaller<TestSpec>();

    await callSnap({
      scope: SCOPE,
      request: { method: 'test_method', params: { foo: 'bar' } },
      callMultichainEngine: tronScope,
    });
    await callSnap({
      scope: SOLANA_SCOPE,
      request: { method: 'test_method', params: { foo: 'bar' } },
      callMultichainEngine: solanaScope,
    });

    expect(tronScope).toHaveBeenCalledWith({
      scope: SCOPE,
      request: { method: 'test_method', params: { foo: 'bar' } },
    });
    expect(solanaScope).toHaveBeenCalledWith({
      scope: SOLANA_SCOPE,
      request: { method: 'test_method', params: { foo: 'bar' } },
    });
  });

  it('forwards error-envelope results unchanged for the middleware to own', async () => {
    // SEP-43 style error envelopes are resolved results; the multichain
    // middleware reports them on `Dapp Transaction Failed` before the caller
    // ever sees them, so the caller must not transform or re-wrap them.
    const result = {
      error: { code: -32000, data: { failure_phase: 'broadcast' } },
    };
    const callMultichainEngine = createMockEngineCaller({
      resolves: result,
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

  it('rethrows engine caller rejections untouched', async () => {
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
