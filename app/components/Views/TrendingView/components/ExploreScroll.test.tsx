import React from 'react';
import { ScrollView, Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { PullToRefreshTestIds } from '../../../../component-library/components-temp/PullToRefresh';
import ExploreScroll from './ExploreScroll';

jest.mock('@metamask/design-system-twrnc-preset', () => {
  const style = jest.fn((...classes: string[]) => ({
    __twClasses: classes.join(' '),
  }));
  const twFn = Object.assign(() => ({}), { style });
  return { useTailwind: () => twFn };
});

jest.mock('../../../../util/theme', () => ({
  useTheme: () => ({
    colors: {
      icon: { default: 'black' },
      primary: { default: 'blue' },
    },
  }),
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => 'WIFI',
}));

jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: () => 'HIGH',
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: () => false,
}));

describe('ExploreScroll', () => {
  it('does not apply horizontal padding on the scroll view', () => {
    const { UNSAFE_getByType } = render(
      <ExploreScroll
        refreshing={false}
        onRefresh={jest.fn()}
        testID="explore-scroll"
      >
        <Text>child</Text>
      </ExploreScroll>,
    );

    const scrollView = UNSAFE_getByType(ScrollView);
    const tw = useTailwind();
    const styleMock = tw.style as unknown as jest.Mock;
    const styleCalls = styleMock.mock.calls.map((call: string[]) =>
      call.join(' '),
    );

    expect(styleCalls).toContain('flex-1 pt-3');
    expect(styleCalls).not.toEqual(
      expect.arrayContaining([expect.stringContaining('px-4')]),
    );
    expect(scrollView.props.style.__twClasses).toBe('flex-1 pt-3');
  });

  it('subscribes to scroll and layout notifications at a bounded frequency', () => {
    const { UNSAFE_getByType } = render(
      <ExploreScroll refreshing={false} onRefresh={jest.fn()}>
        <Text>child</Text>
      </ExploreScroll>,
    );

    const scrollView = UNSAFE_getByType(ScrollView);

    expect(scrollView.props.scrollEventThrottle).toBe(16);
    expect(scrollView.props.onScroll).toEqual(expect.any(Function));
    expect(scrollView.props.onLayout).toEqual(expect.any(Function));
  });

  it('unmounts the Rive pull-to-refresh indicator when inactive', () => {
    const { queryByTestId, rerender } = render(
      <ExploreScroll refreshing={false} onRefresh={jest.fn()} isActive>
        <Text>child</Text>
      </ExploreScroll>,
    );

    expect(queryByTestId(PullToRefreshTestIds.RIVE)).toBeOnTheScreen();

    rerender(
      <ExploreScroll refreshing={false} onRefresh={jest.fn()} isActive={false}>
        <Text>child</Text>
      </ExploreScroll>,
    );

    expect(queryByTestId(PullToRefreshTestIds.RIVE)).toBeNull();
  });
});
