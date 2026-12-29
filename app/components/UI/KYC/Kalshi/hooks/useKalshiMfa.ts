import { useCallback } from 'react';
import { strings } from '../../../../../../locales/i18n';
import { useMfa } from '../../../../../util/identity/mfa';
import { mobileMfaControllerAdapter } from '../../../../../util/identity/mfa/bindings';
import type { MfaControllerAdapter } from '../../../../../util/identity/mfa/engine/types';

/**
 * What MetaMask MFA hands from the confirm page to the email page. The router
 * creates one per visit, and the values live in a closure so the token never
 * reaches Redux, React state or storage.
 */
export interface KalshiMfaSession {
  /** The MFA token, held until the Kalshi email opens the session. */
  getToken: () => string | undefined;
  setToken: (token: string | undefined) => void;
  /** The email the field starts with: the MetaMask email, then the last one sent. */
  getEmail: () => string | undefined;
  setEmail: (email: string) => void;
  /**
   * The last email code MetaMask accepted. Both codes arrive by email, so the
   * Kalshi code page can tell the user when they typed this one instead.
   */
  getMetaMaskCode: () => string | undefined;
  setMetaMaskCode: (code: string) => void;
}

export const createKalshiMfaSession = (): KalshiMfaSession => {
  let token: string | undefined;
  let email: string | undefined;
  let metaMaskCode: string | undefined;
  return {
    getToken: () => token,
    setToken: (next) => {
      token = next;
    },
    getEmail: () => email,
    setEmail: (next) => {
      email = next;
    },
    getMetaMaskCode: () => metaMaskCode,
    setMetaMaskCode: (next) => {
      metaMaskCode = next;
    },
  };
};

/**
 * MetaMask's MFA controller, saving each email code it accepts to the
 * session. A code the server refuses throws, so it is never saved.
 *
 * @param session - The router's MFA session.
 * @returns The controller for the Kalshi MFA flow.
 */
const createCodeSavingController = (
  session: KalshiMfaSession,
): MfaControllerAdapter => ({
  ...mobileMfaControllerAdapter,
  completeCredentialEnrollment: async (request) => {
    const credentials =
      await mobileMfaControllerAdapter.completeCredentialEnrollment(request);
    if (request.proof.type === 'email_otp') {
      session.setMetaMaskCode(request.proof.code);
    }
    return credentials;
  },
  completeCredentialVerification: async (request) => {
    const token =
      await mobileMfaControllerAdapter.completeCredentialVerification(request);
    if (request.proof.type === 'email_otp') {
      session.setMetaMaskCode(request.proof.code);
    }
    return token;
  },
});

/**
 * MetaMask MFA for the Kalshi flow.
 *
 * @param session - The router's MFA session.
 * @returns `verify`, which always asks MetaMask, and `ensureToken`, which
 * asks only when no token is held.
 */
export const useKalshiMfa = (session: KalshiMfaSession) => {
  const { verifyOrEnroll } = useMfa();

  const verify = useCallback(async (): Promise<string> => {
    const result = await verifyOrEnroll({
      methods: ['email_otp'],
      verifyWith: 'email_otp',
      reason: { operation: 'ukyc.kalshi.verifyEmail', presentation: 'card' },
      controller: createCodeSavingController(session),
    });
    const token = result.token?.accessToken;
    if (!token) {
      throw new Error(strings('kyc.kalshi_onboarding.mfa_email_unconfirmed'));
    }
    const emailCredential = result.credentials?.find(
      (credential) => credential.type === 'email_otp',
    );
    if (
      emailCredential?.type === 'email_otp' &&
      emailCredential.email &&
      !session.getEmail()
    ) {
      session.setEmail(emailCredential.email);
    }
    session.setToken(token);
    return token;
  }, [session, verifyOrEnroll]);

  /**
   * Runs MFA again when the token from the confirm page is gone, which
   * happens when the flow was left and opened again.
   */
  const ensureToken = useCallback(
    async (): Promise<string> => session.getToken() ?? verify(),
    [session, verify],
  );

  return { verify, ensureToken };
};
