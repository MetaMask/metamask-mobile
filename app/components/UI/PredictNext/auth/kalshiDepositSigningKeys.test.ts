import { sha256 } from '@noble/hashes/sha2';

import { ApiEnv } from '../../../../core/apiEnv';
import {
  BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS,
  evaluateKalshiDepositSigningKeySet,
  resolveKalshiDepositSigningKeyEnv,
  resolveKalshiDepositSigningKeySet,
  selectUsableKalshiDepositSigningKeys,
  type KalshiDepositSigningKey,
  type KalshiDepositSigningKeyJwk,
  type KalshiDepositSigningKeySet,
} from './kalshiDepositSigningKeys';

const base64Url = (bytes: Uint8Array): string =>
  Buffer.from(bytes).toString('base64url');

/**
 * RFC 7638 thumbprint: SHA-256 over the required members in lexicographic
 * order, serialised with no whitespace. Recomputed here from the JWK so a
 * mistyped coordinate cannot ship alongside a thumbprint that still looks
 * plausible.
 */
const rfc7638Thumbprint = (jwk: KalshiDepositSigningKeyJwk): string =>
  base64Url(
    sha256(
      Buffer.from(
        JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y }),
        'utf8',
      ),
    ),
  );

/**
 * Two real P-256 public keys, generated only for this file. They are valid
 * curve points but no private half is retained, so nothing can ever sign with
 * them; they exist to give rotation overlap a second key.
 */
const ROTATION_KEY_A: KalshiDepositSigningKey = {
  kid: 'test-rotation-a',
  alg: 'ES256',
  publicKey: {
    kty: 'EC',
    crv: 'P-256',
    x: '0tAcLoAIojuZ92Fo_4JR0QOxN0Q-zPiPd46LlJmF5_w',
    y: 'EmbJQtyeZSCBuaxiMw5axuLR1kbfzLkSnqt9BAXRfeM',
  },
  thumbprint: '8p2TiXMJsVvG5CTmFz_Cv723NxIJ_H4cJLDT8SyTKNo',
};

const ROTATION_KEY_B: KalshiDepositSigningKey = {
  kid: 'test-rotation-b',
  alg: 'ES256',
  publicKey: {
    kty: 'EC',
    crv: 'P-256',
    x: 'i8leISfyljtReN4bO2yRXNJuIRNFKiEXuTn8Q9xdqnM',
    y: 'IFId42VQnJtTPOrTarbFW2pSMsExpQmofkoE8ZF5qLo',
  },
  thumbprint: 'Zhp25aPpbx4blpZchCivoq-snta1UEjRfBELX1vuqqo',
};

const DEMO_KID = 'kalshi-demo-isv-deposit-2026-12';
const NOW = Date.parse('2026-12-10T00:00:00.000Z');

const withWindow = (
  key: KalshiDepositSigningKey,
  bounds: Pick<KalshiDepositSigningKey, 'notBefore' | 'expiresAt'>,
): KalshiDepositSigningKey => ({ ...key, ...bounds });

/** A key set with an audience, so only the key filter decides the outcome. */
const bundledSetOf = (
  keys: readonly KalshiDepositSigningKey[],
): KalshiDepositSigningKeySet => ({
  revision: 'test',
  audience: 'test-audience',
  keys,
});

describe('BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS', () => {
  const everyBundledKey = Object.entries(BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS) //
    .flatMap(([env, set]) => set.keys.map((key) => [env, key] as const));

  it('ships the Kalshi demo key and its observed audience on demo', () => {
    expect(BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS[ApiEnv.Dev]).toStrictEqual({
      revision: 'kalshi-deposit-signing-keys-demo-2026-12',
      audience: 'c5515c51-4f8a-493e-80e2-c876a4110c42',
      keys: [
        {
          kid: DEMO_KID,
          alg: 'ES256',
          publicKey: {
            kty: 'EC',
            crv: 'P-256',
            x: 'KI_19GcJbwUZ89nXxbwno002wHRg7aztdI8voiFiS3Q',
            y: 'iMkMpQjWuE0dW8LsgUt-c38rVNtq4JFhuKm_ZV1xxdw',
          },
          thumbprint: 'ajhCN8jm2akqTB5zopY3diEt3V_3VtlMHhjzKiBGXEI',
        },
      ],
    });
  });

  it('ships no keys and no audience for UAT and production', () => {
    expect(BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS[ApiEnv.Uat]).toStrictEqual({
      revision: 'kalshi-deposit-signing-keys-uat-unpublished',
      audience: undefined,
      keys: [],
    });
    expect(BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS[ApiEnv.Prod]).toStrictEqual({
      revision: 'kalshi-deposit-signing-keys-prod-unpublished',
      audience: undefined,
      keys: [],
    });
  });

  it('declares the RFC 7638 thumbprint the bundled key actually has', () => {
    for (const [env, key] of everyBundledKey) {
      expect({
        env,
        kid: key.kid,
        thumbprint: rfc7638Thumbprint(key.publicKey),
      }).toStrictEqual({ env, kid: key.kid, thumbprint: key.thumbprint });
    }
  });

  it('bundles only keys in the fixed ES256 P-256 shape', () => {
    for (const [, key] of everyBundledKey) {
      expect(key.alg).toBe('ES256');
      expect(key.publicKey.kty).toBe('EC');
      expect(key.publicKey.crv).toBe('P-256');
      // A P-256 coordinate is 32 bytes: 43 base64url characters.
      expect(Buffer.from(key.publicKey.x, 'base64url')).toHaveLength(32);
      expect(Buffer.from(key.publicKey.y, 'base64url')).toHaveLength(32);
      expect(key.kid.length).toBeGreaterThan(0);
    }
  });
});

describe('resolveKalshiDepositSigningKeyEnv', () => {
  // `getKalshiDepositSigningKeyEnv` is the `process.env` wrapper around this,
  // left untested for the same reason `getPredictApiUrl` is: the test Babel
  // config inlines `process.env.MM_API_ENV` at transform time, so a test that
  // mutates it would assert on the inlined value rather than on the read.
  it('follows the API environment for dev and UAT', () => {
    expect(
      resolveKalshiDepositSigningKeyEnv({
        rawApiEnv: 'dev',
        apiEnv: ApiEnv.Dev,
        isDevelopment: false,
      }),
    ).toBe(ApiEnv.Dev);
    expect(
      resolveKalshiDepositSigningKeyEnv({
        rawApiEnv: 'uat',
        apiEnv: ApiEnv.Uat,
        isDevelopment: false,
      }),
    ).toBe(ApiEnv.Uat);
  });

  it('uses prod when the API environment is explicitly prod', () => {
    expect(
      resolveKalshiDepositSigningKeyEnv({
        rawApiEnv: 'prod',
        apiEnv: ApiEnv.Prod,
        isDevelopment: false,
      }),
    ).toBe(ApiEnv.Prod);
  });

  it('uses demo for a local development build with no API environment set', () => {
    // `getApiEnv()` reads an unset variable as prod, but the Predict host for
    // that build is dev. The key set must describe the host actually called.
    expect(
      resolveKalshiDepositSigningKeyEnv({
        rawApiEnv: undefined,
        apiEnv: ApiEnv.Prod,
        isDevelopment: true,
      }),
    ).toBe(ApiEnv.Dev);
  });

  it('uses prod for a release build with no API environment set', () => {
    expect(
      resolveKalshiDepositSigningKeyEnv({
        rawApiEnv: undefined,
        apiEnv: ApiEnv.Prod,
        isDevelopment: false,
      }),
    ).toBe(ApiEnv.Prod);
  });
});

describe('selectUsableKalshiDepositSigningKeys', () => {
  it('keeps every bundled key that is inside its window', () => {
    expect(
      selectUsableKalshiDepositSigningKeys([ROTATION_KEY_A, ROTATION_KEY_B], {
        revokedKeyIds: [],
        now: NOW,
      }),
    ).toStrictEqual([ROTATION_KEY_A, ROTATION_KEY_B]);
  });

  it('keeps two keys usable at once so a rotation needs no release', () => {
    // The overlap is the whole point: both keys verify while Kalshi switches
    // signing from one to the other.
    const usable = selectUsableKalshiDepositSigningKeys(
      [
        withWindow(ROTATION_KEY_A, { expiresAt: '2027-01-01T00:00:00.000Z' }),
        ROTATION_KEY_B,
      ],
      { revokedKeyIds: [], now: NOW },
    );

    expect(usable.map((key) => key.kid)).toStrictEqual([
      ROTATION_KEY_A.kid,
      ROTATION_KEY_B.kid,
    ]);
  });

  it('drops a revoked kid and keeps the rest', () => {
    const usable = selectUsableKalshiDepositSigningKeys(
      [ROTATION_KEY_A, ROTATION_KEY_B],
      { revokedKeyIds: [ROTATION_KEY_A.kid], now: NOW },
    );

    expect(usable).toStrictEqual([ROTATION_KEY_B]);
  });

  it('ignores a revoked kid this build does not bundle', () => {
    const usable = selectUsableKalshiDepositSigningKeys(
      [ROTATION_KEY_A, ROTATION_KEY_B],
      { revokedKeyIds: ['kalshi-prod-isv-deposit-2027-01'], now: NOW },
    );

    expect(usable).toStrictEqual([ROTATION_KEY_A, ROTATION_KEY_B]);
  });

  it('drops a key at and after its expiry', () => {
    const expiresAt = '2026-12-10T00:00:00.000Z';
    const expired = withWindow(ROTATION_KEY_A, { expiresAt });

    expect(
      selectUsableKalshiDepositSigningKeys([expired], {
        revokedKeyIds: [],
        now: NOW,
      }),
    ).toStrictEqual([]);
    expect(
      selectUsableKalshiDepositSigningKeys([expired], {
        revokedKeyIds: [],
        now: NOW - 1,
      }),
    ).toStrictEqual([expired]);
  });

  it('keeps a key from its notBefore onward', () => {
    const notBefore = '2026-12-10T00:00:00.000Z';
    const pending = withWindow(ROTATION_KEY_B, { notBefore });

    expect(
      selectUsableKalshiDepositSigningKeys([pending], {
        revokedKeyIds: [],
        now: NOW,
      }),
    ).toStrictEqual([pending]);
    expect(
      selectUsableKalshiDepositSigningKeys([pending], {
        revokedKeyIds: [],
        now: NOW - 1,
      }),
    ).toStrictEqual([]);
  });

  it('drops a key whose time window cannot be read', () => {
    expect(
      selectUsableKalshiDepositSigningKeys(
        [withWindow(ROTATION_KEY_A, { expiresAt: 'next tuesday' })],
        { revokedKeyIds: [], now: NOW },
      ),
    ).toStrictEqual([]);
    expect(
      selectUsableKalshiDepositSigningKeys(
        [withWindow(ROTATION_KEY_A, { notBefore: 'not a date' })],
        { revokedKeyIds: [], now: NOW },
      ),
    ).toStrictEqual([]);
  });

  it('drops an entry that is not an ES256 key', () => {
    const es384 = {
      ...ROTATION_KEY_A,
      alg: 'ES384',
    } as unknown as KalshiDepositSigningKey;
    const pem = {
      ...ROTATION_KEY_A,
      publicKey: {
        kty: 'RSA',
        crv: 'P-256',
        x: '-----BEGIN PUBLIC KEY-----',
        y: '-----END PUBLIC KEY-----',
      },
    } as unknown as KalshiDepositSigningKey;

    expect(
      selectUsableKalshiDepositSigningKeys([es384, pem], {
        revokedKeyIds: [],
        now: NOW,
      }),
    ).toStrictEqual([]);
  });

  it('drops malformed entries without touching valid ones', () => {
    const malformed = [
      { ...ROTATION_KEY_A, kid: '' },
      {
        ...ROTATION_KEY_A,
        publicKey: { ...ROTATION_KEY_A.publicKey, crv: 'P-384' },
      },
      // A coordinate one byte short is a different key, not a rounding issue.
      {
        ...ROTATION_KEY_A,
        publicKey: {
          ...ROTATION_KEY_A.publicKey,
          x: 'KI_19GcJbwUZ89nXxbwno002wHRg7aztdI8voiFiS3',
        },
      },
      { ...ROTATION_KEY_A, thumbprint: '' },
    ] as unknown as KalshiDepositSigningKey[];

    expect(
      selectUsableKalshiDepositSigningKeys([...malformed, ROTATION_KEY_B], {
        revokedKeyIds: [],
        now: NOW,
      }),
    ).toStrictEqual([ROTATION_KEY_B]);
  });
});

describe('resolveKalshiDepositSigningKeySet', () => {
  it('returns the bundled demo key and its audience for demo', () => {
    const result = resolveKalshiDepositSigningKeySet({
      env: ApiEnv.Dev,
      revokedKeyIds: [],
      verificationEnabled: true,
      now: NOW,
    });

    expect(result).toStrictEqual({
      usable: true,
      env: ApiEnv.Dev,
      revision: 'kalshi-deposit-signing-keys-demo-2026-12',
      audience: 'c5515c51-4f8a-493e-80e2-c876a4110c42',
      keys: BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS[ApiEnv.Dev].keys,
      alert: false,
    });
  });

  it('refuses demo when the bundled kid is revoked, and raises the signal', () => {
    expect(
      resolveKalshiDepositSigningKeySet({
        env: ApiEnv.Dev,
        revokedKeyIds: [DEMO_KID],
        verificationEnabled: true,
        now: NOW,
      }),
    ).toStrictEqual({
      usable: false,
      env: ApiEnv.Dev,
      revision: 'kalshi-deposit-signing-keys-demo-2026-12',
      refusal: 'no-usable-keys',
      alert: true,
    });
  });

  it('stays usable when the revocation list names an unbundled kid', () => {
    const result = resolveKalshiDepositSigningKeySet({
      env: ApiEnv.Dev,
      revokedKeyIds: ['kalshi-prod-isv-deposit-2027-01'],
      verificationEnabled: true,
      now: NOW,
    });

    expect(result.usable).toBe(true);
  });

  it('refuses an environment that bundles no keys, and raises the signal', () => {
    for (const env of [ApiEnv.Uat, ApiEnv.Prod]) {
      const result = resolveKalshiDepositSigningKeySet({
        env,
        revokedKeyIds: [],
        verificationEnabled: true,
        now: NOW,
      });

      expect(result).toStrictEqual({
        usable: false,
        env,
        revision: BUNDLED_KALSHI_DEPOSIT_SIGNING_KEYS[env].revision,
        refusal: 'no-bundled-keys',
        alert: true,
      });
    }
  });

  it('reports nothing to alert on while verification is off', () => {
    const result = resolveKalshiDepositSigningKeySet({
      env: ApiEnv.Prod,
      revokedKeyIds: [],
      verificationEnabled: false,
      now: NOW,
    });

    expect(result).toStrictEqual({
      usable: false,
      env: ApiEnv.Prod,
      revision: 'kalshi-deposit-signing-keys-prod-unpublished',
      refusal: 'verification-disabled',
      alert: false,
    });
  });

  it('evaluates the window against the time it is asked, not at module load', () => {
    const expiresAt = '2026-12-11T00:00:00.000Z';
    const options = {
      env: ApiEnv.Dev,
      bundled: bundledSetOf([withWindow(ROTATION_KEY_A, { expiresAt })]),
      revokedKeyIds: [],
      verificationEnabled: true,
    };

    expect(
      evaluateKalshiDepositSigningKeySet({ ...options, now: NOW }).usable,
    ).toBe(true);
    // One instant later the same set must notice the key expired. A cached
    // result would keep answering `usable` until the process restarted.
    expect(
      evaluateKalshiDepositSigningKeySet({
        ...options,
        now: Date.parse(expiresAt),
      }),
    ).toStrictEqual({
      usable: false,
      env: ApiEnv.Dev,
      revision: 'test',
      refusal: 'no-usable-keys',
      alert: true,
    });
  });
});

describe('evaluateKalshiDepositSigningKeySet', () => {
  it('refuses a set that ships keys but no audience', () => {
    // Reachable in real life: Kalshi can publish a UAT key before confirming
    // that environment's `aud` (PRED-1698).
    expect(
      evaluateKalshiDepositSigningKeySet({
        env: ApiEnv.Uat,
        bundled: {
          revision: 'uat-with-key',
          audience: undefined,
          keys: [ROTATION_KEY_A],
        },
        revokedKeyIds: [],
        verificationEnabled: true,
        now: NOW,
      }),
    ).toStrictEqual({
      usable: false,
      env: ApiEnv.Uat,
      revision: 'uat-with-key',
      refusal: 'no-audience',
      alert: true,
    });
  });

  it('never reports a usable set as an alert', () => {
    expect(
      evaluateKalshiDepositSigningKeySet({
        env: ApiEnv.Uat,
        bundled: bundledSetOf([ROTATION_KEY_A, ROTATION_KEY_B]),
        revokedKeyIds: [],
        verificationEnabled: true,
        now: NOW,
      }).alert,
    ).toBe(false);
  });
});
