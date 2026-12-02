import React from 'react';
import {
  PanResponder,
  View,
  type PanResponderGestureState,
} from 'react-native';
import { withTiming } from 'react-native-reanimated';
import { act } from '@testing-library/react-native';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import { createVaultCompositionComponent } from '../../../../__fixtures__/moneyVaultComposition';
import type { VaultCompositionComponent } from '../../../../types/moneyVaultComposition';
import MoneyVaultCompositionChart from './MoneyVaultCompositionChart';
import { MoneyVaultCompositionChartTestIds } from './MoneyVaultCompositionChart.testIds';
import { MoneyVaultCompositionHeroTestIds } from '../MoneyVaultCompositionHero/MoneyVaultCompositionHero.testIds';

jest.mock('react-native-reanimated', () => {
  const mockReanimated = jest.requireActual('react-native-reanimated/mock');

  return {
    ...mockReanimated,
    useAnimatedStyle: jest.fn((updater) => updater()),
    useSharedValue: jest.fn((value) => ({ value })),
    withTiming: jest.fn((value) => value),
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

/*
describe('MoneyVaultCompositionChart legacy donut coverage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(PanResponder, 'create').mockImplementation((config) => ({
      panHandlers: {
        onStartShouldSetResponder: config.onStartShouldSetPanResponder
          ? (event) =>
              config.onStartShouldSetPanResponder?.(
                event,
                {} as PanResponderGestureState,
              ) ?? false
          : undefined,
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

  it('renders a loading skeleton instead of the chart while loading', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={[]} isLoading />,
    );

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.LOADING),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MoneyVaultCompositionChartTestIds.CHART),
    ).not.toBeOnTheScreen();
  });

  it('starts one timing animation when the ready chart first renders', () => {
    const withTimingMock = jest.mocked(withTiming);

    renderWithProvider(
      <MoneyVaultCompositionChart components={createComponents(3)} />,
    );

    expect(withTimingMock).toHaveBeenCalledTimes(1);
    expect(withTimingMock).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        duration: expect.any(Number),
        easing: expect.any(Function),
      }),
    );
  });

  it('starts the timing animation after the screen transition completes', () => {
    const withTimingMock = jest.mocked(withTiming);
    const { rerender } = renderWithProvider(
      <MoneyVaultCompositionChart
        components={createComponents(3)}
        isScreenTransitionComplete={false}
      />,
    );

    expect(withTimingMock).not.toHaveBeenCalled();

    rerender(
      <MoneyVaultCompositionChart
        components={createComponents(3)}
        isScreenTransitionComplete
      />,
    );

    expect(withTimingMock).toHaveBeenCalledTimes(1);
  });

  it('builds a clockwise reveal sector from the top of the chart', () => {
    const revealPath = createClockwiseRevealPath(0.25);

    expect(revealPath).toBe('M 120 120 L 120 12 A 108 108 0 0 1 228 120 Z');
  });

  it('starts the animation when loading changes to ready', () => {
    const withTimingMock = jest.mocked(withTiming);
    const { rerender } = renderWithProvider(
      <MoneyVaultCompositionChart components={[]} isLoading />,
    );

    expect(withTimingMock).not.toHaveBeenCalled();

    rerender(<MoneyVaultCompositionChart components={createComponents(3)} />);

    expect(withTimingMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'empty',
      [createComponent('direct_idle_musd', { allocation_fraction: '0' })],
    ],
    [
      'invalid',
      [
        createComponent('direct_idle_musd'),
        createComponent('direct_idle_musd'),
      ],
    ],
  ])('does not start the animation for %s chart data', (_state, components) => {
    const withTimingMock = jest.mocked(withTiming);

    renderWithProvider(<MoneyVaultCompositionChart components={components} />);

    expect(withTimingMock).not.toHaveBeenCalled();
  });

  it('does not restart the animation when chart data refreshes', () => {
    const withTimingMock = jest.mocked(withTiming);
    const initialComponents = createComponents(3);
    const { rerender } = renderWithProvider(
      <MoneyVaultCompositionChart components={initialComponents} />,
    );

    withTimingMock.mockClear();

    rerender(
      <MoneyVaultCompositionChart
        components={[
          createComponent('direct_idle_musd', { allocation_fraction: '0.8' }),
          createComponent('direct_idle_usdc', { allocation_fraction: '0.1' }),
          createComponent('aave_v3_musd', { allocation_fraction: '0.1' }),
        ]}
      />,
    );

    expect(withTimingMock).not.toHaveBeenCalled();
  });

  it('cancels the animation when the chart unmounts', () => {
    const cancelAnimationMock = jest.mocked(cancelAnimation);
    const { unmount } = renderWithProvider(
      <MoneyVaultCompositionChart components={createComponents(3)} />,
    );

    unmount();

    expect(cancelAnimationMock).toHaveBeenCalledTimes(1);
  });

  it.each([1, 3, 5])('renders exactly %i wedges', (count) => {
    const { getAllByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={createComponents(count)} />,
    );

    expect(
      getAllByTestId(/^money-vault-composition-chart-wedge-/),
    ).toHaveLength(count);
  });

  it('shows the highest true allocation by default', () => {
    const components = [
      createComponent('direct_idle_musd', {
        label: 'Highest allocation',
        allocation_fraction: '0.38000000000000000001',
      }),
      createComponent('direct_idle_usdc', {
        label: 'Lower allocation',
        allocation_fraction: '0.37999999999999999999',
      }),
    ];

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_PERCENTAGE),
    ).toHaveTextContent('38%');
    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_LABEL),
    ).toHaveTextContent('Cash reserve · mUSD');
  });

  it('shows a lower bound for a positive allocation below one tenth of a percent', () => {
    const component = createComponent('direct_idle_musd', {
      allocation_fraction: '0.0005',
    });

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={[component]} />,
    );

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_PERCENTAGE),
    ).toHaveTextContent('<0.1%');
  });

  it('shows the formatted protocol and asset label under the true percentage', () => {
    const component = createComponent('direct_idle_musd', {
      label: 'Direct idle mUSD',
      allocation_fraction: '0.38',
    });

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={[component]} />,
    );

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_LABEL),
    ).toHaveTextContent('Cash reserve · mUSD');
  });

  it('renders an explicit empty state', () => {
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart
        components={[
          createComponent('direct_idle_musd', { allocation_fraction: '0' }),
        ]}
      />,
    );

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.EMPTY),
    ).toHaveTextContent(strings('money.earnings.chart_empty'));
  });

  it('renders an explicit invalid state', () => {
    const component = createComponent('direct_idle_musd');

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={[component, component]} />,
    );

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.INVALID),
    ).toHaveTextContent(strings('money.earnings.chart_invalid'));
    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.INVALID).props
        .accessibilityRole,
    ).toBe('alert');
  });

  it('preserves the full accessible value for long labels', () => {
    const longLabel =
      'Morpho vault allocation with a long translated component label';
    const component = createComponent('morpho_v2_musd', {
      label: longLabel,
      allocation_fraction: '1',
    });

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={[component]} />,
    );
    const centerLabel = getByTestId(
      MoneyVaultCompositionChartTestIds.CENTER_LABEL,
    );

    expect(centerLabel.props.accessibilityLabel).toBe(longLabel);
  });

  it('keeps wedge colors stable when API response order changes', () => {
    const components = createComponents(3);
    const { getByTestId, rerender } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );
    const colorsByKey = Object.fromEntries(
      components.map(({ component_key: componentKey }) => [
        componentKey,
        getByTestId(MoneyVaultCompositionChartTestIds.WEDGE(componentKey)).props
          .fill,
      ]),
    );

    rerender(
      <MoneyVaultCompositionChart components={[...components].reverse()} />,
    );

    components.forEach(({ component_key: componentKey }) => {
      expect(
        getByTestId(MoneyVaultCompositionChartTestIds.WEDGE(componentKey)).props
          .fill,
      ).toEqual(colorsByKey[componentKey]);
    });
  });

  it('assigns a stable theme color to an unknown component key', () => {
    const unknownComponent = createComponent(
      'future_component' as VaultCompositionComponent['component_key'],
    );
    const knownComponents = createComponents(5);
    const { getByTestId, rerender } = renderWithProvider(
      <MoneyVaultCompositionChart
        components={[...knownComponents, unknownComponent]}
      />,
    );

    const wedge = getByTestId(
      MoneyVaultCompositionChartTestIds.WEDGE('future_component'),
    );
    const initialColor = wedge.props.fill;
    const knownColors = knownComponents.map(
      ({ component_key: componentKey }) =>
        getByTestId(MoneyVaultCompositionChartTestIds.WEDGE(componentKey)).props
          .fill,
    );

    expect(knownColors).not.toEqual(expect.arrayContaining([initialColor]));

    rerender(
      <MoneyVaultCompositionChart
        components={[...knownComponents, unknownComponent]}
      />,
    );

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.WEDGE('future_component'))
        .props.fill,
    ).toEqual(initialColor);
  });

  it('keeps unknown component colors independent of response order', () => {
    const components = [
      createComponent(
        'future_component_a' as VaultCompositionComponent['component_key'],
      ),
      createComponent(
        'future_component_b' as VaultCompositionComponent['component_key'],
      ),
    ];
    const { getByTestId, rerender } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );
    const colorsByKey = Object.fromEntries(
      components.map(({ component_key: componentKey }) => [
        componentKey,
        getByTestId(MoneyVaultCompositionChartTestIds.WEDGE(componentKey)).props
          .fill,
      ]),
    );

    rerender(
      <MoneyVaultCompositionChart components={[...components].reverse()} />,
    );

    components.forEach(({ component_key: componentKey }) => {
      expect(
        getByTestId(MoneyVaultCompositionChartTestIds.WEDGE(componentKey)).props
          .fill,
      ).toEqual(colorsByKey[componentKey]);
    });
  });

  it('starts with the highest allocation selected', () => {
    const components = [
      createComponent('direct_idle_musd', {
        label: 'Highest allocation',
        allocation_fraction: '0.6',
      }),
      createComponent('direct_idle_usdc', {
        label: 'Lower allocation',
        allocation_fraction: '0.4',
      }),
    ];

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_LABEL),
    ).toHaveTextContent('Cash reserve · mUSD');
  });

  it('selects a wedge on ring touch and preserves selection after release', () => {
    const components = createInteractionComponents();
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);
    const secondWedgeTouch = createTouchEvent(220);

    act(() => {
      expect(chart.props.onStartShouldSetResponder(secondWedgeTouch)).toBe(
        true,
      );
      chart.props.onResponderGrant(secondWedgeTouch, {});
      chart.props.onResponderRelease(secondWedgeTouch, {});
    });

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_LABEL),
    ).toHaveTextContent('Cash reserve · USDC');
  });

  it('dims inactive wedges and expands the selected wedge while held', () => {
    const components = createInteractionComponents();
    const { getAllByTestId, getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);
    const wedges = getAllByTestId(/^money-vault-composition-chart-wedge-/);
    const normalPath = wedges[0].props.d;

    act(() => {
      chart.props.onResponderGrant(createTouchEvent(60), {});
    });

    const selectedWedge = getByTestId(
      MoneyVaultCompositionChartTestIds.WEDGE('direct_idle_musd'),
    );
    const inactiveWedge = getByTestId(
      MoneyVaultCompositionChartTestIds.WEDGE('direct_idle_usdc'),
    );

    expect(selectedWedge.props.d).not.toBe(normalPath);
    expect(inactiveWedge.props.opacity).toBe(0.35);

    act(() => {
      chart.props.onResponderRelease(createTouchEvent(60), {});
    });

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.WEDGE('direct_idle_musd'))
        .props.d,
    ).toBe(normalPath);
    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.WEDGE('direct_idle_usdc'))
        .props.opacity,
    ).toBeUndefined();
  });

  it('updates selection while dragging across wedges', () => {
    const components = createInteractionComponents();
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);

    act(() => {
      chart.props.onResponderGrant(createTouchEvent(60), {});
      chart.props.onResponderMove(createTouchEvent(220), {});
    });

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_LABEL),
    ).toHaveTextContent('Cash reserve · USDC');
  });

  it('retains selection when dragging through a separator, hole, or outside', () => {
    const components = createInteractionComponents();
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);

    act(() => {
      chart.props.onResponderGrant(createTouchEvent(60), {});
      chart.props.onResponderMove(createTouchEvent(179.5));
      chart.props.onResponderMove(createTouchEvent(60, 20));
      chart.props.onResponderMove(createTouchEvent(60, 100));
    });

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_LABEL),
    ).toHaveTextContent('Cash reserve · mUSD');
  });

  it('selects across the zero-degree boundary while dragging', () => {
    const components = [
      createComponent('direct_idle_musd', { allocation_fraction: '0.5' }),
      createComponent('direct_idle_usdc', { allocation_fraction: '0.5' }),
    ];
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);

    act(() => {
      chart.props.onResponderGrant(createTouchEvent(350), {});
      chart.props.onResponderMove(createTouchEvent(10), {});
    });

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_LABEL),
    ).toHaveTextContent('Cash reserve · mUSD');
  });

  it('rejects touches that begin outside the painted ring', () => {
    const components = createInteractionComponents();
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);

    expect(
      chart.props.onStartShouldSetResponder(createTouchEvent(60, 20)),
    ).toBe(false);
    expect(
      chart.props.onStartShouldSetResponder(createTouchEvent(60, 120)),
    ).toBe(false);
    expect(chart.props.onStartShouldSetResponder(createTouchEvent(179.5))).toBe(
      false,
    );
  });

  it('restores parent scrolling when the gesture terminates', () => {
    const setScrollEnabled = jest.fn();
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart
        components={createInteractionComponents()}
        setScrollEnabled={setScrollEnabled}
      />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);

    act(() => {
      chart.props.onResponderGrant(createTouchEvent(60), {});
      chart.props.onResponderTerminate(createTouchEvent(60), {});
    });

    expect(setScrollEnabled).toHaveBeenNthCalledWith(1, false);
    expect(setScrollEnabled).toHaveBeenNthCalledWith(2, true);
  });

  it('restores parent scrolling when the chart unmounts during interaction', () => {
    const setScrollEnabled = jest.fn();
    const { getByTestId, unmount } = renderWithProvider(
      <MoneyVaultCompositionChart
        components={createInteractionComponents()}
        setScrollEnabled={setScrollEnabled}
      />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);

    act(() => {
      chart.props.onResponderGrant(createTouchEvent(60), {});
    });

    unmount();

    expect(setScrollEnabled).toHaveBeenLastCalledWith(true);
  });

  it('restores parent scrolling when data becomes empty', () => {
    const setScrollEnabled = jest.fn();
    const { rerender } = renderWithProvider(
      <MoneyVaultCompositionChart
        components={createInteractionComponents()}
        setScrollEnabled={setScrollEnabled}
      />,
    );

    rerender(
      <MoneyVaultCompositionChart
        components={[
          createComponent('direct_idle_musd', { allocation_fraction: '0' }),
        ]}
        setScrollEnabled={setScrollEnabled}
      />,
    );

    expect(setScrollEnabled).toHaveBeenLastCalledWith(true);
  });

  it('preserves the active wedge when refreshed data keeps it positive', () => {
    const components = createComponents(3);
    const { getByTestId, rerender } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);

    act(() => {
      chart.props.onResponderGrant(createTouchEvent(220), {});
      chart.props.onResponderRelease(createTouchEvent(220), {});
    });

    rerender(
      <MoneyVaultCompositionChart
        components={[
          createComponent('direct_idle_musd', { allocation_fraction: '0.8' }),
          createComponent('direct_idle_usdc', {
            allocation_fraction: '0.1',
            label: 'Refreshed active wedge',
          }),
          createComponent('aave_v3_musd', { allocation_fraction: '0.1' }),
        ]}
      />,
    );

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_LABEL),
    ).toHaveTextContent('Cash reserve · USDC');
  });

  it('selects the new maximum when the active wedge becomes non-positive', () => {
    const components = createComponents(3);
    const { getByTestId, rerender } = renderWithProvider(
      <MoneyVaultCompositionChart components={components} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);

    act(() => {
      chart.props.onResponderGrant(createTouchEvent(220), {});
      chart.props.onResponderRelease(createTouchEvent(220), {});
    });

    rerender(
      <MoneyVaultCompositionChart
        components={[
          createComponent('direct_idle_musd', { allocation_fraction: '0.1' }),
          createComponent('direct_idle_usdc', { allocation_fraction: '0' }),
          createComponent('aave_v3_musd', { allocation_fraction: '0.9' }),
        ]}
      />,
    );

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_LABEL),
    ).toHaveTextContent('Aave v3 · mUSD');
  });

  it('exposes the active allocation without separately exposing center text', () => {
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={createInteractionComponents()} />,
    );
    const chart = getByTestId(MoneyVaultCompositionChartTestIds.CHART);

    expect(chart.props.accessibilityLabel).toBe('direct_idle_musd, 50%');
    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_PERCENTAGE).props
        .accessible,
    ).toBe(false);
    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.CENTER_LABEL).props
        .accessible,
    ).toBe(false);
  });
});
*/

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

  it('clips segments to the animated reveal width', () => {
    const { getByTestId } = renderReadyChart();

    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.BAR_REVEAL),
    ).toHaveStyle({ overflow: 'hidden' });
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

  it('renders default hero and segments after positive layout measurement', () => {
    const { getByTestId, getByText } = renderReadyChart();

    expect(
      getByTestId(MoneyVaultCompositionHeroTestIds.VALUE),
    ).toHaveTextContent('100%');
    expect(getByText('3 positions')).toBeOnTheScreen();
    expect(
      getByTestId(
        MoneyVaultCompositionChartTestIds.SEGMENT('direct_idle_musd'),
      ),
    ).toBeOnTheScreen();
  });

  it('selects a segment while held and resets hero on release', () => {
    const { chart, getByTestId, getByText } = renderReadyChart();
    const touch = { nativeEvent: { locationX: 210, locationY: 20 } };

    act(() => {
      chart.props.onResponderGrant(touch, {});
    });

    expect(getByText('30%')).toBeOnTheScreen();
    expect(getByText('Cash reserve • USDC')).toBeOnTheScreen();

    act(() => {
      chart.props.onResponderRelease(touch, {});
    });

    expect(
      getByTestId(MoneyVaultCompositionHeroTestIds.VALUE),
    ).toHaveTextContent('100%');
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

  it('restores parent scroll on release and invalidation', () => {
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

  it('renders the hero skeleton with the chart loading skeleton', () => {
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionChart components={[]} isLoading />,
    );

    expect(
      getByTestId(MoneyVaultCompositionHeroTestIds.VALUE_SKELETON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyVaultCompositionChartTestIds.LOADING),
    ).toBeOnTheScreen();
  });
});
