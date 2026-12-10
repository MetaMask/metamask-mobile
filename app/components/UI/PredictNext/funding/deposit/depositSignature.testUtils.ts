// Use an independent ES256 implementation and a throwaway key for tests.
// eslint-disable-next-line import-x/no-nodejs-modules
import { generateKeyPairSync, sign } from 'node:crypto';
import { fixtureThumbprint } from '../../config/kalshiDepositSigningKeys.testUtils';
import type { KalshiDepositSigningKey } from '../../config/kalshiDepositSigningKeys';
import type { PredictDepositOperation, PredictFundingPlan } from '../../types';
import type { DepositPlanVerificationDeps } from './checkDepositPlan';

export const DEPOSIT_TEST_SUBJECT = 'test-kalshi-profile';
export const DEPOSIT_TEST_AUDIENCE = 'test-kalshi-isv';
const VENUE_DEPOSIT_ID = '01a1d11a-2101-76b2-9b0f-d477e21a75c9';
const { publicKey, privateKey } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
});
const { kty, crv, x, y } = publicKey.export({ format: 'jwk' });
if (kty !== 'EC' || crv !== 'P-256' || !x || !y) {
  throw new Error('Expected a P-256 test key');
}
export const DEPOSIT_TEST_KEY: KalshiDepositSigningKey = {
  kty,
  crv,
  x,
  y,
  kid: 'deposit-test-key',
  alg: 'ES256',
  revoked: false,
  thumbprint: fixtureThumbprint({ kty, crv, x, y }),
};

export const depositTestFeatureFlags = {
  predictConfig: {
    enabled: true,
    venues: {
      polymarket: { enabled: false },
      kalshi: {
        enabled: true,
        aud: DEPOSIT_TEST_AUDIENCE,
        allowedKeys: [DEPOSIT_TEST_KEY],
      },
    },
    venueSelection: { enabled: false },
  },
};

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** Build the signature fields the API sends with a wallet-transfer step. */
export function makeDepositSignature(
  plan: PredictFundingPlan,
  subject = DEPOSIT_TEST_SUBJECT,
) {
  const exp = Math.ceil(Date.parse(plan.planExpiresAt) / 1_000);
  const header = encode({ alg: 'ES256', kid: DEPOSIT_TEST_KEY.kid });
  const payload = encode({
    aud: DEPOSIT_TEST_AUDIENCE,
    sub: subject,
    deposit_id: VENUE_DEPOSIT_ID,
    address: plan.depositAddress,
    network: 'base',
    token_contract_address: plan.tokenContract,
    amount_cents: Math.round(Number(plan.amount) * 100),
    iat: exp - 900,
    exp,
  });
  const input = `${header}.${payload}`;
  return {
    signature: `${input}.${sign('sha256', Buffer.from(input), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`,
    signatureType: 'JWT' as const,
    venueDepositId: VENUE_DEPOSIT_ID,
  };
}

/** Attach a synthetic signature to a test deposit's wallet-transfer step. */
export function signTestDeposit(
  deposit: PredictDepositOperation,
  subject?: string,
): PredictDepositOperation {
  const { next } = deposit;
  return next?.kind === 'wallet_transfer'
    ? { ...deposit, next: { ...next, ...makeDepositSignature(next, subject) } }
    : deposit;
}

/** Test trust inputs, independent of the deposit response. */
export const depositTestVerification: Omit<DepositPlanVerificationDeps, 'now'> =
  {
    getExpectedSubject: async () => DEPOSIT_TEST_SUBJECT,
    getSigningKeySet: () => ({
      status: 'ready',
      aud: DEPOSIT_TEST_AUDIENCE,
      keys: [DEPOSIT_TEST_KEY],
    }),
  };
