import { selectPullToRefreshFoxEnabled } from './index';
import { FeatureFlagNames } from '../../../constants/featureFlags';
import { hasMinimumRequiredVersion } from '../../../util/remoteFeatureFlag';

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('1.0.0'),
}));

jest.mock('../../../util/remoteFeatureFlag', () => ({
  ...jest.requireActual('../../../util/remoteFeatureFlag'),
  hasMinimumRequiredVersion: jest.fn(),
}));

describe('selectPullToRefreshFoxEnabled', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(hasMinimumRequiredVersion).mockReturnValue(true);
  });

  it('defaults to false when the flag is absent', () => {
    expect(selectPullToRefreshFoxEnabled.resultFunc({})).toBe(false);
  });

  it('returns true when remote flag is valid and enabled', () => {
    const result = selectPullToRefreshFoxEnabled.resultFunc({
      [FeatureFlagNames.pullToRefreshFoxEnabled]: {
        enabled: true,
        minimumVersion: '1.0.0',
      },
    });

    expect(result).toBe(true);
  });

  it('returns false when remote flag is valid and disabled', () => {
    const result = selectPullToRefreshFoxEnabled.resultFunc({
      [FeatureFlagNames.pullToRefreshFoxEnabled]: {
        enabled: false,
        minimumVersion: '1.0.0',
      },
    });

    expect(result).toBe(false);
  });

  it('returns false when minimum version is not met', () => {
    jest.mocked(hasMinimumRequiredVersion).mockReturnValue(false);

    const result = selectPullToRefreshFoxEnabled.resultFunc({
      [FeatureFlagNames.pullToRefreshFoxEnabled]: {
        enabled: true,
        minimumVersion: '99.0.0',
      },
    });

    expect(result).toBe(false);
  });

  it('returns true when boolean override is true', () => {
    const result = selectPullToRefreshFoxEnabled.resultFunc({
      [FeatureFlagNames.pullToRefreshFoxEnabled]: true,
    });

    expect(result).toBe(true);
  });

  it('returns false when boolean override is false', () => {
    const result = selectPullToRefreshFoxEnabled.resultFunc({
      [FeatureFlagNames.pullToRefreshFoxEnabled]: false,
    });

    expect(result).toBe(false);
  });

  it('defaults to false when the flag shape is invalid', () => {
    const result = selectPullToRefreshFoxEnabled.resultFunc({
      [FeatureFlagNames.pullToRefreshFoxEnabled]: { invalid: true },
    });

    expect(result).toBe(false);
  });
});
