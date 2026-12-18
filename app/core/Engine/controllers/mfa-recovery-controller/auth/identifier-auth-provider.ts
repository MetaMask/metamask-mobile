import { toChecksumHexAddress } from '@metamask/controller-utils';
import { bytesToHex } from '@metamask/byte-utils';
import type {
  Identifier,
  KeyBoundIdentifierLogin,
  KeyBoundIdentifierTokenRequest,
  RecoveryIdentifierAuthProvider,
} from '@metamask/mfa-recovery-controller';
import { SIWE_CHAIN_ID, SIWE_DOMAIN } from '../config';
import { MfaRecoveryControllerError } from '../errors';
import {
  PlatformPasskeyIdentifierAuthProvider,
  type PasskeyAssertionGetter,
} from './passkey-identifier-auth-provider';
import type { SiweSigner } from './srp-siwe-signer';
import { keyBoundDigest } from './key-bound-digest';
import { SocialIdentifierAuthProvider } from './social-identifier-auth-provider';

export { keyBoundDigest } from './key-bound-digest';
export {
  createSocialIdentifier,
  SocialIdentifierAuthProvider,
} from './social-identifier-auth-provider';

/** Builds a SIWE recovery identifier for an Ethereum address. */
export function createSiweIdentifier(address: string): Identifier {
  return {
    type: 'siwe',
    namespace: `${SIWE_DOMAIN}:${SIWE_CHAIN_ID}`,
    value: address.toLowerCase(),
    verifier: { domain: SIWE_DOMAIN, chainId: SIWE_CHAIN_ID },
  };
}

/**
 * Signs key-bound SIWE identifier proofs with the primary SRP's
 * message-signing key, the same key profile sign-in uses.
 */
export class SiweIdentifierAuthProvider
  implements RecoveryIdentifierAuthProvider
{
  readonly #signer: SiweSigner;

  constructor({ signer }: { signer: SiweSigner }) {
    this.#signer = signer;
  }

  async getKeyBoundIdentifierLogin(
    params: KeyBoundIdentifierTokenRequest,
  ): Promise<KeyBoundIdentifierLogin> {
    const address = await this.#signer.getAddress();
    const nonce = bytesToHex(
      await keyBoundDigest(
        params.proofPublicKey,
        params.requestHash,
        params.notAfter,
      ),
    );
    const message = [
      `${SIWE_DOMAIN} wants you to sign in with your Ethereum account:`,
      toChecksumHexAddress(address),
      '',
      'Authorize MetaMask MFA recovery.',
      '',
      `URI: https://${SIWE_DOMAIN}`,
      'Version: 1',
      `Chain ID: ${SIWE_CHAIN_ID}`,
      `Nonce: ${nonce}`,
      `Issued At: ${new Date().toISOString()}`,
    ].join('\n');
    const signature = await this.#signer.signMessage(message);

    return {
      token: {
        identifier: params.identifier,
        proofPublicKey: params.proofPublicKey,
        requestHash: params.requestHash,
        notAfter: params.notAfter,
        providerAssertion: { message, signature },
      },
    };
  }
}

export interface RecoveryIdentifierRouterOptions {
  /**
   * Signs SIWE identifier proofs with the primary SRP's message-signing key.
   * When omitted, SIWE identifiers are rejected as unsupported.
   */
  siweSigner?: SiweSigner;
  /**
   * Runs the platform passkey assertion ceremony. When omitted, passkey
   * identifiers are rejected as unsupported.
   */
  getPasskeyAssertion?: PasskeyAssertionGetter;
}

/**
 * Routes recovery identifier proofs to the provider for each identifier type.
 * Social is always available. Passkey and SIWE are registered only when their
 * dependencies are supplied, so social-login-only wiring can construct the
 * router with no options. SIWE proofs need an unlocked keyring, so they only
 * work while the wallet is unlocked; locked recovery proves with passkey or
 * social.
 */
export class RecoveryIdentifierRouter
  implements RecoveryIdentifierAuthProvider
{
  readonly #providers: ReadonlyMap<string, RecoveryIdentifierAuthProvider>;

  constructor({
    getPasskeyAssertion,
    siweSigner,
  }: RecoveryIdentifierRouterOptions = {}) {
    const providers = new Map<string, RecoveryIdentifierAuthProvider>([
      ['social', new SocialIdentifierAuthProvider()],
    ]);
    if (getPasskeyAssertion) {
      providers.set(
        'passkey',
        new PlatformPasskeyIdentifierAuthProvider({ get: getPasskeyAssertion }),
      );
    }
    if (siweSigner) {
      providers.set(
        'siwe',
        new SiweIdentifierAuthProvider({ signer: siweSigner }),
      );
    }
    this.#providers = providers;
  }

  async getKeyBoundIdentifierLogin(
    params: KeyBoundIdentifierTokenRequest,
  ): Promise<KeyBoundIdentifierLogin> {
    const provider = this.#providers.get(params.identifier.type);
    if (!provider) {
      throw new MfaRecoveryControllerError(
        `Unsupported recovery identifier type: ${params.identifier.type}`,
        'unsupported_identifier_type',
      );
    }
    return await provider.getKeyBoundIdentifierLogin(params);
  }
}
