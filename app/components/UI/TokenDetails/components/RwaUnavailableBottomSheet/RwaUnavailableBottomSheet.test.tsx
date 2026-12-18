import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react-native';
import RwaUnavailableBottomSheet, {
  RwaUnavailableBottomSheetRef,
} from './RwaUnavailableBottomSheet';

const mockNavigate = jest.fn();
const mockFocusListeners = new Set<() => void>();
const mockAddListener = jest.fn((event: string, listener: () => void) => {
  if (event === 'focus') {
    mockFocusListeners.add(listener);
  }
  return () => {
    mockFocusListeners.delete(listener);
  };
});

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    addListener: (event: string, listener: () => void) =>
      mockAddListener(event, listener),
  }),
}));

// Mock BottomSheet so onCloseBottomSheet immediately invokes its callback and onClose
jest.mock('@metamask/design-system-react-native', () => {
  const ReactActual = jest.requireActual('react');
  const {
    View,
    Text: RNText,
    TouchableOpacity,
  } = jest.requireActual('react-native');
  const actual = jest.requireActual('@metamask/design-system-react-native');
  let storedOnClose: (() => void) | undefined;

  return {
    ...actual,
    BottomSheet: ReactActual.forwardRef(
      (
        {
          children,
          onClose,
        }: { children: React.ReactNode; onClose?: () => void },
        ref: React.Ref<unknown>,
      ) => {
        storedOnClose = onClose;
        ReactActual.useImperativeHandle(ref, () => ({
          onOpenBottomSheet: jest.fn(),
          onCloseBottomSheet: (cb?: () => void) => {
            cb?.();
            onClose?.();
          },
        }));
        return ReactActual.createElement(View, {}, children);
      },
    ),
    BottomSheetHeader: ({
      children,
      onClose: headerOnClose,
    }: {
      children: React.ReactNode;
      onClose?: () => void;
    }) =>
      ReactActual.createElement(
        View,
        {},
        ReactActual.createElement(RNText, {}, children),
      ),
    BottomSheetFooter: ({
      primaryButtonProps,
    }: {
      primaryButtonProps?: {
        children: string;
        onPress?: () => void;
      };
      style?: unknown;
    }) =>
      primaryButtonProps
        ? ReactActual.createElement(
            TouchableOpacity,
            { onPress: primaryButtonProps.onPress },
            ReactActual.createElement(RNText, {}, primaryButtonProps.children),
          )
        : null,
    Box: ({
      children,
      ...props
    }: {
      children?: React.ReactNode;
      [key: string]: unknown;
    }) => ReactActual.createElement(View, props, children),
    Text: ({
      children,
      ...props
    }: {
      children?: React.ReactNode;
      [key: string]: unknown;
    }) => ReactActual.createElement(RNText, props, children),
    TextVariant: actual.TextVariant ?? {},
    BoxAlignItems: actual.BoxAlignItems ?? {},
    BoxJustifyContent: actual.BoxJustifyContent ?? {},
  };
});

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) =>
    ({
      'rwa.unavailable.title': 'Unavailable in your region',
      'rwa.unavailable.description':
        "Tokenized stocks and ETFs aren't available in your region due to legal restrictions.",
      'rwa.unavailable.link': 'See Ondo eligibility requirements',
      'rwa.unavailable.button': 'Got it',
    })[key] ?? key,
}));

describe('RwaUnavailableBottomSheet', () => {
  const mockOnDismiss = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockFocusListeners.clear();
  });

  it('renders nothing before being opened', () => {
    const ref = React.createRef<RwaUnavailableBottomSheetRef>();
    render(<RwaUnavailableBottomSheet ref={ref} onDismiss={mockOnDismiss} />);

    expect(screen.queryByText('Unavailable in your region')).toBeNull();
  });

  it('displays content when opened via ref', () => {
    const ref = React.createRef<RwaUnavailableBottomSheetRef>();
    render(<RwaUnavailableBottomSheet ref={ref} onDismiss={mockOnDismiss} />);

    act(() => {
      ref.current?.onOpenBottomSheet();
    });

    expect(screen.getByText('Unavailable in your region')).toBeOnTheScreen();
    expect(
      screen.getByText('See Ondo eligibility requirements'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Got it')).toBeOnTheScreen();
  });

  it('navigates to the Ondo eligibility webview when the link is pressed', () => {
    const ref = React.createRef<RwaUnavailableBottomSheetRef>();
    render(<RwaUnavailableBottomSheet ref={ref} onDismiss={mockOnDismiss} />);

    act(() => {
      ref.current?.onOpenBottomSheet();
    });

    fireEvent.press(
      screen.getByTestId('rwa-unavailable-ondo-eligibility-link'),
    );

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(
      'Webview',
      expect.objectContaining({
        screen: 'SimpleWebview',
        params: expect.objectContaining({
          url: 'https://docs.ondo.finance/ondo-global-markets/eligibility',
        }),
      }),
    );
  });

  it('opens one webview when the eligibility link is pressed twice', () => {
    const ref = React.createRef<RwaUnavailableBottomSheetRef>();
    render(<RwaUnavailableBottomSheet ref={ref} onDismiss={mockOnDismiss} />);

    act(() => {
      ref.current?.onOpenBottomSheet();
    });

    const link = screen.getByTestId('rwa-unavailable-ondo-eligibility-link');
    fireEvent.press(link);
    fireEvent.press(link);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('opens the eligibility webview again after the screen regains focus', () => {
    const ref = React.createRef<RwaUnavailableBottomSheetRef>();
    render(<RwaUnavailableBottomSheet ref={ref} onDismiss={mockOnDismiss} />);

    act(() => {
      ref.current?.onOpenBottomSheet();
    });

    const link = screen.getByTestId('rwa-unavailable-ondo-eligibility-link');
    fireEvent.press(link);

    act(() => {
      mockFocusListeners.forEach((listener) => listener());
    });
    fireEvent.press(link);

    expect(mockNavigate).toHaveBeenCalledTimes(2);
  });

  it('calls onDismiss when "Got it" is pressed', () => {
    const ref = React.createRef<RwaUnavailableBottomSheetRef>();
    render(<RwaUnavailableBottomSheet ref={ref} onDismiss={mockOnDismiss} />);

    act(() => {
      ref.current?.onOpenBottomSheet();
    });

    fireEvent.press(screen.getByText('Got it'));

    expect(mockOnDismiss).toHaveBeenCalledTimes(1);
  });
});
