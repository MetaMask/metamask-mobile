import {
  getMfaConfig,
  getRegistrationUrl,
  getToprfRecoveryConfig,
  isMfaRecoveryConfigured,
  MFA_CONFIG,
  resolveMfaConfigKey,
  tryGetRegistrationUrl,
  type MfaConfig,
} from './config';
import { MfaRecoveryControllerError } from './errors';

const createValidConfig = (overrides: Partial<MfaConfig> = {}): MfaConfig => ({
  ...MFA_CONFIG.dev,
  ...overrides,
});

describe('resolveMfaConfigKey', () => {
  it.each([
    ['e2e', 'uat'],
    ['exp', 'uat'],
    ['production', 'prod'],
    ['beta', 'prod'],
    ['pre-release', 'prod'],
    ['rc', 'prod'],
    ['dev', 'dev'],
    ['local', 'dev'],
    ['test', 'dev'],
    ['unknown-env', undefined],
    ['Production', undefined],
  ] as const)('maps %s to %s', (environment, expected) => {
    expect(resolveMfaConfigKey(environment)).toBe(expected);
  });
});

describe('getMfaConfig', () => {
  it('returns the dev configuration set for local builds', () => {
    expect(getMfaConfig('local')).toBe(MFA_CONFIG.dev);
  });

  it('returns the uat configuration set for e2e builds', () => {
    expect(getMfaConfig('e2e')).toBe(MFA_CONFIG.uat);
  });

  it('returns the prod configuration set for production builds', () => {
    expect(getMfaConfig('production')).toBe(MFA_CONFIG.prod);
  });

  it.each(['unknown-env', 'Production'])(
    'returns the empty configuration set for environment %s',
    (environment) => {
      expect(getMfaConfig(environment)).toEqual(
        expect.objectContaining({
          registrationUrl: '',
        }),
      );
      expect(getMfaConfig(environment).registrationUrl).toBe('');
    },
  );
});

describe('getToprfRecoveryConfig', () => {
  it('returns the TOPRF recovery audiences and verifier IDs', () => {
    expect(getToprfRecoveryConfig(createValidConfig())).toEqual({
      aal2Audience: MFA_CONFIG.dev.toprfAal2Audience,
      authConnectionId: MFA_CONFIG.dev.toprfRecoveryAuthConnectionId,
      groupedAuthConnectionId:
        MFA_CONFIG.dev.toprfRecoveryGroupedAuthConnectionId,
    });
  });

  it('rejects a missing TOPRF audience', () => {
    expect(() =>
      getToprfRecoveryConfig(createValidConfig({ toprfAal2Audience: '' })),
    ).toThrow(MfaRecoveryControllerError);
  });
});

describe('getRegistrationUrl', () => {
  it('returns the configured registration URL', () => {
    expect(getRegistrationUrl(createValidConfig())).toBe(
      MFA_CONFIG.dev.registrationUrl,
    );
  });

  it('throws when the registration URL is missing', () => {
    expect(() =>
      getRegistrationUrl(createValidConfig({ registrationUrl: '' })),
    ).toThrow(MfaRecoveryControllerError);
  });
});

describe('tryGetRegistrationUrl', () => {
  it('returns the configured registration URL', () => {
    expect(tryGetRegistrationUrl(createValidConfig())).toBe(
      MFA_CONFIG.dev.registrationUrl,
    );
  });

  it('returns an empty string instead of throwing when the URL is missing', () => {
    expect(
      tryGetRegistrationUrl(createValidConfig({ registrationUrl: '' })),
    ).toBe('');
  });
});

describe('isMfaRecoveryConfigured', () => {
  it('returns false while no recovery escrow is integrated', () => {
    expect(isMfaRecoveryConfigured()).toBe(false);
  });
});
