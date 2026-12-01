import { createMfaVersionGatedFlagSelector } from './createMfaVersionGatedFlagSelector';
import { FeatureFlagNames } from '../../../constants/featureFlags';
import { hasMinimumRequiredVersion } from '../../../util/remoteFeatureFlag';
import { selectMfaUiKitEnabled } from '../mfaUiKit';
import { selectMfaRecoveryEnabled } from '../mfaRecovery';

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('1.0.0'),
}));

jest.mock('../../../util/remoteFeatureFlag', () => ({
  ...jest.requireActual('../../../util/remoteFeatureFlag'),
  hasMinimumRequiredVersion: jest.fn(),
}));

jest.mock('../../../core/MfaRecovery/isMfaDevRecoveryBuild', () => ({
  isMfaDevRecoveryBuild: jest.fn().mockReturnValue(false),
}));

describe.each([
  ['selectMfaUiKitEnabled', selectMfaUiKitEnabled, FeatureFlagNames.mfaUiKit],
  [
    'selectMfaRecoveryEnabled',
    selectMfaRecoveryEnabled,
    FeatureFlagNames.mfaRecovery,
  ],
] as const)('%s', (_name, selector, flagName) => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(hasMinimumRequiredVersion).mockReturnValue(true);
  });

  it.each([true, false])(
    'follows the remote flag when enabled is %s',
    (enabled) => {
      expect(
        selector.resultFunc({
          [flagName]: { enabled, minimumVersion: '1.0.0' },
        }),
      ).toBe(enabled);
    },
  );

  it('stays hidden below the minimum version', () => {
    jest.mocked(hasMinimumRequiredVersion).mockReturnValue(false);

    expect(
      selector.resultFunc({
        [flagName]: {
          enabled: true,
          minimumVersion: '99.0.0',
        },
      }),
    ).toBe(false);
  });

  it.each([
    ['missing', {}],
    ['invalid', { [flagName]: { enabled: true } }],
  ])('hides the surface when the flag is %s', (_case, flags) => {
    expect(selector.resultFunc(flags)).toBe(false);
  });
});

describe('createMfaVersionGatedFlagSelector', () => {
  it('builds a selector for the given flag name', () => {
    jest.mocked(hasMinimumRequiredVersion).mockReturnValue(true);

    const selector = createMfaVersionGatedFlagSelector(
      FeatureFlagNames.mfaRecovery,
    );

    expect(
      selector.resultFunc({
        [FeatureFlagNames.mfaRecovery]: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      }),
    ).toBe(true);
  });
});
