import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { MfaFlowSelectorsIDs } from '../../../Views/Mfa/Mfa.testIds';
import { KALSHI_RESEND_COOLDOWN_MS } from './KalshiEmailCode';
import KalshiPhoneCode from './KalshiPhoneCode';
import { KalshiOtpLayoutSelectorsIDs } from './KalshiOtpLayout';

type Props = React.ComponentProps<typeof KalshiPhoneCode>;

const buildProps = (overrides: Partial<Props> = {}): Props => ({
  description:
    'Check your messages for a 6-digit code from Kalshi. We sent it to +1 (888) 888-8888.',
  codesSent: 1,
  isSending: false,
  onSubmit: jest.fn().mockResolvedValue(undefined),
  onResend: jest.fn().mockResolvedValue(undefined),
  onBack: jest.fn(),
  ...overrides,
});

const renderCode = (overrides: Partial<Props> = {}) => {
  const props = buildProps(overrides);
  return {
    props,
    ...renderWithProvider(<KalshiPhoneCode {...props} />),
  };
};

const typeCode = (screen: ReturnType<typeof renderCode>, code: string) =>
  fireEvent.changeText(
    screen.getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
    code,
  );

describe('KalshiPhoneCode', () => {
  it("shows Kalshi's title and where the code went", () => {
    const { getByText, getByLabelText } = renderCode();

    expect(getByLabelText('Kalshi')).toBeOnTheScreen();
    expect(getByText("Enter Kalshi's verification code")).toBeOnTheScreen();
    expect(
      getByText(
        'Check your messages for a 6-digit code from Kalshi. We sent it to +1 (888) 888-8888.',
      ),
    ).toBeOnTheScreen();
  });

  it('offers to resend, never to send, and no email button', () => {
    const { getByText, queryByText, queryByTestId } = renderCode();

    expect(getByText('Resend code')).toBeOnTheScreen();
    expect(queryByText('Send code')).toBeNull();
    expect(
      queryByTestId(MfaFlowSelectorsIDs.PARTNER_SECONDARY_ACTION),
    ).toBeNull();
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
      <KalshiPhoneCode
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

  it('asks the parent to send a new code when Resend is pressed', () => {
    const screen = renderCode();

    fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

    expect(screen.props.onResend).toHaveBeenCalledTimes(1);
  });

  it('shows the resent notice once a second code has gone out', () => {
    const screen = renderCode();
    expect(screen.queryByText('We sent you a new code.')).toBeNull();

    screen.rerender(<KalshiPhoneCode {...screen.props} codesSent={2} />);

    expect(screen.getByText('We sent you a new code.')).toBeOnTheScreen();
  });

  it('keeps resend off while a send is in flight', () => {
    const screen = renderCode({ isSending: true });

    expect(
      screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
    ).toBeDisabled();
  });

  describe('resend cooldown', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: 1_000_000 });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('turns resend off until the time it is given, then back on', () => {
      const screen = renderCode({
        resendAvailableAt: Date.now() + KALSHI_RESEND_COOLDOWN_MS,
      });
      expect(screen.getByText('Resend code in 30s')).toBeOnTheScreen();
      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
      ).toBeDisabled();

      act(() => {
        jest.advanceTimersByTime(KALSHI_RESEND_COOLDOWN_MS);
      });

      expect(screen.getByText('Resend code')).toBeOnTheScreen();
      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
      ).toBeEnabled();
    });
  });

  it('goes back from the back button', () => {
    const screen = renderCode();

    fireEvent.press(
      screen.getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON),
    );

    expect(screen.props.onBack).toHaveBeenCalledTimes(1);
  });

  describe('totp method', () => {
    it('hides resend and resent notice for authenticator app codes and submits a full code', async () => {
      const screen = renderCode({
        method: 'totp',
        description:
          'Open your authenticator app and enter the 6-digit code for Kalshi.',
        codesSent: 2,
        onResend: undefined,
      });

      const collectText = (
        node: ReturnType<typeof screen.toJSON> | string,
      ): string[] => {
        if (node === null) {
          return [];
        }
        if (typeof node === 'string') {
          return [node];
        }
        if (Array.isArray(node)) {
          return node.flatMap(collectText);
        }
        return (node.children ?? []).flatMap(collectText);
      };

      expect(
        screen.queryByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
      ).toBeNull();
      expect(collectText(screen.toJSON())).toMatchInlineSnapshot(`
        [
          "Enter Kalshi's verification code",
          "Open your authenticator app and enter the 6-digit code for Kalshi.",
          "Paste",
        ]
      `);

      typeCode(screen, '654321');

      await waitFor(() =>
        expect(screen.props.onSubmit).toHaveBeenCalledWith('654321'),
      );
      expect(screen.props.onSubmit).toHaveBeenCalledTimes(1);
    });
  });
});
