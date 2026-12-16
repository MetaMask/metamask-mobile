import { startSpanManual } from '@sentry/react-native';
import { type Scope, type Span, withIsolationScope } from '@sentry/core';
import FilesystemStorage from 'redux-persist-filesystem-storage';

jest.mock('react-native-performance', () => ({
  __esModule: true,
  default: {
    timeOrigin: 1_750_000_000_000,
    now: jest.fn(() => 100),
  },
}));

jest.mock('@sentry/react-native', () => ({
  startSpan: jest.fn(),
  startSpanManual: jest.fn(),
  setMeasurement: jest.fn(),
}));

jest.mock('../../util/startup/preUnlockStartupTelemetry', () => ({
  markPreUnlockMilestone: jest.fn(),
}));

jest.mock('@sentry/core', () => ({
  withIsolationScope: jest.fn(),
  startNewTrace: jest.fn((fn: () => unknown) => fn()),
  SPAN_STATUS_ERROR: 2,
  SPAN_STATUS_OK: 1,
}));

jest.mock('../../store/storage-wrapper', () => ({
  getItem: jest.fn(),
}));

jest.mock('redux-persist-filesystem-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

interface CreatedSpanRecord {
  span: Span;
  end: jest.Mock;
  parentSpan: Span | null | undefined;
  startTime: number | undefined;
  op: string | undefined;
}

describe('getUIStartupSpan', () => {
  const startSpanManualMock = jest.mocked(startSpanManual);
  const withIsolationScopeMock = jest.mocked(withIsolationScope) as jest.Mock;
  const fsGetItemMock = jest.mocked(FilesystemStorage.getItem);

  let getUIStartupSpan: (
    startTime?: number,
  ) => ReturnType<typeof import('./UIStartup').default>;
  let traceModule: typeof import('../../util/trace');
  let preUnlockTelemetryMock: { markPreUnlockMilestone: jest.Mock };
  let createdSpans: Map<string, CreatedSpanRecord[]>;

  const loadFreshModules = () => {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
      traceModule = require('../../util/trace');
      // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
      preUnlockTelemetryMock = require('../../util/startup/preUnlockStartupTelemetry');
      // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
      getUIStartupSpan = require('./UIStartup').default;
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    createdSpans = new Map();

    withIsolationScopeMock.mockImplementation((fn: (arg: Scope) => unknown) =>
      fn({} as Scope),
    );
    startSpanManualMock.mockImplementation((options, fn) => {
      const end = jest.fn();
      const span = {
        end,
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      const existing = createdSpans.get(options.name) ?? [];
      existing.push({
        span,
        end,
        parentSpan: options.parentSpan,
        startTime: options.startTime as number | undefined,
        op: options.op,
      });
      createdSpans.set(options.name, existing);
      return fn(span, () => undefined);
    });
  });

  afterEach(() => {
    if (traceModule) {
      traceModule.endTrace({ name: traceModule.TraceName.UIStartup });
      traceModule.endTrace({ name: traceModule.TraceName.StoreInit });
      traceModule.endTrace({ name: traceModule.TraceName.LoadScripts });
      traceModule.endTrace({
        name: traceModule.TraceName.EngineInitialization,
      });
      traceModule.endTrace({ name: traceModule.TraceName.NavInit });
      traceModule.discardBufferedTraces();
    }
  });

  it('starts UI Startup once with startTime and op when consent is cached and reuses the active span', () => {
    const startTime = 1_750_000_000_050;
    loadFreshModules();
    traceModule.updateCachedConsent(true);

    const first = getUIStartupSpan(startTime);
    const second = getUIStartupSpan();

    const uiStartupSpans = createdSpans.get(traceModule.TraceName.UIStartup);
    expect(uiStartupSpans).toHaveLength(1);
    expect(uiStartupSpans?.[0].startTime).toBe(startTime);
    expect(uiStartupSpans?.[0].op).toBe(traceModule.TraceOperation.UIStartup);
    expect(first).toBe(uiStartupSpans?.[0].span);
    expect(second).toBe(first);
    expect(preUnlockTelemetryMock.markPreUnlockMilestone).toHaveBeenCalledWith(
      'M0',
    );
    expect(preUnlockTelemetryMock.markPreUnlockMilestone).toHaveBeenCalledTimes(
      1,
    );
  });

  it('returns the flushed UI Startup span to subsequent children and reconnects buffered StoreInit for returning opted-in users', async () => {
    fsGetItemMock.mockResolvedValue(
      JSON.stringify({ _persist: { rehydrated: true }, optedIn: true }),
    );
    loadFreshModules();
    const {
      TraceName,
      TraceOperation,
      endTrace,
      flushBufferedTraces,
      hasMetricsConsent,
      trace,
    } = traceModule;

    // 1. Store init runs at module load before consent is cached
    trace({
      name: TraceName.StoreInit,
      parentContext: getUIStartupSpan(),
      parentTraceName: TraceName.UIStartup,
      op: TraceOperation.StoreInit,
    });

    // 2. Returning user consent resolves and buffered startup traces flush
    await hasMetricsConsent();
    await flushBufferedTraces();

    // 3. Subsequent startup children resolve the active UI Startup span
    const loadScriptsParent = getUIStartupSpan(1_750_000_000_050);
    trace({
      name: TraceName.LoadScripts,
      startTime: 1_750_000_000_050,
      parentContext: loadScriptsParent,
      parentTraceName: TraceName.UIStartup,
      op: TraceOperation.LoadScripts,
    });
    endTrace({ name: TraceName.LoadScripts });

    trace({
      name: TraceName.EngineInitialization,
      parentContext: getUIStartupSpan(),
      parentTraceName: TraceName.UIStartup,
      op: TraceOperation.EngineInitialization,
    });
    endTrace({ name: TraceName.EngineInitialization });

    trace({
      name: TraceName.NavInit,
      parentContext: getUIStartupSpan(),
      parentTraceName: TraceName.UIStartup,
      op: TraceOperation.NavInit,
    });
    endTrace({ name: TraceName.NavInit });

    endTrace({ name: TraceName.StoreInit });
    endTrace({ name: TraceName.UIStartup });

    const uiStartupSpans = createdSpans.get(TraceName.UIStartup);
    const storeInit = createdSpans.get(TraceName.StoreInit)?.[0];
    const loadScripts = createdSpans.get(TraceName.LoadScripts)?.[0];
    const engineInit = createdSpans.get(TraceName.EngineInitialization)?.[0];
    const navInit = createdSpans.get(TraceName.NavInit)?.[0];

    expect(uiStartupSpans).toHaveLength(1);
    expect(uiStartupSpans?.[0].end).toHaveBeenCalledTimes(1);
    expect(storeInit?.parentSpan).toBe(uiStartupSpans?.[0].span);
    expect(storeInit?.end).toHaveBeenCalledTimes(1);
    expect(loadScripts?.parentSpan).toBe(uiStartupSpans?.[0].span);
    expect(engineInit?.parentSpan).toBe(uiStartupSpans?.[0].span);
    expect(navInit?.parentSpan).toBe(uiStartupSpans?.[0].span);
  });

  it('replays and links all startup children when consent resolves after UI Startup has already ended', async () => {
    fsGetItemMock.mockResolvedValue(
      JSON.stringify({ _persist: { rehydrated: true }, optedIn: true }),
    );
    loadFreshModules();
    const {
      TraceName,
      TraceOperation,
      endTrace,
      flushBufferedTraces,
      hasMetricsConsent,
      trace,
    } = traceModule;

    // Entire startup sequence runs before consent finishes loading
    trace({
      name: TraceName.StoreInit,
      parentContext: getUIStartupSpan(),
      parentTraceName: TraceName.UIStartup,
      op: TraceOperation.StoreInit,
    });
    trace({
      name: TraceName.LoadScripts,
      startTime: 1_750_000_000_050,
      parentContext: getUIStartupSpan(1_750_000_000_050),
      parentTraceName: TraceName.UIStartup,
      op: TraceOperation.LoadScripts,
    });
    endTrace({ name: TraceName.LoadScripts });
    endTrace({ name: TraceName.StoreInit });
    endTrace({ name: TraceName.UIStartup });

    await hasMetricsConsent();
    await flushBufferedTraces();

    const uiStartupSpans = createdSpans.get(TraceName.UIStartup);
    const storeInit = createdSpans.get(TraceName.StoreInit)?.[0];
    const loadScripts = createdSpans.get(TraceName.LoadScripts)?.[0];

    expect(uiStartupSpans).toHaveLength(1);
    expect(uiStartupSpans?.[0].end).toHaveBeenCalledTimes(1);
    expect(storeInit?.parentSpan).toBe(uiStartupSpans?.[0].span);
    expect(loadScripts?.parentSpan).toBe(uiStartupSpans?.[0].span);
  });

  it('does not create Sentry spans or duplicate buffered UI Startup starts when consent is denied', async () => {
    fsGetItemMock.mockResolvedValue(
      JSON.stringify({ _persist: { rehydrated: true }, optedIn: false }),
    );
    loadFreshModules();
    const {
      TraceName,
      TraceOperation,
      endTrace,
      flushBufferedTraces,
      hasMetricsConsent,
      trace,
    } = traceModule;

    expect(getUIStartupSpan()).toBeUndefined();
    const hasConsent = await hasMetricsConsent();

    expect(hasConsent).toBe(false);
    expect(getUIStartupSpan(1_750_000_000_050)).toBeUndefined();
    expect(getUIStartupSpan()).toBeUndefined();
    trace({
      name: TraceName.LoadScripts,
      parentContext: getUIStartupSpan(),
      parentTraceName: TraceName.UIStartup,
      op: TraceOperation.LoadScripts,
    });
    endTrace({ name: TraceName.LoadScripts });
    endTrace({ name: TraceName.UIStartup });

    expect(startSpanManualMock).not.toHaveBeenCalled();

    // If the user later opts in via OptinMetrics, only a single UI Startup span was buffered
    traceModule.updateCachedConsent(true);
    await flushBufferedTraces();

    expect(createdSpans.get(TraceName.UIStartup)).toHaveLength(1);
  });

  it('returns undefined without restarting UI Startup after it has ended', () => {
    loadFreshModules();
    traceModule.updateCachedConsent(true);

    const first = getUIStartupSpan();
    traceModule.endTrace({ name: traceModule.TraceName.UIStartup });
    const afterEnd = getUIStartupSpan();

    expect(first).toBeDefined();
    expect(afterEnd).toBeUndefined();
    expect(createdSpans.get(traceModule.TraceName.UIStartup)).toHaveLength(1);
  });
});
