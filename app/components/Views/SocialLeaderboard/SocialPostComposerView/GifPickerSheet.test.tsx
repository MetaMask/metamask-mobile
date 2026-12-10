import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { BottomSheet } from '@metamask/design-system-react-native';
import { useResizeMode } from 'react-native-keyboard-controller';
import GifPickerSheet from './GifPickerSheet';
import { GifPickerSheetSelectorsIDs } from './GifPickerSheet.testIds';
import { useGifs } from './useGifs';
import { useKlipyGifs } from './useKlipyGifs';

const mockKeyboardHeight = { value: 0 };

jest.mock('react-native-keyboard-controller', () => ({
  useKeyboardState: (selector: (state: { height: number }) => number): number =>
    selector({ height: mockKeyboardHeight.value }),
  useResizeMode: jest.fn(),
}));

// Feature flag off, glass header off: the sheet renders the Klipy path.
jest.mock('react-redux', () => ({
  useSelector: (): boolean => false,
}));

jest.mock('./useGifs', () => ({
  useGifs: jest.fn(),
}));

jest.mock('./useKlipyGifs', () => ({
  useKlipyGifs: jest.fn(),
}));

const emptyGifState = {
  gifs: [],
  isLoading: false,
  error: null,
  loadMore: jest.fn(),
  retry: jest.fn(),
};

const createProps = (): {
  onSelect: jest.Mock;
  onClose: jest.Mock;
} => ({
  onSelect: jest.fn(),
  onClose: jest.fn(),
});

describe('GifPickerSheet keyboard handling', () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockKeyboardHeight.value = 0;
    (useGifs as jest.Mock).mockReturnValue(emptyGifState);
    (useKlipyGifs as jest.Mock).mockReturnValue(emptyGifState);
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalPlatform,
    });
  });

  it('offsets the sheet by the keyboard height on Android', () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });
    mockKeyboardHeight.value = 300;

    render(<GifPickerSheet {...createProps()} />);

    const sheet = screen.getByTestId(GifPickerSheetSelectorsIDs.SHEET);
    expect(StyleSheet.flatten(sheet.props.style)).toEqual(
      expect.objectContaining({
        transform: [{ translateY: -300 }],
      }),
    );
  });

  it('turns off the design-system keyboard avoidance on Android', () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });

    render(<GifPickerSheet {...createProps()} />);

    expect(screen.UNSAFE_getByType(BottomSheet).props).toEqual(
      expect.objectContaining({ keyboardAvoidingViewEnabled: false }),
    );
  });

  it('switches the activity to resize mode while mounted on Android', () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });

    render(<GifPickerSheet {...createProps()} />);

    expect(useResizeMode).toHaveBeenCalledTimes(1);
  });

  it('does not translate the sheet on iOS', () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'ios',
    });
    mockKeyboardHeight.value = 300;

    render(<GifPickerSheet {...createProps()} />);

    const sheet = screen.getByTestId(GifPickerSheetSelectorsIDs.SHEET);
    expect(StyleSheet.flatten(sheet.props.style)?.transform).toBeUndefined();
  });

  it('keeps the design-system keyboard avoidance on iOS', () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'ios',
    });

    render(<GifPickerSheet {...createProps()} />);

    expect(screen.UNSAFE_getByType(BottomSheet).props).toEqual(
      expect.objectContaining({ keyboardAvoidingViewEnabled: true }),
    );
    expect(useResizeMode).not.toHaveBeenCalled();
  });
});
