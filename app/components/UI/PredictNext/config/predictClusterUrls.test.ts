import { ApiEnv } from '../../../../core/apiEnv';
import {
  resolvePredictApiUrl,
  resolvePredictDeviceAuthIssuerUrl,
  type ClusterReading,
} from './predictClusterUrls';

const DEV_API_URL = 'https://predict-api.dev-api.cx.metamask.io';
const UAT_API_URL = 'https://predict-api.uat-api.cx.metamask.io';
const PROD_API_URL = 'https://predict-api.api.cx.metamask.io';
const DEV_ISSUER_URL = 'https://authentication.dev-api.cx.metamask.io';
const UAT_ISSUER_URL = 'https://authentication.uat-api.cx.metamask.io';
const PROD_ISSUER_URL = 'https://authentication.api.cx.metamask.io';

const reading = (apiEnv: ApiEnv, isDevelopment = false): ClusterReading => ({
  rawApiEnv: apiEnv,
  apiEnv,
  isDevelopment,
});

const unsetReading = (isDevelopment = false): ClusterReading => ({
  rawApiEnv: undefined,
  apiEnv: ApiEnv.Prod,
  isDevelopment,
});

describe.each([
  ['predict API', resolvePredictApiUrl, DEV_API_URL, UAT_API_URL, PROD_API_URL],
  [
    'A2T issuer',
    resolvePredictDeviceAuthIssuerUrl,
    DEV_ISSUER_URL,
    UAT_ISSUER_URL,
    PROD_ISSUER_URL,
  ],
] as const)('%s', (_label, resolveUrl, devUrl, uatUrl, prodUrl) => {
  it('uses the dev host for the dev cluster', () => {
    expect(resolveUrl(reading(ApiEnv.Dev), undefined)).toBe(devUrl);
    expect(resolveUrl(reading(ApiEnv.Dev, true), undefined)).toBe(devUrl);
  });

  it('uses the dev host for a local development build with no cluster', () => {
    expect(resolveUrl(unsetReading(true), undefined)).toBe(devUrl);
    expect(
      resolveUrl({ ...unsetReading(true), rawApiEnv: '  ' }, undefined),
    ).toBe(devUrl);
  });

  it('uses the uat host for the uat cluster', () => {
    expect(resolveUrl(reading(ApiEnv.Uat), undefined)).toBe(uatUrl);
  });

  it('uses the prod host for the prod cluster', () => {
    expect(resolveUrl(reading(ApiEnv.Prod), undefined)).toBe(prodUrl);
    expect(resolveUrl(reading(ApiEnv.Prod, true), undefined)).toBe(prodUrl);
    expect(resolveUrl(reading(ApiEnv.Prod), '  ')).toBe(prodUrl);
  });

  it('uses the prod host in a release build when the cluster is unset', () => {
    expect(resolveUrl(unsetReading(false), undefined)).toBe(prodUrl);
    expect(resolveUrl(unsetReading(false), '  ')).toBe(prodUrl);
  });

  it('uses the prod host for a value that names no cluster', () => {
    // `getApiEnv` reads an unrecognized value as prod, so the issuer and API
    // both follow the prod cluster.
    const unrecognized = { rawApiEnv: 'staging', apiEnv: ApiEnv.Prod };
    expect(
      resolveUrl({ ...unrecognized, isDevelopment: true }, undefined),
    ).toBe(prodUrl);
    expect(
      resolveUrl({ ...unrecognized, isDevelopment: false }, undefined),
    ).toBe(prodUrl);
  });

  it('uses an explicit URL in every cluster', () => {
    expect(
      resolveUrl(reading(ApiEnv.Dev, true), 'https://predict.example'),
    ).toBe('https://predict.example');
    expect(resolveUrl(reading(ApiEnv.Uat), 'https://predict.example')).toBe(
      'https://predict.example',
    );
    expect(resolveUrl(reading(ApiEnv.Prod), 'https://predict.example')).toBe(
      'https://predict.example',
    );
  });
});
