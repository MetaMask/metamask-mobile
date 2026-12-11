import React from 'react';
import type { ReactTestInstance } from 'react-test-renderer';
import { ScrollView, StyleSheet, Text, type ViewStyle } from 'react-native';
import { render } from '@testing-library/react-native';
import ScreenView from './ScreenView';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({
    children,
  }: {
    children: React.ReactElement;
  }): React.ReactElement => children,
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
}));

jest.mock('../../util/theme', () => {
  const { mockTheme } = jest.requireActual('../../util/theme');

  return {
    useTheme: (): typeof mockTheme => mockTheme,
  };
});

const SINGLE_CALLER_CONTENT_STYLE = { paddingBottom: 24 };
const ARRAY_CALLER_CONTENT_STYLE = [
  { paddingBottom: 12 },
  { paddingHorizontal: 8 },
];

const getFlatContentContainerStyle = (
  scrollView: ReactTestInstance,
): ViewStyle | null | undefined =>
  StyleSheet.flatten(scrollView.props.contentContainerStyle);

describe('ScreenView', () => {
  it('adds the bottom inset to a numeric caller paddingBottom instead of overwriting it', () => {
    const { UNSAFE_getByType, getByText } = render(
      <ScreenView contentContainerStyle={SINGLE_CALLER_CONTENT_STYLE}>
        <Text>content</Text>
      </ScreenView>,
    );

    const flattened = getFlatContentContainerStyle(
      UNSAFE_getByType(ScrollView),
    );

    expect(flattened?.paddingBottom).toBe(58);
    expect(getByText('content')).toBeOnTheScreen();
  });

  it('merges the bottom inset with a caller paddingBottom inside an array style', () => {
    const { UNSAFE_getByType } = render(
      <ScreenView contentContainerStyle={ARRAY_CALLER_CONTENT_STYLE}>
        <Text>content</Text>
      </ScreenView>,
    );

    const flattened = getFlatContentContainerStyle(
      UNSAFE_getByType(ScrollView),
    );

    expect(flattened?.paddingBottom).toBe(46);
    expect(flattened?.paddingHorizontal).toBe(8);
  });

  it('applies the bottom inset alone when the caller passes no paddingBottom', () => {
    const { UNSAFE_getByType, getByText } = render(
      <ScreenView>
        <Text>content</Text>
      </ScreenView>,
    );

    const flattened = getFlatContentContainerStyle(
      UNSAFE_getByType(ScrollView),
    );

    expect(flattened?.paddingBottom).toBe(34);
    expect(getByText('content')).toBeOnTheScreen();
  });

  it('passes the caller content container style through unchanged when the bottom edge is excluded', () => {
    const { UNSAFE_getByType, getByText } = render(
      <ScreenView
        safeAreaEdges={[]}
        contentContainerStyle={SINGLE_CALLER_CONTENT_STYLE}
      >
        <Text>content</Text>
      </ScreenView>,
    );

    const flattened = getFlatContentContainerStyle(
      UNSAFE_getByType(ScrollView),
    );

    expect(flattened?.paddingBottom).toBe(24);
    expect(getByText('content')).toBeOnTheScreen();
  });
});
