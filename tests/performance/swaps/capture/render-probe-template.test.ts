/* eslint-disable import-x/no-nodejs-modules */
import {
  URL as NodeURL,
  URLSearchParams as NodeURLSearchParams,
} from 'node:url';
import { TextDecoder, TextEncoder } from 'node:util';
import { createContext, runInContext } from 'node:vm';
import {
  formatChainIdToCaip,
  isNativeAddress,
} from '@metamask/bridge-controller';
import ts from 'typescript';
import {
  buildDrainDiagnosticsExpression,
  buildInstallDiagnosticsExpression,
  buildReadQuoteVariantsExpression,
  buildReadScenarioInputExpression,
  parseRuntimeCapture,
  type QuoteVariants,
  type RuntimeCapture,
} from './hermes-collector';
import { getRenderProbeSource } from './render-probe-template';

const ETH = '0x0000000000000000000000000000000000000000';
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const SECRET = 'do-not-serialize-this';

function requestUrl(override?: [string, string]): string {
  const params = new NodeURLSearchParams({
    srcChainId: '1',
    destChainId: '1',
    srcTokenAddress: ETH,
    destTokenAddress: USDC,
    srcTokenAmount: '1000000000000000000',
    walletAddress: SECRET,
  });
  if (override) {
    params.set(...override);
  }
  return `https://user:${SECRET}@bridge.test/api/getQuoteStream?${params.toString()}`;
}

interface StreamReadResult {
  done: boolean;
  value: Uint8Array | undefined;
}

interface StreamReader {
  read: () => Promise<StreamReadResult>;
}

interface StreamResponse {
  ok: boolean;
  status: number;
  body: { getReader: () => StreamReader };
  headers: { authorization: string };
}

function makeResponse(chunks: string[]): {
  response: StreamResponse;
  reader: StreamReader;
  getReader: () => StreamReader;
} {
  const data = chunks.map((chunk) => ({
    done: false,
    value: new TextEncoder().encode(chunk),
  }));
  const reader = {
    read: jest.fn(async () => data.shift() ?? { done: true, value: undefined }),
  };
  const getReader = jest.fn(() => reader);
  const response = {
    ok: true,
    status: 200,
    body: { getReader },
    headers: { authorization: SECRET },
  };
  return { response, reader, getReader };
}

interface DiagnosticsProbe {
  recordSwapsPerformanceScenarioInput(
    token: { chainId: string; address: string } | undefined,
    isFiatMode: boolean | undefined,
    amount: string | undefined,
  ): void;
  registerSwapsPerformanceQuoteVariants(read: () => QuoteVariants): void;
  fetchSwapsPerformanceQuoteStream<StreamResponse>(
    url: string,
    options: RequestInit,
    fetchStream: (input: string, init: RequestInit) => Promise<StreamResponse>,
  ): Promise<StreamResponse>;
}

const compiledProbe = ts.transpileModule(getRenderProbeSource(), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
});

function makeHarness(): {
  probe: DiagnosticsProbe;
  evaluate: (expression: string) => string;
  genericFetch: jest.Mock;
  setTime: (nextTime: number) => void;
  install: () => string;
  drain: () => { serialized: string; capture: RuntimeCapture | null };
} {
  let timestamp = 100;
  const genericFetch = jest.fn();
  const context = createContext({
    __DEV__: true,
    exports: {},
    require: (id: string) => {
      if (id !== '@metamask/bridge-controller') {
        throw new Error(`Unexpected generated dependency: ${id}`);
      }
      return { formatChainIdToCaip, isNativeAddress };
    },
    URL: NodeURL,
    TextDecoder,
    Date: { now: () => timestamp },
    fetch: genericFetch,
    console: { warn: jest.fn(), error: jest.fn() },
  });
  const probe: DiagnosticsProbe = runInContext(
    `${compiledProbe.outputText}\nexports;`,
    context,
  );
  const evaluate = (expression: string): string =>
    runInContext(expression, context);

  return {
    probe,
    evaluate,
    genericFetch,
    setTime: (nextTime: number): void => {
      timestamp = nextTime;
    },
    install: (): string => evaluate(buildInstallDiagnosticsExpression()),
    drain: (): { serialized: string; capture: RuntimeCapture | null } => {
      const serialized = evaluate(buildDrainDiagnosticsExpression());
      return {
        serialized,
        capture: parseRuntimeCapture(JSON.parse(serialized)),
      };
    },
  };
}

describe('generated Swaps performance probe', () => {
  it('records one sanitized expo stream and its first complete quote without another read', async () => {
    const harness = makeHarness();
    harness.install();
    const { response, reader, getReader } = makeResponse([
      `: event: quote\n\nevent: token_warning\ndata: ${SECRET} event: quote\n\n`,
      'ev',
      'ent: quo',
      `te\r\ndata: {"payload":"${SECRET}"}\r\n\r`,
      '\n',
      'event: quote\ndata: another quote\n\n',
    ]);
    const fetchStream = jest.fn(async () => {
      harness.setTime(120);
      return response;
    });
    const rawRead = reader.read;
    const options = { headers: { Authorization: SECRET } };
    const url = requestUrl();

    const fetched = await harness.probe.fetchSwapsPerformanceQuoteStream(
      url,
      options,
      fetchStream,
    );

    expect(fetched).toBe(response);
    expect(fetchStream).toHaveBeenCalledTimes(1);
    expect(fetchStream).toHaveBeenCalledWith(url, options);
    expect(harness.genericFetch).not.toHaveBeenCalled();
    expect(getReader).not.toHaveBeenCalled();
    expect(rawRead).not.toHaveBeenCalled();

    const consumerReader = fetched.body.getReader();
    const captureRead = consumerReader.read;
    // Simulate the app's existing Sentry wrapper: a split event can evade its
    // chunk-local check, but the capture observer must not detach that wrapper.
    const traceRead = jest.fn(async () => captureRead());
    consumerReader.read = traceRead;
    harness.setTime(130);
    expect(await consumerReader.read()).toEqual({
      done: false,
      value: expect.any(Uint8Array),
    });
    await consumerReader.read();
    await consumerReader.read();
    harness.setTime(150);
    await consumerReader.read();
    harness.setTime(170);
    await consumerReader.read();
    await consumerReader.read();
    expect((await consumerReader.read()).done).toBe(true);

    expect(consumerReader.read).toBe(traceRead);
    expect(getReader).toHaveBeenCalledTimes(1);
    expect(rawRead).toHaveBeenCalledTimes(7);
    const { capture, serialized } = harness.drain();
    expect(capture?.network).toEqual([
      {
        timestamp: 100,
        method: 'GET',
        host: 'bridge.test',
        path: '/getQuoteStream',
        status: 200,
        durationMs: 20,
        quoteStream: {
          headersAt: 120,
          firstQuoteAt: 150,
          matchesScenarioRequest: true,
        },
      },
    ]);
    expect(serialized).not.toContain(SECRET);
    expect(serialized).not.toContain(ETH);
    expect(serialized).not.toContain(USDC);
    expect(serialized).not.toContain('1000000000000000000');
  });

  it.each([
    ['srcChainId', '10'],
    ['destChainId', '10'],
    ['srcTokenAddress', USDC],
    ['destTokenAddress', ETH],
    ['srcTokenAmount', '999999999999999999'],
  ])('does not match another wire %s', async (field, value) => {
    const harness = makeHarness();
    harness.install();
    const url = requestUrl([field, value]);

    await harness.probe.fetchSwapsPerformanceQuoteStream(url, {}, async () => ({
      status: 503,
      ok: false,
      body: null,
    }));

    expect(harness.drain().capture?.network[0]?.quoteStream).toEqual({
      headersAt: 100,
      matchesScenarioRequest: false,
    });
  });

  it('preserves fetch rejection and stores no raw error text', async () => {
    const harness = makeHarness();
    harness.install();
    const error = new Error(requestUrl());

    await expect(
      harness.probe.fetchSwapsPerformanceQuoteStream(
        requestUrl(),
        {},
        async () => {
          harness.setTime(120);
          throw error;
        },
      ),
    ).rejects.toBe(error);

    const { capture, serialized } = harness.drain();
    expect(capture?.network[0]).toMatchObject({
      error: 'Quote stream fetch failed',
      durationMs: 20,
      quoteStream: { matchesScenarioRequest: true },
    });
    expect(capture?.network[0]?.quoteStream?.headersAt).toBeUndefined();
    expect(serialized).not.toContain(SECRET);
  });

  it('does not patch the body when the runtime capture is not installed', async () => {
    const harness = makeHarness();
    const { response, getReader } = makeResponse([]);

    const fetched = await harness.probe.fetchSwapsPerformanceQuoteStream(
      requestUrl(),
      {},
      async () => response,
    );

    expect(fetched.body.getReader).toBe(getReader);
  });

  it('reads source token state and lazily resolves variants across captures', () => {
    const harness = makeHarness();
    const inputExpression = buildReadScenarioInputExpression();
    const variantsExpression = buildReadQuoteVariantsExpression();
    const variants = {
      connectionWarmup: 'control',
      immediateFirstQuoteFetch: 'treatment',
      yieldAfterFirstQuote: 'control',
      selectAssetInputCache: 'treatment',
    };
    const readVariants = jest.fn(() => variants);
    harness.probe.registerSwapsPerformanceQuoteVariants(readVariants);
    harness.install();

    expect(readVariants).not.toHaveBeenCalled();
    expect(harness.evaluate(inputExpression)).toBe('null');
    harness.probe.recordSwapsPerformanceScenarioInput(
      { chainId: '0x1', address: ETH },
      true,
      '0.001',
    );
    expect(JSON.parse(harness.evaluate(inputExpression))).toEqual({
      chainId: 'eip155:1',
      isNative: true,
      denomination: 'fiat_value',
      amount: '0.001',
    });
    harness.probe.recordSwapsPerformanceScenarioInput(
      { chainId: 'eip155:1', address: USDC },
      false,
      undefined,
    );
    expect(JSON.parse(harness.evaluate(inputExpression))).toEqual({
      chainId: 'eip155:1',
      isNative: false,
      denomination: 'token_amount',
      amount: null,
    });
    expect(JSON.parse(harness.evaluate(variantsExpression))).toEqual(variants);
    harness.install();
    expect(harness.evaluate(inputExpression)).toBe('null');
    expect(JSON.parse(harness.evaluate(variantsExpression))).toEqual(variants);
    expect(readVariants).toHaveBeenCalledTimes(2);
  });
});
