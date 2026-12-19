import { renderHook } from '@testing-library/react-native';
import { useMoneyAccountPlusBenefits } from './useMoneyAccountPlusBenefits';
import { useProHubEarnings } from './useProHubEarnings';

jest.mock('./useProHubTotalEarnings', () => ({
  useProHubTotalEarnings: () => ({ amount: '$192.34', isLoading: false }),
}));

jest.mock('./useProHubCardEarnings', () => ({
  useProHubCardEarnings: () => ({ amount: '$14.25', isLoading: false }),
}));

jest.mock('./useMoneyAccountPlusBenefits', () => ({
  useMoneyAccountPlusBenefits: jest.fn(),
}));

const mockUseMoneyAccountPlusBenefits = jest.mocked(
  useMoneyAccountPlusBenefits,
);

describe('useProHubEarnings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('formats lifetime fee savings from benefits while retaining Money and Card earnings', () => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      lifetimeEarnings: {
        swaps: 1_234_567,
        perps: 50_005_000,
        predict: 250_000,
      },
    } as ReturnType<typeof useMoneyAccountPlusBenefits>);

    const { result } = renderHook(() => useProHubEarnings());

    expect(result.current).toEqual({
      money: '$192.34',
      card: '$14.25',
      swaps: '$1.23',
      perps: '$50.01',
      predict: '$0.25',
    });
  });

  it('shows zero for missing lifetime savings', () => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      lifetimeEarnings: { swaps: 0, perps: 0, predict: 0 },
    } as ReturnType<typeof useMoneyAccountPlusBenefits>);

    const { result } = renderHook(() => useProHubEarnings());

    expect(result.current).toEqual({
      money: '$192.34',
      card: '$14.25',
      swaps: '$0.00',
      perps: '$0.00',
      predict: '$0.00',
    });
  });
});
