import React from 'react';
import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import { Theme, ThemeProvider } from '@metamask/design-system-twrnc-preset';
import { darkTheme, lightTheme } from '@metamask/design-tokens';
import { QuoteButton } from './QuoteButton';

describe('QuoteButton', () => {
  it('renders a pressable green 64x40 pill when given a label and onPress', () => {
    const onPress = jest.fn();

    render(
      <QuoteButton
        label="47%"
        onPress={onPress}
        accessibilityLabel="Arizona Cardinals, 47%, buy"
        testID="quote-pill"
      />,
    );

    const pill = screen.getByTestId('quote-pill');
    expect(pill).toHaveTextContent('47%');
    expect(pill).toBeEnabled();
    expect(pill).toHaveStyle({
      minWidth: 64,
      height: 40,
      borderRadius: 9999,
      borderWidth: 1,
      borderColor: lightTheme.colors.success.muted,
      backgroundColor: 'transparent',
    });
    expect(within(pill).getByText('47%')).toHaveStyle({
      color: lightTheme.colors.success.default,
      fontSize: 16,
      lineHeight: 24,
    });
    expect(
      screen.getByRole('button', { name: 'Arizona Cardinals, 47%, buy' }),
    ).toBeOnTheScreen();

    fireEvent.press(pill);

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders a non-pressable green pill when given a label without onPress', () => {
    render(
      <QuoteButton
        label="47%"
        accessibilityLabel="Arizona Cardinals, 47%"
        testID="quote-pill"
      />,
    );

    const pill = screen.getByTestId('quote-pill');
    expect(pill).toHaveTextContent('47%');
    expect(pill).toHaveStyle({
      minWidth: 64,
      height: 40,
      borderRadius: 9999,
      borderWidth: 1,
      borderColor: lightTheme.colors.success.muted,
      backgroundColor: 'transparent',
    });
    expect(within(pill).getByText('47%')).toHaveStyle({
      color: lightTheme.colors.success.default,
      fontSize: 16,
      lineHeight: 24,
    });
    expect(pill).not.toHaveProp('accessibilityRole', 'button');
    expect(screen.getByLabelText('Arizona Cardinals, 47%')).toBeOnTheScreen();
    expect(
      screen.queryByRole('button', { name: 'Arizona Cardinals, 47%' }),
    ).not.toBeOnTheScreen();
  });

  it.each([undefined, ''])(
    'renders a disabled "-" pill when label is %p',
    (missingLabel) => {
      const onPress = jest.fn();

      render(
        <QuoteButton
          label={missingLabel}
          onPress={onPress}
          accessibilityLabel="Arizona Cardinals, price unavailable"
          testID="quote-pill"
        />,
      );

      const pill = screen.getByTestId('quote-pill');
      expect(pill).toHaveTextContent(/^-$/);
      expect(pill).toBeDisabled();
      expect(pill).toHaveStyle({
        minWidth: 64,
        height: 40,
        borderRadius: 9999,
        borderWidth: 1,
        borderColor: lightTheme.colors.success.muted,
        backgroundColor: 'transparent',
      });
      expect(within(pill).getByText('-')).toHaveStyle({
        color: lightTheme.colors.text.alternative,
      });
      expect(
        screen.getByLabelText('Arizona Cardinals, price unavailable'),
      ).toBeOnTheScreen();

      fireEvent.press(pill);

      expect(onPress).not.toHaveBeenCalled();
    },
  );

  it('uses dark theme success border and text colors in dark mode', () => {
    render(
      <ThemeProvider theme={Theme.Dark}>
        <QuoteButton label="53%" onPress={jest.fn()} testID="quote-pill" />
      </ThemeProvider>,
    );

    const pill = screen.getByTestId('quote-pill');
    expect(pill).toHaveStyle({
      borderColor: darkTheme.colors.success.muted,
      backgroundColor: 'transparent',
    });
    expect(within(pill).getByText('53%')).toHaveStyle({
      color: darkTheme.colors.success.default,
    });
  });
});
