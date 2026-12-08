import { Platform } from 'react-native';
import { MessengerClientInitFunction } from '../../types';
import {
  RampsService,
  RampsServiceMessenger,
  RampsEnvironment,
  RampsClientBuild,
} from '@metamask/ramps-controller';
import { getBaseSemVerVersion } from '../../../../util/version';
import { ApiEnv, getApiEnv } from '../../../apiEnv';

const RAMPS_ENVIRONMENT_BY_API_ENV: Record<ApiEnv, RampsEnvironment> = {
  [ApiEnv.Dev]: RampsEnvironment.Development,
  [ApiEnv.Uat]: RampsEnvironment.Staging,
  [ApiEnv.Prod]: RampsEnvironment.Production,
};

/**
 * Ramps keeps its Development / Staging / Production enum.
 * Mobile translates `ApiEnv` onto it.
 */
export function getRampsEnvironment(): RampsEnvironment {
  return RAMPS_ENVIRONMENT_BY_API_ENV[getApiEnv()];
}

/**
 * Gets the context for the ramps service based on the platform.
 *
 * @returns The context string (e.g., 'mobile-ios', 'mobile-android').
 */
export function getRampsContext(): string {
  return Platform.OS === 'ios' ? 'mobile-ios' : 'mobile-android';
}

/**
 * Only release candidate builds report a build channel (`rc`). Every other
 * build (beta, exp, flask, dev, production) sends none, so the API uses the
 * flags of whichever environment it serves.
 */
export function getRampsClientBuild(): RampsClientBuild | undefined {
  return process.env.METAMASK_ENVIRONMENT === 'rc'
    ? RampsClientBuild.ReleaseCandidate
    : undefined;
}

/**
 * MetaMask client identity sent on every on-ramp request, used by the API
 * for version-gated feature flags.
 */
export function getRampsClientIdentity(): {
  clientProduct: 'metamask-mobile';
  clientVersion: string;
  clientBuild?: RampsClientBuild;
} {
  return {
    clientProduct: 'metamask-mobile',
    clientVersion: getBaseSemVerVersion(),
    clientBuild: getRampsClientBuild(),
  };
}

/**
 * Initialize the on-ramp service.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized service.
 */
export const rampsServiceInit: MessengerClientInitFunction<
  RampsService,
  RampsServiceMessenger
> = ({ controllerMessenger }) => {
  const service = new RampsService({
    messenger: controllerMessenger,
    environment: getRampsEnvironment(),
    context: getRampsContext(),
    fetch,
    ...getRampsClientIdentity(),
  });

  return {
    controller: service,
  };
};
