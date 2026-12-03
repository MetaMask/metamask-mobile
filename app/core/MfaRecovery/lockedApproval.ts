import {
  AuthType,
  JwtBearerAuth,
  Platform,
} from '@metamask/profile-sync-controller/sdk';
import { authEnv } from '../apiEnv';

/** Inputs for an approval request made with a locked-flow verification token. */
export interface LockedApprovalRequest {
  /** Verification token from the locked social MFA flow; bearer of the request. */
  accessToken: string;
  /** `0x` and 64 lowercase hex characters: the digest of the request. */
  requestHash: string;
  /** Service that will accept the approval. */
  audience: string;
}

/** Approval for a request bound to one digest and set of audiences. */
export type LockedApproval = Awaited<
  ReturnType<JwtBearerAuth['requestMfaApproval']>
>;

/**
 * Login and signing hooks are never used by the approval request, so reaching
 * one is a bug: it rejects rather than sign or store anything.
 */
const notUsedByApproval = async (): Promise<never> => {
  throw new Error('Not used by the locked approval request');
};

let approvalClient: JwtBearerAuth | undefined;

/**
 * The SDK client that sends the approval. Built once for the configured auth
 * environment. The approval call takes its bearer from the request, so no
 * keyring or login state is needed.
 *
 * @returns The SDK client.
 */
function getApprovalClient(): JwtBearerAuth {
  approvalClient ??= new JwtBearerAuth(
    { env: authEnv(), platform: Platform.MOBILE, type: AuthType.SRP },
    {
      storage: {
        getLoginResponse: notUsedByApproval,
        setLoginResponse: notUsedByApproval,
      },
      signing: {
        getIdentifier: notUsedByApproval,
        signMessage: notUsedByApproval,
      },
    },
  );
  return approvalClient;
}

/**
 * The locked verification token of the recovery in progress, or `null`. Set
 * only while {@link withLockedVerificationToken} runs, so no other approval
 * request can borrow it.
 */
let activeLockedVerificationToken: string | null = null;

/**
 * @returns The locked verification token of the recovery in progress, or `null`
 * when none is in progress.
 */
export function getActiveLockedVerificationToken(): string | null {
  return activeLockedVerificationToken;
}

/**
 * Runs `fn` with `accessToken` as the bearer of any approval it requests, and
 * clears it afterwards, even on failure.
 *
 * @param accessToken - Verification token from the locked social MFA flow.
 * @param fn - The work that requests approvals.
 * @returns The result of `fn`.
 */
export async function withLockedVerificationToken<ReturnValue>(
  accessToken: string,
  fn: () => Promise<ReturnValue>,
): Promise<ReturnValue> {
  activeLockedVerificationToken = accessToken;
  try {
    return await fn();
  } finally {
    activeLockedVerificationToken = null;
  }
}

/**
 * Requests an approval with a locked-flow verification token as the bearer.
 *
 * @param request - The approval inputs.
 * @param request.accessToken - Verification token from the locked social MFA flow.
 * @param request.requestHash - The digest of the request being approved.
 * @param request.audiences - The services that will accept the approval.
 * @param request.includeIdentifiers - Whether the server returns the recovery identifiers.
 * @returns The approval with its lifetime, and the identifiers when requested.
 */
export async function requestLockedApproval({
  accessToken,
  requestHash,
  audiences,
  includeIdentifiers,
}: {
  accessToken: string;
  requestHash: string;
  audiences: string[];
  includeIdentifiers: boolean;
}): Promise<LockedApproval> {
  return await getApprovalClient().requestMfaApproval(
    {
      request_hash: requestHash,
      audiences,
      include_identifiers: includeIdentifiers,
    },
    { accessToken },
  );
}

/**
 * Mints an aal2 approval for one request. The verification token proves the
 * user's 2-step verification; the server rejects it when it is missing or stale.
 *
 * @param request - The approval inputs.
 * @returns The signed approval JWT. Never log it.
 */
export async function mintLockedAal2Token({
  accessToken,
  requestHash,
  audience,
}: LockedApprovalRequest): Promise<string> {
  const approval = await requestLockedApproval({
    accessToken,
    requestHash,
    audiences: [audience],
    includeIdentifiers: false,
  });
  return approval.approval;
}
