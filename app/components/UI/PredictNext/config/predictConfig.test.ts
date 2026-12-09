import { KALSHI_AUTHENTICATION_PROFILE } from '../auth/venueAuthProfiles';
import {
  DEFAULT_PREDICT_CONFIG,
  parsePredictConfig,
  resolveVenueAuthProfile,
} from './predictConfig';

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
        kalshi: {
          enabled: true,
          authProfileId: 'kalshi-a2t-v1',
          revokedPayloadSigningKeyIds: [],
        },
      },
      venueSelection: { enabled: true },
    });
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

  describe('revokedPayloadSigningKeyIds', () => {
    const kalshiConfig = (
      kalshi: Record<string, unknown>,
    ): Record<string, unknown> => ({
      enabled: true,
      venues: {
        polymarket: { enabled: false },
        kalshi: { enabled: true, ...kalshi },
      },
      venueSelection: { enabled: false },
    });

    it('defaults to an empty list when the flag omits it', () => {
      const result = parsePredictConfig(kalshiConfig({}));

      expect(result.venues.kalshi.revokedPayloadSigningKeyIds).toStrictEqual(
        [],
      );
    });

    it('keeps kid values and drops entries that are not kids', () => {
      const result = parsePredictConfig(
        kalshiConfig({
          revokedPayloadSigningKeyIds: [
            'kalshi-demo-isv-deposit-2026-12',
            'kalshi-prod-isv-deposit-2027-01',
            { kid: 'object-entry' },
            42,
            null,
            '',
            'has whitespace',
          ],
        }),
      );

      expect(result.venues.kalshi.revokedPayloadSigningKeyIds).toStrictEqual([
        'kalshi-demo-isv-deposit-2026-12',
        'kalshi-prod-isv-deposit-2027-01',
      ]);
    });

    it('drops a non-array value without breaking the rest of the config', () => {
      const result = parsePredictConfig(
        kalshiConfig({
          authProfileId: 'kalshi-a2t-v1',
          revokedPayloadSigningKeyIds: 'kalshi-demo-isv-deposit-2026-12',
        }),
      );

      expect(result.enabled).toBe(true);
      expect(result.venues.polymarket.enabled).toBe(false);
      expect(result.venues.kalshi.authProfileId).toBe('kalshi-a2t-v1');
      expect(result.venues.kalshi.revokedPayloadSigningKeyIds).toStrictEqual(
        [],
      );
    });

    it('strips key material a flag payload tries to smuggle in', () => {
      const jwk = {
        kty: 'EC',
        crv: 'P-256',
        x: 'KI_19GcJbwUZ89nXxbwno002wHRg7aztdI8voiFiS3Q',
        y: 'iMkMpQjWuE0dW8LsgUt-c38rVNtq4JFhuKm_ZV1xxdw',
      };
      const pem =
        '-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYI\n-----END PUBLIC KEY-----';

      const result = parsePredictConfig({
        ...kalshiConfig({
          revokedPayloadSigningKeyIds: [jwk, pem],
          // Every shape an attacker would try to make the app trust more.
          keys: [{ kid: 'attacker', publicKey: jwk }],
          payloadSigningKeys: [{ kid: 'attacker', publicKey: jwk }],
          trustedKeys: [{ kid: 'attacker', publicKey: jwk }],
          aud: 'attacker-audience',
        }),
        trustedDepositKeys: [{ kid: 'attacker', publicKey: jwk }],
      });

      // The revocation list cannot carry key material, and no other field can
      // either: the schema names every field, so `mask` keeps nothing else.
      expect(result.venues.kalshi.revokedPayloadSigningKeyIds).toStrictEqual(
        [],
      );
      expect(Object.keys(result.venues.kalshi).sort()).toStrictEqual([
        'enabled',
        'revokedPayloadSigningKeyIds',
      ]);
      expect(result).toStrictEqual({
        enabled: true,
        venues: {
          polymarket: { enabled: false },
          kalshi: {
            enabled: true,
            revokedPayloadSigningKeyIds: [],
          },
        },
        venueSelection: { enabled: false },
      });
      // `PredictConfig` holds no key material: the only field that could is a
      // list of strings the resolver can only subtract with.
      expect(JSON.stringify(result)).not.toContain('P-256');
      expect(JSON.stringify(result)).not.toContain('BEGIN PUBLIC KEY');
      expect(JSON.stringify(result)).not.toContain('attacker');
    });
  });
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
