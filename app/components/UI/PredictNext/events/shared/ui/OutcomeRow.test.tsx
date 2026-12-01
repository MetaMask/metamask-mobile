import React from 'react';
import { Text } from 'react-native';
import { TextVariant } from '@metamask/design-system-react-native';
import { lightTheme } from '@metamask/design-tokens';
import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import { OutcomeRow } from './OutcomeRow';

// Team colors come from the Venue, not design tokens.
const TEAM_COLOR = `#${'0085CA'}`;

describe('OutcomeRow', () => {
  it('composes a leading avatar, label, trailing value and price in order', () => {
    render(
      <OutcomeRow.Root testID="row">
        <Text>Avatar</Text>
        <OutcomeRow.Label label="Carolina" percent={36} color={TEAM_COLOR} />
        <OutcomeRow.Value>-7.5</OutcomeRow.Value>
        <OutcomeRow.Price
          price="36¢"
          color={TEAM_COLOR}
          isDisabled={false}
          onPress={jest.fn()}
        />
      </OutcomeRow.Root>,
    );

    expect(screen.getByTestId('row')).toHaveTextContent(
      'AvatarCarolina-7.536¢',
    );
  });

  describe('Label', () => {
    it('draws the chance line at the given width and color', () => {
      render(
        <OutcomeRow.Label
          label="Over"
          percent={48}
          color={TEAM_COLOR}
          lineTestID="line"
        />,
      );

      expect(screen.getByText('Over')).toBeOnTheScreen();
      expect(screen.getByTestId('line')).toHaveStyle({
        width: '48%',
        backgroundColor: TEAM_COLOR,
      });
    });

    it('omits the line without a chance', () => {
      render(
        <OutcomeRow.Label label="Over" color={TEAM_COLOR} lineTestID="line" />,
      );

      expect(screen.queryByTestId('line')).toBeNull();
    });

    it('uses BodyMd by default and accepts BodySm when specified', () => {
      const { rerender } = render(
        <OutcomeRow.Label label="Over" color={TEAM_COLOR} />,
      );

      expect(screen.getByText('Over')).toHaveStyle({
        fontSize: 16,
        lineHeight: 24,
      });

      rerender(
        <OutcomeRow.Label
          label="Over"
          color={TEAM_COLOR}
          variant={TextVariant.BodySm}
        />,
      );

      expect(screen.getByText('Over')).toHaveStyle({
        fontSize: 14,
        lineHeight: 22,
      });
    });
  });

  describe('Price', () => {
    it('shows the price in the row color and emits a press', () => {
      const onPress = jest.fn();
      render(
        <OutcomeRow.Price
          price="71¢"
          color={TEAM_COLOR}
          isDisabled={false}
          onPress={onPress}
          accessibilityLabel="Carolina, 71¢"
          testID="price"
        />,
      );

      expect(screen.getByText('71¢')).toHaveStyle({ color: TEAM_COLOR });
      fireEvent.press(screen.getByLabelText('Carolina, 71¢'));
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('renders as the design-system pill button', () => {
      render(
        <OutcomeRow.Price
          price="46¢"
          color={TEAM_COLOR}
          isDisabled={false}
          onPress={jest.fn()}
          testID="price"
        />,
      );

      expect(screen.getByTestId('price')).toHaveStyle({
        borderRadius: 9999,
        height: 48,
        minWidth: 64,
      });
    });

    it('sizes the pill from the class names it is given', () => {
      render(
        <OutcomeRow.Price
          price="34¢"
          color={TEAM_COLOR}
          isDisabled={false}
          onPress={jest.fn()}
          testID="price"
          twClassName="min-w-[64px] h-[37px] px-3"
        />,
      );

      expect(screen.getByTestId('price')).toHaveStyle({
        height: 37,
        minWidth: 64,
      });
    });

    it('shows a dash without a price', () => {
      render(
        <OutcomeRow.Price
          color={TEAM_COLOR}
          isDisabled
          onPress={jest.fn()}
          testID="price"
        />,
      );

      expect(screen.getByTestId('price')).toHaveTextContent('—');
    });

    it('does not emit a press while disabled', () => {
      const onPress = jest.fn();
      render(
        <OutcomeRow.Price
          price="71¢"
          color={TEAM_COLOR}
          isDisabled
          onPress={onPress}
          testID="price"
        />,
      );

      fireEvent.press(screen.getByTestId('price'));
      expect(onPress).not.toHaveBeenCalled();
    });
  });

  describe('Quote', () => {
    it('composes in a row after the label', () => {
      render(
        <OutcomeRow.Root testID="row">
          <OutcomeRow.Label label="Yes" percent={47} color={TEAM_COLOR} />
          <OutcomeRow.Quote price="47%" onPress={jest.fn()} testID="quote" />
        </OutcomeRow.Root>,
      );

      expect(screen.getByTestId('row')).toHaveTextContent('Yes47%');
    });

    it('renders a green buy button by default when given a price and onPress', () => {
      render(
        <OutcomeRow.Quote
          price="47%"
          onPress={jest.fn()}
          accessibilityLabel="Arizona Cardinals, 47%, buy"
          testID="quote"
        />,
      );

      const quote = screen.getByTestId('quote');
      expect(quote).toBeEnabled();
      expect(quote).toHaveProp('accessibilityRole', 'button');
      expect(quote).toHaveProp(
        'accessibilityLabel',
        'Arizona Cardinals, 47%, buy',
      );
      expect(quote).toHaveStyle({
        borderColor: lightTheme.colors.success.muted,
        backgroundColor: 'transparent',
      });
      expect(within(quote).getByText('47%')).toHaveStyle({
        color: lightTheme.colors.success.default,
      });
    });

    it('renders a red buy button when tone is error', () => {
      const onPress = jest.fn();
      render(
        <OutcomeRow.Quote
          price="58%"
          tone="error"
          onPress={onPress}
          accessibilityLabel="Election winner, No 58%"
          testID="quote"
        />,
      );

      const quote = screen.getByTestId('quote');
      expect(quote).toBeEnabled();
      expect(quote).toHaveProp('accessibilityRole', 'button');
      expect(quote).toHaveStyle({
        borderColor: lightTheme.colors.error.muted,
        backgroundColor: 'transparent',
      });
      expect(within(quote).getByText('58%')).toHaveStyle({
        color: lightTheme.colors.error.default,
      });

      fireEvent.press(quote);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('emits a press from the buy button', () => {
      const onPress = jest.fn();
      render(<OutcomeRow.Quote price="47%" onPress={onPress} testID="quote" />);

      fireEvent.press(screen.getByTestId('quote'));

      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('shows the price in green without a button when onPress is absent', () => {
      render(
        <OutcomeRow.Quote
          price="47%"
          accessibilityLabel="Arizona Cardinals, 47%"
          testID="quote"
        />,
      );

      const quote = screen.getByTestId('quote');
      expect(quote).toHaveTextContent('47%');
      expect(quote).not.toHaveProp('accessibilityRole', 'button');
      expect(quote).toHaveProp('accessibilityLabel', 'Arizona Cardinals, 47%');
      expect(quote).toHaveStyle({
        borderColor: lightTheme.colors.success.muted,
        backgroundColor: 'transparent',
      });
      expect(within(quote).getByText('47%')).toHaveStyle({
        color: lightTheme.colors.success.default,
      });
    });

    it('shows the price in red without a button when tone is error and onPress is absent', () => {
      render(
        <OutcomeRow.Quote
          price="58%"
          tone="error"
          accessibilityLabel="Election winner, No 58%"
          testID="quote"
        />,
      );

      const quote = screen.getByTestId('quote');
      expect(quote).toHaveTextContent('58%');
      expect(quote).not.toHaveProp('accessibilityRole', 'button');
      expect(quote).toHaveStyle({
        borderColor: lightTheme.colors.error.muted,
        backgroundColor: 'transparent',
      });
      expect(within(quote).getByText('58%')).toHaveStyle({
        color: lightTheme.colors.error.default,
      });
    });

    it.each([undefined, ''])(
      'shows a disabled muted "-" with a green border when the price is %p',
      (missingPrice) => {
        render(
          <OutcomeRow.Quote
            price={missingPrice}
            onPress={jest.fn()}
            accessibilityLabel="Arizona Cardinals, price unavailable"
            testID="quote"
          />,
        );

        const quote = screen.getByTestId('quote');
        expect(quote).toHaveTextContent(/^-$/);
        expect(quote).toBeDisabled();
        expect(quote).toHaveProp(
          'accessibilityLabel',
          'Arizona Cardinals, price unavailable',
        );
        expect(quote).toHaveStyle({
          borderColor: lightTheme.colors.success.muted,
          backgroundColor: 'transparent',
        });
        expect(within(quote).getByText('-')).toHaveStyle({
          color: lightTheme.colors.text.alternative,
        });
      },
    );

    it.each([undefined, ''])(
      'shows a disabled muted "-" with a red border when tone is error and the price is %p',
      (missingPrice) => {
        render(
          <OutcomeRow.Quote
            price={missingPrice}
            tone="error"
            onPress={jest.fn()}
            accessibilityLabel="Election winner, No price unavailable"
            testID="quote"
          />,
        );

        const quote = screen.getByTestId('quote');
        expect(quote).toHaveTextContent(/^-$/);
        expect(quote).toBeDisabled();
        expect(quote).toHaveStyle({
          borderColor: lightTheme.colors.error.muted,
          backgroundColor: 'transparent',
        });
        expect(within(quote).getByText('-')).toHaveStyle({
          color: lightTheme.colors.text.alternative,
        });
      },
    );

    it.each([undefined, ''])(
      'does not emit a press when the price is %p',
      (missingPrice) => {
        const onPress = jest.fn();
        render(
          <OutcomeRow.Quote
            price={missingPrice}
            onPress={onPress}
            testID="quote"
          />,
        );

        fireEvent.press(screen.getByTestId('quote'));

        expect(onPress).not.toHaveBeenCalled();
      },
    );
  });
});
