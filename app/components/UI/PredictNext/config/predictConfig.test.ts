import { KALSHI_AUTHENTICATION_PROFILE } from '../auth/venueAuthProfiles';
import {
  createDepositSigningKey,
  fixtureThumbprint,
} from './kalshiDepositSigningKeys.testUtils';
import {
  DEFAULT_PREDICT_CONFIG,
  parsePredictConfig,
  resolveVenueAuthProfile,
} from './predictConfig';

const rolloutConfig = {
  enabled: true,
  venues: {
    polymarket: { enabled: false },
    kalshi: { enabled: true, authProfileId: 'kalshi-a2t-v1' },
  },
  venueSelection: { enabled: true },
};

const configWithSigningKeys = (
  allowedKeys: unknown,
  aud: unknown,
): typeof rolloutConfig & {
  venues: { kalshi: { allowedKeys: unknown; aud: unknown } };
} => ({
  ...rolloutConfig,
  venues: {
    ...rolloutConfig.venues,
    kalshi: { ...rolloutConfig.venues.kalshi, allowedKeys, aud },
  },
});

const validKey = createDepositSigningKey('test-key');
const otherKey = createDepositSigningKey('other-key');
const offCurve = { ...validKey, x: 'A'.repeat(43), y: 'A'.repeat(43) };

describe('parsePredictConfig', () => {
  it('parses a complete config and removes unknown fields', () => {
    const value = {
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: {
          enabled: true,
          authProfileId: 'kalshi-a2t-v1',
          ignored: 'value',
        },
      },
      venueSelection: { enabled: true },
      ignored: 'value',
    };

    const result = parsePredictConfig(value);

    expect(result).toEqual({
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: true, authProfileId: 'kalshi-a2t-v1' },
      },
      venueSelection: { enabled: true },
    });
  });

  it('keeps valid signing data and masks fields outside the schema', () => {
    const key = {
      ...validKey,
      d: 'private-key',
      use: 'sig',
      publicKey: otherKey,
      jwk: otherKey,
    };
    const value = configWithSigningKeys([key], 'test-audience');
    const input = {
      ...value,
      predictApiUrl: 'https://other.example',
      venues: {
        ...value.venues,
        kalshi: {
          ...value.venues.kalshi,
          apiUrl: 'https://other.example',
          depositAddress: 'client-supplied',
          trustedKeys: [otherKey],
        },
      },
    };

    const result = parsePredictConfig(input);

    expect(result).toStrictEqual(
      configWithSigningKeys([validKey], 'test-audience'),
    );
  });

  it('retains unpadded base64url coordinates without using Node Buffer', () => {
    // Generated locally for this test. Both coordinates contain '-' and '_'.
    const jwk = {
      kty: 'EC',
      crv: 'P-256',
      x: '6BEM82V_RMNlmg-HTn-T40fgoNd_yuYjObJ2JVOyEhg',
      y: 'eK9-jN3sNdp7Lpxw_lLbits1Hd0aF33rr_N7jPO5XVk',
    };
    const key = { ...validKey, ...jwk, thumbprint: fixtureThumbprint(jwk) };
    const input = configWithSigningKeys([key], 'test-audience');
    const bufferFrom = jest.spyOn(Buffer, 'from').mockImplementation(() => {
      throw new Error('Buffer must not be needed to parse a signing key');
    });

    let result: ReturnType<typeof parsePredictConfig>;
    try {
      result = parsePredictConfig(input);
    } finally {
      bufferFrom.mockRestore();
    }

    expect(result).toStrictEqual(input);
  });

  it('drops every valid key with a duplicate kid and keeps unrelated keys', () => {
    const duplicate = createDepositSigningKey(validKey.kid);
    const input = configWithSigningKeys(
      [validKey, otherKey, duplicate, validKey],
      'test-audience',
    );

    const result = parsePredictConfig(input);

    expect(result).toStrictEqual(
      configWithSigningKeys([otherKey], 'test-audience'),
    );
  });

  it.each([
    ['missing kid', { kid: undefined }],
    ['blank kid', { kid: ' ' }],
    ['numeric kid', { kid: 123 }],
    ['non-ES256 algorithm', { alg: 'ES384' }],
    ['wrong key type', { kty: 'RSA' }],
    ['wrong curve', { crv: 'P-384' }],
    ['short coordinate', { x: 'A' }],
    ['padded coordinate', { y: `${validKey.y}=` }],
    ['noncanonical coordinate', { x: `${validKey.x.slice(0, -1)}B` }],
    [
      'off-curve coordinates',
      { ...offCurve, thumbprint: fixtureThumbprint(offCurve) },
    ],
    ['mismatched thumbprint', { thumbprint: otherKey.thumbprint }],
    ['mismatched coordinates', { x: otherKey.x, y: otherKey.y }],
    ['string revocation', { revoked: 'false' }],
    ['missing revocation', { revoked: undefined }],
    ['unparseable expiry', { expiresAt: 'later' }],
    [
      'inverted window',
      { notBefore: '2028-01-02T00:00:00Z', expiresAt: '2028-01-01T00:00:00Z' },
    ],
    [
      'zero-length window',
      { notBefore: '2028-01-01T00:00:00Z', expiresAt: '2028-01-01T00:00:00Z' },
    ],
    ['normalized calendar date', { notBefore: '2028-02-30T00:00:00Z' }],
    ['sub-millisecond activation', { notBefore: '2028-01-01T00:00:00.0001Z' }],
  ])(
    'drops a key with %s without dropping its neighbor or rollout',
    (_name, overrides) => {
      const input = configWithSigningKeys(
        [{ ...validKey, ...overrides }, otherKey],
        'test-audience',
      );

      const result = parsePredictConfig(input);

      expect(result).toStrictEqual(
        configWithSigningKeys([otherKey], 'test-audience'),
      );
    },
  );

  it('drops a malformed list and audience without dropping rollout settings', () => {
    const input = configWithSigningKeys({ validKey }, 123);

    const result = parsePredictConfig(input);

    expect(result).toStrictEqual(configWithSigningKeys(undefined, undefined));
  });

  it('parses a config that omits the Kalshi auth profile id', () => {
    const value = {
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: true },
      },
      venueSelection: { enabled: false },
    };

    const result = parsePredictConfig(value);

    expect(result.venues.kalshi.authProfileId).toBeUndefined();
  });

  it('preserves a remotely-selected auth profile id that this build does not bundle', () => {
    const value = {
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: true, authProfileId: 'server-defined-profile' },
      },
      venueSelection: { enabled: false },
    };

    const result = parsePredictConfig(value);

    expect(result.venues.kalshi.authProfileId).toBe('server-defined-profile');
  });

  it('drops a leftover kalshiWithdrawalsEnabled', () => {
    const result = parsePredictConfig({
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: true },
      },
      venueSelection: { enabled: false },
      kalshiWithdrawalsEnabled: true,
    });

    expect(result).not.toHaveProperty('kalshiWithdrawalsEnabled');
    expect(result.venues.kalshi.enabled).toBe(true);
  });

  it.each([undefined, {}, { enabled: true }, { enabled: 'true' }])(
    'returns the safe config for an unusable value',
    (value) => {
      const result = parsePredictConfig(value);

      expect(result).toEqual(DEFAULT_PREDICT_CONFIG);
    },
  );
});

describe('resolveVenueAuthProfile', () => {
  it('resolves the default bundled Kalshi profile when no id is selected', () => {
    const config = parsePredictConfig({
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: true },
      },
      venueSelection: { enabled: false },
    });

    expect(resolveVenueAuthProfile(config)).toBe(KALSHI_AUTHENTICATION_PROFILE);
  });

  it('resolves the bundled profile the config explicitly selects', () => {
    const config = parsePredictConfig({
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: true, authProfileId: 'kalshi-a2t-v1' },
      },
      venueSelection: { enabled: false },
    });

    expect(resolveVenueAuthProfile(config)).toBe(KALSHI_AUTHENTICATION_PROFILE);
  });

  it('returns undefined when Predict is disabled', () => {
    const config = parsePredictConfig({
      enabled: false,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: true },
      },
      venueSelection: { enabled: false },
    });

    expect(resolveVenueAuthProfile(config)).toBeUndefined();
  });

  it('returns undefined when the Kalshi venue is disabled', () => {
    const config = parsePredictConfig({
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: false },
      },
      venueSelection: { enabled: false },
    });

    expect(resolveVenueAuthProfile(config)).toBeUndefined();
  });

  it('returns undefined when the selected auth profile id is not bundled', () => {
    const config = parsePredictConfig({
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: true, authProfileId: 'server-defined-profile' },
      },
      venueSelection: { enabled: false },
    });

    expect(resolveVenueAuthProfile(config)).toBeUndefined();
  });
});
