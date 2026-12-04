import { selectSocialTraderSearchEnabled } from '.';
// eslint-disable-next-line import-x/no-namespace -- jest.spyOn needs the module namespace object
import * as remoteFeatureFlagModule from '../../../util/remoteFeatureFlag';

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('8.24.0'),
}));

describe('selectSocialTraderSearchEnabled', () => {
  let mockHasMinimumRequiredVersion: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockHasMinimumRequiredVersion = jest.spyOn(
      remoteFeatureFlagModule,
      'hasMinimumRequiredVersion',
    );
    mockHasMinimumRequiredVersion.mockReturnValue(true);
  });

  afterEach(() => {
    mockHasMinimumRequiredVersion.mockRestore();
  });

  it('returns true when the remote flag is enabled and the version requirement is met', () => {
    const result = selectSocialTraderSearchEnabled.resultFunc({
      socialTraderSearchEnabled: {
        enabled: true,
        minimumVersion: '8.24.0',
      },
    });

    expect(result).toBe(true);
  });

  it('returns false when the remote flag is disabled', () => {
    const result = selectSocialTraderSearchEnabled.resultFunc({
      socialTraderSearchEnabled: {
        enabled: false,
      },
    });

    expect(result).toBe(false);
  });

  it('returns false when the version requirement is not met', () => {
    mockHasMinimumRequiredVersion.mockReturnValue(false);

    const result = selectSocialTraderSearchEnabled.resultFunc({
      socialTraderSearchEnabled: {
        enabled: true,
        minimumVersion: '99.0.0',
      },
    });

    expect(result).toBe(false);
  });

  it('returns false when the remote flag is absent', () => {
    const result = selectSocialTraderSearchEnabled.resultFunc({});

    expect(result).toBe(false);
  });

  it('returns false when the remote flag has an unexpected shape', () => {
    const result = selectSocialTraderSearchEnabled.resultFunc({
      socialTraderSearchEnabled: {
        enabled: 'invalid',
        minimumVersion: 123,
      },
    });

    expect(result).toBe(false);
  });
});
