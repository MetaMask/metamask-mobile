import { act, fireEvent, waitFor } from '@testing-library/react-native';
import React from 'react';
import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';
import Engine from '../../../../core/Engine';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import KalshiOnboarding from './KalshiOnboarding';
import { KalshiOnboardingTestIds } from './KalshiOnboarding.testIds';

const mockGoBack = jest.fn();
const mockSetParams = jest.fn();
const mockUnsubscribe = jest.fn();
const mockAddListener = jest.fn<
  jest.Mock,
  [
    string,
    (event: {
      preventDefault: () => void;
      data: { action: { type: string } };
    }) => void,
  ]
>(() => mockUnsubscribe);
let mockRouteParams: { skipRetryScreen?: boolean } | undefined;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
    setParams: mockSetParams,
    addListener: mockAddListener,
  }),
  useRoute: () => ({ params: mockRouteParams }),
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
 * router handed it. A long press reports a submission, for pages that take
 * one. A page told when its code is checked also shows `<name>:verified`,
 * which reports the check, and one told it was reopened shows `reopened`.
 *
 * @param name - The text the stand-in shows.
 * @returns The module `jest.mock` replaces the page with.
 */
function mockPage(name: string) {
  const { createElement, Fragment } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) =>
      createElement(
        Fragment,
        null,
        createElement(
          Text,
          {
            onPress:
              props.onBack ?? props.onPrimary ?? props.onAction ?? props.onExit,
            onLongPress: props.onSubmitted,
          },
          [
            name,
            props.status,
            Array.isArray(props.reasons) && props.reasons.length > 0
              ? props.reasons.join(',')
              : undefined,
            props.skipRetryScreen === true ? 'skip' : undefined,
            props.reopened === true ? 'reopened' : undefined,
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
        props.onVerified
          ? createElement(
              Text,
              { onPress: props.onVerified },
              `${name}:verified`,
            )
          : null,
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
) =>
  renderWithProvider(<KalshiOnboarding />, {
    state: {
      engine: {
        backgroundState: {
          VendorOnboardingController: {
            vendors: step
              ? {
                  kalshi: {
                    step: { id: step },
                    status,
                    mfaCompleted,
                    reasons,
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
    mockRouteParams = undefined;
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

  it('shows the error page when kyc-api cannot be reached and no step is saved', async () => {
    refreshStep.mockRejectedValue(new Error('offline'));
    const screen = render();

    await waitFor(() => expect(screen.getByText('error')).toBeOnTheScreen());
    expect(screen.queryByTestId(KalshiOnboardingTestIds.LOADER)).toBeNull();
  });

  it('shows the error page when kyc-api cannot be reached even if a step is saved', async () => {
    refreshStep.mockRejectedValue(new Error('offline'));
    const screen = render('mfa');

    await waitFor(() => expect(screen.getByText('error')).toBeOnTheScreen());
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
    ['decision', 'retry', 'sumsub:retry'],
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

  describe('when the banner skips the retry screen', () => {
    beforeEach(() => {
      mockRouteParams = { skipRetryScreen: true };
    });

    it.each([
      ['sumsub', ['document_required'], 'sumsub:retry:document_required:skip'],
      [
        'sumsub',
        ['edd_required', 'selfie_required'],
        'sumsub:retry:edd_required,selfie_required:skip',
      ],
      ['sumsub', [], 'sumsub:retry:skip'],
      ['decision', ['invalid_address'], 'sumsub:retry:invalid_address:skip'],
    ] as const)(
      'tells SumSubStep to launch on the %s step for reasons %s',
      (step, reasons, page) => {
        const screen = render(step, 'retry', undefined, [...reasons]);

        expect(screen.getByText(page)).toBeOnTheScreen();
      },
    );

    it('keeps the retry screen when the reasons need more than one thing', () => {
      const screen = render('sumsub', 'retry', undefined, [
        'document_resubmit',
        'invalid_address',
      ]);

      expect(
        screen.getByText('sumsub:retry:document_resubmit,invalid_address'),
      ).toBeOnTheScreen();
    });

    it('still confirms with MFA first on a step-up', () => {
      const screen = render('mfa', 'retry', false, ['edd_required']);

      expect(screen.getByText('confirm:false')).toBeOnTheScreen();
    });

    it('stops skipping the retry screen once SumSub takes a submission', () => {
      const screen = render('sumsub', 'retry', undefined, [
        'document_required',
      ]);

      fireEvent(
        screen.getByText('sumsub:retry:document_required:skip'),
        'longPress',
      );

      expect(mockSetParams).toHaveBeenCalledWith({
        skipRetryScreen: undefined,
      });
    });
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
    ['kalshi_email_link', 'none', 'email'],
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

  describe('Back on the vendor MFA code', () => {
    it('goes to the email step instead of leaving the flow', () => {
      const screen = render('kalshi_mfa_challenge');

      fireEvent.press(screen.getByText('vendorMfa'));

      expect(screen.toJSON()).toMatchInlineSnapshot(`
        [
          <Text
            onPress={[Function]}
          >
            email:reopened
          </Text>,
          <Text
            onPress={[Function]}
          >
            email:verified
          </Text>,
        ]
      `);
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('leaves the flow from the email step it went back to', () => {
      const screen = render('kalshi_mfa_challenge');
      fireEvent.press(screen.getByText('vendorMfa'));

      fireEvent.press(screen.getByText('email:reopened'));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('shows the vendor MFA code again once the email code is checked', () => {
      const screen = render('kalshi_mfa_challenge');
      fireEvent.press(screen.getByText('vendorMfa'));

      fireEvent.press(screen.getByText('email:verified'));

      expect(screen.toJSON()).toMatchInlineSnapshot(`
        <Text
          onPress={[Function]}
        >
          vendorMfa
        </Text>
      `);
    });

    it.each(['GO_BACK', 'POP'])(
      'stops a %s on the vendor MFA code and shows the email step',
      (type) => {
        const screen = render('kalshi_mfa_challenge');
        const beforeRemove = mockAddListener.mock.calls.find(
          ([event]) => event === 'beforeRemove',
        )?.[1];
        const preventDefault = jest.fn();

        act(() =>
          beforeRemove?.({ preventDefault, data: { action: { type } } }),
        );

        expect(preventDefault).toHaveBeenCalledTimes(1);
        expect(mockGoBack).not.toHaveBeenCalled();
        expect(screen.getByText('email:reopened')).toBeOnTheScreen();
      },
    );

    it.each(['RESET', 'NAVIGATE', 'REPLACE'])(
      'lets a %s leave the vendor MFA code',
      (type) => {
        const screen = render('kalshi_mfa_challenge');
        const beforeRemove = mockAddListener.mock.calls.find(
          ([event]) => event === 'beforeRemove',
        )?.[1];
        const preventDefault = jest.fn();

        act(() =>
          beforeRemove?.({ preventDefault, data: { action: { type } } }),
        );

        expect(preventDefault).not.toHaveBeenCalled();
        expect(screen.getByText('vendorMfa')).toBeOnTheScreen();
      },
    );

    it('stops listening for system back once the email step is showing', () => {
      const screen = render('kalshi_mfa_challenge');

      fireEvent.press(screen.getByText('vendorMfa'));

      expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
      expect(screen.getByText('email:reopened')).toBeOnTheScreen();
    });

    it('does not intercept system back on any other step', () => {
      render('kalshi_phone_link');

      expect(mockAddListener).not.toHaveBeenCalledWith(
        'beforeRemove',
        expect.any(Function),
      );
    });
  });
});
