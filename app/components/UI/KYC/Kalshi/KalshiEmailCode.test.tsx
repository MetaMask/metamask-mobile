import React from 'react';
import { TextInput } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { MfaFlowSelectorsIDs } from '../../../Views/Mfa/Mfa.testIds';
import KalshiEmailCode, { KALSHI_RESEND_COOLDOWN_MS } from './KalshiEmailCode';
import { KalshiOtpLayoutSelectorsIDs } from './KalshiOtpLayout';

type Props = React.ComponentProps<typeof KalshiEmailCode>;

const buildProps = (overrides: Partial<Props> = {}): Props => ({
  email: 'ann@example.com',
  isCodeSent: true,
  isSending: false,
  onSubmit: jest.fn().mockResolvedValue(undefined),
  onResend: jest.fn().mockResolvedValue(true),
  onUseDifferentEmail: jest.fn(),
  onBack: jest.fn(),
  ...overrides,
});

const renderCode = (overrides: Partial<Props> = {}) => {
  const props = buildProps(overrides);
  return {
    props,
    ...renderWithProvider(<KalshiEmailCode {...props} />),
  };
};

const typeCode = (screen: ReturnType<typeof renderCode>, code: string) =>
  fireEvent.changeText(
    screen.getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
    code,
  );

describe('KalshiEmailCode', () => {
  it("shows Kalshi's title and the masked address the code went to", () => {
    const { getByText } = renderCode();

    expect(getByText("Enter Kalshi's verification code")).toBeOnTheScreen();
    expect(
      getByText(
        'Check your email for a 6-digit code from Kalshi. We sent it to a•••@example.com.',
      ),
    ).toBeOnTheScreen();
  });

  it('always offers to resend, never to send, even before the first code went out', () => {
    const { getByText, queryByText } = renderCode({ isCodeSent: false });

    expect(getByText(/We sent it to a•••@example\.com/u)).toBeOnTheScreen();
    expect(getByText('Resend code')).toBeOnTheScreen();
    expect(queryByText('Send code')).toBeNull();
  });

  it('disables the resend button while the code goes out', () => {
    const { getByTestId } = renderCode({ isCodeSent: false, isSending: true });

    expect(getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON)).toBeDisabled();
  });

  it('does not offer a code from a message', () => {
    const { UNSAFE_getByType } = renderCode();
    const { textContentType, autoComplete, importantForAutofill } =
      UNSAFE_getByType(TextInput).props;

    expect({ textContentType, autoComplete, importantForAutofill })
      .toMatchInlineSnapshot(`
      {
        "autoComplete": "off",
        "importantForAutofill": "no",
        "textContentType": "none",
      }
    `);
  });

  it('submits a full code once', async () => {
    const screen = renderCode();

    typeCode(screen, '123456');

    await waitFor(() =>
      expect(screen.props.onSubmit).toHaveBeenCalledWith('123456'),
    );
    expect(screen.props.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('does not submit again when the parent renders with new callbacks', async () => {
    const onSubmit = jest.fn(
      async () => new Promise<undefined>(() => undefined),
    );
    const screen = renderCode({ onSubmit });
    typeCode(screen, '123456');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    screen.rerender(
      <KalshiEmailCode
        {...screen.props}
        onSubmit={onSubmit}
        onResend={jest.fn()}
      />,
    );

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('shows the refusal under the boxes', async () => {
    const screen = renderCode({
      onSubmit: jest.fn().mockResolvedValue('That code is wrong.'),
    });

    typeCode(screen, '123456');

    expect(await screen.findByText('That code is wrong.')).toBeOnTheScreen();
    expect(screen.getByTestId(MfaFlowSelectorsIDs.ERROR)).toBeOnTheScreen();
  });

  it('shows the resent notice after a new code went out', async () => {
    const screen = renderCode();

    fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

    expect(
      await screen.findByText('We sent you a new code.'),
    ).toBeOnTheScreen();
    expect(screen.props.onResend).toHaveBeenCalledTimes(1);
  });

  it('shows no resent notice when the send did not go out', async () => {
    const screen = renderCode({ onResend: jest.fn().mockResolvedValue(false) });

    fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

    await waitFor(() => expect(screen.props.onResend).toHaveBeenCalled());
    expect(screen.queryByText('We sent you a new code.')).toBeNull();
  });

  it('shows no resent notice for the first send', async () => {
    const screen = renderCode({ isCodeSent: false });

    fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

    await waitFor(() => expect(screen.props.onResend).toHaveBeenCalled());
    expect(screen.queryByText('We sent you a new code.')).toBeNull();
  });

  describe('resend cooldown', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: 1_000_000 });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('leaves resend on when nothing holds it back', () => {
      const screen = renderCode();

      expect(screen.getByText('Resend code')).toBeOnTheScreen();
      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
      ).toBeEnabled();
    });

    it('turns resend off until the time it is given', () => {
      const screen = renderCode({
        resendAvailableAt: Date.now() + KALSHI_RESEND_COOLDOWN_MS,
      });

      expect(screen.getByText('Resend code in 30s')).toBeOnTheScreen();
      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
      ).toBeDisabled();
    });

    it('does not send while it is off', () => {
      const screen = renderCode({
        resendAvailableAt: Date.now() + KALSHI_RESEND_COOLDOWN_MS,
      });

      fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

      expect(screen.props.onResend).not.toHaveBeenCalled();
    });

    it('counts down, then turns resend back on', () => {
      const screen = renderCode({
        resendAvailableAt: Date.now() + KALSHI_RESEND_COOLDOWN_MS,
      });

      act(() => {
        jest.advanceTimersByTime(1_000);
      });
      expect(screen.getByText('Resend code in 29s')).toBeOnTheScreen();

      act(() => {
        jest.advanceTimersByTime(KALSHI_RESEND_COOLDOWN_MS - 1_000);
      });
      expect(screen.getByText('Resend code')).toBeOnTheScreen();
      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
      ).toBeEnabled();
    });

    it('turns off when a new time arrives after a send', () => {
      const screen = renderCode();

      screen.rerender(
        <KalshiEmailCode
          {...screen.props}
          resendAvailableAt={Date.now() + KALSHI_RESEND_COOLDOWN_MS}
        />,
      );

      expect(screen.getByText('Resend code in 30s')).toBeOnTheScreen();
    });

    it('lasts 30 seconds', () => {
      expect(KALSHI_RESEND_COOLDOWN_MS).toBe(30_000);
    });
  });

  it('offers to use the Kalshi email', () => {
    const screen = renderCode();

    fireEvent.press(screen.getByText('Use a different email'));

    expect(screen.props.onUseDifferentEmail).toHaveBeenCalledTimes(1);
  });

  it('hides the Kalshi email button when there is nothing to open', () => {
    const { queryByText } = renderCode({ onUseDifferentEmail: undefined });

    expect(queryByText('Use a different email')).toBeNull();
  });

  it('goes back from the back button', () => {
    const screen = renderCode();

    fireEvent.press(
      screen.getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON),
    );

    expect(screen.props.onBack).toHaveBeenCalledTimes(1);
  });
});
