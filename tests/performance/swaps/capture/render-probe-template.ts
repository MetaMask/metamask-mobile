export const SWAPS_PERFORMANCE_DIAGNOSTICS_KEY =
  '__SWAPS_PERF_ANALYSIS__' as const;
export const SWAPS_PERFORMANCE_QUOTE_VARIANTS_KEY =
  '__SWAPS_PERF_ANALYSIS_READ_QUOTE_VARIANTS__' as const;

const DIAGNOSTICS_SOURCE = String.raw`import {
  formatChainIdToCaip,
  isNativeAddress,
} from '@metamask/bridge-controller';
import type { fetch as expoFetch } from 'expo/fetch';

export const SWAPS_PERFORMANCE_DIAGNOSTICS_KEY =
  '${SWAPS_PERFORMANCE_DIAGNOSTICS_KEY}' as const;

export type SwapsPerformanceRenderTarget =
  | 'BridgeView'
  | 'BridgeMarketViewContent'
  | 'QuoteDetailsCard'
  | 'SwapsMarketOrderConfirmButton'
  | 'TokenInputArea';

interface SwapsPerformanceRenderEntry {
  count: number;
  timestamps: number[];
}

interface ScenarioInputSnapshot {
  chainId: string;
  isNative: boolean;
  denomination: 'token_amount' | 'fiat_value';
  amount: string | null;
}

interface QuoteVariants {
  connectionWarmup: string;
  immediateFirstQuoteFetch: string;
  yieldAfterFirstQuote: string;
  selectAssetInputCache: string;
}

interface QuoteStreamMilestones {
  headersAt?: number;
  firstQuoteAt?: number;
  matchesScenarioRequest: boolean;
}

interface QuoteStreamEntry {
  timestamp: number;
  method: string;
  host: string;
  path: string;
  status?: number;
  durationMs?: number;
  error?: string;
  quoteStream: QuoteStreamMilestones;
}

interface SwapsPerformanceDiagnosticsRuntime {
  enabled: boolean;
  renders: Partial<
    Record<SwapsPerformanceRenderTarget, SwapsPerformanceRenderEntry>
  >;
  scenarioInput?: ScenarioInputSnapshot | null;
  network: unknown[];
}

declare global {
  // eslint-disable-next-line no-var
  var ${SWAPS_PERFORMANCE_DIAGNOSTICS_KEY}: SwapsPerformanceDiagnosticsRuntime | undefined;
  // eslint-disable-next-line no-var
  var ${SWAPS_PERFORMANCE_QUOTE_VARIANTS_KEY}: (() => QuoteVariants) | undefined;
}

const MAX_RENDER_TIMESTAMPS = 200;
const ETHEREUM_USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

/**
 * Records an opt-in render event for the temporary Swaps analysis runtime.
 *
 * @param target - Stable component label used in the generated artifact.
 */
export function recordSwapsPerformanceRender(
  target: SwapsPerformanceRenderTarget,
): void {
  if (!__DEV__) {
    return;
  }

  const diagnostics = globalThis[SWAPS_PERFORMANCE_DIAGNOSTICS_KEY];
  if (!diagnostics?.enabled) {
    return;
  }

  const entry = diagnostics.renders[target] ?? {
    count: 0,
    timestamps: [],
  };

  entry.count += 1;
  if (entry.timestamps.length < MAX_RENDER_TIMESTAMPS) {
    entry.timestamps.push(Date.now());
  }

  diagnostics.renders[target] = entry;
}

export function recordSwapsPerformanceScenarioInput(
  token: { chainId: string; address: string } | undefined,
  isFiatMode: boolean | undefined,
  amount: string | undefined,
): void {
  const diagnostics = globalThis[SWAPS_PERFORMANCE_DIAGNOSTICS_KEY];
  if (!__DEV__ || !diagnostics?.enabled) {
    return;
  }

  try {
    diagnostics.scenarioInput = token
      ? {
        chainId: formatChainIdToCaip(token.chainId),
        isNative: isNativeAddress(token.address),
        denomination: isFiatMode ? 'fiat_value' : 'token_amount',
        amount: amount ?? null,
      }
      : null;
  } catch {
    diagnostics.scenarioInput = null;
  }
}

export function registerSwapsPerformanceQuoteVariants(
  read: () => QuoteVariants,
): void {
  if (__DEV__) {
    globalThis.${SWAPS_PERFORMANCE_QUOTE_VARIANTS_KEY} = read;
  }
}

// The installed Bridge controller serializes a non-batch request as a GET
// query with decimal chain IDs, address references, and a decimal atomic amount.
// Only the classification survives this check, not any of the request fields.
function classifyQuoteStreamRequest(url: string, method: string) {
  let host = 'unknown';
  let matchesScenarioRequest = false;
  try {
    const parsed = new URL(url);
    host = parsed.host;
    const field = (name: string) => {
      const values = parsed.searchParams.getAll(name);
      return values.length === 1 ? values[0] : undefined;
    };
    const srcAddress = field('srcTokenAddress');
    matchesScenarioRequest =
      method === 'GET' &&
      parsed.pathname.endsWith('/getQuoteStream') &&
      field('srcChainId') === '1' &&
      field('destChainId') === '1' &&
      srcAddress !== undefined &&
      /^0x[0-9a-f]{40}$/i.test(srcAddress) &&
      isNativeAddress(srcAddress) &&
      field('srcTokenAmount') === '1000000000000000000' &&
      field('destTokenAddress')?.toLowerCase() === ETHEREUM_USDC;
  } catch {
    // Capture a non-match if the URL parser cannot classify the wire request.
  }
  return { host, matchesScenarioRequest };
}

// Detect the first complete SSE quote frame, without inspecting its payload.
// Keep only a bounded prefix of an unfinished line across chunk boundaries.
function createFirstQuoteDetector() {
  const decoder = new TextDecoder();
  const maxPrefix = 64;
  let partialLine = '';
  let trailingCR = false;
  let isQuote = false;
  let hasData = false;

  return (bytes: Uint8Array): boolean => {
    const text = decoder.decode(bytes, { stream: true });
    if (!text) {
      return false;
    }
    const lines = (trailingCR && text.startsWith('\n') ? text.slice(1) : text)
      .split(/\r\n|\r|\n/);
    trailingCR = text.endsWith('\r');
    const tail = lines.pop() ?? '';
    for (const fragment of lines) {
      // One extra character distinguishes a truncated event value from 'quote'.
      const line = partialLine + fragment.slice(0, maxPrefix + 1 - partialLine.length);
      partialLine = '';
      if (line === '') {
        if (isQuote && hasData) {
          return true;
        }
        isQuote = false;
        hasData = false;
      } else if (line.startsWith('event:')) {
        isQuote = line.length <= maxPrefix && line.slice(6).trim() === 'quote';
      } else if (line.startsWith('data:')) {
        hasData = true;
      }
    }
    partialLine += tail.slice(0, maxPrefix + 1 - partialLine.length);
    return false;
  };
}

function observeFirstQuote(
  body: ReadableStream<Uint8Array<ArrayBuffer>>,
  diagnostics: SwapsPerformanceDiagnosticsRuntime,
  milestones: QuoteStreamMilestones,
): void {
  const containsQuote = createFirstQuoteDetector();
  const getReader = body.getReader.bind(body);
  body.getReader = ((options?: Parameters<typeof getReader>[0]) => {
    if (options?.mode === 'byob') {
      return getReader({ mode: 'byob' });
    }
    const reader = getReader();
    const read = reader.read;
    const stopObserving = () => {
      // The app may wrap this reader again for Sentry. Leave that wrapper intact.
      if (reader.read === readWithCapture) {
        reader.read = read;
      }
    };
    const readWithCapture = async () => {
      const result = await read.call(reader);
      if (result.done || !diagnostics.enabled || milestones.firstQuoteAt !== undefined) {
        stopObserving();
      } else {
        try {
          if (containsQuote(result.value)) {
            milestones.firstQuoteAt = Date.now();
            stopObserving();
          }
        } catch {
          // A diagnostic failure must not change the app's stream reads.
          stopObserving();
        }
      }
      return result;
    };
    reader.read = readWithCapture;
    return reader;
  }) as typeof body.getReader;
}

export function fetchSwapsPerformanceQuoteStream(
  url: string,
  options: Parameters<typeof expoFetch>[1],
  fetchStream: typeof expoFetch,
): ReturnType<typeof expoFetch> {
  const diagnostics = globalThis[SWAPS_PERFORMANCE_DIAGNOSTICS_KEY];
  if (!__DEV__ || !diagnostics?.enabled) {
    return fetchStream(url, options);
  }

  const method = options?.method?.toUpperCase() ?? 'GET';
  const { host, matchesScenarioRequest } = classifyQuoteStreamRequest(url, method);
  const entry: QuoteStreamEntry = {
    timestamp: Date.now(),
    method,
    host,
    path: '/getQuoteStream',
    quoteStream: { matchesScenarioRequest },
  };
  diagnostics.network.push(entry);
  if (diagnostics.network.length > 1000) {
    diagnostics.network = diagnostics.network.slice(-750);
  }

  return fetchStream(url, options).then(
    (response) => {
      const now = Date.now();
      entry.status = response.status;
      entry.durationMs = now - entry.timestamp;
      entry.quoteStream.headersAt = now;
      try {
        const body = diagnostics.enabled && response.ok ? response.body : null;
        if (body) {
          observeFirstQuote(body, diagnostics, entry.quoteStream);
        }
      } catch {
        // Never fail a quote fetch if the optional observer cannot attach.
      }
      return response;
    },
    (error: unknown) => {
      entry.durationMs = Date.now() - entry.timestamp;
      entry.error = 'Quote stream fetch failed';
      throw error;
    },
  );
}
`;

/** Returns the generated, dev-only Swaps diagnostics helper source. */
export function getRenderProbeSource(): string {
  return DIAGNOSTICS_SOURCE;
}
