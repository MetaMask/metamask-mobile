import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { KycApiError } from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { createKalshiMfaSession } from '../../hooks/useKalshiMfa';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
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

const primary = (screen: Screen) =>
  screen.getByTestId(KalshiOnboardingTestIds.PRIMARY);

const typeInto = (screen: Screen, value: string) =>
  fireEvent.changeText(
    screen.getByTestId(KalshiOnboardingTestIds.INPUT),
    value,
  );

async function reachEmailCode() {
  const screen = render();
  await screen.findByText('Your email');
  typeInto(screen, 'kalshi@b.co');
  fireEvent.press(primary(screen));
  await screen.findByText('Check your email');
  return screen;
}

describe('EmailLinkStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    flow.refreshStep.mockResolvedValue('kalshi_email_link');
    flow.getPartnerEmail.mockResolvedValue(undefined);
    flow.startSession.mockResolvedValue('kalshi_email_link');
    flow.sendEmailOtp.mockResolvedValue('kalshi_email_link');
    flow.verifyEmailOtp.mockResolvedValue('kalshi_phone_link');
    mockVerifyOrEnroll.mockResolvedValue({
      token: { accessToken: 'aal2' },
      credentials: [],
    });
  });

  describe('the email', () => {
    it('opens the session with the held MFA token and the typed email', async () => {
      const mfaSession = createKalshiMfaSession();
      mfaSession.setToken('held');
      const screen = render(mfaSession);
      typeInto(screen, '  kalshi@b.co ');

      fireEvent.press(primary(screen));

      await waitFor(() =>
        expect(flow.startSession).toHaveBeenCalledWith({
          vendor: 'kalshi',
          aal2Token: 'held',
          email: 'kalshi@b.co',
        }),
      );
      expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
      expect(flow.sendEmailOtp).not.toHaveBeenCalled();
      await waitFor(() => expect(mfaSession.getToken()).toBeUndefined());
    });

    it('asks MetaMask to confirm again when no token is held', async () => {
      const screen = render();
      typeInto(screen, 'kalshi@b.co');

      fireEvent.press(primary(screen));

      await waitFor(() =>
        expect(flow.startSession).toHaveBeenCalledWith({
          vendor: 'kalshi',
          aal2Token: 'aal2',
          email: 'kalshi@b.co',
        }),
      );
      expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
    });

    it('starts the field with the verified MetaMask email and opens the session with it', async () => {
      flow.getPartnerEmail.mockResolvedValue('ann+kalshi@example.com');
      const screen = render();

      await waitFor(() => expect(primary(screen)).toBeEnabled());
      fireEvent.press(primary(screen));

      await waitFor(() =>
        expect(flow.startSession).toHaveBeenCalledWith({
          vendor: 'kalshi',
          aal2Token: 'aal2',
          email: 'ann+kalshi@example.com',
        }),
      );
      expect(flow.getPartnerEmail).toHaveBeenCalledWith({ vendor: 'kalshi' });
    });

    it('starts the field with the email MFA confirmed, without asking kyc-api', () => {
      const mfaSession = createKalshiMfaSession();
      mfaSession.setEmail('ann@example.com');
      const screen = render(mfaSession);

      expect(screen.getByDisplayValue('ann@example.com')).toBeOnTheScreen();
      expect(flow.getPartnerEmail).not.toHaveBeenCalled();
    });

    it('leaves the field empty when the verified email cannot be read', async () => {
      flow.getPartnerEmail.mockRejectedValue(new Error('offline'));
      const screen = render();

      await waitFor(() => expect(flow.getPartnerEmail).toHaveBeenCalled());

      expect(primary(screen)).toBeDisabled();
    });

    it('signs again once after Kalshi rejects the A2T', async () => {
      flow.startSession.mockRejectedValueOnce(
        new KycApiError(
          400,
          'Kalshi refused the token',
          'kalshi_signed_request_rejected',
        ),
      );
      const screen = render();
      typeInto(screen, 'a@b.co');

      fireEvent.press(primary(screen));

      await waitFor(() => expect(flow.startSession).toHaveBeenCalledTimes(2));
      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'PredictDeviceAuthService:clear',
      );
      expect(screen.queryByTestId(KalshiOnboardingTestIds.ERROR)).toBeNull();
    });
  });

  describe('the code', () => {
    it('asks for the code the new session sent', async () => {
      const screen = await reachEmailCode();

      expect(screen.queryByDisplayValue('kalshi@b.co')).toBeNull();
      expect(flow.startSession).toHaveBeenCalledTimes(1);
    });

    it('verifies the email code idOS is waiting for', async () => {
      const screen = await reachEmailCode();
      typeInto(screen, ' 123456 ');

      fireEvent.press(primary(screen));

      await waitFor(() =>
        expect(flow.verifyEmailOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          code: '123456',
        }),
      );
    });

    it('signs a corrected email into a new link on the same session', async () => {
      const screen = await reachEmailCode();

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.SECONDARY));
      await screen.findByText('Your email');
      typeInto(screen, '  other@b.co ');
      fireEvent.press(primary(screen));

      expect(await screen.findByText('Check your email')).toBeOnTheScreen();
      expect(flow.sendEmailOtp).toHaveBeenCalledWith({
        vendor: 'kalshi',
        email: 'other@b.co',
      });
      expect(flow.startSession).toHaveBeenCalledTimes(1);
    });

    it('sends a new code to the address that was last sent', async () => {
      const screen = await reachEmailCode();

      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.TERTIARY));

      await waitFor(() =>
        expect(flow.sendEmailOtp).toHaveBeenCalledWith({
          vendor: 'kalshi',
          email: 'kalshi@b.co',
        }),
      );
      expect(flow.startSession).toHaveBeenCalledTimes(1);
    });

    it('keeps a wrong code on the code page and says so', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(400, 'Bad code', 'invalid_or_expired_code'),
      );
      const screen = await reachEmailCode();
      typeInto(screen, '000000');

      fireEvent.press(primary(screen));

      const error = await screen.findByTestId(KalshiOnboardingTestIds.ERROR);
      expect(error.props.children).toMatchInlineSnapshot(
        `"That code is wrong or has expired. Check it and try again, or send a new code."`,
      );
      expect(screen.getByText('Check your email')).toBeOnTheScreen();
      expect(Engine.controllerMessenger.call).not.toHaveBeenCalledWith(
        'PredictDeviceAuthService:clear',
      );
    });

    it('asks to try again when Kalshi keeps rejecting the request', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(400, 'Rejected', 'kalshi_signed_request_rejected'),
      );
      const screen = await reachEmailCode();
      typeInto(screen, '123456');

      fireEvent.press(primary(screen));

      const error = await screen.findByTestId(KalshiOnboardingTestIds.ERROR);
      expect(error.props.children).toMatchInlineSnapshot(
        `"Kalshi couldn’t confirm this request. Try again."`,
      );
      expect(flow.verifyEmailOtp).toHaveBeenCalledTimes(2);
      expect(primary(screen)).toBeEnabled();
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
      typeInto(screen, '123456');

      fireEvent.press(primary(screen));

      await waitFor(() =>
        expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
      );
      expect(screen.queryByTestId(KalshiOnboardingTestIds.ERROR)).toBeNull();
    });

    it('words a request kyc-api refused as a failed send', async () => {
      flow.verifyEmailOtp.mockRejectedValue(
        new KycApiError(400, 'x', 'kalshi_signed_request_body_invalid'),
      );
      const screen = await reachEmailCode();
      typeInto(screen, '123456');

      fireEvent.press(primary(screen));

      const error = await screen.findByTestId(KalshiOnboardingTestIds.ERROR);
      expect(error.props.children).toMatchInlineSnapshot(
        `"MetaMask couldn’t send this request to Kalshi. Try again. (kalshi_signed_request_body_invalid)"`,
      );
    });
  });
});
