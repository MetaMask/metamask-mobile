import React from 'react';
import { Text, View } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { useIsFocused } from '@react-navigation/native';
import PerpsChartSlot from './PerpsChartSlot';
import { perpsChartPortalStore } from './perpsChartPortalStore';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: jest.fn(),
}));

jest.mock('react-native-teleport', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    PortalHost: ({ name }: { name: string }) => (
      <MockView testID="portal-host" accessibilityLabel={name} />
    ),
  };
});

const mockUseIsFocused = jest.mocked(useIsFocused);
const CHART = <View testID="chart" />;

const renderSlot = (
  props: Partial<React.ComponentProps<typeof PerpsChartSlot>> = {},
) =>
  render(
    <PerpsChartSlot
      chart={CHART}
      height={288}
      isReady
      placeholder={<Text>skeleton</Text>}
      testID="slot"
      {...props}
    />,
  );

describe('PerpsChartSlot', () => {
  beforeEach(() => {
    perpsChartPortalStore.reset();
    mockUseIsFocused.mockReturnValue(true);
  });

  it('registers its chart and claims the portal once the chart is ready', () => {
    renderSlot();

    const { chart, hostName, height } = perpsChartPortalStore.get();
    expect(chart).toBe(CHART);
    expect(height).toBe(288);
    expect(hostName).toBe(
      screen.getByTestId('portal-host').props.accessibilityLabel,
    );
  });

  it('hides the placeholder only once the chart is claimed', () => {
    const { rerender } = renderSlot({ isReady: false });
    expect(screen.getByText('skeleton')).toBeOnTheScreen();

    rerender(
      <PerpsChartSlot
        chart={CHART}
        height={288}
        isReady
        placeholder={<Text>skeleton</Text>}
      />,
    );

    expect(screen.queryByText('skeleton')).toBeNull();
  });

  it('keeps the chart parked while the chart is not ready', () => {
    renderSlot({ isReady: false });

    expect(perpsChartPortalStore.get().hostName).toBeNull();
  });

  it('keeps the chart parked until the market context provides a chart', () => {
    renderSlot({ chart: null });

    expect(perpsChartPortalStore.get().hostName).toBeNull();
    expect(perpsChartPortalStore.get().chart).toBeNull();
  });

  it('neither registers nor claims the chart while its screen is not focused', () => {
    mockUseIsFocused.mockReturnValue(false);

    renderSlot();

    expect(perpsChartPortalStore.get().chart).toBeNull();
    expect(perpsChartPortalStore.get().hostName).toBeNull();
  });

  it('hands the chart back when the screen that owns it unmounts', () => {
    const { unmount } = renderSlot();

    unmount();

    expect(perpsChartPortalStore.get().hostName).toBeNull();
  });

  it('leaves the chart alone when another screen owns it', () => {
    const { unmount } = renderSlot();
    act(() => perpsChartPortalStore.set({ hostName: 'other-screen' }));

    unmount();

    expect(perpsChartPortalStore.get().hostName).toBe('other-screen');
  });

  it('adds the indicator bar height to the space it reserves', () => {
    renderSlot();

    act(() => perpsChartPortalStore.set({ extraHeight: 24 }));

    expect(screen.getByTestId('slot')).toHaveStyle({ height: 312 });
  });
});
