import {
  getKycKalshiErrorCode,
  type KycKalshiErrorCode,
  type KalshiRequestSigner,
} from '@metamask/kyc-controller';
import { v4 as uuidv4 } from 'uuid';
// Engine init injects this signer, so it imports the signing modules
// directly. The PredictNext entry point loads the Predict UI.
import {
  buildEnrollmentIntentRequest,
  buildOnboardingRelayRequest,
  buildUserLinkChallengeRequest,
  buildUserLinkRequest,
  buildUserLinkVerifyRequest,
  signOnboardingRequest,
  toOnboardingSigningContext,
} from '../../PredictNext/adapters/remote/kalshiOnboardingSigner';
import { createP256DeviceKey } from '../../PredictNext/auth/p256DeviceKey';
import { KALSHI_AUTHENTICATION_PROFILE } from '../../PredictNext/auth/venueAuthProfiles';

/**
 * Engine imports this module through the VendorOnboardingController init, so
 * Engine is resolved when a call runs, not when the module loads.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
const getEngine = () => require('../../../../core/Engine').default;

/**
 * The Kalshi request the phone signs. The bytes come from
 * `kalshiOnboardingSigner`, which `KalshiOnboardingClient` signs too. This
 * trims the email and the code before that, and refuses a call that needs
 * one and has neither. `users/link/challenge` carries neither.
 *
 * @param request - The call core asked to sign.
 * @param idempotencyKey - A new key for this call.
 * @returns The upstream request.
 */
const toUpstreamRequest = (
  request: { operation: string; email?: string; code?: string },
  idempotencyKey: string,
) => {
  switch (request.operation) {
    case 'enrollment/intents':
      return buildEnrollmentIntentRequest(idempotencyKey);
    case 'users/link': {
      const email = request.email?.trim();
      if (!email) {
        throw new Error('Kalshi request signer: users/link needs an email.');
      }
      return buildUserLinkRequest(email, idempotencyKey);
    }
    case 'users/link/verify': {
      const code = request.code?.trim();
      if (!code) {
        throw new Error(
          'Kalshi request signer: users/link/verify needs a code.',
        );
      }
      return buildUserLinkVerifyRequest(code, idempotencyKey);
    }
    case 'users/link/challenge':
      return buildUserLinkChallengeRequest(idempotencyKey);
    default:
      throw new Error(
        `Kalshi request signer: unsupported operation ${request.operation}.`,
      );
  }
};

/**
 * Relay codes that a new A2T can fix: Kalshi refused the token or the
 * signature, the token could not be read, or it belongs to another user.
 */
const STALE_A2T_CODES = new Set<KycKalshiErrorCode>([
  'kalshi_signed_request_rejected',
  'kalshi_signed_request_a2t_invalid',
  'kalshi_signed_request_sub_mismatch',
]);

/**
 * Whether the relay said the A2T on this attempt was stale or refused.
 *
 * kyc-api keeps the relay's code, which core reads off the failure.
 *
 * @param error - The failure from the signed controller call.
 * @returns Whether a new A2T could fix it.
 */
const isStaleA2t = (error: unknown): boolean => {
  const code = getKycKalshiErrorCode(error);
  return code !== undefined && STALE_A2T_CODES.has(code);
};

/**
 * Runs a signed Kalshi step, and signs it once more after a stale A2T.
 *
 * The first attempt uses the cached token. A relay code that says Kalshi
 * refused the token or the signature (`kalshi_signed_request_rejected`)
 * drops that token, and the next call signs with a new token and a new
 * signature. A second failure is returned as it is.
 *
 * @param action - The controller call that signs and sends.
 * @returns Whatever the call returned.
 */
export const runKalshiSignedAction = async <Result>(
  action: () => Promise<Result>,
): Promise<Result> => {
  try {
    return await action();
  } catch (error) {
    if (!isStaleA2t(error)) {
      throw error;
    }
    try {
      getEngine().controllerMessenger.call('PredictDeviceAuthService:clear');
    } catch {
      // The next attempt still signs. A failed clear leaves the stale token,
      // and that attempt fails the same way the old client did.
    }
    return action();
  }
};

/**
 * Signs Kalshi calls for `VendorOnboardingController`.
 *
 * Core decides which calls to sign and sends them to kyc-api. kyc-api
 * forwards each signed request (`{ path, headers, body }`) to the relay,
 * which checks the signature and sends the call to Kalshi. This signer does
 * not make a request. A signature lasts 60 seconds, so core calls it right
 * before each send.
 *
 * @returns The signer.
 */
export const createKalshiVendorRequestSigner =
  (): KalshiRequestSigner =>
  async ({ requests }) => {
    const engine = getEngine();
    const [a2t, key] = await Promise.all([
      engine.controllerMessenger.call('PredictDeviceAuthService:getA2t'),
      engine.controllerMessenger.call(
        'PredictDeviceAuthService:ensureDeviceKey',
      ),
    ]);
    const context =
      typeof a2t === 'string'
        ? toOnboardingSigningContext(a2t, key)
        : undefined;
    if (!context) {
      throw new Error('Kalshi request signer: device signing is unavailable.');
    }
    const sign = async (message: Uint8Array) =>
      createP256DeviceKey(KALSHI_AUTHENTICATION_PROFILE.deviceKey).sign(
        message,
      );

    return Promise.all(
      requests.map(async (request) => {
        const upstream = toUpstreamRequest(request, uuidv4());
        const signature = await signOnboardingRequest(upstream, context, {
          sign,
          requestId: () => uuidv4(),
          now: () => Math.floor(Date.now() / 1000),
        });
        return buildOnboardingRelayRequest({
          request: upstream,
          context,
          signature,
        });
      }),
    );
  };
