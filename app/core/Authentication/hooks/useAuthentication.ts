import { Authentication } from '../Authentication';

/**
 * Hook that interfaces with the Authentication service.
 */
export default () => ({
  unlockWallet: Authentication.unlockWallet,
  rehydrateWallet: Authentication.rehydrateWallet,
  rehydrateRecoveredWallet: Authentication.rehydrateRecoveredWallet,
  lockApp: Authentication.lockApp,
  reauthenticate: Authentication.reauthenticate,
  revealSRP: Authentication.revealSRP,
  revealPrivateKey: Authentication.revealPrivateKey,
  getAuthType: Authentication.getType,
  componentAuthenticationType: Authentication.componentAuthenticationType,
  updateAuthPreference: Authentication.updateAuthPreference,
  getAuthCapabilities: Authentication.getAuthCapabilities,
  updateOsAuthEnabled: Authentication.updateOsAuthEnabled,
  requestBiometricsAccessControlForIOS:
    Authentication.requestBiometricsAccessControlForIOS,
  checkIsSeedlessPasswordOutdated:
    Authentication.checkIsSeedlessPasswordOutdated,
});
