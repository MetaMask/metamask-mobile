import React from 'react';
import { Alert, type AlertButton } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import {
  KycApiError,
  type KycMfaChallengeStepMetadata,
} from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import EngineService from '../../../../../../core/EngineService';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { MfaFlowSelectorsIDs } from '../../../../../Views/Mfa/Mfa.testIds';
import { KalshiOtpLayoutSelectorsIDs } from '../../KalshiOtpLayout';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import VendorMfaStep from './VendorMfaStep';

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
        sendVendorMfaOtp: jest.fn(),
        verifyVendorMfaOtp: jest.fn(),
      },
    },
    controllerMessenger: { call: jest.fn() },
  },
}));

const mockFlushState = EngineService.flushState as jest.Mock;

const flow = Engine.context.VendorOnboardingController as unknown as Record<
  string,
  jest.Mock
>;

const SMS: KycMfaChallengeStepMetadata = { method: 'sms', hint: '0126' };
const AUTHENTICATOR_APP: KycMfaChallengeStepMetadata = {
  method: 'authenticator-app',
};

const render = (
  metadata?: KycMfaChallengeStepMetadata,
  onBack = jest.fn(),
) => ({
  onBack,
  ...renderWithProvider(<VendorMfaStep metadata={metadata} onBack={onBack} />),
});

type Screen = ReturnType<typeof render>;

/**
 * Hands the page the metadata the saved step now carries, as the router does
 * once a send has saved it.
 *
 * @param screen - The rendered page.
 * @param metadata - The step's metadata after the send.
 */
const receiveMetadata = (
  screen: Screen,
  metadata: KycMfaChallengeStepMetadata,
) =>
  screen.rerender(<VendorMfaStep metadata={metadata} onBack={screen.onBack} />);

const settle = async () => {
  await act(async () => undefined);
};

const typeCode = (screen: Screen, code: string) =>
  fireEvent.changeText(
    screen.getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
    code,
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

const dialogButtons = (): AlertButton[] =>
  jest.mocked(Alert.alert).mock.calls[0][2] ?? [];

describe('VendorMfaStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    flow.sendVendorMfaOtp.mockResolvedValue({
      id: 'kalshi_mfa_challenge',
      metadata: SMS,
    });
    flow.verifyVendorMfaOtp.mockResolvedValue({ id: 'sumsub' });
    flow.refreshStep.mockResolvedValue({ id: 'kalshi_mfa_challenge' });
  });

  it('sends the code once on entry and shows the last four digits', async () => {
    const screen = render();
    await settle();
    receiveMetadata(screen, SMS);
    await settle();

    expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(1);
    expect(flow.sendVendorMfaOtp).toHaveBeenCalledWith({ vendor: 'kalshi' });
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Enter Kalshi's verification code",
        "Check your messages for a 6-digit code from Kalshi. We sent it to your phone number ending in 0126.",
        "Paste",
        "Resend code in 30s",
      ]
    `);
  });

  it('reads the step before the first send and sends nothing when a code already went out', async () => {
    flow.refreshStep.mockResolvedValue({
      id: 'kalshi_mfa_challenge',
      metadata: SMS,
    });

    const screen = render();
    await settle();
    receiveMetadata(screen, SMS);
    await settle();

    expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' });
    expect(flow.sendVendorMfaOtp).not.toHaveBeenCalled();
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Enter Kalshi's verification code",
        "Check your messages for a 6-digit code from Kalshi. We sent it to your phone number ending in 0126.",
        "Paste",
        "Resend code",
      ]
    `);
  });

  it('sends nothing when the page is left during the read before the first send', async () => {
    let resolveRead: (step: { id: string }) => void = () => undefined;
    flow.refreshStep.mockReturnValue(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );

    const screen = render();
    screen.unmount();
    await act(async () => {
      resolveRead({ id: 'kalshi_mfa_challenge' });
    });

    expect(flow.sendVendorMfaOtp).not.toHaveBeenCalled();
  });

  it('sends nothing when the step read has moved past the vendor code', async () => {
    flow.refreshStep.mockResolvedValue({ id: 'kalshi_phone_link' });

    render();
    await settle();

    expect(flow.sendVendorMfaOtp).not.toHaveBeenCalled();
  });

  it('offers Send code when the step read before the first send fails', async () => {
    flow.refreshStep.mockRejectedValue(new Error('offline'));

    const screen = render();
    await settle();

    expect(flow.sendVendorMfaOtp).not.toHaveBeenCalled();
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Link your Kalshi account",
        "This email already has a Kalshi account. Kalshi will send a 6-digit code to the sign-in method on that account.",
        "Send code",
      ]
    `);

    await act(async () => {
      fireEvent.press(screen.getByText('Send code'));
    });

    expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(1);
  });

  it('shows a challenge already in the metadata without sending another code', async () => {
    const screen = render({ method: 'email', hint: 'j***@example.com' });
    await settle();

    expect(flow.sendVendorMfaOtp).not.toHaveBeenCalled();
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Enter Kalshi's verification code",
        "Check your email for a 6-digit code from Kalshi. We sent it to j***@example.com.",
        "Paste",
        "Resend code",
      ]
    `);
  });

  it('describes a code without a hint by the account sign-in method', async () => {
    const screen = render({ method: 'sms' });
    await settle();

    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Enter Kalshi's verification code",
        "Check for a 6-digit code from Kalshi. We sent it to the sign-in method on your Kalshi account.",
        "Paste",
        "Resend code",
      ]
    `);
  });

  it('shows the authenticator app code screen with no resend button when the challenge uses an authenticator app', async () => {
    flow.sendVendorMfaOtp.mockResolvedValue({
      id: 'kalshi_mfa_challenge',
      metadata: AUTHENTICATOR_APP,
    });

    const screen = render();
    await settle();
    receiveMetadata(screen, AUTHENTICATOR_APP);
    await settle();

    expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON)).toBeNull();
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Enter Kalshi's verification code",
        "Open your authenticator app and enter the 6-digit code for Kalshi.",
        "Paste",
      ]
    `);
  });

  it('shows an authenticator app challenge already in metadata without sending again', async () => {
    const screen = render(AUTHENTICATOR_APP);
    await settle();

    expect(flow.sendVendorMfaOtp).not.toHaveBeenCalled();
    expect(screen.queryByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON)).toBeNull();
  });

  it('verifies an authenticator app code', async () => {
    const screen = render(AUTHENTICATOR_APP);
    await settle();

    typeCode(screen, '654321');

    await waitFor(() =>
      expect(flow.verifyVendorMfaOtp).toHaveBeenCalledWith({
        vendor: 'kalshi',
        code: '654321',
      }),
    );
    expect(flow.verifyVendorMfaOtp).toHaveBeenCalledTimes(1);
  });

  it.each(['otp_incorrect', 'otp_expired'])(
    'shows the authenticator app error message without mentioning Resend code on %s',
    async (code) => {
      flow.verifyVendorMfaOtp.mockRejectedValue(
        new KycApiError(400, code, code),
      );
      const screen = render(AUTHENTICATOR_APP);
      await settle();

      typeCode(screen, '000000');

      await waitFor(() =>
        expect(screen.getByTestId(MfaFlowSelectorsIDs.ERROR)).toBeOnTheScreen(),
      );
      expect(visibleText(screen)).toMatchInlineSnapshot(`
        [
          "Enter Kalshi's verification code",
          "Open your authenticator app and enter the 6-digit code for Kalshi.",
          "That code is wrong or has expired. Check your authenticator app and try again.",
          "Paste",
        ]
      `);
      expect(flow.refreshStep).not.toHaveBeenCalled();
    },
  );

  it('returns to the authenticator app code screen without a resent notice after restarting a conflicted link', async () => {
    flow.verifyVendorMfaOtp.mockRejectedValueOnce(
      new KycApiError(409, 'conflict', 'vendor_account_conflict'),
    );
    flow.sendVendorMfaOtp.mockResolvedValueOnce({
      id: 'kalshi_mfa_challenge',
      metadata: AUTHENTICATOR_APP,
    });
    const screen = render(AUTHENTICATOR_APP);
    await settle();

    typeCode(screen, '123456');
    fireEvent.press(await screen.findByText('Start again'));
    await settle();

    expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON)).toBeNull();
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Enter Kalshi's verification code",
        "Open your authenticator app and enter the 6-digit code for Kalshi.",
        "Paste",
      ]
    `);
  });

  it('stops with a message and no code boxes for unsupported sign-in methods', async () => {
    const screen = render({ method: 'passkey' });
    await settle();

    expect(screen.queryByTestId(MfaFlowSelectorsIDs.CODE_INPUT)).toBeNull();
    expect(screen.queryByTestId(MfaFlowSelectorsIDs.RESEND_BUTTON)).toBeNull();
    expect(flow.sendVendorMfaOtp).not.toHaveBeenCalled();
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "This sign-in method isn’t supported yet",
        "This Kalshi account uses a sign-in method MetaMask doesn’t support yet. In Kalshi, switch your sign-in to text, email, or an authenticator app, then come back to link your account.",
        "Back",
      ]
    `);
  });

  it('stops without a retry for each refusal Kalshi will not change', async () => {
    const pages: Record<string, string[]> = {};
    for (const code of [
      'vendor_account_blocked',
      'vendor_account_deactivated',
      'vendor_user_id_bound_to_other_user',
      'vendor_mfa_not_supported',
      'vendor_refused',
    ]) {
      flow.sendVendorMfaOtp.mockRejectedValue(
        new KycApiError(400, 'refused', code),
      );
      const screen = render();
      await settle();
      expect(screen.queryByText('Send code')).toBeNull();
      pages[code] = visibleText(screen);
      screen.unmount();
    }

    expect(Alert.alert).not.toHaveBeenCalled();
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
        "vendor_mfa_not_supported": [
          "Can’t link this Kalshi account",
          "Kalshi didn’t accept this request, and trying again won’t change that. Contact Kalshi support to continue.",
          "Back",
        ],
        "vendor_refused": [
          "Can’t link this Kalshi account",
          "Kalshi didn’t accept this request, and trying again won’t change that. Contact Kalshi support to continue.",
          "Back",
        ],
        "vendor_user_id_bound_to_other_user": [
          "Can’t link this Kalshi account",
          "This Kalshi account is already being linked from another MetaMask sign-up of yours. Finish linking it there.",
          "Back",
        ],
      }
    `);
  });

  it.each(['vendor_mfa_not_supported', 'vendor_refused'])(
    'stops without a retry when the code check gets %s',
    async (code) => {
      flow.verifyVendorMfaOtp.mockRejectedValue(
        new KycApiError(400, 'refused', code),
      );
      const screen = render(SMS);
      await settle();

      typeCode(screen, '123456');

      expect(
        await screen.findByText('Can’t link this Kalshi account'),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(MfaFlowSelectorsIDs.CODE_INPUT)).toBeNull();
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(flow.refreshStep).not.toHaveBeenCalled();
    },
  );

  it('offers to start the link again when Kalshi’s binding changed, and sends a new code', async () => {
    flow.sendVendorMfaOtp.mockRejectedValueOnce(
      new KycApiError(409, 'conflict', 'vendor_account_conflict'),
    );
    const screen = render();
    await settle();

    expect(Alert.alert).not.toHaveBeenCalled();
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Start linking again",
        "This Kalshi account changed while you were linking it. Start again to link it.",
        "Start again",
      ]
    `);

    await act(async () => {
      fireEvent.press(screen.getByText('Start again'));
    });

    expect(flow.refreshStep).toHaveBeenCalledTimes(2);
    expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(2);
    receiveMetadata(screen, SMS);
    expect(await screen.findByText(/ending in 0126/u)).toBeOnTheScreen();
  });

  it('keeps the restart page busy while the new code is sent', async () => {
    flow.sendVendorMfaOtp.mockRejectedValueOnce(
      new KycApiError(409, 'conflict', 'vendor_account_conflict'),
    );
    const screen = render();
    await settle();
    let resolveSend: (step: { id: string }) => void = () => undefined;
    flow.sendVendorMfaOtp.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSend = resolve;
      }),
    );

    await act(async () => {
      fireEvent.press(screen.getByText('Start again'));
    });

    expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeDisabled();
    expect(visibleText(screen)).toContain('Start linking again');

    await act(async () => {
      resolveSend({ id: 'kalshi_mfa_challenge' });
    });

    expect(screen.queryByText('Start linking again')).toBeNull();
    expect(
      screen.getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
    ).toBeOnTheScreen();
  });

  it('stays on the restart page when the new code cannot be sent', async () => {
    flow.sendVendorMfaOtp
      .mockRejectedValueOnce(
        new KycApiError(409, 'conflict', 'vendor_account_conflict'),
      )
      .mockRejectedValueOnce(new Error('network down'));
    const screen = render();
    await settle();

    await act(async () => {
      fireEvent.press(screen.getByText('Start again'));
    });

    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Start linking again",
        "This Kalshi account changed while you were linking it. Start again to link it.",
        "Start again",
      ]
    `);
  });

  it('offers to start the link again when Kalshi’s binding changed at the code check', async () => {
    flow.verifyVendorMfaOtp.mockRejectedValue(
      new KycApiError(409, 'conflict', 'vendor_account_conflict'),
    );
    const screen = render(SMS);
    await settle();

    typeCode(screen, '123456');

    expect(await screen.findByText('Start again')).toBeOnTheScreen();
    expect(screen.queryByTestId(MfaFlowSelectorsIDs.CODE_INPUT)).toBeNull();
  });

  it('returns to the code page when Start again is refused as too soon after the last code', async () => {
    flow.verifyVendorMfaOtp.mockRejectedValue(
      new KycApiError(409, 'conflict', 'vendor_account_conflict'),
    );
    flow.sendVendorMfaOtp.mockRejectedValue(
      new KycApiError(429, 'vendor_rate_limited', 'vendor_rate_limited'),
    );
    const screen = render(SMS);
    await settle();
    typeCode(screen, '123456');
    fireEvent.press(await screen.findByText('Start again'));
    await settle();

    expect(screen.queryByText('Start again')).toBeNull();
    expect(
      screen.getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
    ).toBeOnTheScreen();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('sends a Kalshi account that never finished signing up to Continue on Kalshi when the code cannot be sent', async () => {
    flow.sendVendorMfaOtp.mockRejectedValue(
      new KycApiError(409, 'unfinished', 'vendor_account_unfinished'),
    );

    const screen = render();
    await settle();

    expect(Alert.alert).not.toHaveBeenCalled();
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Finish setting up on Kalshi",
        "Your Kalshi account isn’t fully set up yet. Finish signing up and verifying your identity on Kalshi, then come back to link it to MetaMask.",
        "Continue on Kalshi",
      ]
    `);
  });

  it('sends a Kalshi account that never finished signing up to Continue on Kalshi when the code is checked', async () => {
    flow.verifyVendorMfaOtp.mockRejectedValue(
      new KycApiError(409, 'unfinished', 'vendor_account_unfinished'),
    );
    const screen = render(SMS);
    await settle();

    typeCode(screen, '123456');

    await screen.findByTestId(KalshiOnboardingTestIds.PRIMARY);
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Finish setting up on Kalshi",
        "Your Kalshi account isn’t fully set up yet. Finish signing up and verifying your identity on Kalshi, then come back to link it to MetaMask.",
        "Continue on Kalshi",
      ]
    `);
    expect(flow.refreshStep).not.toHaveBeenCalled();
  });

  it('leaves the flow from Continue on Kalshi', async () => {
    flow.sendVendorMfaOtp.mockRejectedValue(
      new KycApiError(409, 'unfinished', 'vendor_account_unfinished'),
    );
    const screen = render();
    await settle();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));

    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });

  it('leaves the flow from a stop message', async () => {
    const screen = render({ method: 'passkey' });
    await settle();

    fireEvent.press(screen.getByText('Back'));

    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });

  it('verifies the code', async () => {
    const screen = render(SMS);
    await settle();

    typeCode(screen, '123456');

    await waitFor(() =>
      expect(flow.verifyVendorMfaOtp).toHaveBeenCalledWith({
        vendor: 'kalshi',
        code: '123456',
      }),
    );
    expect(flow.verifyVendorMfaOtp).toHaveBeenCalledTimes(1);
  });

  it('hands the saved step to the router once Kalshi accepts the code', async () => {
    const screen = render(SMS);
    await settle();

    typeCode(screen, '123456');

    await waitFor(() => expect(mockFlushState).toHaveBeenCalledTimes(1));
  });

  it('hands nothing to the router when Kalshi refuses the code', async () => {
    flow.verifyVendorMfaOtp.mockRejectedValue(
      new KycApiError(400, 'otp_incorrect', 'otp_incorrect'),
    );
    const screen = render(SMS);
    await settle();

    typeCode(screen, '123456');

    await waitFor(() => expect(flow.verifyVendorMfaOtp).toHaveBeenCalled());
    await settle();
    expect(mockFlushState).not.toHaveBeenCalled();
  });

  it('stays on the code screen with a message after a wrong code', async () => {
    flow.verifyVendorMfaOtp.mockRejectedValue(
      new KycApiError(400, 'otp_incorrect', 'otp_incorrect'),
    );
    const screen = render(SMS);
    await settle();

    typeCode(screen, '000000');

    expect(
      await screen.findByText(
        'That code is wrong or has expired. Check it, or tap Resend code to get a new one.',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(MfaFlowSelectorsIDs.CODE_INPUT),
    ).toBeOnTheScreen();
    expect(flow.refreshStep).not.toHaveBeenCalled();
  });

  it('reads the step after a failure Kalshi did not name and lets a step that moved on route away', async () => {
    flow.verifyVendorMfaOtp.mockRejectedValue(new Error('read failed'));
    flow.refreshStep.mockResolvedValue({ id: 'sumsub' });
    const screen = render(SMS);
    await settle();

    typeCode(screen, '123456');

    await waitFor(() =>
      expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
    await settle();
    expect(screen.queryByText('read failed')).toBeNull();
    expect(mockFlushState).toHaveBeenCalledTimes(1);
  });

  it('shows the error when the step read after an unnamed failure is still on the code', async () => {
    flow.verifyVendorMfaOtp.mockRejectedValue(new Error('network down'));
    flow.refreshStep.mockResolvedValue({
      id: 'kalshi_mfa_challenge',
      metadata: SMS,
    });
    const screen = render(SMS);
    await settle();

    typeCode(screen, '123456');

    await waitFor(() => expect(flow.refreshStep).toHaveBeenCalledTimes(1));
    await settle();
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Enter Kalshi's verification code",
        "Check your messages for a 6-digit code from Kalshi. We sent it to your phone number ending in 0126.",
        "network down",
        "Paste",
        "Resend code",
      ]
    `);
  });

  it('reads the step again when the session has left the vendor code', async () => {
    flow.verifyVendorMfaOtp.mockRejectedValue(
      new KycApiError(412, 'moved', 'session_not_in_vendor_mfa'),
    );
    const screen = render(SMS);
    await settle();

    typeCode(screen, '123456');

    await waitFor(() =>
      expect(flow.refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
  });

  it('keeps Resend off for 30 seconds after a send, then sends a new code', async () => {
    jest.useFakeTimers({ now: 0 });
    try {
      const screen = render();
      await settle();
      receiveMetadata(screen, SMS);

      expect(screen.getByText(/Resend code/u)).toBeDisabled();

      await act(async () => {
        jest.advanceTimersByTime(30 * 1000);
      });
      await act(async () => {
        fireEvent.press(screen.getByText('Resend code'));
      });

      expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('waits out the Retry-After of a 429 before Resend turns on', async () => {
    jest.useFakeTimers({ now: 0 });
    try {
      flow.sendVendorMfaOtp.mockRejectedValueOnce(
        Object.assign(
          new KycApiError(429, 'vendor_rate_limited', 'vendor_rate_limited'),
          { retryAfterSeconds: 45 },
        ),
      );
      const screen = render(SMS);
      await settle();
      await act(async () => {
        fireEvent.press(screen.getByText('Resend code'));
      });

      await act(async () => {
        jest.advanceTimersByTime(30 * 1000);
      });
      expect(screen.getByText(/Resend code/u)).toBeDisabled();

      await act(async () => {
        jest.advanceTimersByTime(15 * 1000);
      });
      expect(screen.getByText('Resend code')).toBeEnabled();
      expect(Alert.alert).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps Send code off until the Retry-After of a 429 on the first send passes', async () => {
    jest.useFakeTimers({ now: 0 });
    try {
      flow.sendVendorMfaOtp.mockRejectedValueOnce(
        Object.assign(new KycApiError(429, 'Too Many Requests'), {
          retryAfterSeconds: 45,
        }),
      );
      const screen = render();
      await settle();

      expect(visibleText(screen)).toMatchInlineSnapshot(`
        [
          "Link your Kalshi account",
          "This email already has a Kalshi account. Kalshi will send a 6-digit code to the sign-in method on that account.",
          "Send code",
        ]
      `);
      expect(screen.getByText('Send code')).toBeDisabled();

      await act(async () => {
        jest.advanceTimersByTime(44 * 1000);
      });
      expect(screen.getByText('Send code')).toBeDisabled();

      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(screen.getByText('Send code')).toBeEnabled();

      await act(async () => {
        fireEvent.press(screen.getByText('Send code'));
      });
      expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows the code boxes and reads the step when Kalshi just sent a code', async () => {
    flow.sendVendorMfaOtp.mockRejectedValue(
      new KycApiError(429, 'vendor_rate_limited', 'vendor_rate_limited'),
    );
    const screen = render();
    await settle();

    expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(1);
    expect(flow.refreshStep).toHaveBeenCalledTimes(2);
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Enter Kalshi's verification code",
        "Check for a 6-digit code from Kalshi. We sent it to the sign-in method on your Kalshi account.",
        "Paste",
        "Resend code in 30s",
      ]
    `);
  });

  it('shows the code boxes without a hint when the send went out but the step has no challenge', async () => {
    flow.sendVendorMfaOtp.mockResolvedValue({ id: 'kalshi_mfa_challenge' });
    const screen = render();
    await settle();

    expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(1);
    expect(flow.refreshStep).toHaveBeenCalledTimes(2);
    expect(visibleText(screen)).toMatchInlineSnapshot(`
      [
        "Enter Kalshi's verification code",
        "Check for a 6-digit code from Kalshi. We sent it to the sign-in method on your Kalshi account.",
        "Paste",
        "Resend code in 30s",
      ]
    `);

    receiveMetadata(screen, SMS);
    expect(await screen.findByText(/ending in 0126/u)).toBeOnTheScreen();
  });

  it('reads the step before Send code sends, and sends nothing when a code went out meanwhile', async () => {
    flow.refreshStep
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ id: 'kalshi_mfa_challenge', metadata: SMS });
    const screen = render();
    await settle();

    await act(async () => {
      fireEvent.press(screen.getByText('Send code'));
    });

    expect(flow.refreshStep).toHaveBeenCalledTimes(2);
    expect(flow.sendVendorMfaOtp).not.toHaveBeenCalled();
  });

  it('offers Try again when the first code could not be sent', async () => {
    flow.sendVendorMfaOtp
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({ id: 'kalshi_mfa_challenge', metadata: SMS });
    const screen = render();
    await settle();

    expect(jest.mocked(Alert.alert).mock.calls[0][1]).toBe(
      "Kalshi couldn't send your code right now. Try again in a few minutes.",
    );
    await act(async () => {
      dialogButtons()[1].onPress?.();
    });

    expect(flow.sendVendorMfaOtp).toHaveBeenCalledTimes(2);
    receiveMetadata(screen, SMS);
    expect(await screen.findByText(/ending in 0126/u)).toBeOnTheScreen();
  });

  it('leaves the flow from the code screen back button', async () => {
    const screen = render(SMS);
    await settle();

    fireEvent.press(
      screen.getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON),
    );

    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });

  it('leaves the flow from the send page back button', async () => {
    flow.sendVendorMfaOtp.mockRejectedValue(new Error('network down'));
    const screen = render();
    await settle();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));

    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });
});
