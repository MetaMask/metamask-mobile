import { createLogger, LogLevel } from '../framework/logger.ts';

/**
 * Opt-in MockServer / Sentinel diagnostics for Appium smoke.
 * Enable with `E2E_MOCK_REQUEST_LOG=1` (default off).
 */
export const MOCK_REQUEST_LOG_ENV = 'E2E_MOCK_REQUEST_LOG';

const logger = createLogger({
  name: 'MockRequestLog',
  level: LogLevel.INFO,
});

export interface MockRequestLogEntry {
  method: string;
  url: string;
  matched: boolean;
  jsonRpcMethod?: string;
}

export interface SentinelMockDiagnostics {
  hits: number;
  simulationHits: number;
  relayHits: number;
  lastHadTokenFees: boolean | null;
  lastJsonRpcMethod?: string;
}

let sentinelDiagnostics: SentinelMockDiagnostics = {
  hits: 0,
  simulationHits: 0,
  relayHits: 0,
  lastHadTokenFees: null,
};

export function isMockRequestLogEnabled(): boolean {
  return process.env[MOCK_REQUEST_LOG_ENV] === '1';
}

export function resetSentinelMockDiagnostics(): void {
  sentinelDiagnostics = {
    hits: 0,
    simulationHits: 0,
    relayHits: 0,
    lastHadTokenFees: null,
  };
}

export function getSentinelMockDiagnostics(): SentinelMockDiagnostics {
  return { ...sentinelDiagnostics };
}

/**
 * Record a Polygon TX Sentinel mock callback (simulation or relay).
 * No-op unless {@link isMockRequestLogEnabled}.
 */
export function recordSentinelMockHit(options: {
  jsonRpcMethod?: string;
  hasTokenFees: boolean;
}): void {
  if (!isMockRequestLogEnabled()) {
    return;
  }

  sentinelDiagnostics.hits += 1;
  sentinelDiagnostics.lastJsonRpcMethod = options.jsonRpcMethod;
  sentinelDiagnostics.lastHadTokenFees = options.hasTokenFees;

  if (options.jsonRpcMethod === 'eth_sendRelayTransaction') {
    sentinelDiagnostics.relayHits += 1;
  } else {
    sentinelDiagnostics.simulationHits += 1;
  }
}

export function logMockRequest(entry: MockRequestLogEntry): void {
  if (!isMockRequestLogEnabled()) {
    return;
  }

  const timestamp = new Date().toISOString();
  const rpc = entry.jsonRpcMethod ? ` rpc=${entry.jsonRpcMethod}` : '';
  const match = entry.matched ? 'matched' : 'unmatched';
  logger.info(`[${timestamp}] ${entry.method} ${entry.url} ${match}${rpc}`);
}

/**
 * Compact pre-confirm summary of Sentinel mock hits for Predict withdraw.
 * Non-failing; no-op unless {@link isMockRequestLogEnabled}.
 */
export function logSentinelMockDiagnosticsBeforeConfirm(): void {
  if (!isMockRequestLogEnabled()) {
    return;
  }

  const diag = getSentinelMockDiagnostics();
  logger.info(
    [
      'Predict withdraw sentinel mock before confirm:',
      `hits=${diag.hits}`,
      `simulation=${diag.simulationHits}`,
      `relay=${diag.relayHits}`,
      `lastRpc=${diag.lastJsonRpcMethod ?? 'none'}`,
      `lastHadTokenFees=${diag.lastHadTokenFees}`,
    ].join(' '),
  );
}

export function extractJsonRpcMethod(
  bodyText: string | undefined,
): string | undefined {
  if (!bodyText) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(bodyText) as { method?: unknown };
    return typeof parsed.method === 'string' ? parsed.method : undefined;
  } catch {
    return undefined;
  }
}
