import React from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type PanResponderGestureState,
} from 'react-native';
import { cancelAnimation, withTiming } from 'react-native-reanimated';
import { Skeleton } from '@metamask/design-system-react-native';
import { act } from '@testing-library/react-native';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import { createVaultCompositionComponent } from '../../../../__fixtures__/moneyVaultComposition';
import type { VaultCompositionComponent } from '../../../../types/moneyVaultComposition';
import MoneyVaultCompositionChart from './MoneyVaultCompositionChart';
import { MoneyVaultCompositionChartTestIds } from './MoneyVaultCompositionChart.testIds';

jest.mock('react-native-reanimated', () => {
  const { createReanimatedChartMock } = jest.requireActual<
    typeof import('../../EarningsChart.testUtils')
  >('../../EarningsChart.testUtils');

  return {
    ...createReanimatedChartMock(),
    cancelAnimation: jest.fn(),
  };
});

const createComponent = (
  componentKey: VaultCompositionComponent['component_key'],
  overrides: Partial<VaultCompositionComponent> = {},
): VaultCompositionComponent => ({
  ...createVaultCompositionComponent({
    component_key: componentKey,
    label: componentKey,
    protocol:
      componentKey === 'aave_v3_musd'
        ? 'aave_v3'
        : componentKey.startsWith('morpho')
          ? 'morpho_v2'
          : 'liquidity_buffer',
    assets: [
      {
        asset_symbol: componentKey.endsWith('usdc') ? 'USDC' : 'mUSD',
        asset_id: componentKey.endsWith('usdc')
          ? 'eip155:143/erc20:0x754704bc059f8c67012fed69bc8a327a5aafb603'
          : 'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
        amount: '1',
        value_usd: '1',
      },
    ],
    allocation_value_usd: '1',
    allocation_fraction: '0.2',
    ...overrides,
  }),
});

const createInteractionComponents = (): VaultCompositionComponent[] => [
  createComponent('direct_idle_musd', { allocation_fraction: '0.5' }),
  createComponent('direct_idle_usdc', { allocation_fraction: '0.3' }),
  createComponent('aave_v3_musd', { allocation_fraction: '0.2' }),
];

const BAR_LAYOUT_EVENT = {
  nativeEvent: { layout: { width: 300, height: 198 } },
};

describe('MoneyVaultCompositionChart segmented bar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation((callback) => {
        callback(16, 0, 300, 198);
      });
    jest.spyOn(PanResponder, 'create').mockImplementation((config) => ({
      panHandlers: {
        onResponderGrant: config.onPanResponderGrant
          ? (event) =>
              config.onPanResponderGrant?.(
                event,
                {} as PanResponderGestureState,
              )
          : undefined,
        onResponderMove: config.onPanResponderMove
          ? (event) =>
              config.onPanResponderMove?.(event, {} as PanResponderGestureState)
          : undefined,
        onResponderRelease: config.onPanResponderRelease
          ? (event) =>
              config.onPanResponderRelease?.(
                event,
                {} as PanResponderGestureState,
              )
          : undefined,
        onResponderTerminate: config.onPanResponderTerminate
          ? (event) =>
              config.onPanResponderTerminate?.(
                event,
                {} as PanResponderGestureState,
              )
          : undefined,
      },
    }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderReadyChart = () => {
    const result = renderWithProvider(
      <MoneyVaultCompositionChart components={createInteractionComponents()} />,
    );
    const chart = result.getByTestId(MoneyVaultCompositionChartTestIds.BAR);

    act(() => {
      chart.props.onLayout(BAR_LAYOUT_EVENT);
    });

    return { ...result, chart };
  };

  it('starts the bar reveal after the loaded bar is measured', () => {
    const withTimingMock = jest.mocked(withTiming);
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={createInteractionComponents()} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.BAR);

    act(() => {
      chart.props.onLayout(BAR_LAYOUT_EVENT);
    });

    expect(withTimingMock).toHaveBeenCalledWith(
      300,
      expect.objectContaining({
        duration: expect.any(Number),
        easing: expect.any(Function),
      }),
    );
  });

  it('renders the full bar without starting animation when disabled', () => {
    const withTimingMock = jest.mocked(withTiming);
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart
        components={createInteractionComponents()}
        animationsEnabled={false}
      />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.BAR);

    act(() => {
      chart.props.onLayout(BAR_LAYOUT_EVENT);
    });

    expect(withTimingMock).not.toHaveBeenCalled();
    expect(
      StyleSheet.flatten(
        getByTestId(MoneyVaultCompositionChartTestIds.BAR_REVEAL).props.style,
      ),
    ).toEqual(expect.objectContaining({ width: 300 }));
    expect(
      getByTestId(
        MoneyVaultCompositionChartTestIds.SEGMENT('direct_idle_musd'),
      ),
    ).toBeOnTheScreen();
  });

  it('disables the loading bar skeleton animation when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderWithProvider(
      <MoneyVaultCompositionChart
        components={[]}
        isLoading
        animationsEnabled={false}
      />,
    );
    const loadingBarSkeleton = getAllByType(Skeleton).find(
      ({ props }) => props.testID === MoneyVaultCompositionChartTestIds.LOADING,
    );

    expect(loadingBarSkeleton?.props.autoPlay).toBe(false);
  });

  it('waits for the screen transition before starting the bar reveal', () => {
    const withTimingMock = jest.mocked(withTiming);
    const { getByTestId, rerender } = renderWithProvider(
      <MoneyVaultCompositionChart
        components={createInteractionComponents()}
        isScreenTransitionComplete={false}
      />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.BAR);

    act(() => {
      chart.props.onLayout(BAR_LAYOUT_EVENT);
    });

    expect(withTimingMock).not.toHaveBeenCalled();

    rerender(
      <MoneyVaultCompositionChart
        components={createInteractionComponents()}
        isScreenTransitionComplete
      />,
    );

    expect(withTimingMock).toHaveBeenCalled();
  });

  it('starts the bar reveal when loading changes to ready', () => {
    const withTimingMock = jest.mocked(withTiming);
    const { rerender, getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={[]} isLoading />,
    );

    expect(withTimingMock).not.toHaveBeenCalled();

    rerender(
      <MoneyVaultCompositionChart components={createInteractionComponents()} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.BAR);

    act(() => {
      chart.props.onLayout(BAR_LAYOUT_EVENT);
    });

    expect(withTimingMock).toHaveBeenCalled();
  });

  it('does not restart the bar reveal when composition data refreshes', () => {
    const withTimingMock = jest.mocked(withTiming);
    const { getByTestId, rerender } = renderWithProvider(
      <MoneyVaultCompositionChart components={createInteractionComponents()} />,
    );

    act(() => {
      getByTestId(MoneyVaultCompositionChartTestIds.BAR).props.onLayout(
        BAR_LAYOUT_EVENT,
      );
    });
    withTimingMock.mockClear();

    rerender(
      <MoneyVaultCompositionChart
        components={[
          createComponent('direct_idle_musd', {
            allocation_fraction: '0.8',
          }),
          createComponent('direct_idle_usdc', {
            allocation_fraction: '0.2',
          }),
        ]}
      />,
    );

    expect(withTimingMock).not.toHaveBeenCalled();
  });

  it('cancels the bar reveal when the chart unmounts', () => {
    const cancelAnimationMock = jest.mocked(cancelAnimation);
    const { unmount } = renderReadyChart();

    unmount();

    expect(cancelAnimationMock).toHaveBeenCalled();
  });

  it('renders segments after positive layout measurement', () => {
    const { getByTestId } = renderReadyChart();

    expect(
      getByTestId(
        MoneyVaultCompositionChartTestIds.SEGMENT('direct_idle_musd'),
      ),
    ).toBeOnTheScreen();
  });

  it('selects the tapped segment when location is relative to a child segment', () => {
    const { chart, getByText } = renderReadyChart();
    const touch = {
      nativeEvent: {
        locationX: 0,
        locationY: 20,
        pageX: 226,
        pageY: 20,
      },
    };

    act(() => {
      chart.props.onResponderGrant(touch, {
        moveX: 226,
      });
    });

    expect(getByText('30%')).toBeOnTheScreen();
    expect(getByText('Cash reserve • USDC')).toBeOnTheScreen();
  });

  it('scrubs across painted segments and retains selection in a gap', () => {
    const { chart, getByText } = renderReadyChart();

    act(() => {
      chart.props.onResponderGrant(
        { nativeEvent: { locationX: 200, locationY: 20 } },
        {},
      );
      chart.props.onResponderMove(
        { nativeEvent: { locationX: 239, locationY: 20 } },
        {},
      );
    });

    expect(getByText('30%')).toBeOnTheScreen();
  });

  it('restores parent scroll on release', () => {
    const setScrollEnabled = jest.fn();
    const result = renderWithProvider(
      <MoneyVaultCompositionChart
        components={createInteractionComponents()}
        setScrollEnabled={setScrollEnabled}
      />,
    );
    const chart = result.getByTestId(MoneyVaultCompositionChartTestIds.BAR);

    act(() => {
      chart.props.onLayout(BAR_LAYOUT_EVENT);
      chart.props.onResponderGrant(
        { nativeEvent: { locationX: 100, locationY: 20 } },
        {},
      );
      chart.props.onResponderRelease(
        { nativeEvent: { locationX: 100, locationY: 20 } },
        {},
      );
    });

    expect(setScrollEnabled).toHaveBeenCalledWith(false);
    expect(setScrollEnabled).toHaveBeenLastCalledWith(true);
  });

  it('restores parent scroll when chart data becomes empty', () => {
    const setScrollEnabled = jest.fn();
    const result = renderWithProvider(
      <MoneyVaultCompositionChart
        components={createInteractionComponents()}
        setScrollEnabled={setScrollEnabled}
      />,
    );
    const chart = result.getByTestId(MoneyVaultCompositionChartTestIds.BAR);

    act(() => {
      chart.props.onLayout(BAR_LAYOUT_EVENT);
      chart.props.onResponderGrant(
        { nativeEvent: { locationX: 100, locationY: 20 } },
        {},
      );
    });

    result.rerender(
      <MoneyVaultCompositionChart
        components={[
          createComponent('direct_idle_musd', {
            allocation_fraction: '0',
          }),
        ]}
        setScrollEnabled={setScrollEnabled}
      />,
    );

    expect(setScrollEnabled).toHaveBeenCalledWith(false);
    expect(setScrollEnabled).toHaveBeenLastCalledWith(true);
  });

  it('restores parent scroll when interaction terminates', () => {
    const setScrollEnabled = jest.fn();
    const result = renderWithProvider(
      <MoneyVaultCompositionChart
        components={createInteractionComponents()}
        setScrollEnabled={setScrollEnabled}
      />,
    );
    const chart = result.getByTestId(MoneyVaultCompositionChartTestIds.BAR);
    const touch = { nativeEvent: { locationX: 100, locationY: 20 } };

    act(() => {
      chart.props.onLayout(BAR_LAYOUT_EVENT);
      chart.props.onResponderGrant(touch, {});
      chart.props.onResponderTerminate(touch, {});
    });

    expect(setScrollEnabled).toHaveBeenLastCalledWith(true);
  });

  it('restores parent scroll when the chart unmounts during interaction', () => {
    const setScrollEnabled = jest.fn();
    const result = renderWithProvider(
      <MoneyVaultCompositionChart
        components={createInteractionComponents()}
        setScrollEnabled={setScrollEnabled}
      />,
    );
    const chart = result.getByTestId(MoneyVaultCompositionChartTestIds.BAR);

    act(() => {
      chart.props.onLayout(BAR_LAYOUT_EVENT);
      chart.props.onResponderGrant(
        { nativeEvent: { locationX: 100, locationY: 20 } },
        {},
      );
    });
    result.unmount();

    expect(setScrollEnabled).toHaveBeenLastCalledWith(true);
  });

  it.each([
    ['loading', <MoneyVaultCompositionChart components={[]} isLoading />],
    [
      'empty',
      <MoneyVaultCompositionChart
        components={[
          createComponent('direct_idle_musd', {
            allocation_fraction: '0',
          }),
        ]}
      />,
    ],
    [
      'invalid',
      <MoneyVaultCompositionChart
        components={[
          createComponent('direct_idle_musd'),
          createComponent('direct_idle_musd'),
        ]}
      />,
    ],
  ])('renders %s state', (_description, chartElement) => {
    const { getByTestId } = renderWithProvider(chartElement);

    expect(
      getByTestId(
        _description === 'loading'
          ? MoneyVaultCompositionChartTestIds.LOADING
          : _description === 'empty'
            ? MoneyVaultCompositionChartTestIds.EMPTY
            : MoneyVaultCompositionChartTestIds.INVALID,
      ),
    ).toBeOnTheScreen();
  });
});
