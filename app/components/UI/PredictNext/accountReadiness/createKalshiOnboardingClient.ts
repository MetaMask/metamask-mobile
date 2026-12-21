import { Platform } from 'react-native';
import Engine from '../../../../core/Engine';
import { analytics } from '../../../../util/analytics/analytics';
import packageJSON from '../../../../../package.json';
import { getPredictApiUrl } from '../config/predictClusterUrls';
import { KalshiOnboardingClient } from '../adapters/remote/KalshiOnboardingClient';
import { createP256DeviceKey } from '../auth/p256DeviceKey';
import { KALSHI_AUTHENTICATION_PROFILE } from '../auth/venueAuthProfiles';

export const createKalshiOnboardingClient = (): KalshiOnboardingClient =>
  new KalshiOnboardingClient({
    baseUrl: getPredictApiUrl(),
    clientVersion: packageJSON.version,
    clientPlatform: Platform.OS,
    getAnalyticsEnabled: () => analytics.isEnabled(),
    getBearerToken: async () =>
      Engine.context.AuthenticationController.getBearerToken(),
    getA2t: async () =>
      Engine.controllerMessenger.call('PredictDeviceAuthService:getA2t'),
    getDeviceKey: async () =>
      Engine.controllerMessenger.call(
        'PredictDeviceAuthService:ensureDeviceKey',
      ),
    signDeviceProof: async (message: Uint8Array) =>
      createP256DeviceKey(KALSHI_AUTHENTICATION_PROFILE.deviceKey).sign(
        message,
      ),
    invalidateA2t: () => {
      Engine.controllerMessenger.call('PredictDeviceAuthService:clear');
    },
  });
