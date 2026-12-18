import {
  SentinelApiService,
  SentinelEnvironment,
  type SentinelApiServiceMessenger,
} from '@metamask/sentinel-api-service';
import type { MessengerClientInitFunction } from '../types';
import { setSentinelApiMessenger } from '../../../util/transactions/sentinel-api';
import { getBaseSemVerVersion } from '../../../util/version';
import { ApiEnv, getApiEnv } from '../../apiEnv';

/**
 * Sentinel cluster for this build. Premium vault eligibility is checked
 * against the subscription backend of the same cluster.
 */
const SENTINEL_ENV_BY_API_ENV: Record<ApiEnv, SentinelEnvironment> = {
  [ApiEnv.Dev]: SentinelEnvironment.Dev,
  // shortcut: UAT Sentinel has no gas station or vault-whitelist-sign, so UAT
  // builds keep prod Sentinel. Map to Uat once UAT Sentinel is maintained.
  // Make sure Sentinel and Bridge-api hostnames are consistent before doing any change
  [ApiEnv.Uat]: SentinelEnvironment.Prod,
  [ApiEnv.Prod]: SentinelEnvironment.Prod,
};

/**
 * Initialize the SentinelApiService.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized service.
 */
export const sentinelApiServiceInit: MessengerClientInitFunction<
  SentinelApiService,
  SentinelApiServiceMessenger
> = ({ controllerMessenger }) => {
  const controller = new SentinelApiService({
    messenger: controllerMessenger,
    fetch: fetch.bind(globalThis),
    environment: SENTINEL_ENV_BY_API_ENV[getApiEnv()],
    clientId: 'mobile',
    // The Sentinel backend expects a clean `major.minor.patch` version, so
    // use the base SemVer version rather than a raw version that may carry a
    // prerelease or build suffix.
    clientVersion: getBaseSemVerVersion(),
  });

  // Legacy Sentinel utils query the service via its messenger.
  setSentinelApiMessenger(controllerMessenger);

  return { controller };
};
