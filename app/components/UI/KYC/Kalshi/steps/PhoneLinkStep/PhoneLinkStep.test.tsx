import React from 'react';
import { Alert, type AlertButton } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { KycApiError } from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import EngineService from '../../../../../../core/EngineService';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { MfaFlowSelectorsIDs } from '../../../../../Views/Mfa/Mfa.testIds';
import { KalshiPhoneEntrySelectorsIDs } from '../../KalshiPhoneEntry';
import { KalshiOtpLayoutSelectorsIDs } from '../../KalshiOtpLayout';
import PhoneLinkStep from './PhoneLinkStep';

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../../../../core/EngineService', () => ({
  __esModule: true,
  default: { flushState: jest.fn() },
}));

jest.mock('../../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      VendorOnboardingController: {
        refreshStep: jest.fn(),
        sendPhoneOtp: jest.fn(),
        verifyPhoneOtp: jest.fn(),
      },
    },
  },
}));

const mockFlushState = EngineService.flushState as jest.Mock;

const flow = Engine.context.VendorOnboardingController as unknown as Record<
  string,
  jest.Mock
>;

const CODE_COPY =
  'Check your messages for a 6-digit code from Kalshi. We sent it to +1 (888) 888-8888.';

const render = (onBack = jest.fn()) => ({
  onBack,
  ...renderWithProvider(<PhoneLinkStep onBack={onBack} />),
});

type Screen = ReturnType<typeof render>;

const typePhone = (screen: Screen, value: string) =>
  fireEvent.changeText(
    screen.getByTestId(KalshiPhoneEntrySelectorsIDs.INPUT),
    value,
  );

const sendCode = async (screen: Screen) => {
  await act(async () => {
    fireEvent.press(
      screen.getByTestId(KalshiPhoneEntrySelectorsIDs.SUBMIT_BUTTON),
    );
  });
};

const typeCode = (screen: Screen, code: string) =>
  fireEvent.changeText(
    screen.getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
    code,
  );

const reachPhoneCode = async () => {
  const screen = render();
  typePhone(screen, '8888888888');
  await sendCode(screen);
  await screen.findByText(CODE_COPY);
  return screen;
};

const dialogButtons = (): AlertButton[] =>
  jest.mocked(Alert.alert).mock.calls[0][2] ?? [];

describe('PhoneLinkStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    flow.sendPhoneOtp.mockResolvedValue({ id: 'kalshi_phone_link' });
    flow.verifyPhoneOtp.mockResolvedValue({ id: 'sumsub' });
  });

  it('does not send an empty number', () => {
    const screen = render();

    expect(screen.getByText('Verify your phone number')).toBeOnTheScreen();
    expect(
      screen.getByTestId(KalshiPhoneEntrySelectorsIDs.SUBMIT_BUTTON),
    ).toBeDisabled();
  });

  it('leaves the flow from the back button on the number', () => {
    const screen = render();

    fireEvent.press(
      screen.getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON),
    );

    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });

  it('sends the number in E.164, then shows the code screen with the number', async () => {
    const screen = await reachPhoneCode();

    expect(flow.sendPhoneOtp).toHaveBeenCalledTimes(1);
    expect(flow.sendPhoneOtp).toHaveBeenCalledWith({
      vendor: 'kalshi',
      phoneNumber: '+18888888888',
    });
    expect(
      screen.getByText("Enter Kalshi's verification code"),
    ).toBeOnTheScreen();
  });

  it('keeps Send code off, and sends nothing, until the number is valid', () => {
    const screen = render();

    typePhone(screen, '888');

    expect(
      screen.getByTestId(KalshiPhoneEntrySelectorsIDs.SUBMIT_BUTTON),
    ).toBeDisabled();
    expect(flow.sendPhoneOtp).not.toHaveBeenCalled();
  });

  it('sends a pasted +1 number as a US number', async () => {
    const screen = render();

    typePhone(screen, '+1 (888) 888-8888');
    await sendCode(screen);

    expect(flow.sendPhoneOtp).toHaveBeenCalledWith({
      vendor: 'kalshi',
      phoneNumber: '+18888888888',
    });
  });

  it('does not send a pasted non-US number', () => {
    const screen = render();

    typePhone(screen, '+44 07400 123456');

    expect(
      screen.getByTestId(KalshiPhoneEntrySelectorsIDs.SUBMIT_BUTTON),
    ).toBeDisabled();
    expect(flow.sendPhoneOtp).not.toHaveBeenCalled();
  });

  it('verifies the code', async () => {
    const screen = await reachPhoneCode();

    typeCode(screen, '888888');

    await waitFor(() =>
      expect(flow.verifyPhoneOtp).toHaveBeenCalledWith({
        vendor: 'kalshi',
        code: '888888',
      }),
    );
    expect(flow.verifyPhoneOtp).toHaveBeenCalledTimes(1);
  });

  it('hands the saved step to the router once Kalshi accepts the code', async () => {
    const screen = await reachPhoneCode();

    typeCode(screen, '888888');

    await waitFor(() => expect(mockFlushState).toHaveBeenCalledTimes(1));
  });

  it('shows what Kalshi said under the boxes when it refuses the code', async () => {
    flow.verifyPhoneOtp.mockRejectedValue(
      new KycApiError(400, 'bad', 'otp_incorrect'),
    );
    const screen = await reachPhoneCode();

    typeCode(screen, '000000');

    expect(
      await screen.findByText(
        'That code is wrong or has expired. Check it, or tap Resend code to get a new one.',
      ),
    ).toBeOnTheScreen();
  });

  it('reads the step again when the session has moved past the code', async () => {
    flow.verifyPhoneOtp.mockRejectedValue(
      new KycApiError(409, 'moved', 'session_not_in_email_verification'),
    );
    const screen = await reachPhoneCode();

    typeCode(screen, '888888');

    await waitFor(() =>
      expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
    expect(screen.queryByTestId(MfaFlowSelectorsIDs.ERROR)).toBeNull();
    expect(mockFlushState).toHaveBeenCalledTimes(1);
  });

  it('hands nothing to the router when Kalshi refuses the code', async () => {
    flow.verifyPhoneOtp.mockRejectedValue(
      new KycApiError(400, 'bad', 'otp_incorrect'),
    );
    const screen = await reachPhoneCode();

    typeCode(screen, '000000');

    expect(
      await screen.findByText(/That code is wrong or has expired/u),
    ).toBeOnTheScreen();
    expect(mockFlushState).not.toHaveBeenCalled();
  });

  describe('resend', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: 1_000_000 });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    const reachResend = async () => {
      const screen = await reachPhoneCode();
      act(() => {
        jest.advanceTimersByTime(30_000);
      });
      return screen;
    };

    it('holds resend back after the code went out', async () => {
      const screen = await reachPhoneCode();

      expect(screen.getByText('Resend code in 30s')).toBeOnTheScreen();
      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
      ).toBeDisabled();
    });

    it('sends the same number a new code', async () => {
      const screen = await reachResend();

      await act(async () => {
        fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));
      });

      expect(flow.sendPhoneOtp).toHaveBeenCalledTimes(2);
      expect(flow.sendPhoneOtp).toHaveBeenLastCalledWith({
        vendor: 'kalshi',
        phoneNumber: '+18888888888',
      });
      expect(screen.getByText('We sent you a new code.')).toBeOnTheScreen();
    });

    it('offers to try again when the new code cannot be sent', async () => {
      const screen = await reachResend();
      flow.sendPhoneOtp.mockRejectedValueOnce(new Error('down'));

      await act(async () => {
        fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));
      });

      expect(Alert.alert).toHaveBeenCalledWith(
        "Couldn't send your code",
        "Kalshi couldn't send a code to your phone right now. Try again in a few minutes.",
        expect.any(Array),
      );
      expect(screen.queryByText('We sent you a new code.')).toBeNull();
      expect(screen.getByText(CODE_COPY)).toBeOnTheScreen();
    });

    it('reads the step again instead of showing the dialog when the session moved on', async () => {
      const screen = await reachResend();
      flow.sendPhoneOtp.mockRejectedValueOnce(
        new KycApiError(409, 'moved', 'session_not_in_email_verification'),
      );

      await act(async () => {
        fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));
      });

      expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' });
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(screen.queryByText('We sent you a new code.')).toBeNull();
    });

    it('shows the new code notice when Try again sends it after a failed resend', async () => {
      const screen = await reachResend();
      flow.sendPhoneOtp.mockRejectedValueOnce(new Error('down'));
      await act(async () => {
        fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));
      });

      await act(async () => {
        dialogButtons()
          .find(({ text }) => text === 'Try again')
          ?.onPress?.();
      });

      expect(flow.sendPhoneOtp).toHaveBeenCalledTimes(3);
      expect(screen.getByText('We sent you a new code.')).toBeOnTheScreen();
    });
  });

  it('keeps Send code locked while Try again is still sending', async () => {
    flow.sendPhoneOtp.mockRejectedValueOnce(new Error('down'));
    const screen = render();
    typePhone(screen, '8888888888');
    await sendCode(screen);
    flow.sendPhoneOtp.mockReturnValueOnce(new Promise(() => undefined));

    await act(async () => {
      dialogButtons()
        .find(({ text }) => text === 'Try again')
        ?.onPress?.();
    });
    await sendCode(screen);

    expect(flow.sendPhoneOtp).toHaveBeenCalledTimes(2);
  });

  it('goes back to the number from the code screen, to use another one', async () => {
    const screen = await reachPhoneCode();

    fireEvent.press(
      screen.getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON),
    );

    expect(
      await screen.findByText('Verify your phone number'),
    ).toBeOnTheScreen();
    expect(screen.queryByDisplayValue('(888) 888-8888')).toBeNull();
    expect(screen.onBack).not.toHaveBeenCalled();
  });

  it('sends a different number after going back', async () => {
    const screen = await reachPhoneCode();
    fireEvent.press(
      screen.getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON),
    );
    await screen.findByText('Verify your phone number');

    typePhone(screen, '4155552671');
    await sendCode(screen);

    expect(flow.sendPhoneOtp).toHaveBeenLastCalledWith({
      vendor: 'kalshi',
      phoneNumber: '+14155552671',
    });
    expect(
      await screen.findByText(/We sent it to \+1 \(415\) 555-2671/u),
    ).toBeOnTheScreen();
  });

  it('says so under the number when it already has a Kalshi account', async () => {
    flow.sendPhoneOtp.mockRejectedValue(
      new KycApiError(400, 'exists', 'kalshi_account_exists'),
    );
    const screen = render();
    typePhone(screen, '8888888888');

    await sendCode(screen);

    const error = await screen.findByTestId(KalshiPhoneEntrySelectorsIDs.ERROR);
    expect(error.props.children).toMatchInlineSnapshot(
      `"This phone number belongs to another Kalshi account. Use a different number, or start again with that account’s email."`,
    );
    expect(screen.getByText('Verify your phone number')).toBeOnTheScreen();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('offers to try again when the first code cannot be sent, then moves on', async () => {
    flow.sendPhoneOtp.mockRejectedValueOnce(new Error('down'));
    const screen = render();
    typePhone(screen, '8888888888');

    await sendCode(screen);

    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't send your code",
      "Kalshi couldn't send a code to your phone right now. Try again in a few minutes.",
      expect.any(Array),
    );
    expect(screen.getByText('Verify your phone number')).toBeOnTheScreen();

    await act(async () => {
      dialogButtons()
        .find(({ text }) => text === 'Try again')
        ?.onPress?.();
    });

    expect(flow.sendPhoneOtp).toHaveBeenCalledTimes(2);
    expect(await screen.findByText(CODE_COPY)).toBeOnTheScreen();
  });
});
