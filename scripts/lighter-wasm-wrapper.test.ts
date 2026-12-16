import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import type {
  LighterSignModifyOrderWireParams,
  LighterWasmCall,
} from '@metamask/perps-controller';
import {
  LIGHTER_FEE_COLLECTOR_ACCOUNT_INDEXES,
  LIGHTER_INTEGRATOR_DEFAULT_FEE_TICKS,
} from '@metamask/perps-controller/constants/lighterConfig';

const lighterDir = path.join(__dirname, '../app/components/UI/Perps/Lighter');
const html = fs.readFileSync(
  path.join(lighterDir, 'wasm-wrapper.standalone.html'),
  'utf8',
);
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map(
  (match) => match[1],
);
// lighter-go v1.0.16 web signer and go1.26.8's lib/wasm/wasm_exec.js.
// See wasm-provenance.md.
const SIGNER_WASM_SHA256 =
  'a079dffac5af1752e301f62a369c62a2bb76c5afe10205277fb8b3fdb6977c64';
const GO_RUNTIME_SHA256 =
  '0c949f4996f9a89698e4b5c586de32249c3b69b7baadb64d220073cc04acba14';
const WASM_BASE64_PREFIX = 'const wasmBase64 = "';
const operations = [
  '_createClient',
  '_signChangePubKey',
  '_signCreateOrder',
  '_signCreateGroupedOrders',
  '_signModifyOrder',
  '_signCancelOrder',
  '_signUpdateLeverage',
  '_signUpdateMargin',
  '_signWithdraw',
  '_getTransferTransaction',
  '_signTransfer',
  '_getApproveIntegratorTransaction',
  '_signApproveIntegrator',
  '_createAuthToken',
];

function installOperations(context: vm.Context) {
  for (const name of operations) {
    context[name] = jest.fn(() => () => ({ txInfo: 'signed', prv: 'private' }));
  }
}

// Slice instead of a unicode regex replace: one script is a 10MB wasm
// payload, and `String.replace(/.../u, ...)` overflows the call stack in CI.
function wasmBase64Range(script: string): [number, number] | null {
  const start = script.indexOf(WASM_BASE64_PREFIX);
  if (start === -1) {
    return null;
  }

  const valueStart = start + WASM_BASE64_PREFIX.length;
  const end = script.indexOf('";', valueStart);
  return end === -1 ? null : [valueStart, end];
}

function withStubbedWasm(script: string): string {
  const range = wasmBase64Range(script);
  if (!range) {
    return script;
  }

  return `${script.slice(0, range[0])}AA==${script.slice(range[1])}`;
}

function sha256Hex(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

function createPage(
  start = (context: vm.Context): Promise<void> => {
    installOperations(context);
    return new Promise(() => undefined);
  },
) {
  const messages: Record<string, unknown>[] = [];
  const listeners = new Map<string, (event?: { data: string }) => unknown>();
  const network = jest.fn();
  const instantiate = jest.fn().mockResolvedValue({ instance: {} });
  const context = vm.createContext({
    console: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
    WebAssembly: { instantiate },
    atob: (value: string) => Buffer.from(value, 'base64').toString('binary'),
    URLSearchParams,
    location: { search: '' },
    navigator: { sendBeacon: network },
    fetch: network,
    XMLHttpRequest: network,
    WebSocket: network,
    RTCPeerConnection: network,
    document: { addEventListener: jest.fn() },
    addEventListener: (
      name: string,
      callback: (event?: { data: string }) => unknown,
    ) => listeners.set(name, callback),
    ReactNativeWebView: {
      postMessage: (value: string) => messages.push(JSON.parse(value)),
    },
  });
  class Go {
    importObject = {};
    exited = false;
    run() {
      return start(context);
    }
  }
  context.Go = Go;
  vm.runInContext('window = globalThis', context);
  // Use the actual producer and dispatcher; only the Go engine is substituted.
  for (const index of [0, 2, 3]) {
    vm.runInContext(withStubbedWasm(scripts[index]), context);
  }
  return {
    context,
    messages,
    network,
    instantiate,
    load: async () => {
      await listeners.get('DOMContentLoaded')?.();
    },
    send: async (message: unknown) => {
      await listeners.get('message')?.({ data: JSON.stringify(message) });
    },
  };
}

function createGroupedOrderParams(groupingType: number, orderCount: number) {
  const orders = Array.from({ length: orderCount }, (_unused, index) => [
    4095,
    100 + index,
    index === 0 || groupingType === 1 ? '100' : '0',
    '270000',
    index === 0 ? 0 : 1,
    index === 0 ? 0 : index === 1 ? 2 : 4,
    1,
    index === 0 ? 0 : 1,
    index === 0 ? '0' : '260000',
    -1,
  ]).flat();
  return [64, groupingType, orderCount, ...orders, 7];
}

function createModifyOrderParams(): LighterSignModifyOrderWireParams {
  return [64, 4097, '288230376151711745', 169, 94632, 0, 7];
}

describe('Lighter WASM page', () => {
  it('allows only the exact embedded scripts in its content security policy', () => {
    const policy = html.match(
      /http-equiv="Content-Security-Policy" content="([^"]+)"/u,
    )?.[1];
    const scriptPolicy = policy
      ?.split(';')
      .map((directive) => directive.trim())
      .find((directive) => directive.startsWith('script-src '));
    const hashes = scripts.map(
      (script) =>
        `'sha256-${createHash('sha256').update(script).digest('base64')}'`,
    );

    expect(scripts).toHaveLength(4);
    expect(scriptPolicy?.split(/\s+/u)).toStrictEqual([
      'script-src',
      ...hashes,
      "'wasm-unsafe-eval'",
    ]);
  });

  it('embeds the pinned lighter-go signer and the unmodified Go runtime', () => {
    const range = wasmBase64Range(scripts[2]);
    const wasm = Buffer.from(
      range ? scripts[2].slice(range[0], range[1]) : '',
      'base64',
    );

    expect(sha256Hex(scripts[1])).toBe(GO_RUNTIME_SHA256);
    expect(sha256Hex(wasm)).toBe(SIGNER_WASM_SHA256);
  });

  it('records the embedded artifact pins in the provenance document', () => {
    const provenance = fs.readFileSync(
      path.join(lighterDir, 'wasm-provenance.md'),
      'utf8',
    );

    for (const pin of [
      'v1.0.16',
      'b1223ce99731ece71137cfaa21c210a8f38e31f0',
      'eb6db2175f28767a900229ef40a05ee406d83542',
      'a915f1f5b8b87ffb51e55c65d9911f5d34a5ef87ac8a6ec12bd3aa63861ebc00',
      'go1.26.8',
      SIGNER_WASM_SHA256,
      GO_RUNTIME_SHA256,
    ]) {
      expect(provenance).toContain(`\`${pin}\``);
    }
  });

  it.each([
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'RTCPeerConnection',
    'navigator.sendBeacon',
  ])('denies %s before the runtime starts', (api) => {
    const page = createPage();

    expect(() =>
      vm.runInContext(`${api}('https://example.invalid')`, page.context),
    ).toThrow('network access is disabled');

    expect(page.network).not.toHaveBeenCalled();
    expect(page.instantiate).not.toHaveBeenCalled();
  });

  it('prevents replacing the denied fetch function', () => {
    const page = createPage();

    vm.runInContext('fetch = () => true', page.context);

    expect(() => vm.runInContext('fetch()', page.context)).toThrow(
      'network access is disabled',
    );
  });

  it('announces ready only after signer operations exist', async () => {
    const page = createPage();

    await page.load();

    expect(page.messages).toEqual([{ type: 'ready' }]);
  });

  it('reports an instantiate rejection to native recovery', async () => {
    const page = createPage();
    page.instantiate.mockRejectedValueOnce(new Error('Allocation failed'));

    await page.load();

    expect(page.messages).toEqual([
      { type: 'initError', message: 'Allocation failed' },
    ]);
  });

  it('reports a rejected Go startup without announcing ready', async () => {
    const page = createPage((context) => {
      installOperations(context);
      return Promise.reject(new Error('Go startup failed'));
    });

    await page.load();

    expect(page.messages).toEqual([
      { type: 'initError', message: 'Go startup failed' },
    ]);
  });

  it('refuses readiness when an expected signer export is missing', async () => {
    const page = createPage((context) => {
      installOperations(context);
      delete context._signWithdraw;
      return new Promise(() => undefined);
    });

    await page.load();

    expect(page.messages).toEqual([
      {
        type: 'initError',
        message: 'Lighter signer runtime did not initialize its operations',
      },
    ]);
  });

  it('reports an unexpected Go runtime exit after readiness', async () => {
    let exitRuntime!: () => void;
    const exit = new Promise<void>((resolve) => {
      exitRuntime = resolve;
    });
    const page = createPage((context) => {
      installOperations(context);
      return exit;
    });
    await page.load();

    exitRuntime();
    await exit;

    expect(page.messages).toEqual([
      { type: 'ready' },
      { type: 'initError', message: 'Lighter Go runtime exited unexpectedly' },
    ]);
  });

  it('rejects operations outside the signer contract', async () => {
    const page = createPage();
    page.context.arbitrary = jest.fn();
    await page.load();

    await page.send({
      type: 'execute',
      function: 'arbitrary',
      params: [],
      executeId: 'unknown',
    });

    expect(page.context.arbitrary).not.toHaveBeenCalled();
    expect(page.messages.at(-1)).toEqual({
      type: 'executeError',
      executeId: 'unknown',
      message: 'Unsupported signer operation',
    });
  });

  it('rejects malformed parameters before invoking the signer', async () => {
    const page = createPage();
    await page.load();

    await page.send({
      type: 'execute',
      function: '_signCancelOrder',
      params: [1, 4096, 123, 0],
      executeId: 'malformed',
    });

    expect(page.context._signCancelOrder).not.toHaveBeenCalled();
    expect(page.messages.at(-1)?.type).toBe('executeError');
  });

  it('dispatches an allowed operation and strips private key output', async () => {
    const page = createPage();
    await page.load();

    await page.send({
      type: 'execute',
      function: '_signCancelOrder',
      params: [1, 4096, '123', 0],
      executeId: 'cancel',
    });

    expect(page.messages.at(-1)).toEqual({
      type: 'executeResult',
      executeId: 'cancel',
      result: { txInfo: 'signed' },
    });
  });

  describe('private key redaction', () => {
    const seed = 'ab'.repeat(32);
    const clientResult = {
      success: true,
      pk: 'cd'.repeat(40),
      pubKeySuccess: true,
      body: 'Register Lighter Account',
    };

    // Install the signer operations, then override the ones under test.
    const createPageWith = (override: (context: vm.Context) => void) =>
      createPage(async (context) => {
        installOperations(context);
        override(context);
        return await new Promise<void>(() => undefined);
      });

    it('removes the private key from the created client', async () => {
      const page = createPageWith((context) => {
        context._createClient = jest.fn(() => () => ({
          ...clientResult,
          prv: 'private',
        }));
      });
      await page.load();

      await page.send({
        type: 'execute',
        function: '_createClient',
        params: [seed, 300, 64, 0, 2],
        executeId: 'client',
      });

      expect(page.messages.at(-1)).toEqual({
        type: 'executeResult',
        executeId: 'client',
        result: clientResult,
      });
    });

    it('refuses a result whose private key cannot be removed', async () => {
      const page = createPageWith((context) => {
        context._createClient = jest.fn(() => () =>
          Object.defineProperty({ ...clientResult }, 'prv', {
            value: 'venue-key-material',
            enumerable: true,
            configurable: false,
          }),
        );
      });
      await page.load();

      await page.send({
        type: 'execute',
        function: '_createClient',
        params: [seed, 300, 64, 0, 2],
        executeId: 'kept-key',
      });

      expect(page.messages.at(-1)).toEqual({
        type: 'executeError',
        executeId: 'kept-key',
        message: 'Lighter signer result kept its private key',
      });
      expect(JSON.stringify(page.messages)).not.toContain('venue-key-material');
    });

    it.each([
      ['_createClientByPrv', [seed, 300, 64, 0, 2]],
      ['_createECDSAClient', [seed, 300, 64, 0, 1796860800000, 2]],
      ['_createECDSAClientByPrv', [seed, 300, 64, 0, 1796860800000, 2]],
      ['_signChangeECDSAPubKey', [64, `0x${'cd'.repeat(65)}`, 0, 2]],
      ['_signRevokeECDSAPubKey', [64, 0, 2]],
      ['_getChangeECDSAPubKeyTransaction', [64, 0, 2]],
      ['_getRevokeECDSAPubKeyTransaction', [64, 0, 2]],
    ])('refuses the %s export', async (name, params) => {
      const page = createPageWith((context) => {
        context[name] = jest.fn(() => () => ({ ...clientResult, prv: 'key' }));
      });
      await page.load();

      await page.send({
        type: 'execute',
        function: name,
        params,
        executeId: 'other-signer',
      });

      expect(page.context[name]).not.toHaveBeenCalled();
      expect(page.messages.at(-1)).toEqual({
        type: 'executeError',
        executeId: 'other-signer',
        message: 'Unsupported signer operation',
      });
    });
  });

  describe('transfers', () => {
    const memo = Array.from({ length: 32 }, () => 171);
    const transfer = [723071, 3, 0, 0, 1000000, 3000000, memo];
    const signature = `0x${'cd'.repeat(65)}`;

    it('dispatches the transfer plaintext and signing operations', async () => {
      const page = createPage();
      await page.load();

      await page.send({
        type: 'execute',
        function: '_getTransferTransaction',
        params: [64, 7, 2, ...transfer],
        executeId: 'prepare',
      });
      await page.send({
        type: 'execute',
        function: '_signTransfer',
        params: [64, signature, 7, 2, ...transfer],
        executeId: 'sign',
      });

      expect(page.context._getTransferTransaction).toHaveBeenCalledWith(
        64,
        7,
        2,
        ...transfer,
      );
      expect(page.context._signTransfer).toHaveBeenCalledWith(
        64,
        signature,
        7,
        2,
        ...transfer,
      );
      expect(page.messages.slice(-2)).toEqual([
        {
          type: 'executeResult',
          executeId: 'prepare',
          result: { txInfo: 'signed' },
        },
        {
          type: 'executeResult',
          executeId: 'sign',
          result: { txInfo: 'signed' },
        },
      ]);
    });

    it.each([
      ['a short memo', [723071, 3, 0, 0, 1, 1, memo.slice(1)]],
      ['a memo byte above 255', [723071, 3, 0, 0, 1, 1, [...memo.slice(1), 256]]],
      ['a string amount', [723071, 3, 0, 0, '1', 1, memo]],
      ['a negative fee', [723071, 3, 0, 0, 1, -1, memo]],
      ['a missing memo', [723071, 3, 0, 0, 1, 1]],
    ])('rejects %s before invoking the signer', async (_name, params) => {
      const page = createPage();
      await page.load();

      await page.send({
        type: 'execute',
        function: '_getTransferTransaction',
        params: [64, 7, 2, ...params],
        executeId: 'bad-transfer',
      });

      expect(page.context._getTransferTransaction).not.toHaveBeenCalled();
      expect(page.messages.at(-1)).toEqual({
        type: 'executeError',
        executeId: 'bad-transfer',
        message: 'Invalid signer parameters',
      });
    });

    it('rejects a transfer signature that is not a 65 byte hex string', async () => {
      const page = createPage();
      await page.load();

      await page.send({
        type: 'execute',
        function: '_signTransfer',
        params: [64, '0xabcd', 7, 2, ...transfer],
        executeId: 'bad-signature',
      });

      expect(page.context._signTransfer).not.toHaveBeenCalled();
      expect(page.messages.at(-1)?.type).toBe('executeError');
    });

    it('refuses readiness when the transfer signer export is missing', async () => {
      const page = createPage(async (context) => {
        installOperations(context);
        delete context._signTransfer;
        return await new Promise<void>(() => undefined);
      });

      await page.load();

      expect(page.messages).toEqual([
        {
          type: 'initError',
          message: 'Lighter signer runtime did not initialize its operations',
        },
      ]);
    });
  });

  describe('native order edits', () => {
    it('refuses readiness when the modify signer export is missing', async () => {
      const page = createPage((context) => {
        installOperations(context);
        delete context._signModifyOrder;
        return new Promise(() => undefined);
      });

      await page.load();

      expect(page.messages).toEqual([
        {
          type: 'initError',
          message: 'Lighter signer runtime did not initialize its operations',
        },
      ]);
    });

    const validEdits: {
      name: string;
      params: LighterSignModifyOrderWireParams;
    }[] = [
      { name: 'Core native-edit tuple', params: createModifyOrderParams() },
      { name: 'minimum wire bounds', params: [0, 0, '1', 1, 1, 0, 0] },
      {
        name: 'maximum wire bounds',
        params: [
          281474976710654,
          32767,
          '1152921504606846975',
          281474976710655,
          4294967295,
          0,
          Number.MAX_SAFE_INTEGER,
        ],
      },
    ];

    it.each(validEdits)(
      'forwards the exact $name to the signer',
      async ({ params }) => {
        const page = createPage((context) => {
          installOperations(context);
          context._signModifyOrder = jest.fn(() => () => ({
            txInfo: 'signed-modify',
            txHash: 'modify-hash',
            prv: 'private',
          }));
          return new Promise(() => undefined);
        });
        const call: LighterWasmCall<'_signModifyOrder'> = {
          function: '_signModifyOrder',
          params,
        };
        await page.load();

        await page.send({ type: 'execute', ...call, executeId: 'modify' });

        expect(page.messages.at(-1)).toEqual({
          type: 'executeResult',
          executeId: 'modify',
          result: { txInfo: 'signed-modify', txHash: 'modify-hash' },
        });
        expect(page.context._signModifyOrder).toHaveBeenCalledTimes(1);
        expect(page.context._signModifyOrder).toHaveBeenCalledWith(...params);
      },
    );

    it.each([
      ['missing nonce', createModifyOrderParams().slice(0, -1)],
      ['extra expiry argument', [...createModifyOrderParams(), -1]],
      ['object parameters', { account: 64 }],
      ['null parameters', null],
    ])('rejects %s before signing', async (_name, params) => {
      const page = createPage();
      await page.load();

      await page.send({
        type: 'execute',
        function: '_signModifyOrder',
        params,
        executeId: 'modify-arity',
      });

      expect(page.context._signModifyOrder).not.toHaveBeenCalled();
      expect(page.messages.at(-1)).toEqual({
        type: 'executeError',
        executeId: 'modify-arity',
        message: 'Invalid signer parameters',
      });
    });

    it.each([
      ['negative account', 0, -1],
      ['fractional account', 0, 64.5],
      ['string account', 0, '64'],
      ['reserved account index', 0, 281474976710655],
      ['unsafe account', 0, Number.MAX_SAFE_INTEGER + 1],
      ['negative market', 1, -1],
      ['fractional market', 1, 4097.5],
      ['string market', 1, '4097'],
      ['reserved market', 1, 255],
      ['market overflow', 1, 32768],
      ['numeric order ID', 2, 123],
      ['zero order ID', 2, '0'],
      ['negative order ID', 2, '-1'],
      ['leading-zero order ID', 2, '01'],
      ['fractional order ID', 2, '1.5'],
      ['exponent order ID', 2, '1e3'],
      ['empty order ID', 2, ''],
      ['null order ID', 2, null],
      ['order ID overflow', 2, '1152921504606846976'],
      ['int64 order ID overflow', 2, '9223372036854775808'],
      ['oversized order ID', 2, '10000000000000000000'],
      ['zero size sentinel', 3, 0],
      ['negative size', 3, -1],
      ['fractional size', 3, 169.5],
      ['string size', 3, '169'],
      ['size overflow', 3, 281474976710656],
      ['zero price', 4, 0],
      ['negative price', 4, -1],
      ['fractional price', 4, 94632.5],
      ['string price', 4, '94632'],
      ['price overflow', 4, 4294967296],
      ['price that wraps to one', 4, 4294967297],
      ['nonzero trigger price', 5, 1],
      ['negative trigger price', 5, -1],
      ['fractional trigger price', 5, 0.5],
      ['string trigger price', 5, '0'],
      ['trigger price that wraps to zero', 5, 4294967296],
      ['negative nonce', 6, -1],
      ['fractional nonce', 6, 7.5],
      ['string nonce', 6, '7'],
      ['unsafe nonce', 6, Number.MAX_SAFE_INTEGER + 1],
    ] as const)('rejects %s before signing', async (_name, index, value) => {
      const page = createPage();
      const params: unknown[] = [...createModifyOrderParams()];
      params[index] = value;
      await page.load();

      await page.send({
        type: 'execute',
        function: '_signModifyOrder',
        params,
        executeId: 'modify-field',
      });

      expect(page.context._signModifyOrder).not.toHaveBeenCalled();
      expect(page.messages.at(-1)).toEqual({
        type: 'executeError',
        executeId: 'modify-field',
        message: 'Invalid signer parameters',
      });
    });
  });

  describe('grouped orders', () => {
    it.each([
      ['OTO', 1, 2],
      ['OCO', 2, 2],
      ['OTOCO', 3, 3],
    ] as const)(
      'forwards the exact %s tuple to the signer',
      async (_name, groupingType, orderCount) => {
        const page = createPage();
        const params = createGroupedOrderParams(groupingType, orderCount);
        await page.load();

        await page.send({
          type: 'execute',
          function: '_signCreateGroupedOrders',
          params,
          executeId: 'grouped',
        });

        expect(page.context._signCreateGroupedOrders).toHaveBeenCalledWith(
          ...params,
        );
        expect(page.messages.at(-1)).toEqual({
          type: 'executeResult',
          executeId: 'grouped',
          result: { txInfo: 'signed' },
        });
      },
    );

    it.each([
      [0, 2],
      [1, 3],
      [2, 3],
      [3, 2],
      [4, 2],
      [3, 4],
    ])(
      'rejects grouping %i with count %i before signing',
      async (groupingType, orderCount) => {
        const page = createPage();
        const params = createGroupedOrderParams(groupingType, orderCount);
        await page.load();

        await page.send({
          type: 'execute',
          function: '_signCreateGroupedOrders',
          params,
          executeId: 'wrong-group',
        });

        expect(page.context._signCreateGroupedOrders).not.toHaveBeenCalled();
        expect(page.messages.at(-1)).toEqual({
          type: 'executeError',
          executeId: 'wrong-group',
          message: 'Invalid signer parameters',
        });
      },
    );

    it.each([
      ['truncated OCO', createGroupedOrderParams(2, 2).slice(0, -1)],
      ['extra OCO parameter', [...createGroupedOrderParams(2, 2), 0]],
      ['truncated OTOCO', createGroupedOrderParams(3, 3).slice(0, -1)],
      ['extra OTOCO parameter', [...createGroupedOrderParams(3, 3), 0]],
      [
        'missing third order',
        createGroupedOrderParams(3, 3).filter(
          (_value, index) => index < 23 || index === 33,
        ),
      ],
      ['object parameters', { account: 64 }],
    ])('rejects %s before signing', async (_name, params) => {
      const page = createPage();
      await page.load();

      await page.send({
        type: 'execute',
        function: '_signCreateGroupedOrders',
        params,
        executeId: 'wrong-arity',
      });

      expect(page.context._signCreateGroupedOrders).not.toHaveBeenCalled();
      expect(page.messages.at(-1)).toEqual({
        type: 'executeError',
        executeId: 'wrong-arity',
        message: 'Invalid signer parameters',
      });
    });

    const malformedOrderFields = [
      ['market ID', -1],
      ['client order ID', Number.MAX_SAFE_INTEGER + 1],
      ['base amount', '1.2'],
      ['price', '270000USD'],
      ['side', 2],
      ['order type', -1],
      ['time in force', 1.5],
      ['reduce only', 2],
      ['trigger price', '-1'],
      ['expiry', Number.MAX_SAFE_INTEGER + 1],
    ] as const;
    const malformedFields = [
      ...[0, 1, 2].flatMap((orderIndex) =>
        malformedOrderFields.map(
          ([field, value], fieldIndex) =>
            [
              `order ${orderIndex + 1} ${field}`,
              3 + orderIndex * 10 + fieldIndex,
              value,
            ] as const,
        ),
      ),
      ['account', 0, -1] as const,
      ['nonce', 33, -1] as const,
    ];

    it.each(malformedFields)(
      'rejects malformed %s before signing',
      async (_field, index, value) => {
        const page = createPage();
        const params = createGroupedOrderParams(3, 3);
        params[index] = value;
        await page.load();

        await page.send({
          type: 'execute',
          function: '_signCreateGroupedOrders',
          params,
          executeId: 'malformed-field',
        });

        expect(page.context._signCreateGroupedOrders).not.toHaveBeenCalled();
        expect(page.messages.at(-1)).toEqual({
          type: 'executeError',
          executeId: 'malformed-field',
          message: 'Invalid signer parameters',
        });
      },
    );
  });

  describe('integrator fee', () => {
    // Core's fee-free create-order tuple: account index, ten order fields,
    // nonce. The MetaMask fee appends three arguments after the nonce.
    const createOrderBase: LighterWasmCall<'_signCreateOrder'>['params'] = [
      64,
      4095,
      1001,
      '1000000',
      '2000000',
      0,
      0,
      1,
      0,
      '0',
      -1,
      7,
    ];
    const integratorAccountIndex = LIGHTER_FEE_COLLECTOR_ACCOUNT_INDEXES.mobile;
    const integratorFeeTicks = LIGHTER_INTEGRATOR_DEFAULT_FEE_TICKS;
    const feeArgs = [
      integratorAccountIndex,
      integratorFeeTicks,
      integratorFeeTicks,
    ] as const;
    const approvalExpiry = 1796860800000;
    const approvalCore = [
      integratorAccountIndex,
      integratorFeeTicks,
      integratorFeeTicks,
      0,
      0,
      approvalExpiry,
    ] as const;

    it('forwards the fee-free twelve-argument create order', async () => {
      const page = createPage();
      await page.load();

      const call: LighterWasmCall<'_signCreateOrder'> = {
        function: '_signCreateOrder',
        params: createOrderBase,
      };
      await page.send({ type: 'execute', ...call, executeId: 'order' });

      expect(page.context._signCreateOrder).toHaveBeenCalledWith(
        ...createOrderBase,
      );
      expect(page.messages.at(-1)).toEqual({
        type: 'executeResult',
        executeId: 'order',
        result: { txInfo: 'signed' },
      });
    });

    it('forwards the fee-bearing fifteen-argument create order', async () => {
      const page = createPage();
      await page.load();

      const params: LighterWasmCall<'_signCreateOrder'>['params'] = [
        64,
        4095,
        1002,
        '1000000',
        '2000000',
        0,
        0,
        1,
        0,
        '0',
        -1,
        7,
        ...feeArgs,
      ];
      await page.send({ type: 'execute', function: '_signCreateOrder', params, executeId: 'order-fee' });

      expect(page.context._signCreateOrder).toHaveBeenCalledWith(...params);
      expect(page.messages.at(-1)).toEqual({
        type: 'executeResult',
        executeId: 'order-fee',
        result: { txInfo: 'signed' },
      });
    });

    it('forwards a grouped order with the trailing integrator fee', async () => {
      const page = createPage();
      await page.load();

      const params = [...createGroupedOrderParams(2, 2), ...feeArgs];
      await page.send({
        type: 'execute',
        function: '_signCreateGroupedOrders',
        params,
        executeId: 'grouped-fee',
      });

      expect(page.context._signCreateGroupedOrders).toHaveBeenCalledWith(
        ...params,
      );
      expect(page.messages.at(-1)).toEqual({
        type: 'executeResult',
        executeId: 'grouped-fee',
        result: { txInfo: 'signed' },
      });
    });

    it('forwards a modify order with the trailing integrator fee', async () => {
      const page = createPage();
      await page.load();

      const params: LighterWasmCall<'_signModifyOrder'>['params'] = [
        64,
        4097,
        '288230376151711745',
        169,
        94632,
        0,
        7,
        ...feeArgs,
      ];
      await page.send({ type: 'execute', function: '_signModifyOrder', params, executeId: 'modify-fee' });

      expect(page.context._signModifyOrder).toHaveBeenCalledWith(...params);
      expect(page.messages.at(-1)).toEqual({
        type: 'executeResult',
        executeId: 'modify-fee',
        result: { txInfo: 'signed' },
      });
    });

    it.each([
      ['a single trailing argument', [...createOrderBase, integratorAccountIndex]],
      ['two trailing arguments', [...createOrderBase, integratorAccountIndex, integratorFeeTicks]],
      ['an integrator index of zero', [...createOrderBase, 0, integratorFeeTicks, integratorFeeTicks]],
      ['a negative fee tick', [...createOrderBase, integratorAccountIndex, -1, integratorFeeTicks]],
      ['a fractional fee tick', [...createOrderBase, integratorAccountIndex, integratorFeeTicks, 0.5]],
      ['four trailing arguments', [...createOrderBase, integratorAccountIndex, integratorFeeTicks, integratorFeeTicks, 0]],
    ] as const)(
      'rejects a create order with %s before signing',
      async (_name, params) => {
        const page = createPage();
        await page.load();

        await page.send({
          type: 'execute',
          function: '_signCreateOrder',
          params,
          executeId: 'bad-fee',
        });

        expect(page.context._signCreateOrder).not.toHaveBeenCalled();
        expect(page.messages.at(-1)).toEqual({
          type: 'executeError',
          executeId: 'bad-fee',
          message: 'Invalid signer parameters',
        });
      },
    );

    it.each([
      ['a single trailing argument', [...createGroupedOrderParams(2, 2), integratorAccountIndex]],
      ['an integrator index of zero', [...createGroupedOrderParams(2, 2), 0, integratorFeeTicks, integratorFeeTicks]],
    ] as const)(
      'rejects a grouped order with %s before signing',
      async (_name, params) => {
        const page = createPage();
        await page.load();

        await page.send({
          type: 'execute',
          function: '_signCreateGroupedOrders',
          params,
          executeId: 'bad-grouped-fee',
        });

        expect(page.context._signCreateGroupedOrders).not.toHaveBeenCalled();
        expect(page.messages.at(-1)).toEqual({
          type: 'executeError',
          executeId: 'bad-grouped-fee',
          message: 'Invalid signer parameters',
        });
      },
    );

    it('forwards the approve-integrator plaintext and signing operations', async () => {
      const page = createPage();
      await page.load();

      const getParams: LighterWasmCall<'_getApproveIntegratorTransaction'>['params'] = [
        64,
        7,
        2,
        ...approvalCore,
      ];
      await page.send({
        type: 'execute',
        function: '_getApproveIntegratorTransaction',
        params: getParams,
        executeId: 'approve-get',
      });
      const signParams: LighterWasmCall<'_signApproveIntegrator'>['params'] = [
        64,
        `0x${'cd'.repeat(65)}`,
        7,
        2,
        ...approvalCore,
      ];
      await page.send({
        type: 'execute',
        function: '_signApproveIntegrator',
        params: signParams,
        executeId: 'approve-sign',
      });

      expect(page.context._getApproveIntegratorTransaction).toHaveBeenCalledWith(
        ...getParams,
      );
      expect(page.context._signApproveIntegrator).toHaveBeenCalledWith(
        ...signParams,
      );
      expect(page.messages.slice(-2)).toEqual([
        {
          type: 'executeResult',
          executeId: 'approve-get',
          result: { txInfo: 'signed' },
        },
        {
          type: 'executeResult',
          executeId: 'approve-sign',
          result: { txInfo: 'signed' },
        },
      ]);
    });

    it.each([
      [
        'a non-zero spot taker maximum',
        ['_getApproveIntegratorTransaction', [64, 7, 2, integratorAccountIndex, integratorFeeTicks, integratorFeeTicks, 1, 0, approvalExpiry]],
      ],
      [
        'a non-zero spot maker maximum',
        ['_getApproveIntegratorTransaction', [64, 7, 2, integratorAccountIndex, integratorFeeTicks, integratorFeeTicks, 0, 1, approvalExpiry]],
      ],
      [
        'an integrator index of zero',
        ['_getApproveIntegratorTransaction', [64, 7, 2, 0, integratorFeeTicks, integratorFeeTicks, 0, 0, approvalExpiry]],
      ],
      [
        'a missing expiry',
        ['_getApproveIntegratorTransaction', [64, 7, 2, integratorAccountIndex, integratorFeeTicks, integratorFeeTicks, 0, 0]],
      ],
      [
        'a signature that is not a 65 byte hex string',
        ['_signApproveIntegrator', [64, '0xabcd', 7, 2, integratorAccountIndex, integratorFeeTicks, integratorFeeTicks, 0, 0, approvalExpiry]],
      ],
      [
        'a missing signature',
        ['_signApproveIntegrator', [64, 7, 2, integratorAccountIndex, integratorFeeTicks, integratorFeeTicks, 0, 0, approvalExpiry]],
      ],
    ] as const)(
      'rejects %s before signing',
      async (_name, [fn, params]) => {
        const page = createPage();
        await page.load();

        await page.send({
          type: 'execute',
          function: fn,
          params,
          executeId: 'bad-approval',
        });

        expect(page.context[fn]).not.toHaveBeenCalled();
        expect(page.messages.at(-1)).toEqual({
          type: 'executeError',
          executeId: 'bad-approval',
          message: 'Invalid signer parameters',
        });
      },
    );

    it('refuses readiness when an approve-integrator export is missing', async () => {
      const page = createPage(async (context) => {
        installOperations(context);
        delete context._signApproveIntegrator;
        return await new Promise<void>(() => undefined);
      });

      await page.load();

      expect(page.messages).toEqual([
        {
          type: 'initError',
          message: 'Lighter signer runtime did not initialize its operations',
        },
      ]);
    });
  });
});
