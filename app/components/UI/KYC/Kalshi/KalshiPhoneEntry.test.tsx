import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { fireEvent, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import KalshiPhoneEntry, {
  KalshiPhoneEntrySelectorsIDs as IDs,
} from './KalshiPhoneEntry';
import { KalshiOtpLayoutSelectorsIDs } from './KalshiOtpLayout';

type Props = React.ComponentProps<typeof KalshiPhoneEntry>;

const renderEntry = (overrides: Partial<Props> = {}) => {
  const props: Props = {
    onSubmit: jest.fn().mockResolvedValue(undefined),
    isSubmitting: false,
    onBack: jest.fn(),
    ...overrides,
  };
  return { props, ...renderWithProvider(<KalshiPhoneEntry {...props} />) };
};

describe('KalshiPhoneEntry', () => {
  it('shows Kalshi’s copy under the Kalshi logo, starting on the US dial code', () => {
    const screen = renderEntry();

    expect(screen.getByLabelText('Kalshi')).toBeOnTheScreen();
    expect(screen.getByText('Verify your phone number')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Kalshi will text a 6-digit code to this number. US numbers only.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Send code')).toBeOnTheScreen();
    expect(screen.getByTestId(IDs.COUNTRY_BUTTON)).toHaveTextContent(/\+1/u);
  });

  it('keeps Send code off until the number is valid, then submits it in E.164', async () => {
    const screen = renderEntry();
    expect(screen.getByTestId(IDs.SUBMIT_BUTTON)).toBeDisabled();

    fireEvent.changeText(screen.getByTestId(IDs.INPUT), '8888888888');
    fireEvent.press(screen.getByTestId(IDs.SUBMIT_BUTTON));

    await waitFor(() =>
      expect(screen.props.onSubmit).toHaveBeenCalledWith({
        e164: '+18888888888',
        country: 'US',
        national: '8888888888',
      }),
    );
  });

  it('accepts US numbers only: the country picker stays closed', () => {
    const screen = renderEntry();

    fireEvent.press(screen.getByTestId(IDs.COUNTRY_BUTTON));

    expect(screen.queryByTestId(IDs.COUNTRY_SHEET)).toBeNull();
    expect(screen.getByTestId(IDs.COUNTRY_BUTTON)).toHaveTextContent(/\+1/u);
  });

  it('drops a pasted non-US number instead of switching country', () => {
    const screen = renderEntry();

    fireEvent.changeText(screen.getByTestId(IDs.INPUT), '+44 7911 123456');

    expect(screen.getByTestId(IDs.COUNTRY_BUTTON)).toHaveTextContent(/\+1/u);
    expect(screen.getByTestId(IDs.INPUT).props.value).toBe('');
    expect(screen.getByTestId(IDs.SUBMIT_BUTTON)).toBeDisabled();
  });

  it('shows what Kalshi refused under the field and reads it out', () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);

    const screen = renderEntry({ error: 'Kalshi said no.' });

    expect(screen.getByTestId(IDs.ERROR)).toHaveTextContent('Kalshi said no.');
    expect(announce).toHaveBeenCalledWith('Kalshi said no.');
    announce.mockRestore();
  });

  it('shows the button as loading while the code goes out', () => {
    const screen = renderEntry({ isSubmitting: true });

    expect(screen.getByTestId(IDs.SUBMIT_BUTTON)).toBeDisabled();
  });

  it('goes back from the back button', () => {
    const screen = renderEntry();

    fireEvent.press(
      screen.getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON),
    );

    expect(screen.props.onBack).toHaveBeenCalledTimes(1);
  });
});
