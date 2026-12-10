import { act, renderHook } from '@testing-library/react-native';
import {
  MONEY_ADD_MONEY_SHEET_READY_TIMEOUT_MS,
  useMoneyAddMoneySheetPerformance,
  type UseMoneyAddMoneySheetPerformanceConfig,
} from './useMoneyAddMoneySheetPerformance';

jest.mock('../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  TraceName: {
    MoneyAddMoneySheetOptionsReady: 'Money Add Money Sheet Options Ready',
  },
  TraceOperation: {
    MoneyHomePerformance: 'money.home.performance',
  },
}));

const { trace: mockTrace, endTrace: mockEndTrace } = jest.requireMock(
  '../../../../util/trace',
);

const CONFIG: UseMoneyAddMoneySheetPerformanceConfig = {
  isLoadingVba: true,
  optionCount: 2,
  bankAccountVisibility: 'hidden',
  regionHasFiatProvider: true,
  fiatDepositEnabled: true,
};

describe('useMoneyAddMoneySheetPerformance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts the span and ends it when VBA eligibility settles', () => {
    const { rerender } = renderHook(
      (props: UseMoneyAddMoneySheetPerformanceConfig) =>
        useMoneyAddMoneySheetPerformance(props),
      { initialProps: CONFIG },
    );

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Money Add Money Sheet Options Ready',
        op: 'money.home.performance',
      }),
    );

    rerender({
      ...CONFIG,
      isLoadingVba: false,
      optionCount: 4,
      bankAccountVisibility: 'enabled',
    });

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          success: true,
          outcome: 'settled',
          option_count: 4,
          bank_account_visibility: 'enabled',
          region_has_fiat_provider: true,
          fiat_deposit_enabled: true,
          waited_for_vba: true,
        },
      }),
    );
  });

  it('reports no VBA wait when eligibility was already settled at mount', () => {
    renderHook(() =>
      useMoneyAddMoneySheetPerformance({
        ...CONFIG,
        isLoadingVba: false,
      }),
    );

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ waited_for_vba: false }),
      }),
    );
  });

  it('ends at the one-second cap while VBA eligibility is still loading', () => {
    jest.useFakeTimers();
    renderHook(() => useMoneyAddMoneySheetPerformance(CONFIG));

    act(() => {
      jest.advanceTimersByTime(MONEY_ADD_MONEY_SHEET_READY_TIMEOUT_MS);
    });

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          success: true,
          outcome: 'timeout',
          waited_for_vba: true,
        }),
      }),
    );
  });

  it('ends as unmounted when the sheet closes before readiness', () => {
    const { unmount } = renderHook(() =>
      useMoneyAddMoneySheetPerformance(CONFIG),
    );

    unmount();

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          success: false,
          outcome: 'unmounted',
          reason: 'unmounted',
        }),
      }),
    );
  });
});
