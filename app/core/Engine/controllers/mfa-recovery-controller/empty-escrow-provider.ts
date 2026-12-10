import type {
  AuthControllerToken,
  Mutation,
  RecoveryEscrowProvider,
} from '@metamask/mfa-recovery-controller';
import { MfaRecoveryControllerError } from './errors';

const NOT_CONFIGURED_CODE = 'escrow_not_configured';
const NOT_CONFIGURED_MESSAGE = 'No recovery escrow is configured';

/**
 * Placeholder escrow used until a recovery escrow is integrated. The
 * controller requires at least one escrow, so this satisfies that requirement
 * while reporting the escrow as unavailable and rejecting every operation.
 */
export class EmptyEscrowProvider implements RecoveryEscrowProvider {
  readonly id = 'empty';

  readonly authAudience = '';

  readonly wrapPublicKey = new Uint8Array();

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async generateChallenge(
    _authControllerToken: AuthControllerToken,
  ): Promise<never> {
    throw notConfiguredError();
  }

  async getIdentifiers(
    _authControllerToken: AuthControllerToken,
  ): Promise<never> {
    throw notConfiguredError();
  }

  async getMutationReceipt(
    _authControllerToken: AuthControllerToken,
    _mutation: Mutation,
  ): Promise<never> {
    throw notConfiguredError();
  }

  async getSecret(): Promise<never> {
    throw notConfiguredError();
  }

  async applyMutation(): Promise<never> {
    throw notConfiguredError();
  }

  async verifyReceipt(): Promise<boolean> {
    return false;
  }
}

function notConfiguredError(): MfaRecoveryControllerError {
  return new MfaRecoveryControllerError(
    NOT_CONFIGURED_MESSAGE,
    NOT_CONFIGURED_CODE,
  );
}
