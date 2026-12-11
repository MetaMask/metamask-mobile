import { renderHook } from '@testing-library/react-native';
import { MOCK_BENEFIT_EARNINGS } from '../ProHub.constants';
import { useProHubEarnings } from './useProHubEarnings';

jest.mock('./useProHubTotalEarnings', () => ({
  useProHubTotalEarnings: () => ({ amount: '$192.34', isLoading: false }),
}));

describe('useProHubEarnings', () => {
  it('returns live Money earnings and mock values for the other products', () => {
    const { result } = renderHook(() => useProHubEarnings());

    expect(result.current).toEqual({
      money: '$192.34',
      ...MOCK_BENEFIT_EARNINGS,
    });
  });
});
