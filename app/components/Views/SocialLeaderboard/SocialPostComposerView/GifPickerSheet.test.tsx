import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { BottomSheet } from '@metamask/design-system-react-native';
import { useResizeMode } from 'react-native-keyboard-controller';
import { getHardwareTier } from '#app/util/deviceCapability';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import { useNetworkLatency } from '#app/hooks/useNetworkLatency';
import { strings } from '../../../../../locales/i18n';
import GifPickerSheet from './GifPickerSheet';
import { GifPickerSheetSelectorsIDs } from './GifPickerSheet.testIds';
import { useGifs } from './useGifs';
import { useKlipyGifs } from './useKlipyGifs';

const mockKeyboardHeight = { value: 0 };

jest.mock('#app/util/deviceCapability', () => ({ getHardwareTier: jest.fn() }));
jest.mock('#app/hooks/useNetworkTier', () => ({ useNetworkTier: jest.fn() }));
jest.mock('#app/hooks/useNetworkLatency', () => ({
  useNetworkLatency: jest.fn(),
}));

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
  loadPrevious: jest.fn(),
  retry: jest.fn(),
};

const createProps = (): {
  onSelect: jest.Mock;
  onClose: jest.Mock;
} => ({
  onSelect: jest.fn(),
  onClose: jest.fn(),
});

describe('GifPickerSheet', () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockKeyboardHeight.value = 0;
    jest.mocked(getHardwareTier).mockReturnValue(null);
    jest.mocked(useNetworkTier).mockReturnValue(null);
    jest.mocked(useNetworkLatency).mockReturnValue('UNKNOWN');
    (useGifs as jest.Mock).mockReturnValue(emptyGifState);
    (useKlipyGifs as jest.Mock).mockReturnValue(emptyGifState);
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalPlatform,
    });
  });

  it.each([
    { hardware: 'LOW', network: null, windowSize: 3, threshold: 0.4 },
    {
      hardware: null,
      network: 'SLOW_CELLULAR',
      windowSize: undefined,
      threshold: 0,
    },
    { hardware: null, network: null, windowSize: undefined, threshold: 0.4 },
  ] as const)(
    'adapts list memory and paging independently on $hardware / $network',
    ({ hardware, network, windowSize, threshold }) => {
      jest.mocked(getHardwareTier).mockReturnValue(hardware);
      jest.mocked(useNetworkTier).mockReturnValue(network);
      (useKlipyGifs as jest.Mock).mockReturnValue({
        ...emptyGifState,
        gifs: [
          {
            id: 'one',
            title: 'One',
            previewUrl: 'https://example.test/one.gif',
          },
        ],
      });

      render(<GifPickerSheet {...createProps()} />);

      const list = screen.getByTestId(GifPickerSheetSelectorsIDs.LIST);
      expect(list.props.windowSize).toBe(windowSize);
      expect(list.props.onEndReachedThreshold).toBe(threshold);
      expect(list.props.onStartReachedThreshold).toBe(threshold);
    },
  );

  it('signals measured latency independently of transport while loading', () => {
    jest.mocked(useNetworkLatency).mockReturnValue('SLOW');
    (useKlipyGifs as jest.Mock).mockReturnValue({
      ...emptyGifState,
      isLoading: true,
    });

    render(<GifPickerSheet {...createProps()} />);

    expect(
      screen.getByText(strings('network_connection_banner.slow_network_title')),
    ).toBeOnTheScreen();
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
