import type { MfaRecoveryControllerMessenger } from '@metamask/mfa-recovery-controller';
import { requestLockedApproval, type LockedApproval } from './lockedApproval';
import { lockedVerificationScope } from './lockedVerificationScope';

const APPROVAL_ACTION = 'AuthenticationController:requestMfaApproval';

/** The approval request the controller sends during a recovery read. */
interface ApprovalRequest {
  requestHash: string;
  audiences: string[];
  requireVerification?: boolean;
  includeIdentifiers?: boolean;
}

type CallAction = (action: string, ...params: unknown[]) => unknown;

/**
 * Checks the approval request shape the locked path relies on. The locked
 * recovery reads send both read-only and verified approvals, and the locked
 * verification token is the bearer for either, so `requireVerification` is not
 * checked here.
 *
 * @param value - The first parameter of the approval call.
 * @returns Whether `value` is a locked-eligible approval request.
 */
function isLockedApprovalRequest(value: unknown): value is ApprovalRequest {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const request = value as ApprovalRequest;
  return (
    typeof request.requestHash === 'string' && Array.isArray(request.audiences)
  );
}

/**
 * Wraps the controller's messenger so its approval request is answered with
 * the locked verification token while a locked recovery read runs. The
 * controller's own `requestMfaApproval` asserts the wallet is unlocked, which
 * fails during the locked recovery. Every other call, and every approval made
 * outside that window, goes to the real messenger unchanged.
 *
 * An approval made inside that window that is not a valid locked request is
 * rejected rather than sent to the real messenger.
 *
 * @param messenger - The controller's messenger.
 * @returns A messenger the controller can use in place of `messenger`.
 */
export function withLockedApprovalFallback(
  messenger: MfaRecoveryControllerMessenger,
): MfaRecoveryControllerMessenger {
  // Read through Reflect so the real call is not an unbound method reference.
  const callAction = Reflect.get(messenger, 'call') as CallAction;

  const wrappedCall = (action: string, ...params: unknown[]): unknown => {
    const accessToken = lockedVerificationScope.current();
    if (action !== APPROVAL_ACTION || accessToken === null) {
      return callAction.call(messenger, action, ...params);
    }
    const [request] = params;
    if (!isLockedApprovalRequest(request)) {
      return Promise.reject(new Error('Invalid locked approval request'));
    }
    // `reason` is not sent on the locked path: `requestLockedApproval` takes no reason.
    return requestLockedApproval({
      accessToken,
      requestHash: request.requestHash,
      audiences: request.audiences,
      includeIdentifiers: request.includeIdentifiers === true,
    }) satisfies Promise<LockedApproval>;
  };

  return new Proxy(messenger, {
    get(target, property) {
      if (property === 'call') {
        return wrappedCall;
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
