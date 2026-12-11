import React from 'react';
import { ScrollView, View } from 'react-native';
import { render } from '@testing-library/react-native';
import ScreenLayout from './ScreenLayout';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');

  return {
    SafeAreaView: ({
      edges,
      children,
    }: {
      edges: readonly string[];
      children: React.ReactElement;
    }) => <View testID={`safe-area-${edges.join('-')}`}>{children}</View>,
    useSafeAreaInsets: (): {
      top: number;
      left: number;
      right: number;
      bottom: number;
    } => ({
      top: 0,
      left: 0,
      right: 0,
      bottom: 34,
    }),
  };
});

jest.mock('../../../../../util/theme', () => {
  const { mockTheme } = jest.requireActual('../../../../../util/theme');

  return {
    useTheme: (): typeof mockTheme => mockTheme,
  };
});

describe('ScreenLayout', () => {
  it('renders the scroll content with the bottom safe-area inset when scrollable', () => {
    const { UNSAFE_getByType, UNSAFE_queryByType, getByTestId } = render(
      <ScreenLayout scrollable testID="layout-test">
        <View testID="layout-child" />
      </ScreenLayout>,
    );

    expect(getByTestId('safe-area-right-left')).toBeOnTheScreen();
    expect(UNSAFE_getByType(ScrollView).props.contentContainerStyle).toEqual({
      paddingBottom: 34,
    });
    expect(getByTestId('layout-child')).toBeOnTheScreen();
  });

  it('applies the bottom safe-area edge to the wrapper without scrollable', () => {
    const { getByTestId, UNSAFE_queryByType } = render(
      <ScreenLayout testID="layout-test">
        <View testID="layout-child" />
      </ScreenLayout>,
    );

    expect(getByTestId('safe-area-right-bottom-left')).toBeOnTheScreen();
    expect(UNSAFE_queryByType(ScrollView)).toBeNull();
  });

  it('excludes the bottom safe-area edge from the wrapper when disableBottomInset is set', () => {
    const { getByTestId, UNSAFE_queryByType } = render(
      <ScreenLayout disableBottomInset testID="layout-test">
        <View testID="layout-child" />
      </ScreenLayout>,
    );

    expect(getByTestId('safe-area-right-left')).toBeOnTheScreen();
    expect(UNSAFE_queryByType(ScrollView)).toBeNull();
  });
});
