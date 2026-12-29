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

    it('renders a plain label that is not a button without onLabelPress', () => {
      render(<OutcomeRow.Label label="Over" color={TEAM_COLOR} />);

      expect(screen.getByText('Over')).toBeOnTheScreen();
      expect(screen.queryByRole('button')).not.toBeOnTheScreen();
    });

    it('makes the label a button with its hint when onLabelPress is given', () => {
      const onLabelPress = jest.fn();
      render(
        <OutcomeRow.Label
          label="Over"
          percent={48}
          color={TEAM_COLOR}
          lineTestID="line"
          onLabelPress={onLabelPress}
          labelAccessibilityHint="Opens the rules"
          labelTestID="label"
        />,
      );

      fireEvent.press(screen.getByTestId('line'));
      expect(onLabelPress).not.toHaveBeenCalled();

      fireEvent.press(screen.getByRole('button', { name: 'Over' }));

      expect(onLabelPress).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('label')).toHaveProp(
        'accessibilityHint',
        'Opens the rules',
      );
    });

    it('gives a short label a 44pt tap target that stops short of the price', () => {
      render(
        <OutcomeRow.Label
          label="Tie"
          color={TEAM_COLOR}
          onLabelPress={jest.fn()}
          labelTestID="label"
        />,
      );

      const label = screen.getByTestId('label');
      expect(label).toHaveStyle({ minWidth: 44 });
      // 12 + 24pt line height + 8 = 44pt tall, with no slop toward the price.
      expect(label).toHaveProp('hitSlop', { top: 12, bottom: 8, left: 8 });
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
          className="h-[37px] min-w-[64px] px-3"
        />,
      );

      expect(screen.getByTestId('price')).toHaveStyle({
        height: 37,
        minWidth: 64,
      });
    });

    it('shows a muted, disabled dash without a price', () => {
      const onPress = jest.fn();
      render(
        <OutcomeRow.Price
          color={TEAM_COLOR}
          isDisabled={false}
          onPress={onPress}
          testID="price"
        />,
      );

      const pill = screen.getByTestId('price');
      expect(pill).toHaveTextContent('-');
      expect(screen.getByText('-')).not.toHaveStyle({ color: TEAM_COLOR });
      fireEvent.press(pill);
      expect(onPress).not.toHaveBeenCalled();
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
      expect(quote).toHaveProp('hitSlop', { top: 4, bottom: 4 });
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
      expect(quote).toHaveProp('hitSlop', { top: 4, bottom: 4 });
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

    it('shows a neutral read-only pill without a button when onPress and tone are absent', () => {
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
        borderColor: lightTheme.colors.border.muted,
        backgroundColor: 'transparent',
      });
      expect(within(quote).getByText('47%')).toHaveStyle({
        color: lightTheme.colors.text.alternative,
      });
    });

    it.each([
      [
        'success',
        lightTheme.colors.success.muted,
        lightTheme.colors.success.default,
      ],
      ['error', lightTheme.colors.error.muted, lightTheme.colors.error.default],
    ] as const)(
      'keeps the %s tone on a read-only pill without a button when tone is passed',
      (tone, borderColor, textColor) => {
        render(
          <OutcomeRow.Quote
            price="47%"
            tone={tone}
            accessibilityLabel="Arizona Cardinals, 47%"
            testID="quote"
          />,
        );

        const quote = screen.getByTestId('quote');
        expect(quote).toHaveTextContent('47%');
        expect(quote).not.toHaveProp('accessibilityRole', 'button');
        expect(quote).toHaveProp(
          'accessibilityLabel',
          'Arizona Cardinals, 47%',
        );
        expect(quote).toHaveStyle({
          borderColor,
          backgroundColor: 'transparent',
        });
        expect(within(quote).getByText('47%')).toHaveStyle({
          color: textColor,
        });
      },
    );

    it.each([
      ['success', undefined],
      ['success', ''],
      ['error', undefined],
      ['error', ''],
    ] as const)(
      'shows a disabled neutral "-" pill for tone %s when the price is %p',
      (tone, missingPrice) => {
        render(
          <OutcomeRow.Quote
            price={missingPrice}
            tone={tone}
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
          borderColor: lightTheme.colors.border.muted,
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
