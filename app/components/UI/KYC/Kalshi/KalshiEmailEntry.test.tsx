import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import KalshiEmailEntry, {
  KalshiEmailEntrySelectorsIDs,
} from './KalshiEmailEntry';
import { KalshiOtpLayoutSelectorsIDs } from './KalshiOtpLayout';

const renderEntry = (onSend = jest.fn().mockResolvedValue(undefined)) => {
  const onBack = jest.fn();
  return {
    onSend,
    onBack,
    ...renderWithProvider(<KalshiEmailEntry onSend={onSend} onBack={onBack} />),
  };
};

const type = (screen: ReturnType<typeof renderEntry>, value: string) =>
  fireEvent.changeText(
    screen.getByTestId(KalshiEmailEntrySelectorsIDs.INPUT),
    value,
  );

describe('KalshiEmailEntry', () => {
  it('shows the copy and keeps Send code off while the field is empty', () => {
    const screen = renderEntry();

    expect(
      screen.getByText('Already have a Kalshi account?'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON).props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it('starts the field with the initial email when one is given', () => {
    const onSend = jest.fn().mockResolvedValue(undefined);
    const onBack = jest.fn();
    const screen = renderWithProvider(
      <KalshiEmailEntry
        initialEmail="ann@example.com"
        onSend={onSend}
        onBack={onBack}
      />,
    );

    expect(screen.getByDisplayValue('ann@example.com')).toBeOnTheScreen();
  });

  it('sends the trimmed address', async () => {
    const screen = renderEntry();
    type(screen, '  me@kalshi.com ');

    fireEvent.press(
      screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON),
    );

    await waitFor(() =>
      expect(screen.onSend).toHaveBeenCalledWith('me@kalshi.com'),
    );
  });

  it('says so and sends nothing for an address that is not an email', () => {
    const screen = renderEntry();
    type(screen, 'not-an-email');

    fireEvent.press(
      screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON),
    );

    expect(screen.getByText('Enter a valid email address.')).toBeOnTheScreen();
    expect(screen.onSend).not.toHaveBeenCalled();
  });

  it('labels the field for screen readers', () => {
    const screen = renderEntry();

    expect(screen.getByLabelText('Kalshi account email')).toBeOnTheScreen();
  });

  it('reads the error out to screen readers', () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    const screen = renderEntry();
    type(screen, 'not-an-email');

    fireEvent.press(
      screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON),
    );

    expect(announce).toHaveBeenCalledWith('Enter a valid email address.');
    announce.mockRestore();
  });

  it('clears the message when the user types again', () => {
    const screen = renderEntry();
    type(screen, 'not-an-email');
    fireEvent.press(
      screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON),
    );

    type(screen, 'not-an-email@');

    expect(screen.queryByText('Enter a valid email address.')).toBeNull();
  });

  it('shows what Kalshi refused under the field, until the user types again', async () => {
    const screen = renderEntry(jest.fn().mockResolvedValue('Kalshi said no.'));
    type(screen, 'me@kalshi.com');

    fireEvent.press(
      screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON),
    );

    expect(await screen.findByText('Kalshi said no.')).toBeOnTheScreen();
    act(() => type(screen, 'me2@kalshi.com'));
    expect(screen.queryByText('Kalshi said no.')).toBeNull();
  });

  it('goes back from the back button', () => {
    const screen = renderEntry();

    fireEvent.press(
      screen.getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON),
    );

    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });
});
