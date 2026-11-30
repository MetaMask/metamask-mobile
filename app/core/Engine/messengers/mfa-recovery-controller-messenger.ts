import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import type { MfaRecoveryControllerMessenger } from '@metamask/mfa-recovery-controller';
import type { RootMessenger } from '../types';

type AllowedActions = MessengerActions<MfaRecoveryControllerMessenger>;
type AllowedEvents = MessengerEvents<MfaRecoveryControllerMessenger>;

/**
 * Returns the messenger scoped to the MFA recovery controller. As of
 * `@metamask/mfa-recovery-controller` 0.2.0 the controller requests approvals
 * from AuthenticationController and reads SeedlessOnboardingController state
 * through its messenger instead of taking an `authProvider`.
 */
export function getMfaRecoveryControllerMessenger(
  rootMessenger: RootMessenger<AllowedActions, AllowedEvents>,
): MfaRecoveryControllerMessenger {
  const messenger: MfaRecoveryControllerMessenger = new Messenger({
    namespace: 'MfaRecoveryController',
    parent: rootMessenger,
  });
  rootMessenger.delegate({
    actions: [
      'AuthenticationController:requestMfaApproval',
      'AuthenticationController:refreshCanonicalProfileId',
      'SeedlessOnboardingController:getState',
    ],
    messenger,
  });
  return messenger;
}
