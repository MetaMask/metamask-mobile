import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { KycApiError, type KycStepObject } from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import EngineService from '../../../../../../core/EngineService';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { MfaFlowSelectorsIDs } from '../../../../../Views/Mfa/Mfa.testIds';
import { KalshiEmailEntrySelectorsIDs } from '../../KalshiEmailEntry';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import { KalshiOtpLayoutSelectorsIDs } from '../../KalshiOtpLayout';
import { clearKalshiEmailCodeSent } from '../../kalshiEmailCodeSent';
import { createKalshiMfaSession } from '../../hooks/useKalshiMfa';
import EmailLinkStep from './EmailLinkStep';

const mockVerifyOrEnroll = jest.fn();

jest.mock('../../../../../../util/identity/mfa', () => ({
  useMfa: () => ({ verifyOrEnroll: mockVerifyOrEnroll }),
}));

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
    controllerMessenger: { call: jest.fn() },
    context: {
      VendorOnboardingController: {
        refreshStep: jest.fn(),
        startSession: jest.fn(),
        getPartnerEmail: jest.fn(),
        sendEmailOtp: jest.fn(),
        verifyEmailOtp: jest.fn(),
      },
    },
  },
}));

const mockFlushState = EngineService.flushState as jest.Mock;

const flow = Engine.context.VendorOnboardingController as unknown as Record<
  string,
  jest.Mock
>;

const render = (
  mfaSession = createKalshiMfaSession(),
  onVerified?: () => void,
  reopened?: boolean,
) =>
  renderWithProvider(
    <EmailLinkStep
      mfaSession={mfaSession}
      onBack={jest.fn()}
      onVerified={onVerified}
      reopened={reopened}
    />,
  );

type Screen = ReturnType<typeof render>;

const typeCode = (screen: Screen, code: string) =>
  fireEvent.changeText(
    screen.getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
    code,
  );

const typeEmail = (screen: Screen, email: string) =>
  fireEvent.changeText(
    screen.getByTestId(KalshiEmailEntrySelectorsIDs.INPUT),
    email,
  );

type RenderedNode = ReturnType<Screen['toJSON']>;

const collectText = (node: RenderedNode | string): string[] => {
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

const visibleText = (screen: Screen) => collectText(screen.toJSON());

/** Opens the code page for the MetaMask email. */
async function reachEmailCode(
  mfaSession = createKalshiMfaSession(),
  onVerified?: () => void,
) {
  // A new session: the held token creates it, and it sends the first code.
  mfaSession.setToken('held');
  mfaSession.setEmail('ann@example.com');
  flow.getPartnerEmail.mockResolvedValue('ann@example.com');
  const screen = render(mfaSession, onVerified);
  await screen.findByText(/a•••@example\.com/u);
  await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(1));
  return screen;
}

describe('EmailLinkStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearKalshiEmailCodeSent();
    flow.refreshStep.mockResolvedValue({ id: 'kalshi_email_link' });
    flow.getPartnerEmail.mockResolvedValue(undefined);
    flow.startSession.mockResolvedValue({ id: 'kalshi_email_link' });
    flow.sendEmailOtp.mockResolvedValue({ id: 'kalshi_email_link' });
    flow.verifyEmailOtp.mockResolvedValue({ id: 'kalshi_phone_link' });
    mockVerifyOrEnroll.mockResolvedValue({
      token: { accessToken: 'aal2' },
      credentials: [],
    });
  });

  describe('the first code', () => {
    it('sends to the MetaMask email as soon as the page opens, without asking MetaMask', async () => {
      flow.getPartnerEmail.mockResolvedValue('ann@example.com');

      render();

      await waitFor(() =>
        expect(flow.startSession).toHaveBeenCalledWith({ vendor: 'kalshi' }),
      );
      expect(flow.getPartnerEmail).toHaveBeenCalledWith({ vendor: 'kalshi' });
      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
    });

    it('sends a code when the page opens on a session that already exists', async () => {
      flow.getPartnerEmail.mockResolvedValue('ann@example.com');

      render();

      // A resumed session sends no code of its own.
      await waitFor(() =>
        expect(flow.sendEmailOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          email: 'ann@example.com',
        }),
      );
      expect(flow.sendEmailOtp).toHaveBeenCalledTimes(1);
    });

    it('opens the session with the held MFA token and then drops it', async () => {
      const mfaSession = createKalshiMfaSession();
      mfaSession.setToken('held');
      mfaSession.setEmail('ann@example.com');
      flow.getPartnerEmail.mockResolvedValue('ann@example.com');

      render(mfaSession);

      await waitFor(() =>
        expect(flow.startSession).toHaveBeenCalledWith({
          vendor: 'kalshi',
          aal2Token: 'held',
        }),
      );
      // A new session already sent its code to the verified email.
      expect(flow.sendEmailOtp).not.toHaveBeenCalled();
      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      await waitFor(() => expect(mfaSession.getToken()).toBeUndefined());
    });

    it('sends the code to another email when the new session would send it to the verified one', async () => {
      const mfaSession = createKalshiMfaSession();
      mfaSession.setToken('held');
      mfaSession.setEmail('other@b.co');
      flow.getPartnerEmail.mockResolvedValue('ann@example.com');

      render(mfaSession);

      await waitFor(() =>
        expect(flow.sendEmailOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          email: 'other@b.co',
        }),
      );
    });

    it('does not send another code on its own when the page opens again in the same app run', async () => {
      flow.getPartnerEmail.mockResolvedValue('ann@example.com');
      const first = render();
      await waitFor(() => expect(flow.sendEmailOtp).toHaveBeenCalledTimes(1));
      first.unmount();

      const second = render();
      await second.findByText(/a•••@example\.com/u);

      expect(flow.startSession).toHaveBeenCalledTimes(1);
      expect(flow.sendEmailOtp).toHaveBeenCalledTimes(1);
    });

    it('does not ask MetaMask on its own when Kalshi needs a MetaMask token', async () => {
      flow.getPartnerEmail.mockResolvedValue('ann@example.com');
      flow.startSession.mockRejectedValueOnce(
        new Error('aal2Token is required to start a session'),
      );

      const screen = render();

      await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(1));
      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
      ).toBeEnabled();
    });

    it('opens on the code page and sends nothing when the user came back from the vendor MFA code', async () => {
      const mfaSession = createKalshiMfaSession();
      mfaSession.setEmail('ann@example.com');

      const screen = render(mfaSession, undefined, true);

      await screen.findByText(/a•••@example\.com/u);
      expect(flow.startSession).not.toHaveBeenCalled();
      expect(flow.sendEmailOtp).not.toHaveBeenCalled();
      expect(visibleText(screen)).toMatchInlineSnapshot(`
        [
          "Enter Kalshi's verification code",
          "Check your email for a 6-digit code from Kalshi. We sent it to a•••@example.com.",
          "Paste",
          "Resend code",
          "Use a different email",
        ]
      `);
    });

    it('sends a new code on the same session only when the user taps Resend code after coming back', async () => {
      const mfaSession = createKalshiMfaSession();
      mfaSession.setEmail('ann@example.com');
      const screen = render(mfaSession, undefined, true);
      await screen.findByText(/a•••@example\.com/u);

      fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

      await waitFor(() =>
        expect(flow.sendEmailOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          email: 'ann@example.com',
        }),
      );
      expect(flow.startSession).not.toHaveBeenCalled();
    });

    it('asks MetaMask when the user asks for a code and Kalshi needs a MetaMask token', async () => {
      flow.getPartnerEmail.mockResolvedValue('ann@example.com');
      // Auto-send and resend both fail without a token.
      flow.startSession
        .mockRejectedValueOnce(
          new Error('aal2Token is required to start a session'),
        )
        .mockRejectedValueOnce(
          new Error('aal2Token is required to start a session'),
        )
        .mockResolvedValueOnce({ id: 'kalshi_email_link' });
      const screen = render();
      await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(1));

      fireEvent.press(screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON));

      await waitFor(() =>
        expect(flow.startSession).toHaveBeenLastCalledWith({
          vendor: 'kalshi',
          aal2Token: 'aal2',
        }),
      );
      expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
    });

    it('starts the code page with the email MFA confirmed, without asking kyc-api', async () => {
      const mfaSession = createKalshiMfaSession();
      mfaSession.setEmail('ann@example.com');

      const screen = render(mfaSession);

      await screen.findByText(/a•••@example\.com/u);
      expect(flow.getPartnerEmail).not.toHaveBeenCalled();
    });

    it('shows the email field when the MetaMask email cannot be read', async () => {
      flow.getPartnerEmail.mockRejectedValue(new Error('offline'));

      const screen = render();

      expect(
        await screen.findByTestId(KalshiEmailEntrySelectorsIDs.INPUT),
      ).toBeOnTheScreen();
      expect(flow.startSession).not.toHaveBeenCalled();
    });

    it('shows a session-start retry dialog when startSession fails', async () => {
      const alertSpy = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      flow.getPartnerEmail.mockResolvedValue('ann@example.com');
      flow.startSession.mockRejectedValueOnce(new Error('boom'));

      render();

      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith(
          "Couldn't start verification",
          "We couldn't start your Kalshi verification session right now. Try again in a few minutes.",
          expect.any(Array),
        ),
      );
      alertSpy.mockRestore();
    });

    it('shows a code-not-sent retry dialog when sendEmailOtp fails', async () => {
      const alertSpy = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      flow.getPartnerEmail.mockResolvedValue('ann@example.com');
      flow.sendEmailOtp.mockRejectedValueOnce(new Error('boom'));

      render();

      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith(
          "Couldn't send your code",
          "Kalshi couldn't send a code to your email right now. Try again in a few minutes.",
          expect.any(Array),
        ),
      );
      alertSpy.mockRestore();
    });
  });

  describe('the email', () => {
    it('keeps "Use a different email" disabled until the first code is sent', async () => {
      let finishStart: (step: KycStepObject) => void = () => undefined;
      flow.startSession.mockReturnValueOnce(
        new Promise((resolve) => {
          finishStart = resolve;
        }),
      );
      const mfaSession = createKalshiMfaSession();
      mfaSession.setEmail('ann@example.com');
      const screen = render(mfaSession);
      await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(1));

      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.PARTNER_SECONDARY_ACTION),
      ).toBeDisabled();

      await act(async () => finishStart({ id: 'kalshi_email_link' }));

      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.PARTNER_SECONDARY_ACTION),
      ).toBeEnabled();
    });

    it('keeps the code page busy when the email page is left mid-send', async () => {
      const screen = await reachEmailCode();
      let finishSend: (step: KycStepObject) => void = () => undefined;
      flow.sendEmailOtp.mockReturnValueOnce(
        new Promise((resolve) => {
          finishSend = resolve;
        }),
      );
      fireEvent.press(
        screen.getByTestId(MfaFlowSelectorsIDs.PARTNER_SECONDARY_ACTION),
      );
      typeEmail(screen, 'other@b.co');
      fireEvent.press(
        screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON),
      );
      await waitFor(() => expect(flow.sendEmailOtp).toHaveBeenCalledTimes(1));

      fireEvent.press(
        screen.getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON),
      );

      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.PARTNER_SECONDARY_ACTION),
      ).toBeDisabled();

      await act(async () => finishSend({ id: 'kalshi_email_link' }));

      expect(await screen.findByText(/o•••@b\.co/u)).toBeOnTheScreen();
      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.PARTNER_SECONDARY_ACTION),
      ).toBeEnabled();
    });

    it('sends a corrected email on the same session once a code went out', async () => {
      const screen = await reachEmailCode();

      fireEvent.press(
        screen.getByTestId(MfaFlowSelectorsIDs.PARTNER_SECONDARY_ACTION),
      );
      typeEmail(screen, '  other@b.co ');
      fireEvent.press(
        screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON),
      );

      expect(await screen.findByText(/o•••@b\.co/u)).toBeOnTheScreen();
      expect(flow.sendEmailOtp).toHaveBeenCalledWith({
        vendor: 'kalshi',
        email: 'other@b.co',
      });
      expect(flow.startSession).toHaveBeenCalledTimes(1);
    });

    it('shows Kalshi’s refusal under the email field', async () => {
      const screen = await reachEmailCode();
      fireEvent.press(
        screen.getByTestId(MfaFlowSelectorsIDs.PARTNER_SECONDARY_ACTION),
      );
      flow.sendEmailOtp.mockRejectedValueOnce(
        new KycApiError(400, 'Refused', 'kalshi_signed_request_body_invalid'),
      );
      typeEmail(screen, 'other@b.co');

      fireEvent.press(
        screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON),
      );

      expect(
        await screen.findByTestId(KalshiEmailEntrySelectorsIDs.ERROR),
      ).toBeOnTheScreen();
    });
  });

  describe('the code', () => {
    it('keeps Resend code off for a while after the first code went out', async () => {
      const screen = await reachEmailCode();

      expect(
        screen.getByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON),
      ).toBeDisabled();
      expect(flow.sendEmailOtp).not.toHaveBeenCalled();
    });

    it('verifies the email code idOS is waiting for', async () => {
      const screen = await reachEmailCode();

      typeCode(screen, '123456');

      await waitFor(() =>
        expect(flow.verifyEmailOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          code: '123456',
        }),
      );
    });

    it('hands the saved step to the router once Kalshi accepts the code', async () => {
      const screen = await reachEmailCode();

      typeCode(screen, '123456');

      await waitFor(() => expect(mockFlushState).toHaveBeenCalledTimes(1));
    });

    it('hands nothing to the router when Kalshi refuses the code', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(400, 'bad', 'otp_incorrect'),
      );
      const screen = await reachEmailCode();

      typeCode(screen, '123456');

      await waitFor(() => expect(flow.verifyEmailOtp).toHaveBeenCalled());
      await act(async () => undefined);
      expect(mockFlushState).not.toHaveBeenCalled();
    });

    it('tells the user they typed the MetaMask code, without sending it to Kalshi', async () => {
      const mfaSession = createKalshiMfaSession();
      mfaSession.setMetaMaskCode('111111');
      const screen = await reachEmailCode(mfaSession);

      typeCode(screen, '111111');

      const error = await screen.findByTestId(MfaFlowSelectorsIDs.ERROR);

      expect(error.props.children).toMatchInlineSnapshot(
        `"That’s your MetaMask code. Enter the code from Kalshi instead."`,
      );
      expect(flow.verifyEmailOtp).not.toHaveBeenCalled();
    });

    it("verifies Kalshi's code after the MetaMask code was typed", async () => {
      const mfaSession = createKalshiMfaSession();
      mfaSession.setMetaMaskCode('111111');
      const screen = await reachEmailCode(mfaSession);
      typeCode(screen, '111111');
      await screen.findByTestId(MfaFlowSelectorsIDs.ERROR);

      typeCode(screen, '123456');

      await waitFor(() =>
        expect(flow.verifyEmailOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          code: '123456',
        }),
      );
      expect(flow.verifyEmailOtp).toHaveBeenCalledTimes(1);
    });

    it('tells the router once Kalshi took the code', async () => {
      const onVerified = jest.fn();
      const screen = await reachEmailCode(undefined, onVerified);

      typeCode(screen, '123456');

      await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1));
    });

    it('does not tell the router about a wrong code', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(400, 'Bad code', 'otp_incorrect'),
      );
      const onVerified = jest.fn();
      const screen = await reachEmailCode(undefined, onVerified);

      typeCode(screen, '000000');

      await screen.findByTestId(MfaFlowSelectorsIDs.ERROR);
      expect(onVerified).not.toHaveBeenCalled();
    });

    it('keeps a wrong code on the code page and says so', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(400, 'Bad code', 'otp_incorrect'),
      );
      const screen = await reachEmailCode();

      typeCode(screen, '000000');

      expect(
        await screen.findByText(
          'That code is wrong or has expired. Check it, or tap Resend code to get a new one.',
        ),
      ).toBeOnTheScreen();
      expect(screen.getByText(/a•••@example\.com/u)).toBeOnTheScreen();
    });

    it('stops with a message for each Kalshi account it will not link', async () => {
      const pages: Record<string, string[]> = {};
      for (const code of [
        'vendor_account_blocked',
        'vendor_account_deactivated',
        'vendor_user_id_bound_to_other_user',
      ]) {
        flow.verifyEmailOtp.mockRejectedValue(
          new KycApiError(409, 'Refused', code),
        );
        const screen = await reachEmailCode();
        typeCode(screen, '123456');
        await screen.findByTestId(KalshiOnboardingTestIds.PRIMARY);
        expect(screen.queryByTestId(MfaFlowSelectorsIDs.CODE_INPUT)).toBeNull();
        pages[code] = visibleText(screen);
        screen.unmount();
      }

      expect(flow.refreshStep).not.toHaveBeenCalled();
      expect(pages).toMatchInlineSnapshot(`
        {
          "vendor_account_blocked": [
            "Can’t link this Kalshi account",
            "Kalshi can’t link this account. Contact Kalshi support to continue.",
            "Back",
          ],
          "vendor_account_deactivated": [
            "Can’t link this Kalshi account",
            "Kalshi can’t link this account. Contact Kalshi support to continue.",
            "Back",
          ],
          "vendor_user_id_bound_to_other_user": [
            "Can’t link this Kalshi account",
            "This Kalshi account is already being linked from another MetaMask sign-up of yours. Finish linking it there.",
            "Back",
            "Use a different email",
          ],
        }
      `);
    });

    it('opens the email field from the stop page of a Kalshi account linked from another sign-up', async () => {
      flow.verifyEmailOtp.mockRejectedValueOnce(
        new KycApiError(409, 'Refused', 'vendor_user_id_bound_to_other_user'),
      );
      const screen = await reachEmailCode();
      typeCode(screen, '123456');
      await screen.findByText('Use a different email');

      fireEvent.press(screen.getByText('Use a different email'));
      typeEmail(screen, 'other@b.co');
      fireEvent.press(
        screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON),
      );

      expect(await screen.findByText(/o•••@b\.co/u)).toBeOnTheScreen();
      expect(flow.sendEmailOtp).toHaveBeenLastCalledWith({
        vendor: 'kalshi',
        email: 'other@b.co',
      });
    });

    it('offers to start the link again when Kalshi’s binding changed during the link', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(409, 'Conflict', 'vendor_account_conflict'),
      );
      const screen = await reachEmailCode();

      typeCode(screen, '123456');

      await screen.findByTestId(KalshiOnboardingTestIds.PRIMARY);
      expect(screen.queryByTestId(MfaFlowSelectorsIDs.CODE_INPUT)).toBeNull();
      expect(visibleText(screen)).toMatchInlineSnapshot(`
        [
          "Start linking again",
          "This Kalshi account changed while you were linking it. Start again to link it.",
          "Start again",
          "Use a different email",
        ]
      `);
    });

    it('sends a new code to the same email when the user starts the link again', async () => {
      flow.verifyEmailOtp.mockRejectedValueOnce(
        new KycApiError(409, 'Conflict', 'vendor_account_conflict'),
      );
      const screen = await reachEmailCode();
      typeCode(screen, '123456');
      await screen.findByText('Start again');

      await act(async () => {
        fireEvent.press(screen.getByText('Start again'));
      });

      expect(flow.sendEmailOtp).toHaveBeenCalledWith({
        vendor: 'kalshi',
        email: 'ann@example.com',
      });
      expect(
        await screen.findByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
      ).toBeOnTheScreen();
    });

    it('opens the email field when the user starts the link again with another email', async () => {
      flow.verifyEmailOtp.mockRejectedValueOnce(
        new KycApiError(409, 'Conflict', 'vendor_account_conflict'),
      );
      const screen = await reachEmailCode();
      typeCode(screen, '123456');
      await screen.findByText('Start again');

      fireEvent.press(screen.getByText('Use a different email'));
      typeEmail(screen, 'other@b.co');
      fireEvent.press(
        screen.getByTestId(KalshiEmailEntrySelectorsIDs.SEND_BUTTON),
      );

      expect(await screen.findByText(/o•••@b\.co/u)).toBeOnTheScreen();
      expect(flow.sendEmailOtp).toHaveBeenCalledWith({
        vendor: 'kalshi',
        email: 'other@b.co',
      });
    });

    it('replaces the code page with Continue on Kalshi when the account never finished signing up', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(409, 'unfinished', 'vendor_account_unfinished'),
      );
      const screen = await reachEmailCode();

      typeCode(screen, '123456');

      expect(
        await screen.findByTestId(KalshiOnboardingTestIds.PRIMARY),
      ).toHaveTextContent('Continue on Kalshi');
      expect(screen.queryByTestId(MfaFlowSelectorsIDs.CODE_INPUT)).toBeNull();
      expect(screen.queryByTestId(KalshiOnboardingTestIds.ERROR)).toBeNull();
      expect(flow.refreshStep).not.toHaveBeenCalled();
    });

    it('asks kyc-api where the user is when the session is past the email code', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(
          412,
          'Not waiting',
          'session_not_in_email_verification',
        ),
      );
      const screen = await reachEmailCode();

      typeCode(screen, '123456');

      await waitFor(() =>
        expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
      );
    });

    it('tells the router once it has read where the user is past the email code', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(
          412,
          'Not waiting',
          'session_not_in_email_verification',
        ),
      );
      const onVerified = jest.fn();
      const screen = await reachEmailCode(undefined, onVerified);

      typeCode(screen, '123456');

      await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1));
      expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' });
    });
  });
});
