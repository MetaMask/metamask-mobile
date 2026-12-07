import React from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react-native';
import PerpsSelectModifyActionView from './PerpsSelectModifyActionView';
import { type Position } from '@metamask/perps-controller';

let mockRouteParams: { position?: Position; source?: string } = {};
const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
const mockBlurListeners: (() => void)[] = [];
const mockAddListener = jest.fn((event: string, listener: () => void) => {
  if (event === 'blur') mockBlurListeners.push(listener);
  return jest.fn();
});
const mockNavigateToOrder = jest.fn();
const mockNavigateToClosePosition = jest.fn();
const mockOnCloseBottomSheet = jest.fn((callback?: () => void) => callback?.());

// Mock dependencies
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: mockGoBack,
    dispatch: mockDispatch,
    addListener: mockAddListener,
  }),
  useRoute: () => ({
    params: mockRouteParams,
    key: 'test-route',
    name: 'SELECT_MODIFY_ACTION',
  }),
}));

jest.mock('../../hooks/usePerpsNavigation', () => ({
  usePerpsNavigation: () => ({
    navigateToOrder: mockNavigateToOrder,
    navigateToClosePosition: mockNavigateToClosePosition,
  }),
}));

// Mock the PerpsModifyActionSheet component
jest.mock(
  '../../components/PerpsModifyActionSheet',
  () =>
    function MockPerpsModifyActionSheet({
      onClose,
      onActionSelect,
      position,
      testID,
      sheetRef,
    }: {
      onClose: () => void;
      onActionSelect: (action: string) => void;
      position?: Position;
      testID?: string;
      sheetRef?: React.RefObject<{
        onOpenBottomSheet: () => void;
        onCloseBottomSheet: (callback?: () => void) => void;
      } | null>;
    }) {
      const ReactModule = jest.requireActual('react');
      const { View, Text, TouchableOpacity } =
        jest.requireActual('react-native');

      if (sheetRef) {
        sheetRef.current = {
          onOpenBottomSheet: jest.fn(),
          onCloseBottomSheet: (callback?: () => void) => {
            callback?.();
          },
        };
      }

      return ReactModule.createElement(
        View,
        { testID: testID || 'modify-action-sheet' },
        ReactModule.createElement(Text, null, 'Modify Position'),
        position &&
          ReactModule.createElement(
            Text,
            { testID: 'position-symbol' },
            position.symbol,
          ),
        ReactModule.createElement(
          TouchableOpacity,
          {
            onPress: () => onActionSelect('add_to_position'),
            testID: 'add-to-position',
          },
          ReactModule.createElement(Text, null, 'Add to Position'),
        ),
        ReactModule.createElement(
          TouchableOpacity,
          {
            onPress: () => onActionSelect('reduce_position'),
            testID: 'reduce-position',
          },
          ReactModule.createElement(Text, null, 'Reduce Position'),
        ),
        ReactModule.createElement(
          TouchableOpacity,
          {
            onPress: () => onActionSelect('flip_position'),
            testID: 'flip-position',
          },
          ReactModule.createElement(Text, null, 'Flip Position'),
        ),
        ReactModule.createElement(
          TouchableOpacity,
          { onPress: onClose, testID: 'close-button' },
          ReactModule.createElement(Text, null, 'Close'),
        ),
      );
    },
);

describe('PerpsSelectModifyActionView', () => {
  const mockLongPosition: Position = {
    symbol: 'ETH',
    providerId: 'lighter',
    size: '2.5',
    marginUsed: '500',
    entryPrice: '2000',
    liquidationPrice: '1900',
    unrealizedPnl: '100',
    returnOnEquity: '0.20',
    leverage: { value: 10, type: 'isolated' },
    cumulativeFunding: { sinceOpen: '5', allTime: '10', sinceChange: '2' },
    positionValue: '5000',
    maxLeverage: 50,
    takeProfitCount: 0,
    stopLossCount: 0,
  };

  const mockShortPosition: Position = {
    ...mockLongPosition,
    size: '-2.5',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockBlurListeners.length = 0;
    mockRouteParams = { position: mockLongPosition };
  });

  afterEach(() => {
    mockRouteParams = {};
  });

  it('renders the modify action sheet', () => {
    render(<PerpsSelectModifyActionView />);

    expect(screen.getByTestId('modify-action-sheet')).toBeOnTheScreen();
  });

  it('passes testID through to the modify action sheet', () => {
    render(<PerpsSelectModifyActionView testID="custom-modify-sheet" />);

    expect(screen.getByTestId('custom-modify-sheet')).toBeOnTheScreen();
  });

  it('renders add to position option', () => {
    render(<PerpsSelectModifyActionView />);

    expect(screen.getByText('Add to Position')).toBeOnTheScreen();
  });

  it('renders reduce position option', () => {
    render(<PerpsSelectModifyActionView />);

    expect(screen.getByText('Reduce Position')).toBeOnTheScreen();
  });

  it('renders flip position option', () => {
    render(<PerpsSelectModifyActionView />);

    expect(screen.getByText('Flip Position')).toBeOnTheScreen();
  });

  it('renders with position from props', () => {
    render(<PerpsSelectModifyActionView position={mockLongPosition} />);

    expect(screen.getByTestId('position-symbol')).toBeOnTheScreen();
    expect(screen.getByText('ETH')).toBeOnTheScreen();
  });

  it('navigates to order with long direction when add_to_position is selected for long position', () => {
    render(<PerpsSelectModifyActionView position={mockLongPosition} />);

    fireEvent.press(screen.getByTestId('add-to-position'));

    expect(mockNavigateToOrder).toHaveBeenCalledWith({
      direction: 'long',
      asset: 'ETH',
      providerId: 'lighter',
      existingPosition: mockLongPosition,
      hideTPSL: true,
      source: 'position_screen',
    });
  });

  it('forwards the bottom-sheet treatment when adding to a position', () => {
    render(
      <PerpsSelectModifyActionView
        position={mockLongPosition}
        useBottomSheet
      />,
    );

    fireEvent.press(screen.getByTestId('add-to-position'));

    expect(mockNavigateToOrder).toHaveBeenCalledWith(
      expect.objectContaining({ useBottomSheet: true }),
    );
  });

  it('navigates to order with short direction when add_to_position is selected for short position', () => {
    render(<PerpsSelectModifyActionView position={mockShortPosition} />);

    fireEvent.press(screen.getByTestId('add-to-position'));

    expect(mockNavigateToOrder).toHaveBeenCalledWith({
      direction: 'short',
      asset: 'ETH',
      providerId: 'lighter',
      existingPosition: mockShortPosition,
      hideTPSL: true,
      source: 'position_screen',
    });
  });

  it('navigates to close position when reduce_position is selected', () => {
    render(<PerpsSelectModifyActionView position={mockLongPosition} />);

    fireEvent.press(screen.getByTestId('reduce-position'));

    expect(mockNavigateToClosePosition).toHaveBeenCalledWith(
      mockLongPosition,
      'position_screen',
      {
        buttonClicked: 'reduce_exposure',
        buttonLocation: 'screen',
      },
    );
  });

  it('calls onReversePosition when flip_position is selected with callback', () => {
    const mockOnReversePosition = jest.fn();
    render(
      <PerpsSelectModifyActionView
        position={mockLongPosition}
        onReversePosition={mockOnReversePosition}
      />,
    );

    fireEvent.press(screen.getByTestId('flip-position'));

    expect(mockOnReversePosition).toHaveBeenCalledWith(mockLongPosition);
  });

  it('navigates to order with opposite direction when flip_position is selected without callback (long)', () => {
    render(<PerpsSelectModifyActionView position={mockLongPosition} />);

    fireEvent.press(screen.getByTestId('flip-position'));

    expect(mockNavigateToOrder).toHaveBeenCalledWith({
      direction: 'short',
      asset: 'ETH',
      providerId: 'lighter',
      amount: '2.5',
      leverage: 10,
      source: 'position_screen',
    });
  });

  it('navigates to order with opposite direction when flip_position is selected without callback (short)', () => {
    render(<PerpsSelectModifyActionView position={mockShortPosition} />);

    fireEvent.press(screen.getByTestId('flip-position'));

    expect(mockNavigateToOrder).toHaveBeenCalledWith({
      direction: 'long',
      asset: 'ETH',
      providerId: 'lighter',
      amount: '2.5',
      leverage: 10,
      source: 'position_screen',
    });
  });

  it('does not navigate when position is not available', () => {
    mockRouteParams = {};
    render(<PerpsSelectModifyActionView />);

    fireEvent.press(screen.getByTestId('add-to-position'));

    expect(mockNavigateToOrder).not.toHaveBeenCalled();
  });

  it('calls goBack when close button is pressed without external sheetRef', () => {
    render(<PerpsSelectModifyActionView position={mockLongPosition} />);

    fireEvent.press(screen.getByTestId('close-button'));

    expect(mockGoBack).toHaveBeenCalled();
  });

  describe('as a route', () => {
    const blur = () => act(() => mockBlurListeners.forEach((l) => l()));
    const applyDispatchedAction = () => {
      const buildAction = mockDispatch.mock.calls[0][0] as (state: {
        index: number;
        routes: { key: string }[];
      }) => { type: string; payload: { index: number; routes: unknown[] } };
      return buildAction({
        index: 1,
        routes: [{ key: 'test-route' }, { key: 'close-position' }],
      });
    };

    it.each(['add-to-position', 'reduce-position', 'flip-position'])(
      'does not go back after %s, which would pop the whole modal stack',
      (testId) => {
        render(<PerpsSelectModifyActionView position={mockLongPosition} />);

        fireEvent.press(screen.getByTestId(testId));

        expect(mockGoBack).not.toHaveBeenCalled();
      },
    );

    it('removes only itself once the next screen is on top', () => {
      render(<PerpsSelectModifyActionView position={mockLongPosition} />);

      fireEvent.press(screen.getByTestId('reduce-position'));
      blur();

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(applyDispatchedAction()).toEqual(
        expect.objectContaining({
          type: 'RESET',
          payload: expect.objectContaining({
            index: 0,
            routes: [{ key: 'close-position' }],
          }),
        }),
      );
    });

    it('stays when blurred without having picked an action', () => {
      render(<PerpsSelectModifyActionView position={mockLongPosition} />);

      blur();

      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('ignores a second action while the first is opening', () => {
      render(<PerpsSelectModifyActionView position={mockLongPosition} />);

      fireEvent.press(screen.getByTestId('add-to-position'));
      fireEvent.press(screen.getByTestId('add-to-position'));

      expect(mockNavigateToOrder).toHaveBeenCalledTimes(1);
    });

    it('goes back once when the sheet reports its close twice', () => {
      render(<PerpsSelectModifyActionView position={mockLongPosition} />);

      fireEvent.press(screen.getByTestId('close-button'));
      fireEvent.press(screen.getByTestId('close-button'));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  it('calls onClose callback when close button is pressed with external sheetRef', () => {
    const mockOnClose = jest.fn();
    const mockSheetRef = {
      current: { onCloseBottomSheet: mockOnCloseBottomSheet },
    };

    render(
      <PerpsSelectModifyActionView
        position={mockLongPosition}
        sheetRef={mockSheetRef as never}
        onClose={mockOnClose}
      />,
    );

    fireEvent.press(screen.getByTestId('close-button'));

    expect(mockOnClose).toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('calls onClose callback after action is selected with external sheetRef', () => {
    const mockOnClose = jest.fn();
    const mockSheetRef = {
      current: { onCloseBottomSheet: mockOnCloseBottomSheet },
    };

    render(
      <PerpsSelectModifyActionView
        position={mockLongPosition}
        sheetRef={mockSheetRef as never}
        onClose={mockOnClose}
      />,
    );

    fireEvent.press(screen.getByTestId('add-to-position'));

    expect(mockOnClose).toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('uses position from route params when not provided via props', () => {
    mockRouteParams = { position: mockLongPosition };
    render(<PerpsSelectModifyActionView />);

    fireEvent.press(screen.getByTestId('add-to-position'));

    expect(mockNavigateToOrder).toHaveBeenCalledWith({
      direction: 'long',
      asset: 'ETH',
      providerId: 'lighter',
      existingPosition: mockLongPosition,
      hideTPSL: true,
      source: 'position_screen',
    });
  });

  describe('source route param', () => {
    beforeEach(() => {
      mockRouteParams = { position: mockLongPosition, source: 'trader_feed' };
    });

    it('forwards the source when adding to a position', () => {
      render(<PerpsSelectModifyActionView />);

      fireEvent.press(screen.getByTestId('add-to-position'));

      expect(mockNavigateToOrder).toHaveBeenCalledWith(
        expect.objectContaining({ source: 'trader_feed' }),
      );
    });

    it('forwards the source when reducing a position', () => {
      render(<PerpsSelectModifyActionView />);

      fireEvent.press(screen.getByTestId('reduce-position'));

      expect(mockNavigateToClosePosition).toHaveBeenCalledWith(
        mockLongPosition,
        'trader_feed',
        expect.any(Object),
      );
    });

    it('forwards the source when flipping a position', () => {
      render(<PerpsSelectModifyActionView />);

      fireEvent.press(screen.getByTestId('flip-position'));

      expect(mockNavigateToOrder).toHaveBeenCalledWith(
        expect.objectContaining({ direction: 'short', source: 'trader_feed' }),
      );
    });
  });
});
