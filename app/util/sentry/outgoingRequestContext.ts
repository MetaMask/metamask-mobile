import {
  getActiveSpan,
  startNewTrace,
  startSpan,
  type Span,
} from '@sentry/core';
import NavigationService from '../../core/NavigationService';
import { toNavigationTelemetryRouteName } from '../navigationTelemetryRouteName';

/**
 * Attributes added to every `http.client` span when the request starts.
 *
 * `route.name` is the focused screen. `connection_type` is the NetInfo type
 * (wifi, cellular, none, …). Both are read at `fetch` time, which is when
 * Sentry parents the span. Reading them later, when the span is sent, would
 * record wherever the user had navigated in the meantime.
 */
export const OUTGOING_REQUEST_ROUTE_ATTRIBUTE = 'route.name';
export const OUTGOING_REQUEST_CONNECTION_ATTRIBUTE = 'connection_type';

interface ConnectionState {
  type?: string | null;
}

interface ConnectionSource {
  addEventListener: (listener: (state: ConnectionState) => void) => () => void;
  fetch: () => Promise<ConnectionState>;
}

export interface OutgoingRequestSpanClient {
  on: (
    hook: 'beforeOutgoingRequestSpan',
    callback: (span: Span) => void,
  ) => () => void;
}

interface OutgoingRequestContext {
  routeName?: string;
  connectionType?: string;
}

let annotatedClients = new WeakSet<object>();
let connectionListenerStarted = false;
let connectionType: string | undefined;
let fetchParentInstalled = false;
let originalFetch: typeof fetch | undefined;

/**
 * Clears module state. Test-only.
 */
export function resetOutgoingRequestAnnotationForTesting(): void {
  annotatedClients = new WeakSet();
  connectionListenerStarted = false;
  connectionType = undefined;
  fetchParentInstalled = false;
  if (originalFetch) {
    global.fetch = originalFetch;
    originalFetch = undefined;
  }
}

export function annotateOutgoingRequestSpan(
  span: Span,
  context: OutgoingRequestContext,
): void {
  if (context.routeName) {
    span.setAttribute(OUTGOING_REQUEST_ROUTE_ATTRIBUTE, context.routeName);
  }
  if (context.connectionType) {
    span.setAttribute(
      OUTGOING_REQUEST_CONNECTION_ATTRIBUTE,
      context.connectionType,
    );
  }
}

/**
 * Subscribes once per Sentry client. The callback runs inside the SDK's fetch
 * and XHR hooks, before the request is sent.
 */
export function registerOutgoingRequestAnnotation(
  client: OutgoingRequestSpanClient,
): void {
  if (annotatedClients.has(client)) {
    return;
  }
  annotatedClients.add(client);
  ensureConnectionListener();

  client.on('beforeOutgoingRequestSpan', (span) => {
    try {
      annotateOutgoingRequestSpan(span, {
        routeName: readRouteName(),
        connectionType,
      });
    } catch {
      // Annotation must not change the request.
    }
  });
}

/**
 * Gives a nitro-fetch call a root span when nothing else is tracing.
 *
 * Sentry only sends an `http.client` span while another span is active. The
 * navigation span closes about a second after the screen settles, so later
 * requests were discarded. This parent stays open until that one response
 * finishes. Its op is `http.request` so the child `http.client` span remains
 * the single row in a request table.
 */
export function installStandaloneOutgoingFetchSpan(): void {
  if (fetchParentInstalled || typeof global.fetch !== 'function') {
    return;
  }

  const wrappedFetch = global.fetch.bind(global);
  originalFetch = global.fetch;
  fetchParentInstalled = true;

  global.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    try {
      if (getActiveSpan()) {
        return wrappedFetch(input, init);
      }

      const { method, url } = describeOutgoingFetch(input, init);
      if (isNetInfoReachabilityUrl(url)) {
        // https://clients3.google.com/generate_204 is the URL that
        // @react-native-community/netinfo requests to detect connectivity: it
        // runs a periodic reachability ping (every 5-60 s) to tell whether the
        // internet is actually reachable, not just whether a network is up.
        // Those pings are background housekeeping, not user activity, so they
        // must not start a root span. Otherwise each one is filed under the
        // last screen's trace (e.g. Onboarding) as an unrelated transaction.
        return wrappedFetch(input, init);
      }

      // startNewTrace gives each background request its own trace ID. Without
      // it the root span inherits the last screen's trace (e.g. ChoosePassword)
      // and every later request piles into that one trace.
      //
      // The callback returns an object rather than the fetch promise. An async
      // callback would hand back a new promise, and a synchronous failure to
      // start the span would become a rejection instead of reaching the catch
      // below, so the request would fail rather than fall back to plain fetch.
      return startNewTrace(() => ({
        response: startSpan(
          {
            name: url ? `${method} ${url}` : method,
            op: 'http.request',
          },
          (span) => {
            annotateOutgoingRequestSpan(span, {
              routeName: readRouteName(),
              connectionType,
            });
            return wrappedFetch(input, init).then((response) => {
              span.setAttribute('http.response.status_code', response.status);
              return response;
            });
          },
        ),
      })).response;
    } catch {
      return wrappedFetch(input, init);
    }
  }) as typeof fetch;
}

/**
 * True for NetInfo's internet-reachability ping
 * (`https://clients3.google.com/generate_204`). Matches on host and path so
 * unrelated URLs that merely contain the string are still traced.
 */
export function isNetInfoReachabilityUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'clients3.google.com' &&
      parsed.pathname === '/generate_204'
    );
  } catch {
    return false;
  }
}

function describeOutgoingFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): { method: string; url: string } {
  const requestMethod =
    typeof Request !== 'undefined' && input instanceof Request
      ? input.method
      : undefined;
  const method = (init?.method ?? requestMethod ?? 'GET').toUpperCase();

  if (typeof input === 'string') {
    return { method, url: input };
  }
  if (input instanceof URL) {
    return { method, url: input.toString() };
  }
  if (typeof Request !== 'undefined' && input instanceof Request) {
    return { method, url: input.url };
  }
  return { method, url: '' };
}

function readRouteName(): string | undefined {
  try {
    const name = NavigationService.getCurrentRoute()?.name;
    return typeof name === 'string' && name.length > 0
      ? toNavigationTelemetryRouteName(name)
      : undefined;
  } catch {
    return undefined;
  }
}

function ensureConnectionListener(): void {
  if (connectionListenerStarted) {
    return;
  }
  connectionListenerStarted = true;

  const source = loadConnectionSource();
  if (!source) {
    return;
  }

  try {
    source.addEventListener((state) => {
      rememberConnectionType(state?.type);
    });
    void source
      .fetch()
      .then((state) => {
        rememberConnectionType(state?.type);
      })
      .catch(() => undefined);
  } catch {
    // Connection type is optional context.
  }
}

function loadConnectionSource(): ConnectionSource | undefined {
  try {
    // Loaded lazily so Sentry setup does not import the native module unless
    // a client is actually being annotated.
    // eslint-disable-next-line @typescript-eslint/no-require-imports, import-x/no-commonjs
    return require('@react-native-community/netinfo')
      .default as ConnectionSource;
  } catch {
    return undefined;
  }
}

function rememberConnectionType(type: string | null | undefined): void {
  if (typeof type === 'string' && type.length > 0 && type !== 'unknown') {
    connectionType = type;
  }
}
