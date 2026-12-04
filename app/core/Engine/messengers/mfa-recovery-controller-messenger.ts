import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import type {
  AuthenticationController,
  UserStorageController,
} from '@metamask/profile-sync-controller';
import type {
  KeyringControllerGetStateAction,
  KeyringControllerLockEvent,
  KeyringControllerWithKeyringV2UnsafeAction,
} from '@metamask/keyring-controller';
import type {
  MfaRecoveryControllerMessenger,
  RecoveryRegistrationLockProviderMessenger,
  UserStorageTrustedIdentifierStoreMessenger,
} from '@metamask/mfa-recovery-controller';
import type { MfaRecoveryServiceMessenger } from '../../MfaRecovery/services/mfa-recovery-service';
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

type MfaRecoveryControllerInitMessengerActions =
  | AuthenticationController.AuthenticationControllerGetBearerTokenAction
  | AuthenticationController.AuthenticationControllerGetSessionProfileAction
  | AuthenticationController.AuthenticationControllerRefreshCanonicalProfileIdAction
  | AuthenticationController.AuthenticationControllerExchangeSocialAccessTokenAction
  | AuthenticationController.AuthenticationControllerRequestSocialLoginMfaApprovalAction
  | KeyringControllerGetStateAction
  | KeyringControllerWithKeyringV2UnsafeAction
  | UserStorageController.UserStorageControllerPerformGetStorageAllFeatureEntriesAction
  | UserStorageController.UserStorageControllerPerformSetStorageAction
  | UserStorageController.UserStorageControllerPerformDeleteStorageAction;

type MfaRecoveryControllerInitMessengerEvents =
  | AuthenticationController.AuthenticationControllerStateChangeEvent
  | KeyringControllerLockEvent;

export type MfaRecoveryControllerInitMessenger = Messenger<
  'MfaRecoveryControllerInitialization',
  MfaRecoveryControllerInitMessengerActions,
  MfaRecoveryControllerInitMessengerEvents
>;

/** Returns the initialization messenger for MFA recovery dependencies. */
export function getMfaRecoveryControllerInitMessenger(
  rootMessenger: RootMessenger<
    MessengerActions<MfaRecoveryControllerInitMessenger>,
    MessengerEvents<MfaRecoveryControllerInitMessenger>
  >,
): MfaRecoveryControllerInitMessenger {
  const messenger: MfaRecoveryControllerInitMessenger = new Messenger({
    namespace: 'MfaRecoveryControllerInitialization',
    parent: rootMessenger,
  });
  rootMessenger.delegate({
    actions: [
      'AuthenticationController:getBearerToken',
      'AuthenticationController:getSessionProfile',
      'AuthenticationController:refreshCanonicalProfileId',
      'AuthenticationController:exchangeSocialAccessToken',
      'AuthenticationController:requestSocialLoginMfaApproval',
      'KeyringController:getState',
      'KeyringController:withKeyringV2Unsafe',
      'UserStorageController:performGetStorageAllFeatureEntries',
      'UserStorageController:performSetStorage',
      'UserStorageController:performDeleteStorage',
    ],
    events: ['AuthenticationController:stateChange', 'KeyringController:lock'],
    messenger,
  });
  return messenger;
}

/** Returns the messenger for the recovery registration lease provider. */
export function getRecoveryRegistrationLockProviderMessenger(
  initMessenger: MfaRecoveryControllerInitMessenger,
): RecoveryRegistrationLockProviderMessenger {
  const messenger: RecoveryRegistrationLockProviderMessenger = new Messenger({
    namespace: 'RecoveryRegistrationLockProvider',
    parent: initMessenger,
  });
  initMessenger.delegate({
    actions: [
      'AuthenticationController:getBearerToken',
      'AuthenticationController:refreshCanonicalProfileId',
    ],
    messenger,
  });
  return messenger;
}

/** Returns the messenger for the user-storage trusted identifier store. */
export function getUserStorageTrustedIdentifierStoreMessenger(
  initMessenger: MfaRecoveryControllerInitMessenger,
): UserStorageTrustedIdentifierStoreMessenger {
  const messenger: UserStorageTrustedIdentifierStoreMessenger = new Messenger({
    namespace: 'UserStorageTrustedIdentifierStore',
    parent: initMessenger,
  });
  initMessenger.delegate({
    actions: [
      'UserStorageController:performGetStorageAllFeatureEntries',
      'UserStorageController:performSetStorage',
      'UserStorageController:performDeleteStorage',
    ],
    messenger,
  });
  return messenger;
}

/** The controller actions the MFA recovery service may call. */
export const MFA_RECOVERY_SERVICE_ACTIONS = [
  'AuthenticationController:requestMfaApproval',
  'AuthenticationController:requestSocialLoginMfaApproval',
  'KeyringController:getState',
  'KeyringController:withKeyringV2Unsafe',
  'MfaRecoveryController:acquireLock',
  'MfaRecoveryController:authenticateIdentifier',
  'MfaRecoveryController:getIdentifiers',
  'MfaRecoveryController:getPhase',
  'MfaRecoveryController:getRecoverySecret',
  'MfaRecoveryController:isTrusted',
  'MfaRecoveryController:register',
  'MfaRecoveryController:releaseLock',
  'MfaRecoveryController:resume',
  'MfaRecoveryController:updateIdentifiers',
  'SeedlessOnboardingController:authenticateForRecovery',
  'SeedlessOnboardingController:fetchAllSecretData',
  'SeedlessOnboardingController:getState',
  'SeedlessOnboardingController:migrateToEnvelope',
  'SeedlessOnboardingController:recoverWithRecoverySecret',
  'SeedlessOnboardingController:resetPasswordWithVaultKeys',
  'SeedlessOnboardingController:runMigrations',
] as const satisfies readonly MessengerActions<MfaRecoveryServiceMessenger>['type'][];

/** Returns the messenger the MFA recovery service reaches controllers with. */
export function getMfaRecoveryServiceMessenger(
  rootMessenger: RootMessenger<
    MessengerActions<MfaRecoveryServiceMessenger>,
    MessengerEvents<MfaRecoveryServiceMessenger>
  >,
): MfaRecoveryServiceMessenger {
  const messenger: MfaRecoveryServiceMessenger = new Messenger({
    namespace: 'MfaRecoveryService',
    parent: rootMessenger,
  });
  rootMessenger.delegate({
    actions: [...MFA_RECOVERY_SERVICE_ACTIONS],
    messenger,
  });
  return messenger;
}
