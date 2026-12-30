import { renderHook } from '@testing-library/react-native';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import { PREDICT_NEXT_FEATURE_NAME } from '../constants';
import { usePredictNextMeasurement } from './usePredictNextMeasurement';

jest.mock('../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  TraceName: {
    PredictNextHomeView: 'PredictNext Home View',
  },
  TraceOperation: {
    PredictOperation: 'predict.operation',
  },
}));

jest.mock('uuid', () => ({
  v4: () => 'trace-id-1',
}));

describe('usePredictNextMeasurement', () => {
  const mockTrace = jest.mocked(trace);
  const mockEndTrace = jest.mocked(endTrace);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('starts a trace on mount and ends it with the latest debugContext when conditions become true', () => {
    const { rerender } = renderHook(
      ({ ready, eventCount }) =>
        usePredictNextMeasurement({
          traceName: TraceName.PredictNextHomeView,
          conditions: [ready],
          debugContext: { eventCount },
        }),
      { initialProps: { ready: false, eventCount: 0 } },
    );

    expect(mockTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextHomeView,
      op: TraceOperation.PredictOperation,
      id: 'trace-id-1',
      tags: { feature: PREDICT_NEXT_FEATURE_NAME },
      data: { eventCount: 0 },
    });
    expect(mockEndTrace).not.toHaveBeenCalled();

    rerender({ ready: true, eventCount: 12 });

    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextHomeView,
      id: 'trace-id-1',
      data: { eventCount: 12, success: true },
    });
  });

  it('keeps lifecycle fields authoritative even if debugContext contains success or reason', () => {
    const { rerender } = renderHook(
      ({ ready }) =>
        usePredictNextMeasurement({
          traceName: TraceName.PredictNextHomeView,
          conditions: [ready],
          debugContext: { success: false, eventCount: 4 },
        }),
      { initialProps: { ready: false } },
    );

    rerender({ ready: true });

    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextHomeView,
      id: 'trace-id-1',
      data: { eventCount: 4, success: true },
    });
  });

  it('does not end the trace a second time after conditions stay true', () => {
    const { rerender } = renderHook(
      ({ ready }) =>
        usePredictNextMeasurement({
          traceName: TraceName.PredictNextHomeView,
          conditions: [ready],
        }),
      { initialProps: { ready: false } },
    );

    rerender({ ready: true });
    rerender({ ready: true });

    expect(mockEndTrace).toHaveBeenCalledTimes(1);
  });

  it('ends the open span as unmounted with the latest debugContext when the consumer leaves before conditions', () => {
    const { rerender, unmount } = renderHook(
      ({ sectionCount }) =>
        usePredictNextMeasurement({
          traceName: TraceName.PredictNextHomeView,
          conditions: [false],
          debugContext: { sectionCount, reason: 'caller', success: true },
        }),
      { initialProps: { sectionCount: 0 } },
    );

    rerender({ sectionCount: 3 });
    unmount();

    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextHomeView,
      id: 'trace-id-1',
      data: { sectionCount: 3, success: false, reason: 'unmounted' },
    });
  });

  it('does not end as unmounted after the span already completed', () => {
    const { rerender, unmount } = renderHook(
      ({ ready }) =>
        usePredictNextMeasurement({
          traceName: TraceName.PredictNextHomeView,
          conditions: [ready],
        }),
      { initialProps: { ready: false } },
    );

    rerender({ ready: true });
    unmount();

    expect(mockEndTrace).toHaveBeenCalledTimes(1);
    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextHomeView,
      id: 'trace-id-1',
      data: { success: true },
    });
  });
});
