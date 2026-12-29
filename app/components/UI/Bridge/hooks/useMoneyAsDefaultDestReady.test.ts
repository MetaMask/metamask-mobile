/**
 * Unit test: dest-assignment readiness hook. No screen for component-view, and
 * it does not call a controller.
 */
import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import { initialState } from '../_mocks_/initialState';
import { MONEY_AS_DEFAULT_DESTINATION_AB_KEY } from '../utils/moneyAsDefaultDestinationAbTestConfig';
import { useMoneyAsDefaultDestReady } from './useMoneyAsDefaultDestReady';

const withReadyInputs = ({
  cacheTimestamp = 1,
  abVariant,
  geolocationStatus,
  emptyFlags = false,
}: {
  cacheTimestamp?: number;
  abVariant?: string;
  geolocationStatus?: 'error' | 'loading' | 'complete' | 'idle';
  emptyFlags?: boolean;
}) => ({
  ...initialState,
  engine: {
    ...initialState.engine,
    backgroundState: {
      ...initialState.engine.backgroundState,
      RemoteFeatureFlagController: {
        ...initialState.engine.backgroundState.RemoteFeatureFlagController,
        cacheTimestamp,
        remoteFeatureFlags: {
          ...(emptyFlags
            ? {}
            : initialState.engine.backgroundState.RemoteFeatureFlagController
                .remoteFeatureFlags),
          ...(abVariant
            ? { [MONEY_AS_DEFAULT_DESTINATION_AB_KEY]: abVariant }
            : {}),
        },
      },
      ...(geolocationStatus
        ? {
            GeolocationController: {
              location: 'UNKNOWN',
              status: geolocationStatus,
            },
          }
        : {}),
    },
  },
});

describe('useMoneyAsDefaultDestReady', () => {
  it('returns false when flags have not been fetched and the AB key is absent', () => {
    const { result } = renderHookWithProvider(
      () => useMoneyAsDefaultDestReady(),
      {
        state: withReadyInputs({
          cacheTimestamp: 0,
          emptyFlags: true,
          geolocationStatus: 'complete',
        }),
      },
    );

    expect(result.current).toBe(false);
  });

  it('returns false while geolocation is loading', () => {
    const { result } = renderHookWithProvider(
      () => useMoneyAsDefaultDestReady(),
      {
        state: withReadyInputs({
          abVariant: 'treatment',
          geolocationStatus: 'loading',
        }),
      },
    );

    expect(result.current).toBe(false);
  });

  it('returns false while geolocation is idle', () => {
    const { result } = renderHookWithProvider(
      () => useMoneyAsDefaultDestReady(),
      {
        state: withReadyInputs({
          abVariant: 'treatment',
          geolocationStatus: 'idle',
        }),
      },
    );

    expect(result.current).toBe(false);
  });

  it('returns true when flags have been fetched and geo is complete', () => {
    const { result } = renderHookWithProvider(
      () => useMoneyAsDefaultDestReady(),
      {
        state: withReadyInputs({
          cacheTimestamp: 1,
          geolocationStatus: 'complete',
        }),
      },
    );

    expect(result.current).toBe(true);
  });

  it('returns true when the AB key is present even if cacheTimestamp is 0', () => {
    const { result } = renderHookWithProvider(
      () => useMoneyAsDefaultDestReady(),
      {
        state: withReadyInputs({
          cacheTimestamp: 0,
          abVariant: 'treatment',
          geolocationStatus: 'complete',
        }),
      },
    );

    expect(result.current).toBe(true);
  });

  it('returns true when geolocation status is missing', () => {
    const { result } = renderHookWithProvider(
      () => useMoneyAsDefaultDestReady(),
      { state: withReadyInputs({ cacheTimestamp: 1 }) },
    );

    expect(result.current).toBe(true);
  });
});
