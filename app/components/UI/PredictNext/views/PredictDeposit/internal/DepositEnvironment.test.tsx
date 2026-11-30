import { renderHook } from '@testing-library/react-native';
import { useVenueCapabilities } from '../../../capabilities';
import type { PredictVenueCapabilities } from '../../../capabilities/types';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../../../config/depositEnvironment';
import type { PredictVenueEnvironment, PredictVenueId } from '../../../types';
import { useDepositEnvironment } from './DepositEnvironment';

jest.mock('../../../capabilities', () => ({
  ...jest.requireActual('../../../capabilities'),
  useVenueCapabilities: jest.fn(),
}));

const KALSHI_ID = 'kalshi' as PredictVenueId;

const readyCapabilities = (
  environment?: PredictVenueEnvironment,
): PredictVenueCapabilities => ({
  status: 'ready',
  descriptor: {
    venueId: KALSHI_ID,
    displayName: 'Kalshi',
    ...(environment !== undefined ? { environment } : {}),
    actions: ['deposit'],
    feeds: {},
    categories: [],
    searchSupported: false,
    screens: [],
  },
});

const renderEnvironmentHook = (capabilities: PredictVenueCapabilities) => {
  jest.mocked(useVenueCapabilities).mockReturnValue(capabilities);
  return renderHook(() => useDepositEnvironment(KALSHI_ID));
};

describe('useDepositEnvironment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('resolves sandbox and production environments from capabilities', () => {
    const sandbox = renderEnvironmentHook(readyCapabilities('sandbox'));
    expect(sandbox.result.current).toStrictEqual({
      status: 'ready',
      environment: {
        network: BASE_SEPOLIA_DEPOSIT_NETWORK,
        transferMode: 'simulated',
      },
    });

    const production = renderEnvironmentHook(readyCapabilities('production'));
    expect(production.result.current).toStrictEqual({
      status: 'ready',
      environment: {
        network: BASE_DEPOSIT_NETWORK,
        transferMode: 'wallet',
      },
    });
  });

  it('resolves a legacy catalog omitting environment as unavailable without guessing wallet mode', () => {
    expect(
      renderEnvironmentHook(readyCapabilities(undefined)).result.current,
    ).toStrictEqual({
      status: 'unavailable',
      reason: 'missing_environment',
    });
  });

  it('keeps the resolved environment reference stable when capabilities refresh with the same environment', () => {
    jest
      .mocked(useVenueCapabilities)
      .mockReturnValue(readyCapabilities('production'));
    const { result, rerender } = renderHook(() =>
      useDepositEnvironment(KALSHI_ID),
    );
    const first = result.current;

    jest
      .mocked(useVenueCapabilities)
      .mockReturnValue(readyCapabilities('production'));
    rerender({});

    expect(result.current).toBe(first);
  });

  it('propagates loading, retryable error, and non-retryable unavailable reasons', () => {
    expect(
      renderEnvironmentHook({ status: 'loading' }).result.current,
    ).toStrictEqual({ status: 'loading' });

    const retry = jest.fn();
    expect(
      renderEnvironmentHook({
        status: 'unavailable',
        reason: 'error',
        retry,
      }).result.current,
    ).toStrictEqual({
      status: 'unavailable',
      reason: 'error',
      retry,
    });

    expect(
      renderEnvironmentHook({
        status: 'unavailable',
        reason: 'invalid_catalog',
      }).result.current,
    ).toStrictEqual({
      status: 'unavailable',
      reason: 'invalid_catalog',
    });
  });

  describe('MM_PREDICT_DEPOSIT_TEST_ADDRESS override', () => {
    const TEST_ADDRESS = '0x2222222222222222222222222222222222222222';
    const originalTestAddress = process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS;
    const originalEnvironment = process.env.METAMASK_ENVIRONMENT;
    const devGlobal = globalThis as unknown as Record<
      string,
      boolean | undefined
    >;
    const originalDev = devGlobal.__DEV__;

    afterEach(() => {
      if (originalTestAddress === undefined) {
        delete process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS;
      } else {
        process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS = originalTestAddress;
      }
      if (originalEnvironment === undefined) {
        delete process.env.METAMASK_ENVIRONMENT;
      } else {
        process.env.METAMASK_ENVIRONMENT = originalEnvironment;
      }
      devGlobal.__DEV__ = originalDev;
    });

    it('resolves Base mainnet wallet mode over a sandbox catalog in dev', () => {
      devGlobal.__DEV__ = true;
      process.env.METAMASK_ENVIRONMENT = 'dev';
      process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS = TEST_ADDRESS;

      const resolved = renderEnvironmentHook(readyCapabilities('sandbox'));

      expect(resolved.result.current).toStrictEqual({
        status: 'ready',
        environment: {
          network: BASE_DEPOSIT_NETWORK,
          transferMode: 'wallet',
        },
      });
    });

    it('keeps sandbox simulated mode when override is set in production or non-dev builds', () => {
      process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS = TEST_ADDRESS;
      devGlobal.__DEV__ = true;
      process.env.METAMASK_ENVIRONMENT = 'production';

      expect(
        renderEnvironmentHook(readyCapabilities('sandbox')).result.current,
      ).toStrictEqual({
        status: 'ready',
        environment: {
          network: BASE_SEPOLIA_DEPOSIT_NETWORK,
          transferMode: 'simulated',
        },
      });

      process.env.METAMASK_ENVIRONMENT = 'dev';
      devGlobal.__DEV__ = false;

      expect(
        renderEnvironmentHook(readyCapabilities('sandbox')).result.current,
      ).toStrictEqual({
        status: 'ready',
        environment: {
          network: BASE_SEPOLIA_DEPOSIT_NETWORK,
          transferMode: 'simulated',
        },
      });
    });
  });
});
