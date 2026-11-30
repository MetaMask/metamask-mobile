import Engine from '../Engine';
import Logger from '../../util/Logger';
import { ApiEnv, getApiEnv } from '../apiEnv';
import {
  MfaRecoveryService,
  type MfaRecoveryServiceMessenger,
  type RecoveryIdentifierType,
} from './services/mfa-recovery-service';
import { getMfaRecoveryServiceMessenger } from '../Engine/messengers/mfa-recovery-controller-messenger';

/**
 * Delegation registers the messenger on the root for good, so build it once
 * per Engine messenger instead of once per run.
 */
let serviceMessenger:
  | { root: unknown; messenger: MfaRecoveryServiceMessenger }
  | undefined;

function getServiceMessenger(): MfaRecoveryServiceMessenger {
  const root = Engine.controllerMessenger;
  Logger.log('MfaRecovery getServiceMessenger', {
    hasSeedlessController:
      Engine.context?.SeedlessOnboardingController !== undefined,
  });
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

/**
 * Builds the service the locked passwordless recovery flow runs on. The user
 * verifies before recovery starts, so the caller must not prompt again and
 * passes its own approval operation to each approval-backed call.
 */
export function createPasswordlessRecoveryService(): MfaRecoveryService {
  return createMfaRecoveryService();
}

/**
 * Whether the social provider can sign in again with a caller nonce on this
 * platform. Android Apple and Telegram sign in through the auth server, which
 * does not return the provider's ID token.
 *
 * @param platform - `Platform.OS`.
 * @param authConnection - The seedless social login provider.
 * @returns Whether a social identifier can be proven.
 */
export function canProveSocialIdentifier(
  platform: string,
  authConnection: string | undefined,
): boolean {
  if (authConnection === 'google') {
    return platform === 'ios' || platform === 'android';
  }
  if (authConnection === 'apple') {
    return platform === 'ios';
  }
  return false;
}

/**
 * The identifier the locked recovery reads the Recovery Secret with: the
 * passkey on the dev API environment, the social login elsewhere.
 */
export function getRecoveryIdentifierType(): RecoveryIdentifierType {
  return getApiEnv() === ApiEnv.Dev ? 'passkey' : 'social';
}
