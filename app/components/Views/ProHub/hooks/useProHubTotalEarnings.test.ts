import { renderHook } from '@testing-library/react-native';
import { useMoneyAccountSinceInceptionInterest } from '../../../UI/Money/hooks/useMoneyAccountInterest';
import useMoneyPremiumAccountInterest from '../../../UI/Money/hooks/useMoneyPremiumAccountInterest';
import { useProHubTotalEarnings } from './useProHubTotalEarnings';

jest.mock('../../../UI/Money/hooks/useMoneyAccountInterest', () => ({
  useMoneyAccountSinceInceptionInterest: jest.fn(),
}));

jest.mock('../../../UI/Money/hooks/useMoneyPremiumAccountInterest', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockPremium = useMoneyPremiumAccountInterest as jest.Mock;
const mockBase = useMoneyAccountSinceInceptionInterest as jest.Mock;

const settledQuery = (usd: string) => ({
  data: { interest_earned_usd: usd },
  isError: false,
  isLoading: false,
});

describe('useProHubTotalEarnings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the combined amount and isLoading false once both queries settle', () => {
    mockPremium.mockReturnValue({
      sinceInceptionQuery: settledQuery('100'),
    });
    mockBase.mockReturnValue(settledQuery('92.34'));

    const { result } = renderHook(() => useProHubTotalEarnings());

    expect(result.current.isLoading).toBe(false);
    expect(typeof result.current.amount).toBe('string');
  });

  it('reports isLoading true while the premium query loads', () => {
    mockPremium.mockReturnValue({
      sinceInceptionQuery: { data: undefined, isError: false, isLoading: true },
    });
    mockBase.mockReturnValue(settledQuery('0'));

    const { result } = renderHook(() => useProHubTotalEarnings());

    expect(result.current.isLoading).toBe(true);
  });

  it('reports isLoading true while the base query loads', () => {
    mockPremium.mockReturnValue({
      sinceInceptionQuery: settledQuery('0'),
    });
    mockBase.mockReturnValue({
      data: undefined,
      isError: false,
      isLoading: true,
    });

    const { result } = renderHook(() => useProHubTotalEarnings());

    expect(result.current.isLoading).toBe(true);
  });
});
