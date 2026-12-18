import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { getVersion } from 'react-native-device-info';
import type { Json } from '@metamask/type-utils';
import type { StateWithPartialEngine } from '../../../../selectors/featureFlagController/types';
import { PERPS_SOCIAL_ENABLED_FLAG_KEY } from '../selectors/featureFlags';
import { usePerpsSocialEnabled } from './usePerpsSocialEnabled';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn(),
}));

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

const renderWithFlags = ({
  perpsSocialEnabled = true,
  socialLeaderboardEnabled,
  perpsSocialMinimumVersion = '0.0.0',
}: {
  perpsSocialEnabled?: boolean;
  socialLeaderboardEnabled?: boolean;
  perpsSocialMinimumVersion?: string;
}) => {
  const remoteFeatureFlags: Record<string, Json> = {
    [PERPS_SOCIAL_ENABLED_FLAG_KEY]: {
      enabled: perpsSocialEnabled,
      minimumVersion: perpsSocialMinimumVersion,
    },
  };
  if (socialLeaderboardEnabled !== undefined) {
    remoteFeatureFlags.aiSocialLeaderboardEnabled = {
      enabled: socialLeaderboardEnabled,
      minimumVersion: '0.0.0',
    };
  }
  const state: StateWithPartialEngine = {
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: {
          remoteFeatureFlags,
          cacheTimestamp: 0,
        },
      },
    },
  };
  mockUseSelector.mockImplementation((selector) => selector(state));

  return renderHook(() => usePerpsSocialEnabled());
};

describe('usePerpsSocialEnabled', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getVersion).mockReturnValue('8.17.0');
  });

  it('returns true when the Social kill switch is on and the app meets the Perps Social floor', () => {
    const { result } = renderWithFlags({ socialLeaderboardEnabled: true });

    expect(result.current).toBe(true);
  });

  it('ignores perpsSocialEnabled.enabled when the Social kill switch is on', () => {
    const { result } = renderWithFlags({
      perpsSocialEnabled: false,
      socialLeaderboardEnabled: true,
    });

    expect(result.current).toBe(true);
  });

  it('returns false when the app is below perpsSocialEnabled.minimumVersion', () => {
    const { result } = renderWithFlags({
      socialLeaderboardEnabled: true,
      perpsSocialMinimumVersion: '99.0.0',
    });

    expect(result.current).toBe(false);
  });

  it('returns false when the Social kill switch is off even if perpsSocialEnabled is on', () => {
    const { result } = renderWithFlags({
      perpsSocialEnabled: true,
      socialLeaderboardEnabled: false,
    });

    expect(result.current).toBe(false);
  });

  it('returns false when the Social kill switch is unset', () => {
    const { result } = renderWithFlags({ perpsSocialEnabled: true });

    expect(result.current).toBe(false);
  });
});
