import { renderHook } from '@testing-library/react-native';
import {
  useMoneyRowPerformance,
  type UseMoneyRowPerformanceConfig,
} from './useMoneyRowPerformance';

jest.mock('../../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  TraceName: {
    HomepageMoneyRowTimeToContent: 'Homepage Money Row Time To Content',
    HomepageMoneyRowBalanceTimeToContent:
      'Homepage Money Row Balance Time To Content',
    HomepageMoneyRowApyTimeToContent: 'Homepage Money Row APY Time To Content',
  },
  TraceOperation: {
    HomepageMoneyRowPerformance: 'homepage.money_row.performance',
  },
}));

const { trace: mockTrace, endTrace: mockEndTrace } = jest.requireMock(
  '../../../../../util/trace',
);

const ROW = 'Homepage Money Row Time To Content';
const BALANCE = 'Homepage Money Row Balance Time To Content';
const APY = 'Homepage Money Row APY Time To Content';

const config: UseMoneyRowPerformanceConfig = {
  enabled: true,
  laidOut: false,
  balanceSettled: false,
  apySettled: false,
  contentState: 'empty',
  balanceSource: 'none',
  apySource: 'none',
};

describe('useMoneyRowPerformance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('starts the three spans once when enabled', () => {
    const { rerender } = renderHook(
      (props: UseMoneyRowPerformanceConfig) => useMoneyRowPerformance(props),
      { initialProps: config },
    );

    expect(mockTrace).toHaveBeenCalledTimes(3);
    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ROW,
        op: 'homepage.money_row.performance',
      }),
    );

    rerender({ ...config });
    expect(mockTrace).toHaveBeenCalledTimes(3);
  });

  it('starts nothing when disabled', () => {
    renderHook(() => useMoneyRowPerformance({ ...config, enabled: false }));

    expect(mockTrace).not.toHaveBeenCalled();
    expect(mockEndTrace).not.toHaveBeenCalled();
  });

  it('ends each span with its source once it settles', () => {
    const { rerender } = renderHook(
      (props: UseMoneyRowPerformanceConfig) => useMoneyRowPerformance(props),
      { initialProps: config },
    );

    rerender({
      ...config,
      laidOut: true,
      balanceSettled: true,
      apySettled: true,
      contentState: 'filled',
      balanceSource: 'live',
      apySource: 'override',
    });

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ROW,
        data: expect.objectContaining({
          success: true,
          content_state: 'filled',
          balance_source: 'live',
          apy_source: 'override',
        }),
      }),
    );
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: BALANCE,
        data: { success: true, balance_source: 'live' },
      }),
    );
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: APY,
        data: { success: true, apy_source: 'override' },
      }),
    );

    rerender({
      ...config,
      laidOut: true,
      balanceSettled: true,
      apySettled: true,
    });
    expect(mockEndTrace).toHaveBeenCalledTimes(3);
  });

  it('ends in-flight spans on unmount', () => {
    const { unmount } = renderHook(() => useMoneyRowPerformance({ ...config }));

    unmount();

    expect(mockEndTrace).toHaveBeenCalledTimes(3);
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { success: false, reason: 'unmounted' },
      }),
    );
  });
});
