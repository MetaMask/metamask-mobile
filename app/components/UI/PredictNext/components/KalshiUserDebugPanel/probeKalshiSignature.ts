import { Platform } from 'react-native';
import Engine from '../../../../../core/Engine';
import { analytics } from '../../../../../util/analytics/analytics';
import packageJSON from '../../../../../../package.json';
import {
  PredictApiReadClient,
  PredictHttpError,
} from '../../adapters/remote/PredictApiReadClient';
import { getPredictApiUrl } from '../../config/predictClusterUrls';
import type { PredictVenueId } from '../../types';

const KALSHI_VENUE_ID = 'kalshi' as PredictVenueId;

const createSignatureProbeClient = (): PredictApiReadClient =>
  new PredictApiReadClient({
    baseUrl: getPredictApiUrl(),
    clientVersion: packageJSON.version,
    clientPlatform: Platform.OS,
    getAnalyticsEnabled: () => analytics.isEnabled(),
    getBearerToken: async () =>
      Engine.context.AuthenticationController.getBearerToken(),
    signRead: async (proposed) =>
      Engine.controllerMessenger.call(
        'PredictDeviceAuthService:signRead',
        proposed,
      ),
    invalidateSigningSession: () =>
      Engine.controllerMessenger.call('PredictDeviceAuthService:invalidateA2t'),
  });

/**
 * `venue_auth_rejected` is emitted only after predict-api verified the
 * envelope and Kalshi answered 401/403. `venue_authorization_invalid` is
 * predict-api refusing the envelope locally, so it never reaches Kalshi.
 */
export const describeKalshiSignatureError = (error: unknown): string => {
  if (!(error instanceof PredictHttpError)) {
    return error instanceof Error ? `error: ${error.message}` : 'error';
  }
  switch (error.bodyCode) {
    case 'venue_account_not_enabled':
      return 'Kalshi accepted signature · account not enabled (venue_account_not_enabled)';
    case 'venue_auth_rejected':
      return 'Kalshi rejected signature (venue_auth_rejected)';
    case 'venue_authorization_invalid':
      return 'predict-api rejected signature (venue_authorization_invalid)';
    case 'venue_authorization_malformed':
    case 'venue_authorization_required':
      return `predict-api rejected request (${error.bodyCode})`;
    case 'venue_signature_expired':
      return 'signature expired (venue_signature_expired)';
    case 'venue_profile_update_required':
    case 'venue_profile_not_ready':
      return `signing profile unavailable (${error.bodyCode})`;
    case 'venue_signing_refused':
    case 'venue_signing_unavailable':
      return `not signed (${error.bodyCode})`;
    default:
      if (error.status === 401) {
        return 'signed out (HTTP 401)';
      }
      return error.bodyCode
        ? `HTTP ${error.status} ${error.bodyCode}`
        : `HTTP ${error.status}`;
  }
};

/**
 * TEMPORARY. Probes the active v1 signing profile with a device-signed
 * balance read. This creates no order and returns no account amount: only
 * whether predict-api accepted the envelope and how Kalshi answered.
 */
export const probeKalshiSignature = async (): Promise<string> => {
  try {
    await createSignatureProbeClient().fetchBalance(KALSHI_VENUE_ID);
    return 'Kalshi accepted signature (HTTP 200)';
  } catch (error) {
    return describeKalshiSignatureError(error);
  }
};
