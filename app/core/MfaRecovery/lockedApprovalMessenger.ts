import type { MfaRecoveryControllerMessenger } from '@metamask/mfa-recovery-controller';
import { requestLockedApproval, type LockedApproval } from './lockedApproval';
import { lockedVerificationScope } from './lockedVerificationScope';

const APPROVAL_ACTION = 'AuthenticationController:requestMfaApproval';

/** The approval request the controller sends during a recovery read. */
interface ApprovalRequest {
  requestHash: string;
  audiences: string[];
  includeIdentifiers?: boolean;
}

type CallAction = (action: string, ...params: unknown[]) => unknown;

/**
 * Wraps the controller's messenger so its approval request is answered with
 * the locked verification token while a locked recovery read runs. The
 * controller's own `requestMfaApproval` asserts the wallet is unlocked, which
 * fails during the locked recovery. Every other call, and every approval made
 * outside that window, goes to the real messenger unchanged.
 *
 * @param messenger - The controller's messenger.
 * @returns A messenger the controller can use in place of `messenger`.
 */
export function withLockedApprovalFallback(
  messenger: MfaRecoveryControllerMessenger,
): MfaRecoveryControllerMessenger {
  // Read through Reflect so the real call is not an unbound method reference.
  const callAction = Reflect.get(messenger, 'call') as CallAction;
  return new Proxy(messenger, {
    get(target, property) {
      if (property === 'call') {
        return (action: string, ...params: unknown[]): unknown => {
          const accessToken = lockedVerificationScope.current();
          if (action !== APPROVAL_ACTION || accessToken === null) {
            return callAction.call(target, action, ...params);
          }
          const [request] = params as [ApprovalRequest];
          return requestLockedApproval({
            accessToken,
            requestHash: request.requestHash,
            audiences: request.audiences,
            includeIdentifiers: request.includeIdentifiers === true,
          }) satisfies Promise<LockedApproval>;
        };
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
