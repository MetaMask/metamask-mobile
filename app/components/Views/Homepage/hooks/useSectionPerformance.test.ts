import { renderHook } from '@testing-library/react-native';
import { addBreadcrumb } from '@sentry/react-native';
import { TraceName, TraceOperation } from '../../../../util/trace';
import { HomeSectionNames } from './useHomeViewedEvent';
import { useSectionPerformance } from './useSectionPerformance';

jest.mock('../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  getTraceContext: jest.fn(),
  annotateTrace: jest.fn(),
  TraceName: {
    HomepageSectionTimeToContent: 'Homepage Section Time To Content',
    HomepageSectionDataFetch: 'Homepage Section Data Fetch',
  },
  TraceOperation: {
    HomepageSectionPerformance: 'homepage.section.performance',
  },
}));

let mockPerfNowValue = 0;
jest.mock('react-native-performance', () => ({
  now: jest.fn(() => mockPerfNowValue),
}));

const {
  trace: mockTrace,
  endTrace: mockEndTrace,
  getTraceContext: mockGetTraceContext,
  annotateTrace: mockAnnotateTrace,
} = jest.requireMock('../../../../util/trace');
const mockAddBreadcrumb = addBreadcrumb as jest.MockedFunction<
  typeof addBreadcrumb
>;
const originalRequestAnimationFrame = global.requestAnimationFrame;
const originalCancelAnimationFrame = global.cancelAnimationFrame;

const defaultConfig = {
  sectionId: HomeSectionNames.TOKENS,
  contentReady: false,
  isEmpty: false,
  demandStarted: true,
  cacheState: 'unknown' as const,
};

describe('useSectionPerformance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPerfNowValue = 0;
    mockGetTraceContext.mockReturnValue({ spanId: 'section-span' });
    global.requestAnimationFrame = jest.fn((callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    global.cancelAnimationFrame = jest.fn();
  });

  afterEach(() => {
    global.requestAnimationFrame = originalRequestAnimationFrame;
    global.cancelAnimationFrame = originalCancelAnimationFrame;
  });

  describe('Time to Content', () => {
    it('does not start a trace for an idle mounted placeholder', () => {
      renderHook(() =>
        useSectionPerformance({ ...defaultConfig, demandStarted: false }),
      );

      expect(mockTrace).not.toHaveBeenCalled();
    });

    it('does not report ready content without an explicit demand', () => {
      renderHook(() =>
        useSectionPerformance({
          ...defaultConfig,
          contentReady: true,
          demandStarted: false,
        }),
      );

      expect(mockTrace).not.toHaveBeenCalled();
      expect(mockEndTrace).not.toHaveBeenCalled();
    });

    it('starts a trace at the explicit loading demand boundary', () => {
      const { rerender } = renderHook(
        ({ isLoading, demandStarted }) =>
          useSectionPerformance({
            ...defaultConfig,
            isLoading,
            demandStarted,
          }),
        { initialProps: { isLoading: false, demandStarted: false } },
      );

      rerender({ isLoading: true, demandStarted: true });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          op: TraceOperation.HomepageSectionPerformance,
          id: expect.any(String),
          tags: expect.objectContaining({
            section_id: HomeSectionNames.TOKENS,
            demand_started: true,
            cache_state: 'unknown',
            content_ready_at_demand: false,
          }),
          data: expect.objectContaining({
            section_id: HomeSectionNames.TOKENS,
            demand_started: true,
            cache_state: 'unknown',
            content_ready_at_demand: false,
          }),
        }),
      );
    });

    it('ends TTC when demand starts after content is already ready', () => {
      const { rerender } = renderHook(
        ({ demandStarted }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady: true,
            demandStarted,
          }),
        { initialProps: { demandStarted: false } },
      );

      expect(mockTrace).not.toHaveBeenCalled();
      expect(mockEndTrace).not.toHaveBeenCalled();

      rerender({ demandStarted: true });

      expect(global.requestAnimationFrame).not.toHaveBeenCalled();
      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          tags: expect.objectContaining({
            content_ready_at_demand: true,
          }),
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({
            content_ready_at_demand: true,
            success: true,
            section_id: HomeSectionNames.TOKENS,
          }),
        }),
      );
    });

    it('ends TTC when demand stops before content is ready', () => {
      const { rerender } = renderHook(
        ({ contentReady, demandStarted }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            demandStarted,
          }),
        { initialProps: { contentReady: false, demandStarted: true } },
      );

      rerender({ contentReady: false, demandStarted: false });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          status: 'cancelled',
          data: expect.objectContaining({
            success: false,
            reason: 'unfocused',
          }),
        }),
      );

      jest.clearAllMocks();
      rerender({ contentReady: true, demandStarted: true });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({ success: true }),
        }),
      );
      expect(mockEndTrace.mock.calls[0][0]).not.toHaveProperty('status');
    });

    it('keeps pending frame completion when demand stops after content is ready', () => {
      const frameCallbacks: FrameRequestCallback[] = [];
      global.requestAnimationFrame = jest.fn(
        (callback: FrameRequestCallback) => {
          frameCallbacks.push(callback);
          return frameCallbacks.length;
        },
      );

      const { rerender } = renderHook(
        ({ contentReady, demandStarted }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            demandStarted,
          }),
        { initialProps: { contentReady: false, demandStarted: true } },
      );

      rerender({ contentReady: true, demandStarted: true });
      rerender({ contentReady: true, demandStarted: false });

      expect(mockEndTrace).not.toHaveBeenCalled();

      frameCallbacks[0](0);

      expect(mockEndTrace).not.toHaveBeenCalled();

      frameCallbacks[1](0);

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({ success: true }),
        }),
      );
    });

    it('ends the trace when contentReady flips to true', () => {
      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({ ...defaultConfig, contentReady }),
        { initialProps: { contentReady: false } },
      );

      expect(mockEndTrace).not.toHaveBeenCalled();

      rerender({ contentReady: true });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({
            success: true,
            section_id: HomeSectionNames.TOKENS,
            content_state: 'filled',
          }),
        }),
      );
    });

    it('waits until a frame presents content before ending TTC', () => {
      const frameCallbacks: FrameRequestCallback[] = [];
      global.requestAnimationFrame = jest.fn(
        (callback: FrameRequestCallback) => {
          frameCallbacks.push(callback);
          return frameCallbacks.length;
        },
      );

      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({ ...defaultConfig, contentReady }),
        { initialProps: { contentReady: false } },
      );

      rerender({ contentReady: true });

      expect(mockEndTrace).not.toHaveBeenCalled();
      expect(frameCallbacks).toHaveLength(1);

      frameCallbacks[0](0);

      expect(mockEndTrace).not.toHaveBeenCalled();
      expect(frameCallbacks).toHaveLength(2);

      frameCallbacks[1](0);

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({ success: true }),
        }),
      );
    });

    it('cancels pending frame completion when unmounted', () => {
      const { rerender, unmount } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({ ...defaultConfig, contentReady }),
        { initialProps: { contentReady: false } },
      );

      const frameCallbacks: FrameRequestCallback[] = [];
      global.requestAnimationFrame = jest.fn(
        (callback: FrameRequestCallback) => {
          frameCallbacks.push(callback);
          return frameCallbacks.length;
        },
      );

      rerender({ contentReady: true });
      unmount();

      expect(global.cancelAnimationFrame).toHaveBeenCalledWith(1);
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          status: 'cancelled',
          data: expect.objectContaining({
            success: false,
            reason: 'unmounted',
          }),
        }),
      );

      frameCallbacks[0](0);
      expect(mockEndTrace).toHaveBeenCalledTimes(1);
    });

    it('tags content_state from contentStateForTrace when provided', () => {
      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            contentStateForTrace: 'error',
            isEmpty: false,
          }),
        { initialProps: { contentReady: false } },
      );

      rerender({ contentReady: true });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({ content_state: 'error' }),
        }),
      );
    });

    it('records content errors without presenting them as successful content', () => {
      const { rerender } = renderHook(
        ({ contentError, contentReady, isLoading }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentError,
            contentReady,
            contentStateForTrace: contentError ? 'error' : undefined,
            isLoading,
          }),
        {
          initialProps: {
            contentError: false,
            contentReady: false,
            isLoading: true,
          },
        },
      );

      rerender({
        contentError: true,
        contentReady: false,
        isLoading: false,
      });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          status: 'error',
          data: expect.objectContaining({
            content_state: 'error',
            reason: 'content_error',
            success: false,
          }),
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionDataFetch,
          status: 'error',
          data: expect.objectContaining({
            content_state: 'error',
            reason: 'content_error',
            success: false,
          }),
        }),
      );
    });

    it('tags content_state as empty when isEmpty is true', () => {
      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            isEmpty: true,
          }),
        { initialProps: { contentReady: false } },
      );

      rerender({ contentReady: true });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ content_state: 'empty' }),
        }),
      );
    });

    it('ends the trace only once even with multiple re-renders', () => {
      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({ ...defaultConfig, contentReady }),
        { initialProps: { contentReady: false } },
      );

      rerender({ contentReady: true });
      rerender({ contentReady: true });
      rerender({ contentReady: true });

      const ttcEndCalls = (mockEndTrace as jest.Mock).mock.calls.filter(
        (call: [{ name: string }]) =>
          call[0].name === TraceName.HomepageSectionTimeToContent,
      );
      expect(ttcEndCalls).toHaveLength(1);
    });

    it('ends with failure data when unmounted before content is ready', () => {
      const { unmount } = renderHook(() =>
        useSectionPerformance({ ...defaultConfig, isLoading: true }),
      );

      unmount();

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          status: 'cancelled',
          data: expect.objectContaining({
            success: false,
            reason: 'unmounted',
          }),
        }),
      );
    });

    it('keeps the latest TTC cohort metadata when unmounted', () => {
      const { rerender, unmount } = renderHook(
        ({ lifecycle, sessionId }: { lifecycle: string; sessionId: string }) =>
          useSectionPerformance({
            ...defaultConfig,
            isLoading: true,
            tags: { lifecycle },
            data: { perps_session_id: sessionId },
          }),
        {
          initialProps: {
            lifecycle: 'cold_no_cache',
            sessionId: 'session-id-1',
          },
        },
      );

      rerender({
        lifecycle: 'background_reconnect',
        sessionId: 'session-id-2',
      });

      unmount();

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          status: 'cancelled',
          data: expect.objectContaining({
            lifecycle: 'background_reconnect',
            perps_session_id: 'session-id-2',
            success: false,
          }),
        }),
      );
    });

    it('does not end with failure on unmount if content was already ready', () => {
      const { rerender, unmount } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({ ...defaultConfig, contentReady }),
        { initialProps: { contentReady: false } },
      );

      rerender({ contentReady: true });
      jest.clearAllMocks();

      unmount();

      expect(mockEndTrace).not.toHaveBeenCalled();
    });

    it('restarts traces without relabelling the cancelled generation', () => {
      const { rerender } = renderHook(
        ({ enabled, generationKey, lifecycle, sessionId }) =>
          useSectionPerformance({
            ...defaultConfig,
            enabled,
            generationKey,
            isLoading: true,
            tags: { lifecycle },
            data: sessionId ? { perps_session_id: sessionId } : undefined,
          }),
        {
          initialProps: {
            enabled: true,
            generationKey: 'session-id-1' as string | undefined,
            lifecycle: 'cold_no_cache',
            sessionId: 'session-id-1' as string | undefined,
          },
        },
      );

      rerender({
        enabled: false,
        generationKey: undefined,
        lifecycle: 'background_short',
        sessionId: undefined,
      });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          status: 'cancelled',
          data: expect.objectContaining({
            lifecycle: 'cold_no_cache',
            perps_session_id: 'session-id-1',
            reason: 'unfocused',
            success: false,
          }),
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionDataFetch,
          status: 'cancelled',
          data: expect.objectContaining({
            lifecycle: 'cold_no_cache',
            perps_session_id: 'session-id-1',
            reason: 'unfocused',
            success: false,
          }),
        }),
      );

      jest.clearAllMocks();
      rerender({
        enabled: true,
        generationKey: 'session-id-2',
        lifecycle: 'background_short',
        sessionId: 'session-id-2',
      });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          tags: expect.objectContaining({ lifecycle: 'background_short' }),
          data: expect.objectContaining({
            perps_session_id: 'session-id-2',
          }),
        }),
      );
    });

    it('marks in-flight TTC and DFD as cancelled when generationKey changes', () => {
      const { rerender } = renderHook(
        ({ generationKey }) =>
          useSectionPerformance({
            ...defaultConfig,
            generationKey,
            isLoading: true,
          }),
        { initialProps: { generationKey: 'session-1' } },
      );

      rerender({ generationKey: 'session-2' });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          status: 'cancelled',
          data: expect.objectContaining({
            reason: 'generation_changed',
            success: false,
          }),
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionDataFetch,
          status: 'cancelled',
          data: expect.objectContaining({
            reason: 'generation_changed',
            success: false,
          }),
        }),
      );
    });
  });

  describe('Data Fetch Latency', () => {
    it('does not start a fetch trace when isLoading is not provided', () => {
      renderHook(() => useSectionPerformance(defaultConfig));

      const fetchTraceCalls = (mockTrace as jest.Mock).mock.calls.filter(
        (call: [{ name: string }]) =>
          call[0].name === TraceName.HomepageSectionDataFetch,
      );
      expect(fetchTraceCalls).toHaveLength(0);
    });

    it('starts a fetch trace when isLoading starts as true', () => {
      renderHook(() =>
        useSectionPerformance({ ...defaultConfig, isLoading: true }),
      );

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionDataFetch,
          op: TraceOperation.HomepageSectionPerformance,
          tags: expect.objectContaining({
            section_id: HomeSectionNames.TOKENS,
            demand_started: true,
            cache_state: 'unknown',
          }),
        }),
      );
    });

    it('waits for demand before starting a fetch trace', () => {
      const { rerender } = renderHook(
        ({ demandStarted }) =>
          useSectionPerformance({
            ...defaultConfig,
            demandStarted,
            isLoading: true,
          }),
        { initialProps: { demandStarted: false } },
      );

      expect(
        (mockTrace as jest.Mock).mock.calls.filter(
          (call: [{ name: string }]) =>
            call[0].name === TraceName.HomepageSectionDataFetch,
        ),
      ).toHaveLength(0);

      rerender({ demandStarted: true });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionDataFetch,
        }),
      );
    });

    it('ends the fetch trace when isLoading transitions from true to false', () => {
      const { rerender } = renderHook(
        ({ isLoading }) =>
          useSectionPerformance({ ...defaultConfig, isLoading }),
        { initialProps: { isLoading: true } },
      );

      rerender({ isLoading: false });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionDataFetch,
          data: expect.objectContaining({
            success: true,
            section_id: HomeSectionNames.TOKENS,
          }),
        }),
      );
      expect(mockEndTrace.mock.calls[0][0]).not.toHaveProperty('status');
    });

    it('does not end the fetch trace if isLoading was never true', () => {
      const { rerender } = renderHook(
        ({ isLoading }) =>
          useSectionPerformance({ ...defaultConfig, isLoading }),
        { initialProps: { isLoading: false } },
      );

      rerender({ isLoading: false });

      const fetchEndCalls = (mockEndTrace as jest.Mock).mock.calls.filter(
        (call: [{ name: string }]) =>
          call[0].name === TraceName.HomepageSectionDataFetch,
      );
      expect(fetchEndCalls).toHaveLength(0);
    });

    it('only tracks the first fetch cycle', () => {
      const { rerender } = renderHook(
        ({ isLoading }) =>
          useSectionPerformance({ ...defaultConfig, isLoading }),
        { initialProps: { isLoading: true } },
      );

      rerender({ isLoading: false });
      jest.clearAllMocks();

      // Second loading cycle — should not start a new trace
      rerender({ isLoading: true });

      const fetchTraceCalls = (mockTrace as jest.Mock).mock.calls.filter(
        (call: [{ name: string }]) =>
          call[0].name === TraceName.HomepageSectionDataFetch,
      );
      expect(fetchTraceCalls).toHaveLength(0);
    });

    it('ends the fetch trace with failure on unmount if still loading', () => {
      const { unmount } = renderHook(() =>
        useSectionPerformance({ ...defaultConfig, isLoading: true }),
      );

      unmount();

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionDataFetch,
          status: 'cancelled',
          data: expect.objectContaining({
            success: false,
            reason: 'unmounted',
          }),
        }),
      );
    });

    it('keeps the latest DFD cohort metadata when unmounted', () => {
      const { rerender, unmount } = renderHook(
        ({ lifecycle, sessionId }: { lifecycle: string; sessionId: string }) =>
          useSectionPerformance({
            ...defaultConfig,
            isLoading: true,
            tags: { lifecycle },
            data: { perps_session_id: sessionId },
          }),
        {
          initialProps: {
            lifecycle: 'cold_no_cache',
            sessionId: 'session-id-1',
          },
        },
      );

      rerender({
        lifecycle: 'background_reconnect',
        sessionId: 'session-id-2',
      });

      unmount();

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionDataFetch,
          status: 'cancelled',
          data: expect.objectContaining({
            lifecycle: 'background_reconnect',
            perps_session_id: 'session-id-2',
            success: false,
          }),
        }),
      );
    });
  });

  describe('Re-render Monitoring', () => {
    it('does not log a breadcrumb when renders are within the threshold', () => {
      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            reRenderThreshold: 5,
            reRenderWindowMs: 500,
          }),
        { initialProps: { contentReady: false } },
      );

      // 3 renders total (initial + 2 rerenders) — within threshold of 5
      rerender({ contentReady: false });
      rerender({ contentReady: false });

      expect(mockAddBreadcrumb).not.toHaveBeenCalled();
    });

    it('logs a breadcrumb when renders exceed the threshold within the window', () => {
      mockPerfNowValue = 100;

      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            reRenderThreshold: 3,
            reRenderWindowMs: 500,
          }),
        { initialProps: { contentReady: false } },
      );

      // Renders 2-4 within the same time window
      mockPerfNowValue = 150;
      rerender({ contentReady: false });
      mockPerfNowValue = 200;
      rerender({ contentReady: false });
      mockPerfNowValue = 250;
      rerender({ contentReady: false });

      expect(mockAddBreadcrumb).toHaveBeenCalledWith(
        expect.objectContaining({
          category: TraceOperation.HomepageSectionPerformance,
          level: 'warning',
          data: expect.objectContaining({
            section_id: HomeSectionNames.TOKENS,
          }),
        }),
      );
    });

    it('only logs the breadcrumb once per hook lifecycle', () => {
      mockPerfNowValue = 100;

      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            reRenderThreshold: 2,
            reRenderWindowMs: 1000,
          }),
        { initialProps: { contentReady: false } },
      );

      // Exceed threshold
      mockPerfNowValue = 150;
      rerender({ contentReady: false });
      mockPerfNowValue = 200;
      rerender({ contentReady: false });

      // Keep re-rendering
      mockPerfNowValue = 250;
      rerender({ contentReady: false });
      mockPerfNowValue = 300;
      rerender({ contentReady: false });

      expect(mockAddBreadcrumb).toHaveBeenCalledTimes(1);
    });

    it('does not log when renders are spread outside the window', () => {
      mockPerfNowValue = 0;

      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            reRenderThreshold: 3,
            reRenderWindowMs: 500,
          }),
        { initialProps: { contentReady: false } },
      );

      // Each render far apart — older entries get pruned
      mockPerfNowValue = 600;
      rerender({ contentReady: false });
      mockPerfNowValue = 1200;
      rerender({ contentReady: false });
      mockPerfNowValue = 1800;
      rerender({ contentReady: false });

      expect(mockAddBreadcrumb).not.toHaveBeenCalled();
    });
  });

  describe('enabled flag', () => {
    it('does not start any traces when enabled is false', () => {
      renderHook(() =>
        useSectionPerformance({
          ...defaultConfig,
          enabled: false,
          isLoading: true,
        }),
      );

      expect(mockTrace).not.toHaveBeenCalled();
    });

    it('does not log breadcrumbs when enabled is false', () => {
      mockPerfNowValue = 100;

      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            enabled: false,
            reRenderThreshold: 2,
            reRenderWindowMs: 1000,
          }),
        { initialProps: { contentReady: false } },
      );

      mockPerfNowValue = 110;
      rerender({ contentReady: false });
      mockPerfNowValue = 120;
      rerender({ contentReady: false });
      mockPerfNowValue = 130;
      rerender({ contentReady: false });

      expect(mockAddBreadcrumb).not.toHaveBeenCalled();
    });

    it('does not end traces on unmount when enabled is false', () => {
      const { unmount } = renderHook(() =>
        useSectionPerformance({ ...defaultConfig, enabled: false }),
      );

      unmount();

      expect(mockEndTrace).not.toHaveBeenCalled();
    });

    it.each([
      TraceName.HomepageSectionTimeToContent,
      TraceName.HomepageSectionDataFetch,
    ])('applies bounded metadata to %s', (traceName) => {
      const tags = {
        content_variant: 'trending',
        market_source: 'provider',
        account_source: 'memory_cache',
        lifecycle: 'cold_no_cache',
      };
      const { rerender } = renderHook(
        ({ isLoading, contentReady }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            isLoading,
            tags,
            data: { perps_session_id: 'session-id-1' },
          }),
        { initialProps: { isLoading: true, contentReady: false } },
      );

      rerender({ isLoading: false, contentReady: true });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: traceName,
          tags: expect.objectContaining({
            ...tags,
            section_id: HomeSectionNames.TOKENS,
          }),
        }),
      );
      const start = (mockTrace as jest.Mock).mock.calls.find(
        (call: [{ name: TraceName }]) => call[0].name === traceName,
      )?.[0] as {
        tags: Record<string, unknown>;
        data: Record<string, unknown>;
      };
      expect(start.tags).not.toHaveProperty('success');
      expect(start.tags).not.toHaveProperty('content_state');
      expect(start.data).toEqual(
        expect.objectContaining({
          perps_session_id: 'session-id-1',
          section_id: HomeSectionNames.TOKENS,
          demand_started: true,
          cache_state: 'unknown',
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: traceName,
          data: expect.objectContaining({
            success: true,
            content_state: 'filled',
            perps_session_id: 'session-id-1',
          }),
        }),
      );
    });

    it.each([
      TraceName.HomepageSectionTimeToContent,
      TraceName.HomepageSectionDataFetch,
    ])('keeps hook-owned fields authoritative on %s', (traceName) => {
      const { rerender } = renderHook(
        ({ contentReady, isLoading }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            isLoading,
            tags: {
              section_id: 'wrong-section',
              success: false,
              content_state: 'error',
            },
            data: {
              section_id: 'wrong-section',
              success: false,
              content_state: 'error',
            },
          }),
        { initialProps: { contentReady: false, isLoading: true } },
      );

      rerender({ contentReady: true, isLoading: false });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: traceName,
          tags: expect.objectContaining({
            section_id: HomeSectionNames.TOKENS,
          }),
        }),
      );
      const start = (mockTrace as jest.Mock).mock.calls.find(
        (call: [{ name: TraceName }]) => call[0].name === traceName,
      )?.[0] as { tags: Record<string, unknown> };
      expect(start.tags).not.toHaveProperty('success');
      expect(start.tags).not.toHaveProperty('content_state');
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: traceName,
          data: expect.objectContaining({
            section_id: HomeSectionNames.TOKENS,
            success: true,
            content_state: 'filled',
          }),
        }),
      );
    });

    it('updates later-resolved tags on the existing span', () => {
      const initialTags = {
        content_variant: 'trending',
        market_source: 'memory_cache',
        account_source: 'memory_cache',
        lifecycle: 'cold_no_cache',
      };
      const resolvedTags = {
        content_variant: 'positions',
        market_source: 'terminal_v2',
        account_source: 'fresh_socket',
        lifecycle: 'cold_no_cache',
      };
      const span = { spanId: 'ttc-span' };
      mockGetTraceContext.mockReturnValue(span);

      const { rerender } = renderHook(
        ({ contentReady, tags }) =>
          useSectionPerformance({
            ...defaultConfig,
            isLoading: true,
            contentReady,
            tags,
            data: { perps_session_id: 'session-id-1' },
          }),
        {
          initialProps: {
            contentReady: false,
            isLoading: true,
            tags: initialTags,
          },
        },
      );

      const ttcStart = (mockTrace as jest.Mock).mock.calls.find(
        (call: [{ name: string }]) =>
          call[0].name === TraceName.HomepageSectionTimeToContent,
      )?.[0] as { id: string };

      rerender({ contentReady: true, isLoading: false, tags: resolvedTags });

      const ttcTraceCalls = (mockTrace as jest.Mock).mock.calls.filter(
        (call: [{ name: string }]) =>
          call[0].name === TraceName.HomepageSectionTimeToContent,
      );
      expect(ttcTraceCalls).toHaveLength(1);
      expect(mockGetTraceContext).toHaveBeenCalledWith({
        name: TraceName.HomepageSectionTimeToContent,
        id: ttcStart.id,
      });
      expect(mockAnnotateTrace).toHaveBeenCalledWith(span, resolvedTags);
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          id: ttcStart.id,
          data: expect.objectContaining(resolvedTags),
        }),
      );
    });

    it('keeps existing error success and content_state when bounded tags are present', () => {
      const { rerender } = renderHook(
        ({ contentReady }) =>
          useSectionPerformance({
            ...defaultConfig,
            isLoading: true,
            contentReady,
            contentStateForTrace: 'error',
            tags: {
              content_variant: 'error',
              market_source: 'provider',
              account_source: 'fresh_socket',
              lifecycle: 'cold_no_cache',
            },
            data: { perps_session_id: 'session-id-1' },
          }),
        { initialProps: { contentReady: false, isLoading: true } },
      );

      rerender({ contentReady: true, isLoading: false });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({
            success: true,
            content_state: 'error',
            perps_session_id: 'session-id-1',
          }),
        }),
      );
      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          tags: expect.not.objectContaining({
            perps_session_id: 'session-id-1',
          }),
        }),
      );
    });

    it('ends TTC with success when enabled becomes true while contentReady is already true', () => {
      const { rerender } = renderHook(
        ({ enabled }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady: true,
            enabled,
          }),
        { initialProps: { enabled: false } },
      );

      expect(mockTrace).not.toHaveBeenCalled();
      expect(mockEndTrace).not.toHaveBeenCalled();

      rerender({ enabled: true });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({
            success: true,
            section_id: HomeSectionNames.TOKENS,
            content_state: 'filled',
          }),
        }),
      );
    });

    it('ends a new TTC when a ready section is re-enabled', () => {
      const { rerender } = renderHook(
        ({ enabled }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady: true,
            enabled,
          }),
        { initialProps: { enabled: true } },
      );

      jest.clearAllMocks();
      rerender({ enabled: false });
      rerender({ enabled: true });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledTimes(1);
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({
            success: true,
            section_id: HomeSectionNames.TOKENS,
            content_state: 'filled',
          }),
        }),
      );
    });

    it('waits for fresh content before ending a restarted TTC', () => {
      const { rerender } = renderHook(
        ({ contentReady, generationKey }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady,
            generationKey,
          }),
        {
          initialProps: {
            contentReady: true,
            generationKey: 'session-1',
          },
        },
      );
      jest.clearAllMocks();

      rerender({ contentReady: true, generationKey: 'session-2' });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
        }),
      );
      expect(mockEndTrace).not.toHaveBeenCalled();

      rerender({ contentReady: false, generationKey: 'session-2' });
      rerender({ contentReady: true, generationKey: 'session-2' });

      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({ success: true }),
        }),
      );
    });

    it('accepts ready resident content for an opted-in restarted TTC', () => {
      const { rerender } = renderHook(
        ({ generationKey }) =>
          useSectionPerformance({
            ...defaultConfig,
            contentReady: true,
            generationKey,
            acceptReadyContentOnGenerationStart: true,
          }),
        { initialProps: { generationKey: 'session-1' } },
      );
      jest.clearAllMocks();

      rerender({ generationKey: 'session-2' });

      expect(mockTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
        }),
      );
      expect(mockEndTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.HomepageSectionTimeToContent,
          data: expect.objectContaining({ success: true }),
        }),
      );
    });
  });
});
