import { renderHook } from '@testing-library/react-native';
import { TRADE_ALLOWANCE_IDS } from '../ProHub.constants';
import { useProHubBenefitDetails } from './useProHubBenefitDetails';
import {
  MoneyAccountPlusBenefitsStatus,
  type MoneyAccountPlusBenefits,
} from './useMoneyAccountPlusBenefits';

let mockBenefits: Partial<MoneyAccountPlusBenefits>;

jest.mock('./useMoneyAccountPlusBenefits', () => ({
  ...jest.requireActual('./useMoneyAccountPlusBenefits'),
  useMoneyAccountPlusBenefits: () => mockBenefits,
}));

describe('useProHubBenefitDetails', () => {
  it('returns usage, remaining allowance, and the reset date from benefits', () => {
    mockBenefits = {
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: [{ id: 'swaps', used: 120, allowance: 500, kind: 'currency' }],
      resetsOn: 'Jul 20, 2027',
      benefitsPaused: false,
    };

    const { result } = renderHook(() => useProHubBenefitDetails());

    expect(result.current.getAllowance(TRADE_ALLOWANCE_IDS.SWAPS)).toEqual({
      used: 120,
      allowance: 500,
      left: 380,
    });
    expect(result.current.resetDate).toBe('Jul 20, 2027');
  });

  it('falls back to the plan allowance with nothing used when benefits are ready', () => {
    mockBenefits = {
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: [],
      resetsOn: undefined,
      benefitsPaused: false,
    };

    const { result } = renderHook(() => useProHubBenefitDetails());

    expect(result.current.getAllowance(TRADE_ALLOWANCE_IDS.PERPS)).toEqual({
      used: 0,
      allowance: 1000,
      left: 1000,
    });
    expect(result.current.resetDate).toBeUndefined();
  });

  it.each([
    ['still loading', MoneyAccountPlusBenefitsStatus.Loading, false],
    ['incomplete', MoneyAccountPlusBenefitsStatus.Incomplete, false],
    ['empty', MoneyAccountPlusBenefitsStatus.Empty, false],
    ['paused', MoneyAccountPlusBenefitsStatus.Ready, true],
  ])(
    'shows no fee-free fallback when benefits are %s',
    (_label, status, benefitsPaused) => {
      mockBenefits = { status, items: [], resetsOn: undefined, benefitsPaused };

      const { result } = renderHook(() => useProHubBenefitDetails());

      expect(result.current.getAllowance(TRADE_ALLOWANCE_IDS.PERPS)).toEqual({
        used: 0,
        allowance: 0,
        left: 0,
      });
    },
  );

  it('returns zero allowance when benefits are paused even if an item exists', () => {
    mockBenefits = {
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: [{ id: 'swaps', used: 120, allowance: 500, kind: 'currency' }],
      resetsOn: 'Jul 20, 2027',
      benefitsPaused: true,
    };

    const { result } = renderHook(() => useProHubBenefitDetails());

    expect(result.current.getAllowance(TRADE_ALLOWANCE_IDS.SWAPS)).toEqual({
      used: 0,
      allowance: 0,
      left: 0,
    });
  });

  it('counts an exhausted allowance as fully used', () => {
    mockBenefits = {
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: [
        {
          id: 'swaps',
          used: 0,
          allowance: 500,
          kind: 'currency',
          exhausted: true,
        },
      ],
      benefitsPaused: false,
    };

    const { result } = renderHook(() => useProHubBenefitDetails());

    expect(result.current.getAllowance(TRADE_ALLOWANCE_IDS.SWAPS)).toEqual({
      used: 500,
      allowance: 500,
      left: 0,
    });
  });

  it('never returns a negative remaining allowance', () => {
    mockBenefits = {
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: [{ id: 'predict', used: 3, allowance: 1, kind: 'count' }],
      benefitsPaused: false,
    };

    const { result } = renderHook(() => useProHubBenefitDetails());

    expect(result.current.getAllowance(TRADE_ALLOWANCE_IDS.PREDICT).left).toBe(
      0,
    );
  });

  it.each([
    ['loading', MoneyAccountPlusBenefitsStatus.Loading, false, true],
    ['pending', MoneyAccountPlusBenefitsStatus.Pending, false, true],
    ['refreshing', MoneyAccountPlusBenefitsStatus.Ready, true, true],
    ['ready and settled', MoneyAccountPlusBenefitsStatus.Ready, false, false],
  ])(
    'reports isLoading=%s when benefits are %s',
    (_label, status, isRefreshing, expected) => {
      mockBenefits = {
        status,
        items: [],
        resetsOn: undefined,
        benefitsPaused: false,
        isRefreshing,
      };

      const { result } = renderHook(() => useProHubBenefitDetails());

      expect(result.current.isLoading).toBe(expected);
    },
  );
});
