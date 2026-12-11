import type { RootState } from '../../../../reducers';
import { createDepositSigningKey } from '../config/kalshiDepositSigningKeys.testUtils';
import type { KalshiDepositSigningKey } from '../config/kalshiDepositSigningKeys';
import {
  DEFAULT_PREDICT_CONFIG,
  type PredictConfig,
} from '../config/predictConfig';
import {
  selectKalshiDepositSigningKeySet,
  selectPredictConfig,
} from './predictConfig';

const createState = (
  remote: unknown,
  override?: unknown,
  cacheTimestamp = 1,
): RootState =>
  ({
    settings: { basicFunctionalityEnabled: true },
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: {
          cacheTimestamp,
          remoteFeatureFlags: {
            predictConfig: override === undefined ? remote : override,
          },
          localOverrides:
            override === undefined ? {} : { predictConfig: override },
        },
      },
    },
  }) as unknown as RootState;

const enabledConfig = {
  enabled: true,
  venues: {
    polymarket: { enabled: false },
    kalshi: { enabled: true },
  },
  venueSelection: { enabled: false },
};

describe('selectPredictConfig', () => {
  it('reads a processed remote config', () => {
    const state = createState(enabledConfig);

    const result = selectPredictConfig(state);

    expect(result).toEqual(enabledConfig);
  });

  it('prefers a local override', () => {
    const override = {
      ...enabledConfig,
      venues: {
        polymarket: { enabled: true },
        kalshi: { enabled: false },
      },
    };
    const state = createState(enabledConfig, override);

    const result = selectPredictConfig(state);

    expect(result).toEqual(override);
  });
});

const firstKey = createDepositSigningKey('first');
const secondKey = createDepositSigningKey('second');
const aud = 'test-audience';
const withKeys = (
  allowedKeys: readonly KalshiDepositSigningKey[],
  audience?: string,
): PredictConfig => ({
  ...enabledConfig,
  venues: {
    ...enabledConfig.venues,
    kalshi: { enabled: true, allowedKeys, aud: audience },
  },
});

const rotationStart = '2028-01-01T00:00:00Z';
const rotationEnd = '2028-01-02T00:00:00Z';

describe('selectKalshiDepositSigningKeySet', () => {
  afterEach(() => jest.restoreAllMocks());

  it('returns unverified when the flag has not loaded and config is default', () => {
    const state = createState(undefined, undefined, 0);

    const config = selectPredictConfig(state);
    const result = selectKalshiDepositSigningKeySet(state);

    expect(config).toBe(DEFAULT_PREDICT_CONFIG);
    expect(result).toStrictEqual({
      status: 'unverified',
      reason: 'flags-not-loaded',
    });
  });

  it('refuses cached or overridden key data before the flags load', () => {
    const state = createState(withKeys([firstKey], aud), undefined, 0);

    const result = selectKalshiDepositSigningKeySet(state);

    expect(result).toStrictEqual({
      status: 'unverified',
      reason: 'flags-not-loaded',
    });
  });

  it('does not return keys while the next lane is disabled', () => {
    const state = createState({ ...withKeys([firstKey], aud), enabled: false });

    const result = selectKalshiDepositSigningKeySet(state);

    expect(result).toStrictEqual({
      status: 'unverified',
      reason: 'venue-disabled',
    });
  });

  it('reads the clock each time and returns both keys during the overlap', () => {
    const outgoing = { ...firstKey, expiresAt: rotationEnd };
    const incoming = { ...secondKey, notBefore: rotationStart };
    const state = createState(withKeys([outgoing, incoming], aud));
    jest
      .spyOn(Date, 'now')
      .mockReturnValueOnce(Date.parse(rotationStart) - 1)
      .mockReturnValueOnce(Date.parse(rotationStart))
      .mockReturnValueOnce(Date.parse(rotationEnd));

    const before = selectKalshiDepositSigningKeySet(state);
    const overlap = selectKalshiDepositSigningKeySet(state);
    const after = selectKalshiDepositSigningKeySet(state);

    expect(before).toStrictEqual({ status: 'ready', aud, keys: [outgoing] });
    expect(overlap).toStrictEqual({
      status: 'ready',
      aud,
      keys: [outgoing, incoming],
    });
    expect(after).toStrictEqual({ status: 'ready', aud, keys: [incoming] });
  });

  it('removes a revoked key during the overlap', () => {
    const state = createState(
      withKeys([{ ...firstKey, revoked: true }, secondKey], aud),
    );

    const result = selectKalshiDepositSigningKeySet(state);

    expect(result).toStrictEqual({ status: 'ready', aud, keys: [secondKey] });
  });

  it.each([
    ['no keys', []],
    ['only revoked keys', [{ ...firstKey, revoked: true }]],
  ] as const)(
    'reports no usable keys when the enabled venue has %s',
    (_name, keys) => {
      const state = createState(withKeys(keys, aud));

      const result = selectKalshiDepositSigningKeySet(state);

      expect(result).toStrictEqual({
        status: 'unverified',
        reason: 'no-usable-keys',
      });
    },
  );

  it('refuses a usable key when there is no expected audience', () => {
    const state = createState(withKeys([firstKey]));

    const result = selectKalshiDepositSigningKeySet(state);

    expect(result).toStrictEqual({
      status: 'unverified',
      reason: 'missing-audience',
    });
  });
});
