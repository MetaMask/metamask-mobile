/**
 * Unit test: this hook only maps the remote A/B assignment onto dest behavior.
 * There is no screen for component-view, and it does not call a controller.
 */
import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import { initialState } from '../_mocks_/initialState';
import { MONEY_AS_DEFAULT_DESTINATION_AB_KEY } from '../utils/moneyAsDefaultDestinationAbTestConfig';
import { useMoneyAsDefaultDestinationAbTest } from './useMoneyAsDefaultDestinationAbTest';

const withAbTestFlag = (variant: string) => ({
  ...initialState,
  engine: {
    ...initialState.engine,
    backgroundState: {
      ...initialState.engine.backgroundState,
      RemoteFeatureFlagController: {
        ...initialState.engine.backgroundState.RemoteFeatureFlagController,
        remoteFeatureFlags: {
          ...initialState.engine.backgroundState.RemoteFeatureFlagController
            .remoteFeatureFlags,
          [MONEY_AS_DEFAULT_DESTINATION_AB_KEY]: variant,
        },
      },
    },
  },
});

describe('useMoneyAsDefaultDestinationAbTest', () => {
  it('falls back to control when the flag is missing', () => {
    const { result } = renderHookWithProvider(
      () => useMoneyAsDefaultDestinationAbTest(),
      { state: initialState },
    );

    expect(result.current).toEqual({
      shouldUseMoneyAsDefaultDest: false,
      variantName: 'control',
      isActive: false,
    });
  });

  it('keeps chain default dest for the control variant', () => {
    const { result } = renderHookWithProvider(
      () => useMoneyAsDefaultDestinationAbTest(),
      { state: withAbTestFlag('control') },
    );

    expect(result.current).toEqual({
      shouldUseMoneyAsDefaultDest: false,
      variantName: 'control',
      isActive: true,
    });
  });

  it('uses money as dest for the treatment variant', () => {
    const { result } = renderHookWithProvider(
      () => useMoneyAsDefaultDestinationAbTest(),
      { state: withAbTestFlag('treatment') },
    );

    expect(result.current).toEqual({
      shouldUseMoneyAsDefaultDest: true,
      variantName: 'treatment',
      isActive: true,
    });
  });
});
