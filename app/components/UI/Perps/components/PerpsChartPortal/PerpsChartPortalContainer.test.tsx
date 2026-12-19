import React from 'react';
import { Text, View } from 'react-native';
import { act, render, screen, within } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import PerpsChartPortalContainer from './PerpsChartPortalContainer';
import PerpsChartSlot from './PerpsChartSlot';
import { perpsChartPortalStore } from './perpsChartPortalStore';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { usePerpsPersistentChart } from './usePerpsPersistentChart';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('../../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));

const mockFocusContext = React.createContext(true);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => jest.requireActual('react').useContext(mockFocusContext),
}));

jest.mock('react-native-teleport', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    PortalProvider: ({ children }: { children: React.ReactNode }) => (
      <MockView testID="portal-provider">{children}</MockView>
    ),
    PortalHost: ({ name }: { name: string }) => (
      <MockView testID="portal-host" accessibilityLabel={name} />
    ),
    Portal: ({
      children,
      hostName,
    }: {
      children: React.ReactNode;
      hostName?: string;
    }) => (
      <MockView testID="portal" accessibilityLabel={hostName}>
        {children}
      </MockView>
    ),
  };
});

const mockUseSelector = jest.mocked(useSelector);
const mockGetHardwareTier = jest.mocked(getHardwareTier);

const ModeProbe = () => (
  <Text>{usePerpsPersistentChart() ? 'persistent' : 'inline'}</Text>
);

const renderContainer = () =>
  render(
    <PerpsChartPortalContainer>
      <ModeProbe />
    </PerpsChartPortalContainer>,
  );

describe('PerpsChartPortalContainer', () => {
  beforeEach(() => {
    perpsChartPortalStore.reset();
    mockUseSelector.mockReturnValue(true);
    mockGetHardwareTier.mockReturnValue('HIGH');
  });

  it('renders the children without a portal when the flag is off', () => {
    mockUseSelector.mockReturnValue(false);

    renderContainer();

    expect(screen.getByText('inline')).toBeOnTheScreen();
    expect(screen.queryByTestId('portal-provider')).toBeNull();
  });

  it('renders the children without a portal on low-end devices', () => {
    mockGetHardwareTier.mockReturnValue('LOW');

    renderContainer();

    expect(screen.getByText('inline')).toBeOnTheScreen();
    expect(screen.queryByTestId('portal-provider')).toBeNull();
  });

  it('does not treat an unknown hardware tier as low-end', () => {
    mockGetHardwareTier.mockReturnValue(null);

    renderContainer();

    expect(screen.getByText('persistent')).toBeOnTheScreen();
  });

  it('provides the portal and parks nothing until a screen registers a chart', () => {
    renderContainer();

    expect(screen.getByText('persistent')).toBeOnTheScreen();
    expect(screen.getByTestId('portal-provider')).toBeOnTheScreen();
    expect(screen.queryByTestId('portal')).toBeNull();
  });

  it('parks the registered chart hidden from touch and accessibility until claimed', () => {
    renderContainer();

    act(() => perpsChartPortalStore.set({ chart: <View testID="chart" /> }));

    const chart = screen.getByTestId('chart', { includeHiddenElements: true });
    expect(screen.queryByTestId('chart')).toBeNull();
    expect(chart).toBeOnTheScreen();
    expect(
      screen.getByTestId('perps-parked-chart', {
        includeHiddenElements: true,
      }),
    ).toHaveProp('pointerEvents', 'none');
  });

  it('renders the registered chart in the portal, targeting the claiming host', () => {
    renderContainer();

    act(() =>
      perpsChartPortalStore.set({
        chart: <View testID="chart" />,
        hostName: 'host-1',
      }),
    );

    expect(
      screen.getByTestId('portal', { includeHiddenElements: true }).props
        .accessibilityLabel,
    ).toBe('host-1');
  });

  it('keeps the mode it started with when the flag changes later', () => {
    const { rerender } = renderContainer();
    mockUseSelector.mockReturnValue(false);

    rerender(
      <PerpsChartPortalContainer>
        <ModeProbe />
      </PerpsChartPortalContainer>,
    );

    expect(screen.getByText('persistent')).toBeOnTheScreen();
  });

  it('drops the chart when the Perps stack unmounts', () => {
    const { unmount } = renderContainer();
    act(() =>
      perpsChartPortalStore.set({
        chart: <View testID="chart" />,
        resolved: { chartKey: 'k', seriesKey: 'BTC|15m', state: 'content' },
      }),
    );

    unmount();

    expect(perpsChartPortalStore.get()).toMatchObject({
      chart: null,
      resolved: null,
    });
  });
});

describe('PerpsChartPortalContainer with market screens', () => {
  const Screen = ({
    id,
    focused,
    ready,
  }: {
    id: string;
    focused: boolean;
    ready: boolean;
  }) => (
    <mockFocusContext.Provider value={focused}>
      <PerpsChartSlot
        chart={<View testID={`chart-${id}`} />}
        height={288}
        isReady={ready}
        placeholder={<Text>{`skeleton-${id}`}</Text>}
        testID={`slot-${id}`}
      />
    </mockFocusContext.Provider>
  );

  const claimedHost = () => perpsChartPortalStore.get().hostName;
  const hostOf = (id: string) =>
    within(screen.getByTestId(`slot-${id}`)).getByTestId('portal-host').props
      .accessibilityLabel;

  beforeEach(() => {
    perpsChartPortalStore.reset();
    mockUseSelector.mockReturnValue(true);
    mockGetHardwareTier.mockReturnValue('HIGH');
  });

  it('hands the chart from one screen to the next and back', () => {
    const screens = (
      a: Partial<React.ComponentProps<typeof Screen>>,
      b?: Partial<React.ComponentProps<typeof Screen>>,
    ) => (
      <PerpsChartPortalContainer>
        <Screen id="A" focused ready {...a} />
        {b ? <Screen id="B" focused={false} ready={false} {...b} /> : null}
      </PerpsChartPortalContainer>
    );

    // Screen A shows the chart once it is ready.
    const { rerender } = render(screens({ ready: false }));
    expect(claimedHost()).toBeNull();
    expect(screen.getByText('skeleton-A')).toBeOnTheScreen();
    rerender(screens({ ready: true }));
    expect(claimedHost()).toBe(hostOf('A'));
    expect(screen.queryByText('skeleton-A')).toBeNull();

    // Screen B opens on top: it drives the chart, and A stops showing it so it
    // does not redraw with B's market, until B is ready to take it.
    rerender(screens({ focused: false }, { focused: true, ready: false }));
    expect(perpsChartPortalStore.get().chart).toEqual(
      expect.objectContaining({
        props: expect.objectContaining({ testID: 'chart-B' }),
      }),
    );
    expect(claimedHost()).toBeNull();
    expect(screen.getByText('skeleton-A')).toBeOnTheScreen();
    expect(screen.getByText('skeleton-B')).toBeOnTheScreen();
    rerender(screens({ focused: false }, { focused: true, ready: true }));
    expect(claimedHost()).toBe(hostOf('B'));

    // B closes: the chart goes back to the parking spot, then A takes it again.
    rerender(screens({ focused: true, ready: false }));
    expect(claimedHost()).toBeNull();
    rerender(screens({ focused: true, ready: true }));
    expect(claimedHost()).toBe(hostOf('A'));
  });
});
