import { fireEvent, waitFor } from '@testing-library/react-native';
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
        {
          onPress:
            props.onBack ?? props.onPrimary ?? props.onAction ?? props.onExit,
        },
        [
          name,
          props.status,
          Array.isArray(props.reasons) && props.reasons.length > 0
            ? props.reasons.join(',')
            : undefined,
          props.mfaCompleted === undefined
            ? undefined
            : JSON.stringify(props.mfaCompleted),
          props.metadata === undefined
            ? undefined
            : JSON.stringify(props.metadata),
        ]
          .filter(Boolean)
          .join(':'),
      ),
  };
}

jest.mock('./steps/MFAStep/MFAStep', () => mockPage('confirm'));
jest.mock('./steps/TermsStep/TermsStep', () => mockPage('terms'));
jest.mock('./steps/EmailLinkStep/EmailLinkStep', () => mockPage('email'));
jest.mock('./steps/PhoneLinkStep/PhoneLinkStep', () => mockPage('phone'));
jest.mock('./steps/VendorMfaStep/VendorMfaStep', () => mockPage('vendorMfa'));
jest.mock('./steps/SumSubStep/SumSubStep', () => mockPage('sumsub'));
jest.mock('./steps/WaitingStep/WaitingStep', () => mockPage('waiting'));
jest.mock('./steps/ErrorStep/ErrorStep', () => mockPage('error'));
jest.mock('./components/KalshiStatusScreen', () => mockPage('rejected'));
jest.mock('../Views/Status/IdentityVerifiedV2', () => mockPage('verified'));

const refreshStep = Engine.context.VendorOnboardingController
  .refreshStep as jest.Mock;

const render = (
  step?: KycStep,
  status: KycStepStatus = 'none',
  mfaCompleted = false,
  reasons: string[] = [],
  stepReadFailed = false,
) =>
  renderWithProvider(<KalshiOnboarding />, {
    state: {
      engine: {
        backgroundState: {
          VendorOnboardingController: {
            vendors:
              step || stepReadFailed
                ? {
                    kalshi: {
                      step: step ? { id: step } : null,
                      status,
                      mfaCompleted,
                      reasons,
                      stepReadFailed,
                    },
                  }
                : {},
          },
        },
      },
    },
  });

describe('KalshiOnboarding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    refreshStep.mockResolvedValue({ id: 'terms' });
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

  it('keeps the saved step when kyc-api cannot be reached', async () => {
    refreshStep.mockRejectedValue(new Error('offline'));
    const screen = render('mfa');

    await waitFor(() => expect(refreshStep).toHaveBeenCalled());
    expect(screen.getByText('confirm:false')).toBeOnTheScreen();
  });

  it('shows the error page when stepReadFailed is true and no step is saved', () => {
    const screen = render(undefined, 'none', false, [], true);

    expect(screen.getByText('error')).toBeOnTheScreen();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.LOADER)).toBeNull();
  });

  it('shows the error page when stepReadFailed is true even if a step is saved', () => {
    const screen = render('mfa', 'none', false, [], true);

    expect(screen.getByText('error')).toBeOnTheScreen();
  });

  it.each([
    ['mfa', 'none', 'confirm:false'],
    ['terms', 'none', 'terms'],
    ['kalshi_email_link', 'none', 'email'],
    ['kalshi_mfa_challenge', 'none', 'vendorMfa'],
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

  it('passes retry reasons to SumSubStep', () => {
    const screen = render('sumsub', 'retry', false, ['document_required']);

    expect(
      screen.getByText('sumsub:retry:document_required'),
    ).toBeOnTheScreen();
  });

  it("hands the vendor MFA page its step's metadata", () => {
    const screen = renderWithProvider(<KalshiOnboarding />, {
      state: {
        engine: {
          backgroundState: {
            VendorOnboardingController: {
              vendors: {
                kalshi: {
                  step: {
                    id: 'kalshi_mfa_challenge',
                    metadata: { method: 'sms', hint: '0126' },
                  },
                  status: 'none',
                  mfaCompleted: false,
                },
              },
            },
          },
        },
      },
    });

    expect(
      screen.getByText('vendorMfa:{"method":"sms","hint":"0126"}'),
    ).toBeOnTheScreen();
  });

  it('tells the confirm page that kyc-api already recorded MFA', () => {
    const screen = render('mfa', 'none', true);

    expect(screen.getByText('confirm:true')).toBeOnTheScreen();
  });

  it.each([
    ['terms', 'none', 'terms'],
    ['kalshi_mfa_challenge', 'none', 'vendorMfa'],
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
