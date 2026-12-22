import { ApiEnv, getApiEnv } from '../../../../core/apiEnv';

const PREDICT_API_URL_BY_CLUSTER = {
  dev: 'https://predict-api.dev-api.cx.metamask.io',
  uat: 'https://predict-api.uat-api.cx.metamask.io',
  prod: 'https://predict-api.api.cx.metamask.io',
} as const;

const PREDICT_A2T_ISSUER_URL_BY_CLUSTER = {
  dev: 'https://authentication.dev-api.cx.metamask.io',
  uat: 'https://authentication.uat-api.cx.metamask.io',
  prod: 'https://authentication.api.cx.metamask.io',
} as const;

export type PredictCluster = keyof typeof PREDICT_API_URL_BY_CLUSTER;

const PREDICT_CLUSTER_BY_API_ENV: Record<ApiEnv, PredictCluster> = {
  [ApiEnv.Dev]: 'dev',
  [ApiEnv.Uat]: 'uat',
  [ApiEnv.Prod]: 'prod',
};

/** The two env readings a cluster decision needs, plus the build type. */
export interface ClusterReading {
  /** `MM_API_ENV` as written, used to tell "unset" from "set to prod". */
  rawApiEnv: string | undefined;
  /** `getApiEnv()`'s reading of `rawApiEnv`. */
  apiEnv: ApiEnv;
  isDevelopment: boolean;
}

const explicitUrl = (override: string | undefined): string | undefined => {
  const trimmed = override?.trim();
  return trimmed || undefined;
};

/**
 * `dev` uses the dev hosts, as does a development build with an unset or
 * blank `MM_API_ENV`. `uat` uses the UAT hosts. `prod`, an unrecognized
 * `MM_API_ENV` such as `staging`, and an unset or blank `MM_API_ENV`
 * outside a development build use the production hosts.
 *
 * The cluster comes from `getApiEnv()`, the single reading of `MM_API_ENV`,
 * so predict cannot resolve to a different environment than the A2T issuer
 * it verifies against. The raw value decides the local-development case,
 * because `getApiEnv` reads an unset variable as prod.
 */
export const resolvePredictCluster = ({
  rawApiEnv,
  apiEnv,
  isDevelopment,
}: ClusterReading): PredictCluster => {
  if ((rawApiEnv ?? '').trim() === '') {
    return isDevelopment ? 'dev' : 'prod';
  }
  return PREDICT_CLUSTER_BY_API_ENV[apiEnv];
};

/**
 * Predict API base. `MM_PREDICT_API_URL` wins when set. Otherwise the host
 * follows `resolvePredictCluster`: `dev` uses the dev API, `uat` uses the UAT
 * API, and `prod`, an unrecognized `MM_API_ENV` such as `staging`, and an
 * unset or blank `MM_API_ENV` outside a development build use the production
 * API. Never source this URL from remote config: the flag that trusts Kalshi
 * deposit-signing keys must not also control which server supplies the
 * funding plan.
 */
export const resolvePredictApiUrl = (
  reading: ClusterReading,
  override: string | undefined,
): string => {
  const configured = explicitUrl(override);
  if (configured) {
    return configured;
  }
  return PREDICT_API_URL_BY_CLUSTER[resolvePredictCluster(reading)];
};

/**
 * A2T issuer base. `MM_PREDICT_A2T_URL` wins when set. Otherwise the host
 * follows `MM_API_ENV` with the same dev, local, uat, and prod rules as
 * the predict API.
 */
export const resolvePredictDeviceAuthIssuerUrl = (
  reading: ClusterReading,
  override: string | undefined,
): string => {
  const configured = explicitUrl(override);
  if (configured) {
    return configured;
  }
  return PREDICT_A2T_ISSUER_URL_BY_CLUSTER[resolvePredictCluster(reading)];
};

/** The Predict cluster for the current API environment, read at call time. */
export const getPredictCluster = (): PredictCluster =>
  resolvePredictCluster({
    rawApiEnv: process.env.MM_API_ENV,
    apiEnv: getApiEnv(),
    isDevelopment: __DEV__,
  });

/** Read at call time so a Metro session picks up `.js.env` after a restart. */
export const getPredictApiUrl = (): string =>
  resolvePredictApiUrl(
    {
      rawApiEnv: process.env.MM_API_ENV,
      apiEnv: getApiEnv(),
      isDevelopment: __DEV__,
    },
    process.env.MM_PREDICT_API_URL,
  );

/** A2T issuer base, read the same way as `getPredictApiUrl`. */
export const getPredictDeviceAuthIssuerUrl = (): string =>
  resolvePredictDeviceAuthIssuerUrl(
    {
      rawApiEnv: process.env.MM_API_ENV,
      apiEnv: getApiEnv(),
      isDevelopment: __DEV__,
    },
    process.env.MM_PREDICT_A2T_URL,
  );
