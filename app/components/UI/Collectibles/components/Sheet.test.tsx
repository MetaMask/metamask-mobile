import React, { createRef } from 'react';
import { Text } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { Sheet, type SheetRef } from './Sheet';

jest.mock('@metamask/design-system-react-native', () => {
  const { useImperativeHandle } = jest.requireActual('react');
  const { TouchableOpacity, View } = jest.requireActual('react-native');

  return {
    ...jest.requireActual('@metamask/design-system-react-native'),
    BottomSheet: ({
      ref,
      goBack,
      testID,
      children,
    }: {
      ref: React.Ref<{ onCloseBottomSheet: () => void }>;
      goBack: () => void;
      testID?: string;
      children: React.ReactNode;
    }) => {
      useImperativeHandle(ref, () => ({ onCloseBottomSheet: goBack }));

      return (
        <View testID={testID}>
          {children}
          <TouchableOpacity testID="swipe-close" onPress={goBack} />
        </View>
      );
    },
  };
});

describe('Sheet', () => {
  it('renders nothing until presented', () => {
    render(
      <Sheet ref={createRef<SheetRef>()}>
        <Text>Sheet content</Text>
      </Sheet>,
    );

    expect(screen.queryByText('Sheet content')).toBeNull();
  });

  it('shows children when presented', () => {
    const ref = createRef<SheetRef>();

    render(
      <Sheet ref={ref} testID="sheet">
        <Text>Sheet content</Text>
      </Sheet>,
    );

    act(() => ref.current?.present());

    expect(screen.getByTestId('sheet')).toBeOnTheScreen();
    expect(screen.getByText('Sheet content')).toBeOnTheScreen();
  });

  it('hides and calls onDismiss when dismissed', () => {
    const ref = createRef<SheetRef>();
    const onDismiss = jest.fn();

    render(
      <Sheet ref={ref} onDismiss={onDismiss}>
        <Text>Sheet content</Text>
      </Sheet>,
    );

    act(() => ref.current?.present());
    act(() => ref.current?.dismiss());

    expect(screen.queryByText('Sheet content')).toBeNull();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('hides and calls onDismiss when closed from the sheet', () => {
    const ref = createRef<SheetRef>();
    const onDismiss = jest.fn();

    render(
      <Sheet ref={ref} onDismiss={onDismiss}>
        <Text>Sheet content</Text>
      </Sheet>,
    );

    act(() => ref.current?.present());
    fireEvent.press(screen.getByTestId('swipe-close'));

    expect(screen.queryByText('Sheet content')).toBeNull();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
