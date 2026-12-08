import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { KycApiError, type KycStepObject } from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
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

const flow = Engine.context.VendorOnboardingController as unknown as Record<
  string,
  jest.Mock
>;

const render = (mfaSession = createKalshiMfaSession()) =>
  renderWithProvider(
    <EmailLinkStep mfaSession={mfaSession} onBack={jest.fn()} />,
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

/** Opens the code page for the MetaMask email. */
async function reachEmailCode(mfaSession = createKalshiMfaSession()) {
  // A new session: the held token creates it, and it sends the first code.
  mfaSession.setToken('held');
  mfaSession.setEmail('ann@example.com');
  flow.getPartnerEmail.mockResolvedValue('ann@example.com');
  const screen = render(mfaSession);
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

    it('shows a retry dialog when the first code cannot be sent', async () => {
      const alertSpy = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      flow.getPartnerEmail.mockResolvedValue('ann@example.com');
      flow.startSession.mockRejectedValueOnce(new Error('boom'));

      render();

      await waitFor(() => expect(alertSpy).toHaveBeenCalledTimes(1));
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

    it('keeps a wrong code on the code page and says so', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(400, 'Bad code', 'otp_incorrect'),
      );
      const screen = await reachEmailCode();

      typeCode(screen, '000000');

      expect(
        await screen.findByText(/That code isn’t correct/u),
      ).toBeOnTheScreen();
      expect(screen.getByText(/a•••@example\.com/u)).toBeOnTheScreen();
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
  });
});
