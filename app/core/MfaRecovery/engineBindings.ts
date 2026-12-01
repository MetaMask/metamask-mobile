import Engine from '../Engine';
import { getMfaRecoveryServiceMessenger } from '../Engine/messengers/mfa-recovery-controller-messenger';
import type { RootMessenger } from '../Engine/types';
import { MfaRecoveryService } from './services/mfa-recovery-service';

/**
 * Delegation registers the messenger on the root for good, so build the
 * service once per Engine messenger instead of once per run.
 */
let cached: { root: RootMessenger; service: MfaRecoveryService } | undefined;

/**
 * Returns the recovery service wired to the Engine controllers. The caller
 * verifies the user before calling service methods that require it.
 *
 * @returns The service.
 */
export function getMfaRecoveryService(): MfaRecoveryService {
  const root: RootMessenger = Engine.controllerMessenger;
  if (cached?.root !== root) {
    cached = {
      root,
      service: new MfaRecoveryService({
        messenger: getMfaRecoveryServiceMessenger(root),
      }),
    };
  }
  return cached.service;
}
