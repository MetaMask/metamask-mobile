import type { RuntimeCapture } from '../capture/hermes-collector';

const DEFAULT_METRO_PORT = 8081;
const MAX_PORT = 65_535;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function extractTextForTestId(output: unknown, testId: string): string | null {
  if (Array.isArray(output)) {
    for (const value of output) {
      const text = extractTextForTestId(value, testId);
      if (text !== null) {
        return text;
      }
    }
    return null;
  }

  if (!isRecord(output)) {
    return null;
  }

  if (output.testId === testId && typeof output.text === 'string') {
    return output.text;
  }

  for (const value of Object.values(output)) {
    const text = extractTextForTestId(value, testId);
    if (text !== null) {
      return text;
    }
  }
  return null;
}

export function extractInteractionText(
  output: unknown,
  testId?: string,
): string | null {
  if (testId) {
    const targetText = extractTextForTestId(output, testId);
    if (targetText !== null) {
      return targetText;
    }
  }

  if (typeof output === 'string') {
    return output;
  }
  if (!isRecord(output)) {
    return null;
  }

  for (const key of ['text', 'value', 'result']) {
    const text = extractInteractionText(output[key]);
    if (text !== null) {
      return text;
    }
  }
  return null;
}

interface ScreenBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

function readBounds(value: unknown): ScreenBounds | null {
  if (!isRecord(value)) return null;
  const { x, y, width, height } = value;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return { x, y, width, height };
}

function getA11yNodes(output: unknown): readonly unknown[] {
  return isRecord(output) &&
    isRecord(output.a11y) &&
    Array.isArray(output.a11y.nodes)
    ? output.a11y.nodes
    : [];
}

export function getScreenBounds(
  output: unknown,
  testId?: string,
): ScreenBounds | null {
  const nodes = getA11yNodes(output);
  for (const node of nodes) {
    if (!isRecord(node)) continue;
    if (
      testId === undefined
        ? node.role === 'Application'
        : node.testId === testId
    ) {
      const bounds = readBounds(node.bounds);
      if (bounds) return bounds;
    }
  }
  // The newer idb complete tree labels its application root "Other".
  const [root] = nodes;
  if (testId === undefined && isRecord(root) && root.role === 'Other') {
    const bounds = readBounds(root.bounds);
    if (bounds?.x === 0 && bounds.y === 0) return bounds;
  }
  return null;
}

function isCenterInside(target: ScreenBounds, viewport: ScreenBounds): boolean {
  const x = target.x + target.width / 2;
  const y = target.y + target.height / 2;
  return (
    x >= viewport.x &&
    x < viewport.x + viewport.width &&
    y >= viewport.y &&
    y < viewport.y + viewport.height
  );
}

export function findVisibleTestId(
  output: unknown,
  testIds: readonly string[],
): string | null {
  const viewport = getScreenBounds(output);
  if (!viewport) return null;
  return (
    testIds.find((testId) => {
      const bounds = getScreenBounds(output, testId);
      return bounds !== null && isCenterInside(bounds, viewport);
    }) ?? null
  );
}

function findUniqueElement(
  output: unknown,
  matches: (node: Record<string, unknown>, bounds: ScreenBounds) => boolean,
): { ref: string; bounds: ScreenBounds } | null {
  let match: { ref: string; bounds: ScreenBounds } | null = null;
  for (const node of getA11yNodes(output)) {
    if (!isRecord(node) || typeof node.ref !== 'string' || !node.ref) continue;
    const bounds = readBounds(node.bounds);
    if (bounds && matches(node, bounds)) {
      if (match !== null) return null;
      match = { ref: node.ref, bounds };
    }
  }
  return match;
}

export function findVisibleRefAbove(
  output: unknown,
  testId: string,
  anchorTestId: string,
): string | null {
  const viewport = getScreenBounds(output);
  const anchor = getScreenBounds(output, anchorTestId);
  if (!viewport || !anchor || !isCenterInside(anchor, viewport)) return null;

  const match = findUniqueElement(
    output,
    (node, bounds) =>
      node.testId === testId &&
      bounds.y + bounds.height <= anchor.y &&
      isCenterInside(bounds, viewport),
  );
  return match?.ref ?? null;
}

export function findButtonByLabel(
  output: unknown,
  label: string,
  { includeOffscreen = false } = {},
): { ref: string; bounds: ScreenBounds } | null {
  const viewport = getScreenBounds(output);
  if (!viewport) return null;

  return findUniqueElement(
    output,
    (node, bounds) =>
      node.role === 'Button' &&
      node.name === label &&
      (includeOffscreen || isCenterInside(bounds, viewport)),
  );
}

interface RunFinalization<Capture> {
  failure: string | null;
  drain?: () => Capture;
  screenshot?: () => void;
  validate?: (capture: Capture) => void;
  restore?: () => Promise<void>;
  writeArtifact: (capture: Capture | null, failure: string | null) => void;
  cleanupSession?: () => void;
  describeError: (error: unknown) => string;
  log: (message: string) => void;
}

export function captureBefore(
  capture: RuntimeCapture,
  cutoff: number,
): RuntimeCapture {
  const renders = Object.fromEntries(
    Object.entries(capture.renders).map(([name, entry]) => {
      if (entry.count !== entry.timestamps.length) {
        throw new Error(
          `Cannot bound ${name} renders to the first quote: timestamps overflowed.`,
        );
      }
      const timestamps = entry.timestamps.filter(
        (timestamp) => timestamp < cutoff,
      );
      return [name, { count: timestamps.length, timestamps }];
    }),
  );
  const network = capture.network
    .filter((entry) => entry.timestamp < cutoff)
    .map((entry) => {
      const { durationMs, status, error, quoteStream, ...request } = entry;
      const settled =
        durationMs !== undefined && entry.timestamp + durationMs < cutoff;
      return {
        ...request,
        ...(settled ? { durationMs, status, error } : {}),
        ...(quoteStream
          ? {
              quoteStream: {
                matchesScenarioRequest: quoteStream.matchesScenarioRequest,
                ...(quoteStream.headersAt !== undefined &&
                quoteStream.headersAt < cutoff
                  ? { headersAt: quoteStream.headersAt }
                  : {}),
                ...(quoteStream.firstQuoteAt !== undefined &&
                quoteStream.firstQuoteAt < cutoff
                  ? { firstQuoteAt: quoteStream.firstQuoteAt }
                  : {}),
              },
            }
          : {}),
      };
    });
  return {
    ...capture,
    renders,
    network,
    markers: capture.markers.filter((marker) => marker.timestamp < cutoff),
    console: capture.console.filter((entry) => entry.timestamp < cutoff),
  };
}

/**
 * The run's first failure never prevents evidence collection or app cleanup.
 */
export async function finalizeRun<Capture>({
  failure,
  drain,
  screenshot,
  validate,
  restore,
  writeArtifact,
  cleanupSession,
  describeError,
  log,
}: RunFinalization<Capture>): Promise<void> {
  let capture: Capture | null = null;
  let failureDetail = failure;
  function recordFailure(message: string): void {
    failureDetail = failureDetail ? `${failureDetail} ${message}` : message;
    log(message);
  }
  try {
    try {
      if (drain) capture = drain();
    } catch (error) {
      recordFailure(`Diagnostics drain failed: ${describeError(error)}`);
    }
    try {
      screenshot?.();
    } catch (error) {
      recordFailure(`Screenshot failed: ${describeError(error)}`);
    }
    if (capture !== null && !failureDetail) {
      try {
        validate?.(capture);
      } catch (error) {
        recordFailure(`Quote validation failed: ${describeError(error)}`);
      }
    }
    try {
      await restore?.();
    } catch (error) {
      recordFailure(
        `App-state restoration failed: ${describeError(error)}. The next run may not start from clean Swaps state.`,
      );
    }
  } finally {
    try {
      cleanupSession?.();
    } catch (error) {
      recordFailure(`mm session cleanup failed: ${describeError(error)}`);
    }
  }
  try {
    writeArtifact(capture, failureDetail);
  } catch (error) {
    recordFailure(`Could not write artifact: ${describeError(error)}`);
  }
  if (failureDetail) throw new Error(failureDetail);
}

export function parseMetroPort(argv: string[]): number {
  const flagIndex = argv.indexOf('--metro-port');
  if (flagIndex === -1) {
    return DEFAULT_METRO_PORT;
  }

  const value = Number(argv[flagIndex + 1]);
  if (!Number.isInteger(value) || value <= 0 || value > MAX_PORT) {
    throw new Error('--metro-port must be an integer between 1 and 65535');
  }
  return value;
}

export function requireSessionMetroPort(
  output: unknown,
  requested: number,
): void {
  const port = isRecord(output) ? output.sessionMetroPort : undefined;
  if (
    typeof port !== 'number' ||
    !Number.isInteger(port) ||
    port <= 0 ||
    port > MAX_PORT
  ) {
    throw new Error('Could not verify the active mm session’s Metro port.');
  }
  if (port !== requested) {
    throw new Error(
      `The active mm session uses Metro port ${port}, but the run requested ${requested}. Use --metro-port ${port} or relaunch mm on ${requested}.`,
    );
  }
}

export function formatMmSessionSetupCommand(metroPort: number): string {
  return `yarn mm launch --metro-port ${metroPort}`;
}

export function requireBootedIosSession(
  targets: unknown,
  simulatorList: unknown,
): void {
  const deviceId = isRecord(targets) ? targets.deviceId : undefined;
  const devices = isRecord(simulatorList) ? simulatorList.devices : undefined;
  const matches =
    typeof deviceId === 'string' &&
    isRecord(devices) &&
    Object.entries(devices).some(
      ([runtime, entries]) =>
        runtime.startsWith('com.apple.CoreSimulator.SimRuntime.iOS-') &&
        Array.isArray(entries) &&
        entries.some(
          (entry) =>
            isRecord(entry) &&
            entry.state === 'Booted' &&
            entry.udid === deviceId,
        ),
    );
  if (!matches) {
    throw new Error(
      'The active mm session does not match a booted iOS simulator. Relaunch mm on the intended iOS simulator before running Swaps performance.',
    );
  }
}
