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
}

const SCOPE: CaipChainId = 'tron:728126428';

const createMockEngineCaller = ({
  resolves,
}: {
  resolves?: Json;
} = {}): MultichainEngineCaller => jest.fn(async () => resolves ?? {});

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
  });
});
