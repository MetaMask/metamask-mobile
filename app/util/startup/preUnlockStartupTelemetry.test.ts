import {
  annotateTraceByRequest,
  endTrace,
  getPerformanceTimestamp,
  getTraceContext,
  setTraceMeasurement,
  trace,
  TraceName,
  TraceOperation,
} from '../trace';
import Performance from '../../core/Performance/Performance';
import {
  completePreUnlockWalletInit,
  endPreUnlockPersistGather,
  getPreUnlockTelemetryTestState,
  markPreUnlockEngineConstructorEnd,
  markPreUnlockInitializeControllersEnd,
  recordPreUnlockControllersGateOpen,
  recordPreUnlockLoginVisible,
  recordPreUnlockPersistControllerLoad,
  resetPreUnlockStartupTelemetryForTests,
  startPreUnlockPersistGather,
  startPreUnlockWalletInit,
  tracePreUnlockEngineSubscriptions,
  tracePreUnlockInitFunction,
  utf8ByteLength,
  getPreUnlockProcessStartEpochMs,
  markPreUnlockMilestone,
} from './preUnlockStartupTelemetry';

jest.mock('../trace', () => {
  const actual = jest.requireActual('../trace');
  return {
    ...actual,
    trace: jest.fn(actual.trace),
    endTrace: jest.fn(actual.endTrace),
    getPerformanceTimestamp: jest.fn(actual.getPerformanceTimestamp),
    annotateTraceByRequest: jest.fn(),
    getTraceContext: jest.fn(),
    setTraceMeasurement: jest.fn(),
  };
});

jest.mock('../../core/Performance/Performance', () => ({
  __esModule: true,
  default: { appLaunchTime: undefined as number | undefined },
}));

describe('preUnlockStartupTelemetry', () => {
  beforeEach(() => {
    resetPreUnlockStartupTelemetryForTests();
    jest.clearAllMocks();
    jest.mocked(getTraceContext).mockReset();
    (global as unknown as { __DEV__: boolean }).__DEV__ = true;
    (Performance as { appLaunchTime: number | undefined }).appLaunchTime =
      undefined;
  });

  describe('utf8ByteLength', () => {
    it('returns UTF-8 byte length for ASCII', () => {
      expect(utf8ByteLength('persist')).toBe(7);
    });

    it('counts multibyte code points', () => {
      expect(utf8ByteLength('é')).toBeGreaterThan(1);
    });
  });

  describe('getPreUnlockProcessStartEpochMs', () => {
    it('prefers native app launch time when available', () => {
      Performance.appLaunchTime = 1_700_000_000_000;

      expect(getPreUnlockProcessStartEpochMs()).toBe(1_700_000_000_000);
    });

    it('falls back to performance timestamp once when launch time is unknown', () => {
      jest.mocked(getPerformanceTimestamp).mockReturnValue(99);

      expect(getPreUnlockProcessStartEpochMs()).toBe(99);
      expect(getPreUnlockProcessStartEpochMs()).toBe(99);
    });
  });

  describe('recordPreUnlockPersistControllerLoad', () => {
    it('emits child span with bytes and parse_ms tags', () => {
      recordPreUnlockPersistControllerLoad('KeyringController', {
        bytes: 4096,
        parseMs: 12.5,
        hadFile: true,
      });

      expect(trace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.PreUnlockPersistControllerLoad,
          id: 'KeyringController',
          op: TraceOperation.PreUnlockPersistControllerLoad,
          tags: expect.objectContaining({
            controller: 'KeyringController',
            bytes: 4096,
            parse_ms: 12.5,
            had_file: true,
          }),
        }),
      );
      expect(endTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.PreUnlockPersistControllerLoad,
          id: 'KeyringController',
        }),
      );
    });
  });

  describe('markPreUnlockMilestone', () => {
    it('annotates UIStartup with milestone duration', () => {
      Performance.appLaunchTime = 1_000;
      jest.mocked(getPerformanceTimestamp).mockReturnValue(1_250);

      markPreUnlockMilestone('M1');

      expect(annotateTraceByRequest).toHaveBeenCalledWith(
        { name: TraceName.UIStartup },
        { 'pre_unlock.milestone.M1_ms': 250 },
      );
    });
  });

  describe('persist gather', () => {
    it('opens the gather span at M3 and closes it on error path', () => {
      Performance.appLaunchTime = 1_000;
      jest.mocked(getPerformanceTimestamp).mockReturnValue(1_250);

      startPreUnlockPersistGather();
      endPreUnlockPersistGather();

      expect(trace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.PreUnlockPersistGather,
          op: TraceOperation.PreUnlockPersistGather,
        }),
      );
      expect(annotateTraceByRequest).toHaveBeenCalledWith(
        { name: TraceName.UIStartup },
        { 'pre_unlock.milestone.M3_ms': 250 },
      );
      expect(endTrace).toHaveBeenCalledWith({
        name: TraceName.PreUnlockPersistGather,
        id: 'default',
      });
    });
  });

  describe('wallet.init', () => {
    it('records the wallet span until settled and marks it pending at the gate', () => {
      Performance.appLaunchTime = 1_000;
      jest.mocked(getPerformanceTimestamp).mockReturnValue(1_250);
      jest
        .mocked(getTraceContext)
        .mockImplementation((request) =>
          request.name === TraceName.PreUnlockWalletInit
            ? ({ name: request.name } as never)
            : undefined,
        );
      const memoryPerformance = globalThis.performance as unknown as {
        memory?: { usedJSHeapSize?: number };
      };
      memoryPerformance.memory = { usedJSHeapSize: 73_000_000 };

      startPreUnlockWalletInit();
      recordPreUnlockControllersGateOpen();

      expect(trace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.PreUnlockWalletInit,
          op: TraceOperation.PreUnlockWalletInit,
        }),
      );
      expect(trace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.PreUnlockControllersGate,
          tags: expect.objectContaining({
            wallet_init_settled_at_gate: false,
            heap_bytes_at_gate: 73_000_000,
          }),
        }),
      );
      expect(setTraceMeasurement).toHaveBeenCalledWith(
        {
          name: TraceName.PreUnlockControllersGate,
          id: 'default',
        },
        'pre_unlock.controllers_gate_ms',
        250,
        'millisecond',
      );
      expect(setTraceMeasurement).toHaveBeenCalledWith(
        {
          name: TraceName.PreUnlockControllersGate,
          id: 'default',
        },
        'pre_unlock.heap_bytes_at_gate',
        73_000_000,
        'byte',
      );
      delete memoryPerformance.memory;
    });

    it('closes the wallet span with settled count and reports settled at the gate', () => {
      Performance.appLaunchTime = 1_000;
      jest.mocked(getPerformanceTimestamp).mockReturnValue(1_250);
      jest.mocked(getTraceContext).mockReturnValue(undefined);

      startPreUnlockWalletInit();
      completePreUnlockWalletInit(1);
      recordPreUnlockControllersGateOpen();

      expect(endTrace).toHaveBeenCalledWith({
        name: TraceName.PreUnlockWalletInit,
        id: 'default',
        data: { settled: 1 },
      });
      expect(trace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.PreUnlockControllersGate,
          tags: expect.objectContaining({
            wallet_init_settled_at_gate: true,
          }),
        }),
      );
    });
  });

  describe('engine subscriptions', () => {
    it('wraps controller wiring in a child span when the parent exists', () => {
      const parent = { name: TraceName.EngineInitialization } as never;
      jest.mocked(getTraceContext).mockReturnValue(parent);

      const result = tracePreUnlockEngineSubscriptions(() => 42);

      expect(result).toBe(42);
      expect(trace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.PreUnlockEngineSubscriptions,
          op: TraceOperation.PreUnlockEngineSubscriptions,
          parentContext: parent,
        }),
        expect.any(Function),
      );
    });

    it('runs controller wiring without a span when the parent is unavailable', () => {
      jest.mocked(getTraceContext).mockReturnValue(undefined);

      expect(tracePreUnlockEngineSubscriptions(() => 42)).toBe(42);
      expect(trace).not.toHaveBeenCalled();
    });
  });

  describe('init functions', () => {
    it('returns the init result and wraps it in a span', () => {
      jest
        .mocked(getTraceContext)
        .mockReturnValue({ name: TraceName.EngineInitialization } as never);

      const result = tracePreUnlockInitFunction('ExampleController', () => 7);

      expect(result).toBe(7);
      expect(trace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.PreUnlockEngineInitFunction,
          id: 'ExampleController',
          op: TraceOperation.PreUnlockEngineInitFunction,
          tags: { init_function: 'ExampleController' },
        }),
        expect.any(Function),
      );
    });
  });

  describe('M4 and M5', () => {
    it('marks the engine constructor end milestone', () => {
      Performance.appLaunchTime = 1_000;
      jest.mocked(getPerformanceTimestamp).mockReturnValue(1_250);

      markPreUnlockEngineConstructorEnd();

      expect(annotateTraceByRequest).toHaveBeenCalledWith(
        { name: TraceName.UIStartup },
        { 'pre_unlock.milestone.M4_ms': 250 },
      );
    });

    it('marks the initialize controllers end milestone', () => {
      Performance.appLaunchTime = 1_000;
      jest.mocked(getPerformanceTimestamp).mockReturnValue(1_250);

      markPreUnlockInitializeControllersEnd();

      expect(annotateTraceByRequest).toHaveBeenCalledWith(
        { name: TraceName.UIStartup },
        { 'pre_unlock.milestone.M5_ms': 250 },
      );
    });
  });

  describe('recordPreUnlockLoginVisible', () => {
    it('logs milestones and init function durations in dev', () => {
      const infoSpy = jest.spyOn(console, 'info').mockImplementation();
      const devGlobal = global as unknown as { __DEV__: boolean };
      devGlobal.__DEV__ = true;
      Performance.appLaunchTime = 1_000;
      jest.mocked(getPerformanceTimestamp).mockReturnValue(1_250);

      const result = tracePreUnlockInitFunction('ExampleController', () => 7);
      recordPreUnlockLoginVisible();
      devGlobal.__DEV__ = false;

      const summary = JSON.parse(
        String(infoSpy.mock.calls[0][0]).replace(
          '[pre-unlock telemetry] summary ',
          '',
        ),
      );
      expect(result).toBe(7);
      expect(summary.milestones.M7.ms).toBe(250);
      expect(summary.init_functions.count).toBe(1);
      expect(summary.init_functions.top[0][0]).toBe('ExampleController');
      infoSpy.mockRestore();
    });

    it('does not collect dev persist rows or log the dev summary in release builds', () => {
      const infoSpy = jest.spyOn(console, 'info').mockImplementation();
      const devGlobal = global as unknown as { __DEV__: boolean };
      devGlobal.__DEV__ = false;
      Performance.appLaunchTime = 1_000;
      jest.mocked(getPerformanceTimestamp).mockReturnValue(1_250);

      startPreUnlockPersistGather();
      recordPreUnlockPersistControllerLoad('ExampleController', {
        bytes: 128,
        parseMs: 2,
        hadFile: true,
      });
      endPreUnlockPersistGather();
      recordPreUnlockLoginVisible();

      expect(getPreUnlockTelemetryTestState().devPersistRows).toEqual([]);
      expect(infoSpy).not.toHaveBeenCalled();
      infoSpy.mockRestore();
    });
  });
});
