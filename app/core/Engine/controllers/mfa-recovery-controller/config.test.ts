import {
  getCubistConfig,
  getMfaConfig,
  getRegistrationUrl,
  getToprfRecoveryConfig,
  isMfaRecoveryConfigured,
  MFA_CONFIG,
  resolveMfaConfigKey,
  tryGetCubistEscrowConfig,
  tryGetRegistrationUrl,
  type MfaConfig,
} from './config';
import { MfaRecoveryControllerError } from './errors';

const VALID_KEY =
  '0x91b234f1b63c64a951eebde8d4e514db4ee9e10078958032dca6f0bb3567190a';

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
          cubistEnvironment: '',
          orgId: '',
          registrationUrl: '',
        }),
      );
      expect(isMfaRecoveryConfigured(getMfaConfig(environment))).toBe(false);
    },
  );
});

describe('getCubistConfig', () => {
  it('returns the Cubist escrow configuration', () => {
    const config = getCubistConfig(createValidConfig());

    expect(config.environment).toBe('gamma');
    expect(config.orgId).toBe(MFA_CONFIG.dev.orgId);
    expect(config.wrapPublicKey).toHaveLength(32);
    expect(config.receiptPublicKey).toHaveLength(32);
    expect(config.scopes).toEqual([
      'manage:policy:get',
      'manage:policy:invoke',
    ]);
    expect(config.registrationUrl).toBe(MFA_CONFIG.dev.registrationUrl);
    expect(config.authAudience).toBe(MFA_CONFIG.dev.cubistAuthAudience);
  });

  it('rejects a blank registration URL instead of falling back to dev', () => {
    expect(() =>
      getCubistConfig(createValidConfig({ registrationUrl: '   ' })),
    ).toThrow(
      expect.objectContaining({
        message: 'MFA_CONFIG.registrationUrl is not configured',
      }),
    );
  });

  it('rejects an unsupported Cubist environment', () => {
    expect(() =>
      getCubistConfig(createValidConfig({ cubistEnvironment: 'staging' })),
    ).toThrow(
      new MfaRecoveryControllerError(
        'MFA_CONFIG.cubistEnvironment must be beta, gamma, or prod',
        'invalid_configuration',
      ),
    );
  });

  it('rejects a missing required field', () => {
    expect(() => getCubistConfig(createValidConfig({ orgId: '  ' }))).toThrow(
      new MfaRecoveryControllerError(
        'MFA_CONFIG.orgId is not configured',
        'missing_configuration',
      ),
    );
  });

  it('rejects a public key that is not 32 raw bytes', () => {
    expect(() =>
      getCubistConfig(createValidConfig({ wrapPublicKey: '0xabcd' })),
    ).toThrow(
      new MfaRecoveryControllerError(
        'MFA_CONFIG.wrapPublicKey must be a 0x-prefixed raw 32-byte public key',
        'invalid_configuration',
      ),
    );
  });

  it('rejects a non-hex public key', () => {
    expect(() =>
      getCubistConfig(createValidConfig({ receiptPublicKey: 'not-hex' })),
    ).toThrow(MfaRecoveryControllerError);
  });

  it('rejects empty session scopes', () => {
    expect(() =>
      getCubistConfig(createValidConfig({ sessionScopes: ' ,  , ' })),
    ).toThrow(
      new MfaRecoveryControllerError(
        'MFA_CONFIG.sessionScopes must not be empty',
        'invalid_configuration',
      ),
    );
  });

  it.each(['beta', 'gamma', 'prod'] as const)(
    'accepts the %s Cubist environment',
    (environment) => {
      expect(
        getCubistConfig(createValidConfig({ cubistEnvironment: environment }))
          .environment,
      ).toBe(environment);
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

describe('tryGetCubistEscrowConfig', () => {
  it('returns the escrow keys when configuration is valid', () => {
    const config = tryGetCubistEscrowConfig(createValidConfig());

    expect(config.wrapPublicKey).toHaveLength(32);
    expect(config.receiptPublicKey).toHaveLength(32);
    expect(config.authAudience).toBe(MFA_CONFIG.dev.cubistAuthAudience);
  });

  it('returns empty values when configuration is invalid', () => {
    const config = tryGetCubistEscrowConfig(
      createValidConfig({ wrapPublicKey: VALID_KEY.slice(0, 10) }),
    );

    expect(config.wrapPublicKey).toEqual(new Uint8Array());
    expect(config.receiptPublicKey).toEqual(new Uint8Array());
    expect(config.authAudience).toBe('');
  });
});

describe('isMfaRecoveryConfigured', () => {
  it('returns true when Cubist and TOPRF configs are complete', () => {
    expect(isMfaRecoveryConfigured(createValidConfig())).toBe(true);
  });

  it('returns false when Cubist config is incomplete', () => {
    expect(isMfaRecoveryConfigured(createValidConfig({ orgId: '' }))).toBe(
      false,
    );
  });

  it('returns false when TOPRF config is incomplete', () => {
    expect(
      isMfaRecoveryConfigured(
        createValidConfig({ toprfRecoveryAuthConnectionId: '' }),
      ),
    ).toBe(false);
  });
});
