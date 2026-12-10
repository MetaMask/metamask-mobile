import {
  completeMoneyHomeNavigationTrace,
  startMoneyHomeNavigationTrace,
} from './moneyHomeNavigationTrace';

jest.mock('../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  TraceName: {
    MoneyHomeNavigationTimeToContent: 'Money Home Navigation Time To Content',
  },
  TraceOperation: {
    MoneyHomePerformance: 'money.home.performance',
  },
}));

const { trace: mockTrace, endTrace: mockEndTrace } = jest.requireMock(
  '../../../../util/trace',
);

describe('moneyHomeNavigationTrace', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('starts once and completes the span with its entry source', () => {
    startMoneyHomeNavigationTrace('tab');
    startMoneyHomeNavigationTrace('in_app');

    expect(mockTrace).toHaveBeenCalledTimes(1);
    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Money Home Navigation Time To Content',
        op: 'money.home.performance',
      }),
    );

    completeMoneyHomeNavigationTrace({
      already_mounted: false,
      content_state: 'filled',
    });

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Money Home Navigation Time To Content',
        data: {
          already_mounted: false,
          content_state: 'filled',
          entry_source: 'tab',
        },
      }),
    );

    completeMoneyHomeNavigationTrace({ already_mounted: true });
    expect(mockEndTrace).toHaveBeenCalledTimes(1);
  });

  it('replaces a pending entry once it has outlived the span', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);

    startMoneyHomeNavigationTrace('tab');
    startMoneyHomeNavigationTrace('in_app');
    expect(mockTrace).toHaveBeenCalledTimes(1);

    now.mockReturnValue(1_000_000 + 15_000);
    startMoneyHomeNavigationTrace('tab');

    expect(mockTrace).toHaveBeenCalledTimes(2);

    completeMoneyHomeNavigationTrace({ already_mounted: true });
  });

  it('does nothing without a pending navigation', () => {
    completeMoneyHomeNavigationTrace({ already_mounted: true });

    expect(mockEndTrace).not.toHaveBeenCalled();
  });
});
