import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { usePerpsVenueBadgeProviderId } from './usePerpsVenueBadgeProviderId';
import { isLighterProviderEnabled } from '../utils/lighterFeatureFlags';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));
jest.mock('../utils/lighterFeatureFlags', () => ({
  isLighterProviderEnabled: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockIsLighterBuildEnabled = jest.mocked(isLighterProviderEnabled);

describe('usePerpsVenueBadgeProviderId', () => {
  beforeEach(() => {
    mockUseSelector.mockReturnValue(true);
    mockIsLighterBuildEnabled.mockReturnValue(true);
  });

  it('returns the item provider when multi-provider is on', () => {
    const { result } = renderHook(() =>
      usePerpsVenueBadgeProviderId('lighter'),
    );

    expect(result.current).toBe('lighter');
  });

  it('falls back to Hyperliquid when the item has no provider', () => {
    const { result } = renderHook(() => usePerpsVenueBadgeProviderId());

    expect(result.current).toBe('hyperliquid');
  });

  it('returns undefined when the remote flag is off', () => {
    mockUseSelector.mockReturnValue(false);

    const { result } = renderHook(() =>
      usePerpsVenueBadgeProviderId('lighter'),
    );

    expect(result.current).toBeUndefined();
  });

  it('returns undefined when the build flag is off', () => {
    mockIsLighterBuildEnabled.mockReturnValue(false);

    const { result } = renderHook(() =>
      usePerpsVenueBadgeProviderId('lighter'),
    );

    expect(result.current).toBeUndefined();
  });
});
