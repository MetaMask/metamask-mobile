import React from 'react';
import type { KycStepObject } from '@metamask/kyc-controller';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../../core/Engine';
import { MfaFlowError } from '../../../../../../util/identity/mfa/engine/errors';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { createKalshiMfaSession } from '../../hooks/useKalshiMfa';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import MFAStep from './MFAStep';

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
    context: {
      VendorOnboardingController: {
        refreshStep: jest.fn(),
        recordMfaCompleted: jest.fn(),
        startSession: jest.fn(),
      },
    },
  },
}));

const flow = Engine.context.VendorOnboardingController as unknown as Record<
  string,
  jest.Mock
>;

const render = (
  mfaCompleted = false,
  mfaSession = createKalshiMfaSession(),
) => {
  const onBack = jest.fn();
  return {
    mfaSession,
    onBack,
    ...renderWithProvider(
      <MFAStep
        mfaSession={mfaSession}
        mfaCompleted={mfaCompleted}
        onBack={onBack}
      />,
    ),
  };
};

const confirm = (screen: ReturnType<typeof render>) =>
  fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

describe('MFAStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    flow.recordMfaCompleted.mockResolvedValue({ id: 'terms' });
    flow.startSession.mockResolvedValue({ id: 'terms' });
    mockVerifyOrEnroll.mockResolvedValue({
      token: { accessToken: 'aal2' },
      credentials: [{ type: 'email_otp', email: 'ann@example.com' }],
    });
  });

  it('records that MFA is done without opening a session', async () => {
    render();

    await waitFor(() =>
      expect(flow.recordMfaCompleted).toHaveBeenCalledWith({
        vendor: 'kalshi',
      }),
    );
    expect(flow.startSession).not.toHaveBeenCalled();
  });

  it('keeps the MFA token and the verified email for the email page', async () => {
    const screen = render();

    await waitFor(() => expect(flow.recordMfaCompleted).toHaveBeenCalled());
    expect(screen.mfaSession.getToken()).toBe('aal2');
    expect(screen.mfaSession.getEmail()).toBe('ann@example.com');
  });

  it('stays on the loader once kyc-api moved on to the terms', async () => {
    let resolveMfa: (step: KycStepObject) => void = () => undefined;
    flow.recordMfaCompleted.mockReturnValue(
      new Promise((resolve) => {
        resolveMfa = resolve;
      }),
    );
    const screen = render();

    expect(
      await screen.findByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();

    await act(async () => {
      resolveMfa({ id: 'terms' });
    });

    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Confirm with MetaMask')).toBeNull();
  });

  it('stays on the fox while the step read is in flight after MFA is recorded', async () => {
    let resolveStep: (step: KycStepObject) => void = () => undefined;
    flow.recordMfaCompleted.mockReturnValue(
      new Promise((resolve) => {
        resolveStep = resolve;
      }),
    );
    const screen = render();
    await waitFor(() => expect(flow.recordMfaCompleted).toHaveBeenCalled());

    screen.rerender(
      <MFAStep
        mfaSession={screen.mfaSession}
        mfaCompleted
        onBack={screen.onBack}
      />,
    );

    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/MetaMask confirmed you/u)).toBeNull();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeNull();

    await act(async () => {
      resolveStep({ id: 'terms' });
    });
  });

  it('stays on the fox after kyc-api moved on until the router shows the next page', async () => {
    let resolveStep: (step: KycStepObject) => void = () => undefined;
    flow.recordMfaCompleted.mockReturnValue(
      new Promise((resolve) => {
        resolveStep = resolve;
      }),
    );
    const screen = render();
    await waitFor(() => expect(flow.recordMfaCompleted).toHaveBeenCalled());
    screen.rerender(
      <MFAStep
        mfaSession={screen.mfaSession}
        mfaCompleted
        onBack={screen.onBack}
      />,
    );

    await act(async () => {
      resolveStep({ id: 'terms' });
    });

    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeNull();
  });

  it('stays on the fox after resuming the session until the router shows the next page', async () => {
    let resolveSession: (step: KycStepObject) => void = () => undefined;
    flow.recordMfaCompleted.mockResolvedValue({ id: 'mfa' });
    flow.startSession.mockReturnValue(
      new Promise((resolve) => {
        resolveSession = resolve;
      }),
    );
    const screen = render(true);
    confirm(screen);
    await waitFor(() => expect(flow.startSession).toHaveBeenCalled());

    await act(async () => {
      resolveSession({ id: 'kalshi_email_link' });
    });

    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.PRIMARY)).toBeNull();
  });

  it('says MFA is done and retries the step without asking again', async () => {
    flow.recordMfaCompleted.mockResolvedValue({ id: 'mfa' });
    flow.startSession.mockResolvedValue({ id: 'mfa' });
    const screen = render(true);
    expect(
      screen.getByText('MetaMask confirmed you. Continue to the terms.'),
    ).toBeOnTheScreen();

    confirm(screen);

    expect(await screen.findByText(/setup didn’t move on/u)).toBeOnTheScreen();
    expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
    expect(flow.recordMfaCompleted).toHaveBeenCalledTimes(1);
    expect(flow.startSession).toHaveBeenCalledTimes(1);
  });

  it('does not ask MetaMask again after a confirm that stayed on MFA', async () => {
    flow.recordMfaCompleted.mockResolvedValue({ id: 'mfa' });
    flow.startSession.mockResolvedValue({ id: 'mfa' });
    const screen = render();

    expect(await screen.findByText(/setup didn’t move on/u)).toBeOnTheScreen();
    confirm(screen);

    await waitFor(() =>
      expect(flow.recordMfaCompleted).toHaveBeenCalledTimes(2),
    );
    expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
  });

  it('resumes the open session when kyc-api still asks for MFA', async () => {
    flow.recordMfaCompleted.mockResolvedValue({ id: 'mfa' });
    flow.startSession.mockResolvedValue({ id: 'kalshi_phone_link' });
    const screen = render(true);

    confirm(screen);

    await waitFor(() =>
      expect(flow.startSession).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
    expect(mockVerifyOrEnroll).not.toHaveBeenCalled();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.ERROR)).toBeNull();
  });

  it('drops the MFA token once it resumes the open session', async () => {
    flow.recordMfaCompleted.mockResolvedValue({ id: 'mfa' });
    flow.startSession.mockResolvedValue({ id: 'kalshi_email_link' });
    const screen = render();

    await waitFor(() =>
      expect(flow.startSession).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );

    // The email page then sends the code itself instead of expecting the
    // session start to have sent one.
    await waitFor(() => expect(screen.mfaSession.getToken()).toBeUndefined());
    expect(screen.mfaSession.getEmail()).toBe('ann@example.com');
  });

  it('shows the error and the confirm button again when recording MFA fails', async () => {
    flow.recordMfaCompleted.mockRejectedValueOnce(
      new Error('kyc-api is unavailable'),
    );
    const screen = render();

    expect(await screen.findByText('kyc-api is unavailable')).toBeOnTheScreen();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.LOADER)).toBeNull();
    expect(
      screen.getByTestId(KalshiOnboardingTestIds.PRIMARY),
    ).toBeOnTheScreen();
  });

  it('says so when MetaMask returns no token', async () => {
    mockVerifyOrEnroll.mockResolvedValue({});
    const screen = render();

    expect(
      await screen.findByText(/MetaMask couldn’t confirm your email/u),
    ).toBeOnTheScreen();
    expect(flow.recordMfaCompleted).not.toHaveBeenCalled();
  });

  it('leaves the flow when the user cancels MFA', async () => {
    mockVerifyOrEnroll.mockRejectedValue(new MfaFlowError('flow_cancelled'));
    const screen = render();

    await waitFor(() => expect(screen.onBack).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId(KalshiOnboardingTestIds.ERROR)).toBeNull();
    expect(flow.recordMfaCompleted).not.toHaveBeenCalled();
  });

  it('does not leave again when MFA is cancelled after the step is gone', async () => {
    let rejectMfa: (error: unknown) => void = () => undefined;
    mockVerifyOrEnroll.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectMfa = reject;
      }),
    );
    const screen = render();

    await waitFor(() => expect(mockVerifyOrEnroll).toHaveBeenCalled());
    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));
    screen.unmount();

    await act(async () => {
      rejectMfa(new MfaFlowError('flow_cancelled'));
    });

    expect(screen.onBack).toHaveBeenCalledTimes(1);
    expect(flow.recordMfaCompleted).not.toHaveBeenCalled();
  });
});
