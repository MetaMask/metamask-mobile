import { renderHook } from '@testing-library/react-native';
import { TRADE_ALLOWANCE_IDS } from '../ProHub.constants';
import { useProHubBenefitDetails } from './useProHubBenefitDetails';
import type { MoneyAccountPlusBenefits } from './useMoneyAccountPlusBenefits';

let mockBenefits: Partial<MoneyAccountPlusBenefits>;

jest.mock('./useMoneyAccountPlusBenefits', () => ({
  useMoneyAccountPlusBenefits: () => mockBenefits,
}));

describe('useProHubBenefitDetails', () => {
  it('returns usage, remaining allowance, and the reset date from benefits', () => {
    mockBenefits = {
      items: [{ id: 'swaps', used: 120, allowance: 500, kind: 'currency' }],
      resetsOn: 'Jul 20, 2027',
    };

    const { result } = renderHook(() => useProHubBenefitDetails());

    expect(result.current.getAllowance(TRADE_ALLOWANCE_IDS.SWAPS)).toEqual({
      used: 120,
      allowance: 500,
      left: 380,
    });
    expect(result.current.resetPhrase).toBe('on Jul 20, 2027');
  });

  it('falls back to the plan allowance with nothing used', () => {
    mockBenefits = { items: [], resetsOn: undefined };

    const { result } = renderHook(() => useProHubBenefitDetails());

    expect(result.current.getAllowance(TRADE_ALLOWANCE_IDS.PERPS)).toEqual({
      used: 0,
      allowance: 1000,
      left: 1000,
    });
    expect(result.current.resetPhrase).toBe(
      'at the start of your next billing period',
    );
  });

  it('never returns a negative remaining allowance', () => {
    mockBenefits = {
      items: [{ id: 'predict', used: 3, allowance: 1, kind: 'count' }],
    };

    const { result } = renderHook(() => useProHubBenefitDetails());

    expect(result.current.getAllowance(TRADE_ALLOWANCE_IDS.PREDICT).left).toBe(
      0,
    );
  });
});
