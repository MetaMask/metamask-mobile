// Sign with Node so the fixture does not share the verifier's crypto code.
// eslint-disable-next-line import-x/no-nodejs-modules
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import type { RootState } from '../../../../../reducers';
import Logger from '../../../../../util/Logger';
import { fixtureThumbprint } from '../../config/kalshiDepositSigningKeys.testUtils';
import type { KalshiDepositSigningKey } from '../../config/kalshiDepositSigningKeys';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../../config/depositEnvironment';
import { parsePredictDepositOperation } from '../../contracts/v1/funding';
import awaitingTransfer from '../../contracts/v1/fixtures/funding-contract/awaiting-transfer.json';
import {
  selectKalshiDepositSigningKeySet,
  type KalshiDepositSigningKeySet,
} from '../../selectors/predictConfig';
import type { PredictFundingPlan } from '../../types';
import {
  verifyKalshiDepositSignature,
  type KalshiDepositSignatureVerification,
} from './verifyKalshiDepositSignature';

jest.mock('../../../../../util/Logger', () => ({ error: jest.fn() }));

const context = {
  operationId: awaitingTransfer.operationId,
  now: Date.parse('2026-11-13T12:00:00.000Z'),
  expectedSubject: 'test-kalshi-subject',
};
const aud = 'test-isv';
const issuedAt = context.now / 1000;
const claims = {
  aud,
  sub: context.expectedSubject,
  deposit_id: '01a1d11a-2101-76b2-9b0f-d477e21a75c9',
  address: '0xabc1230000000000000000000000000000000000',
  network: 'base',
  token_currency: 'USDC',
  token_contract_address: BASE_SEPOLIA_DEPOSIT_NETWORK.usdc.address,
  amount_cents: 29,
  iat: issuedAt,
  exp: issuedAt + 900,
};

function createSigner(kid: string): {
  key: KalshiDepositSigningKey;
  privateKey: KeyObject;
} {
  const { publicKey, privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const { kty, crv, x, y } = publicKey.export({ format: 'jwk' });
  if (kty !== 'EC' || crv !== 'P-256' || !x || !y) {
    throw new Error('Expected a P-256 public JWK');
  }
  const key: KalshiDepositSigningKey = {
    kid,
    kty,
    crv,
    x,
    y,
    alg: 'ES256',
    revoked: false,
    thumbprint: fixtureThumbprint({ kty, crv, x, y }),
  };
  return { key, privateKey };
}

const outgoing = createSigner('old-key');
const incoming = createSigner('new-key');
const protectedHeader = { alg: 'ES256', typ: 'JWT', kid: outgoing.key.kid };
const encodeJson = (value: unknown): string =>
  Buffer.from(JSON.stringify(value, null, 2)).toString('base64url');

function compactJws(
  payload: unknown = claims,
  header = protectedHeader,
  privateKey: KeyObject = outgoing.privateKey,
): string {
  const input = `${encodeJson(header)}.${encodeJson(payload)}`;
  // Node returns raw r||s when requested; these are the actual JWS bytes.
  const signature = sign('sha256', Buffer.from(input, 'ascii'), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${input}.${signature.toString('base64url')}`;
}

function parsedPlan(
  signature: string | null = compactJws(),
  overrides: { signatureType?: unknown; venueDepositId?: string } = {},
  planOverrides: Partial<typeof awaitingTransfer.next> = {},
): PredictFundingPlan {
  const next = {
    ...awaitingTransfer.next,
    amount: '0.29',
    depositAddress: claims.address,
    ...planOverrides,
  };
  const { next: plan } = parsePredictDepositOperation({
    ...awaitingTransfer,
    ...next,
    next,
    venueDepositId: claims.deposit_id,
    signature,
    signatureType: 'JWT',
    ...overrides,
  });
  if (plan?.kind !== 'wallet_transfer') {
    throw new Error('Expected a wallet-transfer plan');
  }
  return plan;
}

const ready = (
  first: KalshiDepositSigningKey = outgoing.key,
  ...rest: KalshiDepositSigningKey[]
): KalshiDepositSigningKeySet => ({
  status: 'ready',
  aud,
  keys: [first, ...rest],
});

const refused = (
  reason: Extract<
    KalshiDepositSignatureVerification,
    { status: 'unverified' }
  >['reason'],
): KalshiDepositSignatureVerification => ({ status: 'unverified', reason });

/** Exercise the real selector (including the key parser) during rotations. */
const selectKeys = (
  allowedKeys: KalshiDepositSigningKey[],
  audience: string | null = aud,
): KalshiDepositSigningKeySet => {
  const state = {
    settings: { basicFunctionalityEnabled: true },
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: {
          cacheTimestamp: 1,
          remoteFeatureFlags: {
            predictConfig: {
              enabled: true,
              venues: {
                polymarket: { enabled: false },
                kalshi: { enabled: true, allowedKeys, aud: audience },
              },
              venueSelection: { enabled: false },
            },
          },
        },
      },
    },
  } as unknown as RootState;
  return selectKalshiDepositSigningKeySet(state);
};

afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe('verifyKalshiDepositSignature', () => {
  it.each([BASE_SEPOLIA_DEPOSIT_NETWORK, BASE_DEPOSIT_NETWORK])(
    'accepts an ES256 token for $networkName without reserializing signed JSON',
    ({ chainId, usdc }) => {
      const signature = compactJws({
        ...claims,
        address: claims.address.toUpperCase(),
        token_contract_address: usdc.address.toLowerCase(),
      });
      const plan = parsedPlan(
        signature,
        {},
        { chainId, tokenContract: usdc.address },
      );

      const result = verifyKalshiDepositSignature(plan, ready(), context);

      expect(result).toStrictEqual({ status: 'verified' });
    },
  );

  it('accepts a raw ES256 signature with a high S value', () => {
    const [header, payload, encoded] = compactJws().split('.');
    const bytes = Buffer.from(encoded, 'base64url');
    const order =
      0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
    const s = BigInt(`0x${bytes.subarray(32).toString('hex')}`);
    const highS = s > order / 2n ? s : order - s;
    const raw = Buffer.concat([
      bytes.subarray(0, 32),
      Buffer.from(highS.toString(16).padStart(64, '0'), 'hex'),
    ]);
    const plan = parsedPlan(
      `${header}.${payload}.${raw.toString('base64url')}`,
    );

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual({ status: 'verified' });
  });

  it.each([
    { amount_cents: 30 },
    { network: 'solana' },
    { deposit_id: 'another-deposit' },
    { address: '0x1111111111111111111111111111111111111111' },
    { token_contract_address: BASE_DEPOSIT_NETWORK.usdc.address },
  ])('rejects signed bytes changed to %j', (override) => {
    const [header, , signature] = compactJws().split('.');
    const plan = parsedPlan(
      `${header}.${encodeJson({ ...claims, ...override })}.${signature}`,
    );

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('invalid-signature'));
  });

  it('rejects a valid signature made by a different key under the expected kid', () => {
    const plan = parsedPlan(
      compactJws(claims, protectedHeader, incoming.privateKey),
    );

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('invalid-signature'));
  });

  it('rejects a kid outside the trust set even when its signature is valid', () => {
    const plan = parsedPlan();

    const result = verifyKalshiDepositSignature(
      plan,
      ready(incoming.key),
      context,
    );

    expect(result).toStrictEqual(refused('unknown-kid'));
  });

  it.each([
    ['revoked', { revoked: true }, 'key-revoked'],
    [
      'expired',
      { expiresAt: new Date(context.now).toISOString() },
      'key-expired',
    ],
    [
      'not yet active',
      { notBefore: new Date(context.now + 1).toISOString() },
      'key-not-yet-valid',
    ],
  ] as const)(
    'rejects a %s key in a held selection',
    (_label, override, reason) => {
      const plan = parsedPlan();
      const keys = ready({ ...outgoing.key, ...override }, incoming.key);

      const result = verifyKalshiDepositSignature(plan, keys, context);

      expect(result).toStrictEqual(refused(reason));
    },
  );

  it('verifies either key during rotation and refuses the outgoing key at retirement', () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(context.now);
    const retiresAt = context.now + 60_000;
    const configured = [
      { ...outgoing.key, expiresAt: new Date(retiresAt).toISOString() },
      { ...incoming.key, notBefore: new Date(context.now).toISOString() },
    ];
    const oldPlan = parsedPlan();
    const newPlan = parsedPlan(
      compactJws(
        claims,
        { ...protectedHeader, kid: incoming.key.kid },
        incoming.privateKey,
      ),
    );

    const overlap = selectKeys(configured);
    const oldDuringOverlap = verifyKalshiDepositSignature(
      oldPlan,
      overlap,
      context,
    );
    const newDuringOverlap = verifyKalshiDepositSignature(
      newPlan,
      overlap,
      context,
    );
    clock.mockReturnValue(retiresAt);
    const oldAfterRotation = verifyKalshiDepositSignature(
      oldPlan,
      selectKeys(configured),
      { ...context, now: retiresAt },
    );

    expect(oldDuringOverlap).toStrictEqual({ status: 'verified' });
    expect(newDuringOverlap).toStrictEqual({ status: 'verified' });
    expect(oldAfterRotation).toStrictEqual(refused('unknown-kid'));
  });

  it.each([
    [{ aud: 'another-isv' }, 'audience-mismatch'],
    [{ sub: 'another-user' }, 'user-mismatch'],
    [{ deposit_id: 'another-operation' }, 'deposit-id-mismatch'],
    [
      { address: '0x1111111111111111111111111111111111111111' },
      'address-mismatch',
    ],
    [{ network: 'solana' }, 'network-mismatch'],
    [
      { token_contract_address: BASE_DEPOSIT_NETWORK.usdc.address },
      'token-contract-mismatch',
    ],
    [{ token_currency: 'USDT' }, 'token-contract-mismatch'],
    [{ amount_cents: 30 }, 'amount-mismatch'],
    [{ amount_cents: 29.5 }, 'amount-mismatch'],
    [{ exp: issuedAt + 901 }, 'invalid-token-window'],
    [{ iat: 'invalid' }, 'invalid-token-window'],
    [{ nbf: issuedAt + 31 }, 'token-not-yet-valid'],
  ] as const)(
    'rejects a valid signature for mismatching claims %j',
    (override, reason) => {
      const plan = parsedPlan(compactJws({ ...claims, ...override }));

      const result = verifyKalshiDepositSignature(plan, ready(), context);

      expect(result).toStrictEqual(refused(reason));
      expect(Logger.error).not.toHaveBeenCalled();
    },
  );

  it('rejects a genuine token relayed with a swapped plan destination', () => {
    const plan = parsedPlan(
      compactJws(),
      {},
      {
        depositAddress: '0x1111111111111111111111111111111111111111',
      },
    );

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('address-mismatch'));
  });

  it('rejects a mainnet plan carrying the signed testnet contract', () => {
    const plan = parsedPlan(
      compactJws(),
      {},
      { chainId: BASE_DEPOSIT_NETWORK.chainId },
    );

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('token-contract-mismatch'));
  });

  it('refuses to verify without a client-trusted subject', () => {
    const plan = parsedPlan();

    const result = verifyKalshiDepositSignature(plan, ready(), {
      ...context,
      expectedSubject: undefined,
    });

    expect(result).toStrictEqual(refused('missing-expected-subject'));
  });

  it('returns expired at the signed expiry even on a retry of the same plan', () => {
    const plan = parsedPlan();

    const result = verifyKalshiDepositSignature(plan, ready(), {
      ...context,
      now: claims.exp * 1000,
    });

    expect(result).toStrictEqual(refused('expired'));
  });

  it('rejects a malformed nbf even when the token has expired', () => {
    const plan = parsedPlan(compactJws({ ...claims, nbf: 'invalid' }));

    const result = verifyKalshiDepositSignature(plan, ready(), {
      ...context,
      now: claims.exp * 1000,
    });

    expect(result).toStrictEqual(refused('invalid-token-window'));
  });

  it('rejects a non-finite clock before checking the signing key', () => {
    const plan = parsedPlan();

    const result = verifyKalshiDepositSignature(plan, ready(incoming.key), {
      ...context,
      now: Number.NaN,
    });

    expect(result).toStrictEqual(refused('invalid-token-window'));
  });

  it('returns expired when the plan deadline passes before the signed expiry', () => {
    const plan = parsedPlan(
      compactJws(),
      {},
      {
        planExpiresAt: new Date(context.now - 1).toISOString(),
      },
    );

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('expired'));
  });

  it('rejects a plan deadline later than the signed expiry', () => {
    const plan = parsedPlan(
      compactJws(),
      {},
      {
        planExpiresAt: new Date(claims.exp * 1000 + 1).toISOString(),
      },
    );

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('invalid-plan-expiry'));
  });

  it.each([
    [30_000, { status: 'verified' }],
    [30_001, refused('token-not-yet-valid')],
  ])(
    'applies the issuance skew limit to a device %i ms slow',
    (skew, expected) => {
      const plan = parsedPlan();

      const result = verifyKalshiDepositSignature(plan, ready(), {
        ...context,
        now: context.now - skew,
      });

      expect(result).toStrictEqual(expected);
    },
  );

  it.each([null, ''])('rejects a missing signature (%j)', (signature) => {
    const plan = parsedPlan(signature);

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('missing-signature'));
  });

  it.each([
    'not-a-jws',
    'a.b.c',
    `${compactJws()}.extra`,
    `${compactJws()}=`,
    `${compactJws()}\n`,
    compactJws().slice(0, -1),
    compactJws().replace(/^[^.]+/u, 'bm90LWpzb24'),
  ])('rejects malformed compact JWS %#', (signature) => {
    const plan = parsedPlan(signature);

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('malformed-signature'));
  });

  it('rejects a valid signature over a non-object payload', () => {
    const plan = parsedPlan(compactJws([]));

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('malformed-claims'));
  });

  it('rejects unsupported alg before checking signature width or looking up a kid', () => {
    const header = encodeJson({
      ...protectedHeader,
      alg: 'HS256',
      kid: 'unknown',
    });
    const hmac = Buffer.alloc(32).toString('base64url');
    const plan = parsedPlan(`${header}.${encodeJson(claims)}.${hmac}`);

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('unsupported-algorithm'));
  });

  it('rejects unsupported critical headers', () => {
    const header = { ...protectedHeader, crit: ['b64'], b64: false };
    const plan = parsedPlan(compactJws(claims, header));

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('unsupported-header'));
  });

  it.each(['JWS', '', 42])(
    'rejects an unknown wire signatureType %j',
    (signatureType) => {
      const plan = parsedPlan(compactJws(), { signatureType });

      const result = verifyKalshiDepositSignature(plan, ready(), context);

      expect(result).toStrictEqual(refused('unsupported-signature-type'));
    },
  );

  it('rejects a missing type for a present signature', () => {
    const plan = parsedPlan(compactJws(), { signatureType: null });

    const result = verifyKalshiDepositSignature(plan, ready(), context);

    expect(result).toStrictEqual(refused('missing-signature-type'));
  });

  it.each(['no-usable-keys', 'missing-audience'] as const)(
    'alerts exactly once when verification hits %s',
    (reason) => {
      const plan = parsedPlan();
      const keySet =
        reason === 'no-usable-keys'
          ? selectKeys([])
          : selectKeys([outgoing.key], null);

      const result = verifyKalshiDepositSignature(plan, keySet, context);

      expect(result).toStrictEqual(refused(reason));
      expect(Logger.error).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalledWith(
        new Error('PredictNext: Kalshi deposit signing config unavailable'),
        {
          tags: { feature: 'predict', venue: 'kalshi', reason },
          extras: { operationId: context.operationId },
        },
      );
    },
  );

  it.each(['flags-not-loaded', 'venue-disabled'] as const)(
    'refuses %s without an alert',
    (reason) => {
      const plan = parsedPlan();

      const result = verifyKalshiDepositSignature(
        plan,
        { status: 'unverified', reason },
        context,
      );

      expect(result).toStrictEqual(refused(reason));
      expect(Logger.error).not.toHaveBeenCalled();
    },
  );
});
