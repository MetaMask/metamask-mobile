import Engine from '../Engine';
import { getMfaRecoveryServiceMessenger } from '../Engine/messengers/mfa-recovery-controller-messenger';
import {
  MfaRecoveryService,
  type MfaRecoveryServiceMessenger,
} from './services/mfa-recovery-service';

/**
 * Delegation registers the messenger on the root for good, so build it once
 * per Engine messenger instead of once per run.
 */
let serviceMessenger:
  | { root: unknown; messenger: MfaRecoveryServiceMessenger }
  | undefined;

function getServiceMessenger(): MfaRecoveryServiceMessenger {
  const root = Engine.controllerMessenger;
  if (serviceMessenger?.root !== root) {
    serviceMessenger = {
      root,
      messenger: getMfaRecoveryServiceMessenger(
        root as unknown as Parameters<typeof getMfaRecoveryServiceMessenger>[0],
      ),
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
