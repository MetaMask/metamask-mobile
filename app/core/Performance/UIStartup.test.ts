// eslint-disable-next-line import-x/no-namespace
import * as traceObj from '../../util/trace';

jest.mock('../../util/trace', () => ({
  trace: jest.fn(),
  getTraceContext: jest.fn(),
  TraceName: {
    UIStartup: 'UIStartup',
  },
  TraceOperation: {
    UIStartup: 'ui.startup',
  },
}));

describe('getUIStartupSpan', () => {
  let getUIStartupSpan: (startTime?: number) => traceObj.TraceContext;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
      getUIStartupSpan = require('./UIStartup').default;
    });
  });

  it('should call trace with correct parameters on the first call', () => {
    const startTime = 12345;

    getUIStartupSpan(startTime);

    expect(traceObj.trace).toHaveBeenCalledWith({
      name: traceObj.TraceName.UIStartup,
      startTime,
      op: traceObj.TraceOperation.UIStartup,
      forceTransaction: true,
    });
  });

  it('returns the span trace() creates on the first call', () => {
    const liveSpan = { name: 'live' } as unknown as traceObj.TraceContext;
    jest.mocked(traceObj.trace).mockReturnValue(liveSpan);

    expect(getUIStartupSpan(12345)).toBe(liveSpan);
  });

  it('does not start UI Startup again on later calls', () => {
    getUIStartupSpan(12345);
    getUIStartupSpan();
    getUIStartupSpan();

    expect(traceObj.trace).toHaveBeenCalledTimes(1);
  });

  it('resolves the live span on later calls after the first start was buffered', () => {
    // Before consent is known trace() buffers the start and returns undefined.
    jest.mocked(traceObj.trace).mockReturnValue(undefined);
    const flushedSpan = { name: 'flushed' } as unknown as traceObj.TraceContext;

    expect(getUIStartupSpan(12345)).toBeUndefined();

    // After the buffer flushes the span is live and children must receive it.
    jest.mocked(traceObj.getTraceContext).mockReturnValue(flushedSpan);

    expect(getUIStartupSpan()).toBe(flushedSpan);
    expect(traceObj.getTraceContext).toHaveBeenCalledWith({
      name: traceObj.TraceName.UIStartup,
    });
    expect(traceObj.trace).toHaveBeenCalledTimes(1);
  });

  it('returns undefined without restarting once UI Startup has ended', () => {
    jest.mocked(traceObj.getTraceContext).mockReturnValue(undefined);

    getUIStartupSpan(12345);

    expect(getUIStartupSpan()).toBeUndefined();
    expect(traceObj.trace).toHaveBeenCalledTimes(1);
  });
});
