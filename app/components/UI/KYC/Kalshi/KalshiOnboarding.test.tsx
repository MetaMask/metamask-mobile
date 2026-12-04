import { act, fireEvent, waitFor } from '@testing-library/react-native';
import React from 'react';
import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';
import Engine from '../../../../core/Engine';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import KalshiOnboarding from './KalshiOnboarding';
import { KalshiOnboardingTestIds } from './KalshiOnboarding.testIds';

const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: { VendorOnboardingController: { refreshStep: jest.fn() } },
  },
}));

/**
 * A page stand-in that names itself and leaves through whichever exit the
 * router handed it.
 *
 * @param name - The text the stand-in shows.
 * @returns The module `jest.mock` replaces the page with.
 */
function mockPage(name: string) {
  const { createElement } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) =>
      createElement(
        Text,
        { onPress: props.onBack ?? props.onAction ?? props.onExit },
        props.mfaCompleted === undefined
          ? [name, props.status].filter(Boolean).join(':')
          : `${name}:${JSON.stringify(props.mfaCompleted)}`,
      ),
  };
}

jest.mock('./steps/MFAStep/MFAStep', () => mockPage('confirm'));
jest.mock('./steps/TermsStep/TermsStep', () => mockPage('terms'));
jest.mock('./steps/EmailLinkStep/EmailLinkStep', () => mockPage('email'));
jest.mock('./steps/PhoneLinkStep/PhoneLinkStep', () => mockPage('phone'));
jest.mock('./steps/SumSubStep/SumSubStep', () => mockPage('sumsub'));
jest.mock('./steps/WaitingStep/WaitingStep', () => mockPage('waiting'));
jest.mock('./steps/ErrorStep/ErrorStep', () => mockPage('error'));
jest.mock('../Views/Status/KycRejectedV2', () => mockPage('rejected'));
jest.mock('../Views/Status/IdentityVerifiedV2', () => mockPage('verified'));

const refreshStep = Engine.context.VendorOnboardingController
  .refreshStep as jest.Mock;

const render = (
  step?: KycStep,
  status: KycStepStatus = 'none',
  mfaCompleted = false,
) =>
  renderWithProvider(<KalshiOnboarding />, {
    state: {
      engine: {
        backgroundState: {
          VendorOnboardingController: {
            vendors: step ? { kalshi: { step, status, mfaCompleted } } : {},
          },
        },
      },
    },
  });

describe('KalshiOnboarding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    refreshStep.mockResolvedValue('terms');
  });

  it('asks kyc-api for the step when it opens and waits on a loader', async () => {
    const screen = render();

    await waitFor(() =>
      expect(refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
  });

  it('keeps the loader while the open refresh is still in flight', async () => {
    refreshStep.mockReturnValue(new Promise(() => undefined));
    const screen = render();

    await waitFor(() => expect(refreshStep).toHaveBeenCalled());
    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
    expect(screen.queryByText('error')).not.toBeOnTheScreen();
  });

  it('keeps the loader when the refresh resolves without a step in state', async () => {
    const screen = render();

    await waitFor(() => expect(refreshStep).toHaveBeenCalled());
    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
    expect(screen.queryByText('error')).not.toBeOnTheScreen();
  });

  it.each([
    ['an offline failure', new Error('offline')],
    [
      'a 401 failure',
      Object.assign(new Error('unauthorized'), { status: 401 }),
    ],
  ])(
    'shows the error page instead of the loader after %s with no saved step',
    async (_name, failure) => {
      refreshStep.mockRejectedValue(failure);
      const screen = render();

      expect(await screen.findByText('error')).toBeOnTheScreen();
      expect(
        screen.queryByTestId(KalshiOnboardingTestIds.LOADER),
      ).not.toBeOnTheScreen();
    },
  );

  it('keeps the saved step page when the refresh fails', async () => {
    refreshStep.mockRejectedValue(
      Object.assign(new Error('unauthorized'), { status: 401 }),
    );
    const screen = render('mfa');

    await waitFor(() => expect(refreshStep).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.getByText('confirm:false')).toBeOnTheScreen();
    expect(screen.queryByText('error')).not.toBeOnTheScreen();
  });

  it('keeps the saved step when kyc-api cannot be reached', async () => {
    refreshStep.mockRejectedValue(new Error('offline'));
    const screen = render('mfa');

    await waitFor(() => expect(refreshStep).toHaveBeenCalled());
    expect(screen.getByText('confirm:false')).toBeOnTheScreen();
  });

  it.each([
    ['mfa', 'none', 'confirm:false'],
    ['terms', 'none', 'terms'],
    ['kalshi_email_link', 'none', 'email'],
    ['kalshi_phone_link', 'none', 'phone'],
    ['sumsub', 'none', 'sumsub:none'],
    ['sumsub', 'retry', 'sumsub:retry'],
    ['decision', 'pending', 'waiting'],
    ['decision', 'rejected', 'rejected'],
    ['decision', 'approved', 'verified'],
    ['error', 'none', 'error'],
  ] as const)('shows the %s step (%s) on the %s page', (step, status, page) => {
    const screen = render(step, status);

    expect(screen.getByText(page)).toBeOnTheScreen();
  });

  it('tells the confirm page that kyc-api already recorded MFA', () => {
    const screen = render('mfa', 'none', true);

    expect(screen.getByText('confirm:true')).toBeOnTheScreen();
  });

  it.each([
    ['terms', 'none', 'terms'],
    ['decision', 'rejected', 'rejected'],
    ['decision', 'approved', 'verified'],
    ['error', 'none', 'error'],
  ] as const)('leaves the flow from the %s (%s) page', (step, status, page) => {
    const screen = render(step, status);

    fireEvent.press(screen.getByText(page));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('leaves the flow from the loader', () => {
    const screen = render();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});
