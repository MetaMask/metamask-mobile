// eslint-disable-next-line import-x/no-nodejs-modules
import { webcrypto } from 'crypto';
import {
  getEscrowPasskeyChallenge,
  type Identifier,
} from '@metamask/mfa-recovery-controller';
import { stringToBytes } from '@metamask/utils';
import {
  keyBoundDigest,
  RecoveryIdentifierRouter,
} from './identifier-auth-provider';
import { MfaRecoveryControllerError } from '../errors';

jest.mock('./social-identifier-auth-provider', () => ({
  createSocialIdentifier: jest.fn(),
  SOCIAL_IDENTIFIER_ISSUERS: {},
  SocialIdentifierAuthProvider: jest.fn().mockImplementation(() => ({
    getKeyBoundIdentifierLogin: jest.fn(async (params) => ({
      token: {
        ...params,
        providerAssertion: 'social-id-token',
      },
    })),
  })),
}));

const SOCIAL: Identifier = {
  type: 'social',
  namespace: 'https://accounts.google.com',
  value: 'google-user',
  verifier: { issuer: 'https://accounts.google.com' },
};

describe('keyBoundDigest', () => {
  const originalSubtle = global.crypto.subtle;

  beforeAll(() => {
    Object.defineProperty(global.crypto, 'subtle', {
      value: webcrypto.subtle,
      configurable: true,
    });
  });

  afterAll(() => {
    Object.defineProperty(global.crypto, 'subtle', {
      value: originalSubtle,
      configurable: true,
    });
  });

  it('matches the hash the escrow binds into its passkey challenge', async () => {
    const request = {
      identifier: { type: 'siwe', namespace: 'metamask.io:1', value: '0xabc' },
      proofPublicKey: new Uint8Array([1, 2, 3]),
      requestHash: '0xabc',
      notAfter: 1_700_000_300,
    };
    const prefixLength = stringToBytes('MetaMask escrow login:').length;

    const challenge = await getEscrowPasskeyChallenge(request);
    const digest = await keyBoundDigest(
      request.proofPublicKey,
      request.requestHash,
      request.notAfter,
    );

    expect(challenge.subarray(prefixLength)).toEqual(digest);
  });
});

describe('RecoveryIdentifierRouter', () => {
  const proofPublicKey = new Uint8Array([1, 2, 3]);
  const requestHash = '0xabc';
  const notAfter = 1_700_000_300;

  it('routes social identifiers to the social provider', async () => {
    const router = new RecoveryIdentifierRouter();

    const result = await router.getKeyBoundIdentifierLogin({
      identifier: SOCIAL,
      proofPublicKey,
      requestHash,
      notAfter,
    });

    expect(result.token.providerAssertion).toBe('social-id-token');
  });

  it('rejects unsupported identifier types', async () => {
    const router = new RecoveryIdentifierRouter();

    await expect(
      router.getKeyBoundIdentifierLogin({
        identifier: {
          type: 'webauthn',
          namespace: 'metamask.io',
          value: 'x',
        },
        proofPublicKey,
        requestHash,
        notAfter,
      }),
    ).rejects.toEqual(
      new MfaRecoveryControllerError(
        'Unsupported recovery identifier type: webauthn',
        'unsupported_identifier_type',
      ),
    );
  });
});
