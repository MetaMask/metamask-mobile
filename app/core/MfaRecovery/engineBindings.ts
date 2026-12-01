import Engine from '../Engine';
import { getMfaRecoveryServiceMessenger } from '../Engine/messengers/mfa-recovery-controller-messenger';
import type { RootMessenger } from '../Engine/types';
import {
  MfaRecoveryService,
  type MfaRecoveryServiceMessenger,
} from './services/mfa-recovery-service';

/**
 * Delegation registers the messenger on the root for good, so build it once
 * per Engine messenger instead of once per run.
 */
let serviceMessenger:
  | { root: RootMessenger; messenger: MfaRecoveryServiceMessenger }
  | undefined;

function getServiceMessenger(): MfaRecoveryServiceMessenger {
  const root: RootMessenger = Engine.controllerMessenger;
  if (serviceMessenger?.root !== root) {
    serviceMessenger = {
      root,
      messenger: getMfaRecoveryServiceMessenger(root),
    };
  }
  return serviceMessenger.messenger;
}

/**
 * Builds a recovery service wired to the Engine controllers. The caller
 * verifies the user before calling service methods that require it.
 *
 * @returns The service.
 */
export function createMfaRecoveryService(): MfaRecoveryService {
  return new MfaRecoveryService({
    messenger: getServiceMessenger(),
  });
}
