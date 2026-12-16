import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react-native';
import { InteractionManager } from 'react-native';
import PredictUnavailable, {
  PredictUnavailableRef,
} from './PredictUnavailable';
import { PREDICT_UNAVAILABLE_TEST_IDS } from './PredictUnavailable.testIds';

const mockNavigate = jest.fn();
const mockSelectVenue = jest.fn();
let mockSelectableVenues: string[] = ['polymarket'];
const runAfterInteractionsCallbacks: (() => void)[] = [];
const mockRunAfterInteractions = jest.spyOn(
  InteractionManager,
  'runAfterInteractions',
);
const runAfterInteractionsMockImpl: typeof InteractionManager.runAfterInteractions =
  (task) => {
    if (typeof task === 'function') {
      runAfterInteractionsCallbacks.push(task as () => void);
    }

    return {
      then: jest.fn(),
      done: jest.fn(),
      cancel: jest.fn(),
    } as ReturnType<typeof InteractionManager.runAfterInteractions>;
  };

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

jest.mock('../../../PredictNext/venueSelection', () => ({
  useVenueSelection: () => ({
    selectableVenues: mockSelectableVenues,
    activeVenue: 'polymarket',
    selectVenue: mockSelectVenue,
  }),
}));

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => {
    const mockStrings: Record<string, string> = {
      'predict.unavailable.title': 'Unavailable in your region',
      'predict.unavailable.description':
        "Predictions on Polymarket aren't available in your region due to legal restrictions.",
      'predict.unavailable.description_kalshi':
        'You may be able to trade on Kalshi instead.',
      'predict.unavailable.link': 'See Polymarket terms',
      'predict.unavailable.webview_title': 'Polymarket Terms',
      'predict.unavailable.button': 'Got it',
      'predict.unavailable.switch_button': 'Switch to Kalshi',
    };
    return mockStrings[key] || key;
  },
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaFrame: () => ({ x: 0, y: 0, width: 375, height: 812 }),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

// Mock BottomSheet components to avoid reanimated issues
jest.mock(
  '../../../../../component-library/components/BottomSheets/BottomSheet/BottomSheet',
  () => {
    const ReactMock = jest.requireActual('react');
    const { View } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ReactMock.forwardRef(
        (
          {
            children,
            onClose,
          }: { children: React.ReactNode; onClose?: () => void },
          ref: React.Ref<unknown>,
        ) => {
          ReactMock.useImperativeHandle(ref, () => ({
            onOpenBottomSheet: jest.fn(),
            onCloseBottomSheet: (callback?: () => void) => {
              onClose?.();
              callback?.();
            },
          }));
          return ReactMock.createElement(
            View,
            { testID: 'mock-bottom-sheet' },
            children,
          );
        },
      ),
    };
  },
);

jest.mock(
  '../../../../../component-library/components/BottomSheets/BottomSheetHeader/BottomSheetHeader',
  () => {
    const ReactMock = jest.requireActual('react');
    const { View } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ({
        children,
        onClose,
        ...props
      }: {
        children?: React.ReactNode;
        onClose?: () => void;
        [key: string]: unknown;
      }) =>
        ReactMock.createElement(
          View,
          { testID: 'header', ...props },
          children,
          ReactMock.createElement(View, {
            testID: 'header-close',
            onPress: onClose,
          }),
        ),
    };
  },
);

jest.mock(
  '../../../../../component-library/components/BottomSheets/BottomSheetFooter/BottomSheetFooter',
  () => {
    const ReactMock = jest.requireActual('react');
    const { View, TouchableOpacity, Text } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ({
        onPress,
        buttonLabel,
        buttonPropsArray,
        ...props
      }: {
        onPress?: () => void;
        buttonLabel?: string;
        buttonPropsArray?: {
          onPress?: () => void;
          label?: string;
          testID?: string;
        }[];
        [key: string]: unknown;
      }) => {
        const handlePress = onPress || buttonPropsArray?.[0]?.onPress;
        const label = buttonLabel || buttonPropsArray?.[0]?.label || 'Got it';
        const testID =
          buttonPropsArray?.[0]?.testID ?? 'bottomsheetfooter-button';
        return ReactMock.createElement(
          View,
          { testID: 'bottomsheetfooter', ...props },
          ReactMock.createElement(
            TouchableOpacity,
            { testID, onPress: handlePress },
            ReactMock.createElement(Text, null, label),
          ),
        );
      },
    };
  },
);

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: jest.fn(),
    canGoBack: jest.fn(() => true),
  }),
  useRoute: () => ({
    params: {},
  }),
}));

describe('PredictUnavailable', () => {
  const mockOnDismiss = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectableVenues = ['polymarket'];
    runAfterInteractionsCallbacks.length = 0;
    mockRunAfterInteractions.mockImplementation(runAfterInteractionsMockImpl);
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  afterAll(() => {
    mockRunAfterInteractions.mockRestore();
  });

  describe('rendering', () => {
    it('hides sheet elements when not opened', () => {
      const ref = React.createRef<PredictUnavailableRef>();

      render(<PredictUnavailable ref={ref} onDismiss={mockOnDismiss} />);

      expect(screen.queryByTestId('header')).not.toBeOnTheScreen();
    });

    it('displays sheet with header, terms link, and footer when opened', () => {
      const ref = React.createRef<PredictUnavailableRef>();

      render(<PredictUnavailable ref={ref} onDismiss={mockOnDismiss} />);

      act(() => {
        ref.current?.onOpenBottomSheet();
      });

      expect(screen.getByTestId('header')).toBeOnTheScreen();
      expect(screen.getByTestId('polymarket-terms-link')).toBeOnTheScreen();
      expect(screen.getByTestId('bottomsheetfooter')).toBeOnTheScreen();
    });
  });

  describe('Kalshi switch', () => {
    it('shows the Kalshi sentence and switch button when Kalshi is selectable', () => {
      mockSelectableVenues = ['polymarket', 'kalshi'];
      const ref = React.createRef<PredictUnavailableRef>();

      render(<PredictUnavailable ref={ref} onDismiss={mockOnDismiss} />);
      act(() => {
        ref.current?.onOpenBottomSheet();
      });

      expect(
        screen.getByTestId(PREDICT_UNAVAILABLE_TEST_IDS.DESCRIPTION),
      ).toHaveTextContent(
        "Predictions on Polymarket aren't available in your region due to legal restrictions. You may be able to trade on Kalshi instead. See Polymarket terms.",
      );
      expect(
        screen.getByTestId(
          PREDICT_UNAVAILABLE_TEST_IDS.SWITCH_TO_KALSHI_BUTTON,
        ),
      ).toHaveTextContent('Switch to Kalshi');
    });

    it('shows the body without the Kalshi sentence and Got it when Kalshi is not selectable', () => {
      mockSelectableVenues = ['polymarket'];
      const ref = React.createRef<PredictUnavailableRef>();

      render(<PredictUnavailable ref={ref} onDismiss={mockOnDismiss} />);
      act(() => {
        ref.current?.onOpenBottomSheet();
      });

      expect(
        screen.getByTestId(PREDICT_UNAVAILABLE_TEST_IDS.DESCRIPTION),
      ).toHaveTextContent(
        "Predictions on Polymarket aren't available in your region due to legal restrictions. See Polymarket terms.",
      );
      expect(
        screen.queryByText('You may be able to trade on Kalshi instead.'),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PREDICT_UNAVAILABLE_TEST_IDS.SWITCH_TO_KALSHI_BUTTON,
        ),
      ).not.toBeOnTheScreen();
      expect(screen.getByText('Got it')).toBeOnTheScreen();
    });

    it('closes the sheet and selects Kalshi when the switch button is pressed', () => {
      mockSelectableVenues = ['polymarket', 'kalshi'];
      const ref = React.createRef<PredictUnavailableRef>();

      render(<PredictUnavailable ref={ref} onDismiss={mockOnDismiss} />);
      act(() => {
        ref.current?.onOpenBottomSheet();
      });

      fireEvent.press(
        screen.getByTestId(
          PREDICT_UNAVAILABLE_TEST_IDS.SWITCH_TO_KALSHI_BUTTON,
        ),
      );

      expect(mockSelectVenue).toHaveBeenCalledTimes(1);
      expect(mockSelectVenue).toHaveBeenCalledWith('kalshi');
      expect(mockOnDismiss).toHaveBeenCalledTimes(1);
    });
  });

  describe('interactions', () => {
    it('calls onDismiss when Got it is pressed and Kalshi is not selectable', () => {
      const ref = React.createRef<PredictUnavailableRef>();

      render(<PredictUnavailable ref={ref} onDismiss={mockOnDismiss} />);
      act(() => {
        ref.current?.onOpenBottomSheet();
      });

      fireEvent.press(screen.getByTestId('bottomsheetfooter-button'));

      expect(mockOnDismiss).toHaveBeenCalledTimes(1);
      expect(mockSelectVenue).not.toHaveBeenCalled();
    });

    it('navigates to Polymarket terms webview when terms link is pressed', () => {
      const ref = React.createRef<PredictUnavailableRef>();

      render(<PredictUnavailable ref={ref} onDismiss={mockOnDismiss} />);
      act(() => {
        ref.current?.onOpenBottomSheet();
      });

      fireEvent.press(screen.getByTestId('polymarket-terms-link'));
      act(() => {
        runAfterInteractionsCallbacks.forEach((callback) => callback());
      });

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(
        'Webview',
        expect.objectContaining({
          screen: 'SimpleWebview',
          params: expect.objectContaining({
            url: 'https://polymarket.com/tos',
          }),
        }),
      );
    });
  });

  describe('ref methods', () => {
    it('opens sheet when onOpenBottomSheet is called', () => {
      const ref = React.createRef<PredictUnavailableRef>();

      render(<PredictUnavailable ref={ref} onDismiss={mockOnDismiss} />);

      act(() => {
        ref.current?.onOpenBottomSheet();
      });

      expect(screen.getByTestId('header')).toBeOnTheScreen();
      expect(screen.getByTestId('polymarket-terms-link')).toBeOnTheScreen();
    });

    it('closes sheet and calls onDismiss when onCloseBottomSheet is called', () => {
      const ref = React.createRef<PredictUnavailableRef>();

      render(<PredictUnavailable ref={ref} onDismiss={mockOnDismiss} />);
      act(() => {
        ref.current?.onOpenBottomSheet();
      });

      act(() => {
        ref.current?.onCloseBottomSheet();
      });

      expect(mockOnDismiss).toHaveBeenCalledTimes(1);
    });
  });
});
