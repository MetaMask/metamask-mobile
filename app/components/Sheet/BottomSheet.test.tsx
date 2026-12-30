import React, { createRef } from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { BottomSheetRef } from '@metamask/design-system-react-native';
import { BottomSheet } from './BottomSheet';

describe('BottomSheet (TrueSheet shim)', () => {
  it('presents on mount and renders children', async () => {
    const { findByText } = render(
      <BottomSheet>
        <Text>Sheet body</Text>
      </BottomSheet>,
    );

    expect(await findByText('Sheet body')).toBeOnTheScreen();
  });

  it('invokes onOpen after present', async () => {
    const onOpen = jest.fn();

    render(
      <BottomSheet onOpen={onOpen}>
        <Text>Content</Text>
      </BottomSheet>,
    );

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledWith(false);
    });
  });

  it('invokes onClose and goBack when dismissed', async () => {
    const onClose = jest.fn();
    const goBack = jest.fn();

    const { findByTestId } = render(
      <BottomSheet onClose={onClose} goBack={goBack} testID="test-sheet">
        <Text>Content</Text>
      </BottomSheet>,
    );

    await findByTestId('test-sheet');
    fireEvent.press(await findByTestId('truesheet-swipe-close'));

    expect(onClose).toHaveBeenCalledWith(false);
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('runs post-close callback from onCloseBottomSheet', async () => {
    const ref = createRef<BottomSheetRef>();
    const onClose = jest.fn();
    const afterClose = jest.fn();

    const { findByTestId } = render(
      <BottomSheet ref={ref} onClose={onClose} testID="test-sheet">
        <Text>Content</Text>
      </BottomSheet>,
    );

    await findByTestId('test-sheet');

    await act(async () => {
      ref.current?.onCloseBottomSheet(afterClose);
    });

    expect(onClose).toHaveBeenCalledWith(true);
    expect(afterClose).toHaveBeenCalledTimes(1);
  });

  it('does not dismiss interactively when isInteractable is false', async () => {
    const onClose = jest.fn();

    const { findByTestId, queryByTestId } = render(
      <BottomSheet isInteractable={false} onClose={onClose} testID="test-sheet">
        <Text>Content</Text>
      </BottomSheet>,
    );

    await findByTestId('test-sheet');
    expect(queryByTestId('truesheet-swipe-close')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});
