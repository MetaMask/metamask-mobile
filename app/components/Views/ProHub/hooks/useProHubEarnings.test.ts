import { renderHook } from '@testing-library/react-native';
import { MOCK_BENEFIT_EARNINGS } from '../ProHub.constants';
import { useProHubEarnings } from './useProHubEarnings';

jest.mock('./useProHubTotalEarnings', () => ({
  useProHubTotalEarnings: () => ({ amount: '$192.34', isLoading: false }),
}));

jest.mock('./useProHubCardEarnings', () => ({
  useProHubCardEarnings: () => ({ amount: '$14.25', isLoading: false }),
}));

describe('useProHubEarnings', () => {
  it('returns live Money and Card earnings and mock values for the other products', () => {
    const { result } = renderHook(() => useProHubEarnings());

    expect(result.current).toEqual({
      money: '$192.34',
      card: '$14.25',
      ...MOCK_BENEFIT_EARNINGS,
    });
  });
});
