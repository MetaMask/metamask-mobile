import type {
  KeyBoundIdentifierLogin,
  KeyBoundIdentifierTokenRequest,
  RecoveryIdentifierAuthProvider,
} from '@metamask/mfa-recovery-controller';
import { MfaRecoveryControllerError } from '../errors';
import { SocialIdentifierAuthProvider } from './social-identifier-auth-provider';

export { keyBoundDigest } from './key-bound-digest';
export {
  createSocialIdentifier,
  SOCIAL_IDENTIFIER_ISSUERS,
  SocialIdentifierAuthProvider,
} from './social-identifier-auth-provider';

/**
 * Routes recovery identifier proofs to the provider for each identifier type.
 * Social login and social recovery both go through the `social` provider.
 */
export class RecoveryIdentifierRouter
  implements RecoveryIdentifierAuthProvider
{
  readonly #providers: ReadonlyMap<string, RecoveryIdentifierAuthProvider>;

  constructor() {
    this.#providers = new Map<string, RecoveryIdentifierAuthProvider>([
      ['social', new SocialIdentifierAuthProvider()],
    ]);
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
