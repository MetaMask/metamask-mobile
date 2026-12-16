import React from 'react';
import { View } from 'react-native';
import {
  render,
  fireEvent,
  screen,
  within,
} from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { PerpsAmountDisplaySelectorsIDs } from '../../Perps.testIds';
import PerpsAmountDisplay from './PerpsAmountDisplay';
import { formatPositionSize } from '../../utils/formatUtils';

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated/mock'),
  useReducedMotion: jest.fn(() => false),
}));

jest.mock('../../../../../util/theme', () => {
  const { mockTheme } = jest.requireActual('../../../../../util/theme');
  return {
    useTheme: jest.fn(() => mockTheme),
  };
});

jest.mock('../../utils/formatUtils', () => {
  const actual = jest.requireActual('../../utils/formatUtils');
  return {
    ...actual,
    formatPositionSize: jest.fn((value) => actual.formatPositionSize(value)),
  };
});

const mockUseReducedMotion = jest.mocked(useReducedMotion);

describe('PerpsAmountDisplay', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseReducedMotion.mockReturnValue(false);
  });

  describe('Rendering', () => {
    it('displays amount with proper formatting', () => {
      // Arrange
      const amount = '1000';

      // Act
      const { getByTestId } = render(<PerpsAmountDisplay amount={amount} />);

      // Assert - Uses formatPerpsFiat with PRICE_RANGES_MINIMAL_VIEW (fixed 2 decimals), trailing zeros removed
      expect(
        getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent('$1,000');
    });

    it('displays $0 when amount is empty', () => {
      // Arrange
      const emptyAmount = '';

      // Act
      const { getByTestId } = render(
        <PerpsAmountDisplay amount={emptyAmount} />,
      );

      // Assert
      expect(
        getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent('$0');
    });

    it('replaces the amount while loading', () => {
      render(<PerpsAmountDisplay amount="1000" isLoading />);

      expect(
        screen.queryByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.CONTAINER),
      ).not.toHaveTextContent('$1,000');
    });

    it('displays label when provided', () => {
      // Arrange - Testing branch coverage for line 72
      const label = 'Enter Amount';
      const amount = '1000';

      // Act
      const { getByText } = render(
        <PerpsAmountDisplay amount={amount} label={label} />,
      );

      // Assert
      expect(getByText(label)).toBeTruthy();
    });

    it('displays token amount when showTokenAmount is true', () => {
      // Arrange - Testing branch coverage for line 85
      const tokenAmount = '0.5';
      const tokenSymbol = 'ETH';
      const amount = '1000';

      // Act
      render(
        <PerpsAmountDisplay
          amount={amount}
          showTokenAmount
          tokenAmount={tokenAmount}
          tokenSymbol={tokenSymbol}
        />,
      );

      // Assert
      // The amount and the max row are separate nodes that show the same value.
      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent(`${tokenAmount} ${tokenSymbol}`);
      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.MAX_LABEL),
      ).toHaveTextContent(`${tokenAmount} ${tokenSymbol}`);
      expect(formatPositionSize).toHaveBeenCalledWith(tokenAmount);
    });

    it('renders the trade-sheet amount with 64px typography', () => {
      // Arrange
      const amount = '1000';

      // Act
      const { getByTestId } = render(
        <PerpsAmountDisplay amount={amount} variant="tradeSheet" />,
      );

      // Assert
      expect(
        getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveStyle({
        fontSize: 64,
        lineHeight: 64,
      });
    });
  });

  describe('Warning States', () => {
    it('shows default warning when showWarning is true and maxAmount is 0', () => {
      // Arrange
      const amount = '1000';

      // Act
      const { getByText } = render(
        <PerpsAmountDisplay amount={amount} showWarning />,
      );

      // Assert
      expect(
        getByText(
          'Not enough funds available. Deposit funds or select a different payment method',
        ),
      ).toBeTruthy();
    });

    it('shows custom warning message when provided', () => {
      // Arrange
      const customMessage = 'Insufficient balance';
      const amount = '1000';

      // Act
      const { getByText } = render(
        <PerpsAmountDisplay
          amount={amount}
          showWarning
          warningMessage={customMessage}
        />,
      );

      // Assert
      expect(getByText(customMessage)).toBeTruthy();
    });
  });

  describe('User Interactions', () => {
    it('calls onPress handler when amount is pressed', () => {
      // Arrange
      const onPressMock = jest.fn();
      const amount = '1000';

      // Act
      const { getByTestId } = render(
        <PerpsAmountDisplay amount={amount} onPress={onPressMock} />,
      );
      fireEvent.press(getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL));

      // Assert
      expect(onPressMock).toHaveBeenCalledTimes(1);
    });

    it('exposes an accessible button label when interactive', () => {
      render(
        <PerpsAmountDisplay
          amount="1000"
          onPress={jest.fn()}
          accessibilityLabel="Order amount, 1000"
        />,
      );

      expect(
        screen.getByRole('button', { name: 'Order amount, 1000' }),
      ).toBeOnTheScreen();
    });

    it('announces the displayed token size instead of the caller label', () => {
      render(
        <PerpsAmountDisplay
          amount="10"
          tokenAmount="0.5"
          tokenSymbol="ETH"
          showTokenAmount
          variant="tradeSheet"
          onPress={jest.fn()}
          accessibilityLabel="Order amount, 10"
        />,
      );

      expect(screen.getByRole('button', { name: '0.5 ETH' })).toBeOnTheScreen();
      expect(
        screen.queryByRole('button', { name: 'Order amount, 10 ETH' }),
      ).toBeNull();
      expect(screen.queryByRole('text', { name: '0.5' })).toBeNull();
    });

    it('announces the displayed token size for a generic amount action', () => {
      render(
        <PerpsAmountDisplay
          amount="4500"
          tokenAmount="1.5"
          tokenSymbol="ETH"
          showTokenAmount
          variant="tradeSheet"
          accessibilityLabel="Select amount to close"
        />,
      );

      expect(screen.getByRole('text', { name: '1.5 ETH' })).toBeOnTheScreen();
      expect(
        screen.queryByRole('text', { name: 'Select amount to close ETH' }),
      ).toBeNull();
    });

    it('keeps the caller label when the trade sheet shows fiat', () => {
      render(
        <PerpsAmountDisplay
          amount="1000"
          tokenAmount="0.5"
          tokenSymbol="ETH"
          variant="tradeSheet"
          onPress={jest.fn()}
          accessibilityLabel="Order amount, 1000"
        />,
      );

      expect(
        screen.getByRole('button', { name: 'Order amount, 1000' }),
      ).toBeOnTheScreen();
    });

    it('switches between fiat and asset values in the trade sheet', () => {
      const TradeSheetAmount = () => {
        const [showTokenAmount, setShowTokenAmount] = React.useState(false);

        return (
          <PerpsAmountDisplay
            amount="1000"
            tokenAmount="0.5"
            tokenSymbol="ETH"
            variant="tradeSheet"
            showTokenAmount={showTokenAmount}
            onDisplayToggle={() => setShowTokenAmount((value) => !value)}
            displayToggleAccessibilityLabel={
              showTokenAmount ? 'Show fiat value' : 'Show asset value'
            }
          />
        );
      };

      render(<TradeSheetAmount />);

      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent('$1,000');

      fireEvent.press(screen.getByLabelText('Show asset value'));

      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent('0.5');
      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_UNIT_LABEL),
      ).toHaveTextContent('ETH');
      expect(screen.getByLabelText('Show fiat value')).toBeOnTheScreen();
    });

    it('keeps a trailing decimal on an in-progress coin amount', () => {
      render(
        <PerpsAmountDisplay
          amount="10"
          tokenAmount="1."
          tokenSymbol="ETH"
          showTokenAmount
          variant="tradeSheet"
          isActive
        />,
      );

      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent(/^1\.$/);
    });

    it('shows each typed coin digit while the amount is being edited', () => {
      render(
        <PerpsAmountDisplay
          amount="10"
          tokenAmount="1.234"
          tokenSymbol="PEOPLE"
          showTokenAmount
          variant="tradeSheet"
          isActive
        />,
      );

      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent(/^1\.234$/);
    });

    it('formats an idle coin amount for display', () => {
      render(
        <PerpsAmountDisplay
          amount="10"
          tokenAmount="1.234"
          tokenSymbol="PEOPLE"
          showTokenAmount
          variant="tradeSheet"
        />,
      );

      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent(/^1\.23$/);
    });

    it('omits the unit label when the trade sheet shows the fiat value', () => {
      render(
        <PerpsAmountDisplay
          amount="1000"
          tokenAmount="0.5"
          tokenSymbol="ETH"
          variant="tradeSheet"
        />,
      );

      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent('$1,000');
      expect(
        screen.queryByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_UNIT_LABEL),
      ).toBeNull();
    });

    it('places the cursor between the token amount and its unit in the trade sheet', () => {
      render(
        <PerpsAmountDisplay
          amount="1000"
          tokenAmount="0.5"
          tokenSymbol="ETH"
          variant="tradeSheet"
          showTokenAmount
          isActive
        />,
      );

      const row = screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_ROW);
      const childTestIDs = row.children.map((child) =>
        typeof child === 'string' ? child : child.props.testID,
      );

      expect(childTestIDs).toStrictEqual([
        PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL,
        'cursor',
        PerpsAmountDisplaySelectorsIDs.AMOUNT_UNIT_LABEL,
      ]);
    });

    it('uses the MMDS swap icon for the toggle unless a glyph is injected', () => {
      const onDisplayToggle = jest.fn();

      render(
        <PerpsAmountDisplay
          amount="1000"
          tokenAmount="0.5"
          tokenSymbol="ETH"
          variant="tradeSheet"
          onDisplayToggle={onDisplayToggle}
          displayToggleAccessibilityLabel="Show asset value"
          displayToggleTestID="amount-toggle"
        />,
      );
      fireEvent.press(screen.getByTestId('amount-toggle'));

      expect(onDisplayToggle).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText('Show asset value')).toBeOnTheScreen();
      expect(screen.queryByTestId('custom-toggle-glyph')).toBeNull();
    });

    it('wraps an injected glyph in the toggle button', () => {
      const onDisplayToggle = jest.fn();

      render(
        <PerpsAmountDisplay
          amount="1000"
          tokenAmount="0.5"
          tokenSymbol="ETH"
          variant="tradeSheet"
          onDisplayToggle={onDisplayToggle}
          displayToggleAccessibilityLabel="Show asset value"
          displayToggleTestID="amount-toggle"
          displayToggleIcon={<View testID="custom-toggle-glyph" />}
        />,
      );
      fireEvent.press(screen.getByTestId('amount-toggle'));

      expect(onDisplayToggle).toHaveBeenCalledTimes(1);
      expect(
        within(screen.getByTestId('amount-toggle')).getByTestId(
          'custom-toggle-glyph',
        ),
      ).toBeOnTheScreen();
      expect(
        within(screen.getByTestId('amount-toggle')).getByTestId(
          PerpsAmountDisplaySelectorsIDs.SECONDARY_LABEL,
        ),
      ).toHaveTextContent('0.5 ETH');
      expect(
        screen.getByRole('button', { name: '0.5 ETH, Show asset value' }),
      ).toBeOnTheScreen();
    });

    it('handles press gracefully when onPress is not provided', () => {
      // Arrange
      const amount = '1000';

      // Act
      const { getByTestId } = render(<PerpsAmountDisplay amount={amount} />);

      // Assert - This should not throw an error
      expect(() =>
        fireEvent.press(
          getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
        ),
      ).not.toThrow();
    });
  });

  describe('Active State', () => {
    it('shows cursor when isActive is true', () => {
      // Arrange
      const amount = '1000';

      // Act
      const { getByTestId } = render(
        <PerpsAmountDisplay amount={amount} isActive />,
      );

      // Assert
      expect(getByTestId('cursor')).toBeOnTheScreen();
    });

    it('hides cursor when isActive is false', () => {
      // Arrange
      const amount = '1000';

      // Act
      const { queryByTestId } = render(
        <PerpsAmountDisplay amount={amount} isActive={false} />,
      );

      // Assert
      expect(queryByTestId('cursor')).toBeNull();
    });

    it('renders a static cursor without animated opacity when reduced motion is enabled', () => {
      // Arrange
      mockUseReducedMotion.mockReturnValue(true);

      // Act
      const { getByTestId } = render(
        <PerpsAmountDisplay amount="1000" isActive variant="tradeSheet" />,
      );

      // Assert
      const cursor = getByTestId('cursor');
      expect(cursor).toBeOnTheScreen();
      expect(cursor.props.style).not.toContainEqual(
        expect.objectContaining({ opacity: expect.anything() }),
      );
    });
  });

  describe('Token Amount Display', () => {
    it('displays token amount when showMaxAmount is true with token data', () => {
      // Arrange
      const amount = '1000';
      const tokenAmount = '0.025';
      const tokenSymbol = 'BTC';

      // Act
      const { getByText } = render(
        <PerpsAmountDisplay
          amount={amount}
          showMaxAmount
          tokenAmount={tokenAmount}
          tokenSymbol={tokenSymbol}
        />,
      );

      // Assert
      expect(getByText('0.025 BTC')).toBeTruthy();
      expect(formatPositionSize).toHaveBeenCalledWith(tokenAmount);
    });

    it('does not display token amount when showMaxAmount is false', () => {
      // Arrange
      const amount = '1000';
      const tokenAmount = '0.025';
      const tokenSymbol = 'BTC';

      // Act
      const { queryByText } = render(
        <PerpsAmountDisplay
          amount={amount}
          showMaxAmount={false}
          tokenAmount={tokenAmount}
          tokenSymbol={tokenSymbol}
        />,
      );

      // Assert
      expect(queryByText('0.025 BTC')).toBeNull();
    });

    it('does not display anything when showMaxAmount is true but no token data', () => {
      // Arrange
      const amount = '1000';

      // Act
      const { queryByTestId } = render(
        <PerpsAmountDisplay amount={amount} showMaxAmount />,
      );

      // Assert - The component should not show the token amount section
      // When no token data is provided, the token amount section won't be rendered
      // We verify by checking if the amount display is there but no token text
      expect(
        queryByTestId(PerpsAmountDisplaySelectorsIDs.CONTAINER),
      ).toBeTruthy();
      // No token amount should be displayed
      expect(screen.queryByText(/BTC|ETH|SOL/)).toBeNull();
    });

    it('strips hip3 prefix from token symbol when showing token amount', () => {
      // Arrange
      const tokenAmount = '1.5';
      const tokenSymbol = 'hip3:BTC';
      const amount = '50000';

      // Act
      render(
        <PerpsAmountDisplay
          amount={amount}
          showTokenAmount
          tokenAmount={tokenAmount}
          tokenSymbol={tokenSymbol}
        />,
      );

      // Assert
      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent('1.5 BTC');
      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.MAX_LABEL),
      ).toHaveTextContent('1.5 BTC');
    });

    it('strips DEX prefix from token symbol when showing max amount', () => {
      // Arrange
      const amount = '10000';
      const tokenAmount = '100';
      const tokenSymbol = 'xyz:TSLA';

      // Act
      const { getByTestId } = render(
        <PerpsAmountDisplay
          amount={amount}
          showMaxAmount
          tokenAmount={tokenAmount}
          tokenSymbol={tokenSymbol}
        />,
      );

      // Assert
      expect(
        getByTestId(PerpsAmountDisplaySelectorsIDs.MAX_LABEL),
      ).toHaveTextContent('100 TSLA');
    });

    it('keeps regular token symbols unchanged', () => {
      // Arrange
      const amount = '5000';
      const tokenAmount = '2.5';
      const tokenSymbol = 'SOL';

      // Act
      render(
        <PerpsAmountDisplay
          amount={amount}
          showTokenAmount
          tokenAmount={tokenAmount}
          tokenSymbol={tokenSymbol}
        />,
      );

      // Assert
      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent('2.5 SOL');
      expect(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.MAX_LABEL),
      ).toHaveTextContent('2.5 SOL');
    });
  });

  describe('Formatting', () => {
    it('formats prices with correct decimal places', () => {
      // Arrange
      const amount = '1234.56';

      // Act
      const { getByTestId } = render(<PerpsAmountDisplay amount={amount} />);

      // Assert - Now uses formatPerpsFiat with PRICE_RANGES_MINIMAL_VIEW (fixed 2 decimals)
      expect(
        getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent('$1,234.56');
    });

    it('formats USD amounts with maximum 2 decimal places', () => {
      // Arrange
      const amount = '1234.5678';

      // Act
      const { getByTestId } = render(<PerpsAmountDisplay amount={amount} />);

      // Assert - Verify USD amounts are limited to 2 decimal places
      expect(
        getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toHaveTextContent('$1,234.57'); // Rounded to 2 decimals
    });
  });
});
