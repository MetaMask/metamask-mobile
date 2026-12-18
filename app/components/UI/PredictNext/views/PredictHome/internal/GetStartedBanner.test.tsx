import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import type {
  KycStepObject,
  KycStepStatus,
  OnboardingVendorState,
} from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { strings } from '../../../../../../../locales/i18n';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { PredictNextRoutes } from '../../../navigation/routes';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { resetPredictAccountSetupForTesting } from '../../../analytics/accountSetup';
import { resetPredictSessionForTesting } from '../../../analytics/predictSession';
import type {
  KalshiActivationSetup,
  useKalshiActivationSetup,
} from '../../../walletActivation/useKalshiActivationSetup';
import type { KalshiActivationStatusRead } from '../../../walletActivation/useKalshiActivationStatus';
import { createEngineStateHarness } from '../../../../../../../tests/component-view/helpers/createEngineStateHarness';
import { KALSHI_BANNER_FIRST_READ_TIMEOUT_MS } from '../../../../KYC/Kalshi/kalshiBannerState';
import { GetStartedBanner } from './GetStartedBanner';

const mockNavigate = jest.fn();

let mockSetup: KalshiActivationSetup | undefined;

jest.mock('../../../walletActivation/useKalshiActivationSetup', () => ({
  useKalshiActivationSetup: (): ReturnType<typeof useKalshiActivationSetup> =>
    mockSetup
      ? { status: 'ready', setup: mockSetup }
      : { status: 'unavailable' },
}));

// The activation card's own behaviour is covered on its own; here only which
// card Home shows matters.
jest.mock('../../../walletActivation/KalshiWalletActivationCard', () => {
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    KalshiWalletActivationCard: () =>
      createElement(View, { testID: 'kalshi-wallet-activation-card' }),
  };
});

jest.mock('@react-navigation/native', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => ({ navigate: mockNavigate }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

const mockTrackEvent = jest.fn();

// The analytics seam is covered on its own; here only the card's own
// properties matter.
jest.mock('../../../analytics', () => ({
  ...jest.requireActual('../../../analytics'),
  usePredictAnalytics: () => ({
    trackEvent: mockTrackEvent,
    capture: jest.fn(),
  }),
}));

jest.mock('../../../../../../core/Engine', () => ({
  state: {},
  context: {
    VendorOnboardingController: { refreshStep: jest.fn(), state: undefined },
  },
}));

// The Rive hero needs a navigator and the native runtime.
jest.mock(
  '../../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation',
  () => () => null,
);

const refreshStep = Engine.context.VendorOnboardingController
  .refreshStep as unknown as jest.Mock;
const controller = Engine.context.VendorOnboardingController as unknown as {
  state?: {
    vendors: Record<
      string,
      { step: KycStepObject; status: KycStepStatus; reasons?: string[] }
    >;
  };
};

const runAction = (_: string, action: () => void) => action();
const mockGuard = jest.fn(runAction);

const activeStatus: KalshiActivationStatusRead = {
  status: 'active',
  source: 'focus',
  refresh: jest.fn(),
  confirmActive: jest.fn(),
};

const activationSetup: KalshiActivationSetup = {
  client: { activate: jest.fn(), getStatus: jest.fn() },
  walletAddress: '0xcDe7CE585799F1FCA8a37C7599935ea275819B9c',
  mode: {
    kind: 'demo',
    address: '0xcDe7CE585799F1FCA8a37C7599935ea275819B9c',
    network: 'base',
  },
};

const banner = (
  setupGuard = { guard: mockGuard },
  activationStatus: KalshiActivationStatusRead = activeStatus,
) => (
  <GetStartedBanner
    setupGuard={setupGuard}
    activationStatus={activationStatus}
  />
);

const ACTIVATION_CARD = 'kalshi-wallet-activation-card';

/** Home once kyc-api says the identity is verified, with `dismissed` closed. */
const renderVerified = (
  activationStatus: KalshiActivationStatusRead,
  dismissed: string[] = [],
) =>
  renderWithProvider(banner(undefined, activationStatus), {
    state: {
      banners: { dismissedBanners: dismissed },
      engine: {
        backgroundState: {
          VendorOnboardingController: {
            vendors: { kalshi: { status: 'approved', reasons: [] } },
          },
        },
      },
    },
  });

const render = (
  status?: KycStepStatus | null,
  reasons: string[] = [],
  step?: KycStepObject,
) =>
  renderWithProvider(banner(), {
    state: {
      engine: {
        backgroundState: {
          VendorOnboardingController: {
            vendors: status ? { kalshi: { status, reasons, step } } : {},
          },
        },
      },
    },
  });

const HIDDEN = { includeHiddenElements: true };
const copy = (key: string, field: 'title' | 'description' | 'action') =>
  strings(`predict_next.get_started_banner.${key}.${field}`);

type RenderedNode =
  | ReturnType<ReturnType<typeof renderWithProvider>['toJSON']>
  | string;

const visibleText = (node: RenderedNode): string[] => {
  if (node === null) {
    return [];
  }
  if (typeof node === 'string') {
    return [node];
  }
  if (Array.isArray(node)) {
    return node.flatMap(visibleText);
  }
  return (node.children ?? []).flatMap(visibleText);
};

const hangRead = () => {
  refreshStep.mockReturnValue(new Promise(() => undefined));
};

describe('GetStartedBanner', () => {
  afterEach(() => {
    jest.useRealTimers();
    refreshStep.mockReset();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    resetPredictAccountSetupForTesting();
    resetPredictSessionForTesting();
    controller.state = undefined;
    mockSetup = undefined;
    mockGuard.mockImplementation(runAction);
    refreshStep.mockResolvedValue({ id: 'terms' });
  });

  it('asks kyc-api for the step when it shows', async () => {
    render();

    await waitFor(() =>
      expect(refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
    // The card and its analytics both make the plain read, which the
    // controller joins to the one in flight: kyc-api is asked once.
    for (const call of refreshStep.mock.calls) {
      expect(call).toEqual([{ vendor: 'kalshi' }]);
    }
  });

  it('invites the user to get started when no session has started', async () => {
    const screen = render();

    expect(
      await screen.findByText(copy('get_started', 'title')),
    ).toBeOnTheScreen();
    // The action shows inside the row but stays out of the accessibility tree,
    // so the row is not announced as two buttons.
    expect(
      screen.getByText(copy('get_started', 'action'), HIDDEN),
    ).toBeOnTheScreen();
  });

  it('opens Kalshi onboarding from the get-started card', async () => {
    const screen = render();

    fireEvent.press(
      await screen.findByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    );

    expect(mockNavigate).toHaveBeenCalledWith(
      PredictNextRoutes.KALSHI_ONBOARDING,
    );
  });

  it('continues onboarding through the setup guard, which may hold it back', () => {
    mockGuard.mockImplementation(() => undefined);
    const screen = render('none', [], { id: 'kalshi_phone_link' });

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(mockGuard).toHaveBeenCalledWith('setup', expect.any(Function));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens nothing from the can-not-verify card, not even a support link', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const screen = render('rejected');

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(mockGuard).not.toHaveBeenCalled();
    expect(openURL).not.toHaveBeenCalled();
    openURL.mockRestore();
  });

  it('invites the user to get started when kyc-api reports no session', () => {
    const screen = render('none', [], { id: 'mfa' });

    expect(screen.getByText(copy('get_started', 'title'))).toBeOnTheScreen();
  });

  it('resumes onboarding from the need-more-info card', () => {
    const screen = render('none', [], { id: 'kalshi_phone_link' });

    expect(screen.getByText(copy('need_more_info', 'title'))).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(mockNavigate).toHaveBeenCalledWith(
      PredictNextRoutes.KALSHI_ONBOARDING,
    );
  });

  it.each([
    [
      ['edd_required', 'selfie_required'],
      'retry_step_up',
      { skipRetryScreen: true },
    ],
    [
      ['edd_required', 'document_resubmit'],
      'retry_step_up',
      { skipRetryScreen: true },
    ],
    [['document_required'], 'retry_identity', { skipRetryScreen: true }],
    [
      ['document_resubmit', 'selfie_resubmit'],
      'retry_identity',
      { skipRetryScreen: true },
    ],
    [['selfie_required'], 'retry_selfie', { skipRetryScreen: true }],
    [['invalid_address'], 'retry_details', { skipRetryScreen: true }],
    [['document_resubmit', 'invalid_address'], 'retry_list', undefined],
    [['other'], 'retry_generic', { skipRetryScreen: true }],
    [[], 'retry_generic', { skipRetryScreen: true }],
  ] as const)(
    'shows the retry banner for reasons %s and continues the onboarding',
    (reasons, copyKey, params) => {
      const screen = render('retry', [...reasons]);

      expect(screen.getByText(copy(copyKey, 'title'))).toBeOnTheScreen();
      expect(screen.getByText(copy(copyKey, 'description'))).toBeOnTheScreen();
      expect(
        screen.getByText(copy(copyKey, 'action'), HIDDEN),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
      ).toBeNull();

      fireEvent.press(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      );
      expect(mockNavigate.mock.calls).toEqual([
        params
          ? [PredictNextRoutes.KALSHI_ONBOARDING, params]
          : [PredictNextRoutes.KALSHI_ONBOARDING],
      ]);
    },
  );

  it('shows the step-up and retry banners in English', () => {
    const banners = [
      ['edd_required', 'selfie_required'],
      ['document_required'],
      ['selfie_required'],
      ['invalid_address'],
      [],
      ['document_resubmit', 'invalid_address'],
    ].map((reasons) => {
      const screen = render('retry', reasons);
      const text = visibleText(screen.toJSON());
      screen.unmount();
      return text;
    });

    expect(banners).toMatchInlineSnapshot(`
[
  [
    "Kalshi needs to confirm it’s still you",
    "Confirm your identity to keep trading. It takes a few minutes.",
    "Continue",
  ],
  [
    "One more step to verify",
    "Take a photo of your ID and a selfie to finish verifying.",
    "Continue",
  ],
  [
    "One more step to verify",
    "Take a quick selfie to finish verifying.",
    "Continue",
  ],
  [
    "Check your details",
    "Kalshi couldn’t verify some of your details. Check them and enter them again.",
    "Continue",
  ],
  [
    "Let’s finish verifying",
    "We need you to redo part of the check.",
    "Continue",
  ],
  [
    "Let’s fix a few things",
    "Kalshi needs a few things before you can finish verifying.",
    "Continue",
  ],
]
`);
  });

  it('shows the review as pending and static', () => {
    const screen = render('pending');

    expect(screen.getByText(copy('verifying', 'title'))).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    ).toBeNull();

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows the can-not-verify card as static regardless of failure code', () => {
    const screen = render('rejected', ['document_expired']);

    expect(screen.getByText(copy('cant_verify', 'title'))).toBeOnTheScreen();
    expect(
      screen.getByText(copy('cant_verify', 'description')),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it.each([undefined, 'none', 'retry', 'pending', 'rejected'] as const)(
    'never offers a close button (status %s)',
    async (status) => {
      const screen = render(status);

      expect(
        await screen.findByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
      ).toBeNull();
    },
  );

  it('offers no close button on the can-not-verify card', () => {
    const screen = render('rejected');

    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    ).toBeNull();
    expect(screen.getAllByText(/./).map((node) => node.props.children))
      .toMatchInlineSnapshot(`
      [
        "Kalshi couldn’t verify your identity",
        "You can’t trade prediction markets right now. Contact Kalshi support for help.",
      ]
    `);
  });

  it('shows the can-not-verify card despite a stored dismissal of it', () => {
    const screen = renderWithProvider(banner(), {
      state: {
        banners: { dismissedBanners: ['predict-kalshi-kyc-cantVerify'] },
        engine: {
          backgroundState: {
            VendorOnboardingController: {
              vendors: { kalshi: { status: 'rejected', reasons: [] } },
            },
          },
        },
      },
    });

    expect(
      screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    ).toBeNull();
  });

  it('confirms the identity is verified, without an action', () => {
    const screen = render('approved');

    expect(screen.getByText(copy('verified', 'title'))).toBeOnTheScreen();
    expect(screen.getByText(copy('verified', 'description'))).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('offers a close button on the verified card and hides it when closed', () => {
    const screen = render('approved');

    fireEvent.press(
      screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    );

    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    ).toBeNull();
  });

  it('keeps the closed verified card closed after the user leaves Home and comes back', () => {
    const firstVisit = render('approved');
    fireEvent.press(
      firstVisit.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    );
    const persistedState = firstVisit.store.getState();
    firstVisit.unmount();

    const secondVisit = renderWithProvider(banner(), { state: persistedState });

    expect(secondVisit.toJSON()).toBeNull();
  });

  it('shows a different state after an earlier one was closed', () => {
    const screen = renderWithProvider(banner(), {
      state: {
        banners: { dismissedBanners: ['predict-kalshi-kyc-cantVerify'] },
        engine: {
          backgroundState: {
            VendorOnboardingController: {
              vendors: {
                kalshi: { status: 'approved', reasons: [] },
              },
            },
          },
        },
      },
    });

    expect(screen.getByText(copy('verified', 'title'))).toBeOnTheScreen();
  });

  describe('while the payout wallet is not active', () => {
    const approvedStatus: KalshiActivationStatusRead = {
      ...activeStatus,
      status: 'approved',
    };

    it('replaces the verified card with the activation card', () => {
      mockSetup = activationSetup;

      const screen = renderVerified(approvedStatus);

      expect(screen.getByTestId(ACTIVATION_CARD)).toBeOnTheScreen();
      expect(
        screen.queryByText(copy('verified', 'title')),
      ).not.toBeOnTheScreen();
    });

    it('shows the activation card despite a stored dismissal of the verified card', () => {
      mockSetup = activationSetup;

      const screen = renderVerified(approvedStatus, [
        'predict-kalshi-kyc-verified',
      ]);

      expect(screen.getByTestId(ACTIVATION_CARD)).toBeOnTheScreen();
    });

    it('leaves the verified card alone until the setup is known', () => {
      const screen = renderVerified(approvedStatus);

      expect(screen.getByText(copy('verified', 'title'))).toBeOnTheScreen();
      expect(screen.queryByTestId(ACTIVATION_CARD)).not.toBeOnTheScreen();
    });

    it('shows the verified card once the wallet is active', () => {
      mockSetup = activationSetup;

      const screen = renderVerified(activeStatus);

      expect(screen.getByText(copy('verified', 'title'))).toBeOnTheScreen();
      expect(screen.queryByTestId(ACTIVATION_CARD)).not.toBeOnTheScreen();
    });

    it('still reports the verified card as prompted', async () => {
      mockSetup = activationSetup;
      renderVerified(approvedStatus);

      await waitFor(() =>
        expect(mockTrackEvent).toHaveBeenCalledWith(
          MetaMetricsEvents.PREDICT_ACCOUNT_SETUP,
          expect.objectContaining({
            status: 'prompted',
            banner_state: 'verified',
          }),
        ),
      );
    });
  });

  it('logs, and still shows, when kyc-api cannot be reached', async () => {
    refreshStep.mockRejectedValue(new Error('offline'));
    const screen = render();

    await waitFor(() => expect(Logger.error).toHaveBeenCalled());
    expect(
      await screen.findByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    ).toBeOnTheScreen();
  });

  describe('before kyc-api has ever answered on this device', () => {
    const loadingCard = (screen: ReturnType<typeof render>) => {
      const card = screen.getByTestId(
        PredictHomeTestIds.GET_STARTED_BANNER_LOADING,
      );
      return {
        role: card.props.accessibilityRole,
        label: card.props.accessibilityLabel,
      };
    };

    const pendingRead = () => {
      let answer: (step: KycStepObject) => void = () => undefined;
      refreshStep.mockReturnValue(
        new Promise<KycStepObject>((resolve) => {
          answer = resolve;
        }),
      );
      return (step: KycStepObject) => answer(step);
    };

    it('shows the placeholder while the first read is pending', () => {
      pendingRead();
      const screen = render();

      expect(loadingCard(screen)).toMatchInlineSnapshot(`
        {
          "label": "Checking your verification status",
          "role": "progressbar",
        }
      `);
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      ).toBeNull();
      expect(mockTrackEvent).not.toHaveBeenCalled();
    });

    it('keeps the placeholder after the read resolves until Redux holds the answer', async () => {
      const answer = pendingRead();
      const screen = render();

      controller.state = {
        vendors: {
          kalshi: { step: { id: 'decision' }, status: 'approved', reasons: [] },
        },
      };
      await act(async () => answer({ id: 'decision' }));

      expect(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_LOADING),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      ).toBeNull();
      expect(mockTrackEvent).not.toHaveBeenCalled();
    });

    it('keeps the placeholder past the timeout when the read saved its answer before the deadline', async () => {
      jest.useFakeTimers();
      const answer = pendingRead();
      const screen = render();

      controller.state = {
        vendors: {
          kalshi: { step: { id: 'decision' }, status: 'approved', reasons: [] },
        },
      };
      await act(async () => answer({ id: 'decision' }));
      act(() => {
        jest.advanceTimersByTime(KALSHI_BANNER_FIRST_READ_TIMEOUT_MS + 1);
      });

      expect(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_LOADING),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      ).toBeNull();
      expect(mockTrackEvent).not.toHaveBeenCalled();
    });

    it('reports only the answered card once Redux holds the answer', async () => {
      const answer = pendingRead();
      const screen = render();
      const kyc = createEngineStateHarness(
        screen.store,
        'VendorOnboardingController',
      );

      try {
        await act(async () => {
          kyc.publish({
            vendors: {
              kalshi: {
                step: { id: 'decision' },
                status: 'approved',
                reasons: [],
              } as unknown as OnboardingVendorState,
            },
          });
          answer({ id: 'decision' });
        });
      } finally {
        kyc.cleanup();
      }

      expect(
        await screen.findByText(copy('verified', 'title')),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_LOADING),
      ).toBeNull();
      await waitFor(() => expect(mockTrackEvent).toHaveBeenCalledTimes(1));
      expect(mockTrackEvent.mock.calls[0][1]).toMatchObject({
        status: 'prompted',
        banner_state: 'verified',
      });
    });

    it('falls back to the get-started card when the read fails', async () => {
      refreshStep.mockRejectedValue(new Error('offline'));
      const screen = render();

      expect(
        await screen.findByText(copy('get_started', 'title')),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_LOADING),
      ).toBeNull();
    });

    it('falls back to the get-started card, without reporting it, when the read hangs', () => {
      jest.useFakeTimers();
      hangRead();
      const screen = render();

      act(() => {
        jest.advanceTimersByTime(KALSHI_BANNER_FIRST_READ_TIMEOUT_MS - 1);
      });
      expect(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_LOADING),
      ).toBeOnTheScreen();

      act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(screen.getByText(copy('get_started', 'title'))).toBeOnTheScreen();
      expect(mockTrackEvent).not.toHaveBeenCalled();
    });

    it('shows a saved state straight away while the read runs', () => {
      hangRead();
      const screen = render('pending');

      expect(screen.getByText(copy('verifying', 'title'))).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_LOADING),
      ).toBeNull();
    });

    it('shows nothing for a user who closed the verified card', () => {
      hangRead();
      const screen = renderWithProvider(banner(), {
        state: {
          banners: { dismissedBanners: ['predict-kalshi-kyc-verified'] },
          engine: {
            backgroundState: { VendorOnboardingController: { vendors: {} } },
          },
        },
      });

      expect(screen.toJSON()).toBeNull();
    });
  });

  describe('Predict Account Setup', () => {
    const renderWithStep = (
      step?: KycStepObject['id'],
      status?: KycStepStatus | null,
      reasons: string[] = [],
    ) =>
      renderWithProvider(banner(), {
        state: {
          engine: {
            backgroundState: {
              VendorOnboardingController: {
                vendors:
                  step || status
                    ? {
                        kalshi: {
                          ...(step ? { step: { id: step } } : {}),
                          ...(status ? { status } : {}),
                          reasons,
                        },
                      }
                    : {},
              },
            },
          },
        },
      });

    const setupEvents = () =>
      mockTrackEvent.mock.calls.filter(
        ([event]) => event === MetaMetricsEvents.PREDICT_ACCOUNT_SETUP,
      );

    const setupEvent = (status: string) =>
      setupEvents().find(([, properties]) => properties.status === status)?.[1];

    it.each([
      [undefined, undefined, [], 'get_started'],
      ['mfa', 'none', [], 'get_started'],
      ['kalshi_phone_link', 'none', [], 'need_more_info'],
      ['sumsub', 'retry', ['document_resubmit'], 'need_more_info'],
      ['sumsub', 'retry', ['edd_required', 'selfie_required'], 'step_up'],
      ['mfa', 'retry', ['edd_required', 'document_required'], 'step_up'],
      ['decision', 'pending', [], 'verifying'],
      ['decision', 'rejected', [], 'cant_verify'],
      ['decision', 'approved', [], 'verified'],
    ] as const)(
      'reports the %s card shown once kyc-api answers as %s',
      async (step, status, reasons, bannerState) => {
        renderWithStep(step, status, [...reasons]);

        await waitFor(() => expect(setupEvent('prompted')).toBeDefined());
        expect(setupEvent('prompted')).toEqual({
          status: 'prompted',
          banner_state: bannerState,
          trigger_action: 'get_started_banner',
          kyc_flow_id: expect.any(String),
        });
      },
    );

    it('waits for Redux to hold the answer the controller has', async () => {
      // kyc-api answered a rejection; Redux still shows the earlier step,
      // so account_readiness would describe the old card.
      controller.state = {
        vendors: { kalshi: { step: { id: 'decision' }, status: 'rejected' } },
      };
      renderWithStep('mfa');

      await waitFor(() => expect(refreshStep).toHaveBeenCalled());
      await act(async () => undefined);

      expect(setupEvents()).toHaveLength(0);
    });

    it('waits for Redux to hold the reasons the controller has', async () => {
      // A SumSub retry kept its step and status, but kyc-api changed the
      // reasons. Redux still shows the earlier reasons, which would report
      // need_more_info before step_up.
      controller.state = {
        vendors: {
          kalshi: {
            step: { id: 'sumsub' },
            status: 'retry',
            reasons: ['edd_required', 'selfie_resubmit'],
          },
        },
      };
      renderWithStep('sumsub', 'retry', ['selfie_resubmit']);

      await waitFor(() => expect(refreshStep).toHaveBeenCalled());
      await act(async () => undefined);

      expect(setupEvents()).toHaveLength(0);
    });

    it('reports the card when the same reasons arrive in another order', async () => {
      controller.state = {
        vendors: {
          kalshi: {
            step: { id: 'sumsub' },
            status: 'retry',
            reasons: ['selfie_required', 'edd_required'],
          },
        },
      };
      renderWithStep('sumsub', 'retry', ['edd_required', 'selfie_required']);

      await waitFor(() => expect(setupEvent('prompted')).toBeDefined());
      expect(setupEvent('prompted')).toMatchObject({
        banner_state: 'step_up',
      });
    });

    it('does not report the card before kyc-api answers', async () => {
      refreshStep.mockReturnValue(new Promise(() => undefined));
      renderWithStep('mfa');

      await waitFor(() => expect(refreshStep).toHaveBeenCalled());
      expect(setupEvents()).toHaveLength(0);
    });

    it('reports the same card state once per visit', async () => {
      const first = renderWithStep('mfa');
      await waitFor(() => expect(setupEvent('prompted')).toBeDefined());
      first.unmount();

      renderWithStep('mfa');
      await waitFor(() => expect(refreshStep).toHaveBeenCalledTimes(4));

      expect(setupEvents()).toHaveLength(1);
    });

    it('reports a new card state with the same kyc_flow_id', async () => {
      const first = renderWithStep('mfa');
      await waitFor(() => expect(setupEvent('prompted')).toBeDefined());
      first.unmount();

      renderWithStep('decision', 'pending');

      await waitFor(() => expect(setupEvents()).toHaveLength(2));
      const [[, getStarted], [, verifying]] = setupEvents();
      expect(verifying.banner_state).toBe('verifying');
      expect(verifying.kyc_flow_id).toBe(getStarted.kyc_flow_id);
    });

    it('reports the tap that opens the onboarding, step-up included', () => {
      const screen = renderWithStep('mfa', 'retry', [
        'edd_required',
        'selfie_required',
      ]);

      fireEvent.press(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      );

      expect(setupEvent('started')).toEqual({
        status: 'started',
        banner_state: 'step_up',
        trigger_action: 'get_started_banner',
        kyc_flow_id: expect.any(String),
      });
    });

    it('does not report a start from the can-not-verify card, which is static', () => {
      const screen = renderWithStep('decision', 'rejected');

      fireEvent.press(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      );

      expect(setupEvent('started')).toBeUndefined();
    });

    it('reports the verified card closed', () => {
      const screen = renderWithStep('decision', 'approved');

      fireEvent.press(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
      );

      expect(setupEvent('dismissed')).toEqual({
        status: 'dismissed',
        banner_state: 'verified',
        trigger_action: 'get_started_banner',
        kyc_flow_id: expect.any(String),
      });
    });

    it.each([
      ['decision', 'approved', 'approved'],
      ['decision', 'pending', 'pending'],
      ['decision', 'rejected', 'not_approved'],
      // Left before a decision: no result.
      ['sumsub', 'none', undefined],
      ['sumsub', 'retry', undefined],
    ] as const)(
      'reports the return to Home at %s %s with kyc_result %s',
      async (step, status, kycResult) => {
        const left = renderWithStep('mfa');
        fireEvent.press(
          await left.findByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
        );
        const flowId = setupEvent('started')?.kyc_flow_id;
        left.unmount();

        renderWithStep(step, status);

        await waitFor(() => expect(setupEvent('returned')).toBeDefined());
        expect(setupEvent('returned')).toEqual({
          status: 'returned',
          trigger_action: 'get_started_banner',
          kyc_flow_id: flowId,
          kyc_result: kycResult,
        });
      },
    );

    it('reports the return with its own kyc_flow_id when the visit ended while away', async () => {
      const left = renderWithStep('mfa');
      fireEvent.press(
        await left.findByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      );
      const flowId = setupEvent('started')?.kyc_flow_id;
      left.unmount();
      // More than 30 minutes in the background on the onboarding.
      resetPredictSessionForTesting();

      renderWithStep('decision', 'pending');

      await waitFor(() => expect(setupEvent('returned')).toBeDefined());
      expect(setupEvent('returned')?.kyc_flow_id).toBe(flowId);
      // The new visit's prompt has its own id.
      await waitFor(() =>
        expect(
          setupEvents().find(
            ([, properties]) =>
              properties.status === 'prompted' &&
              properties.banner_state === 'verifying',
          )?.[1].kyc_flow_id,
        ).not.toBe(flowId),
      );
    });

    it('reports the return once, not on every later focus', async () => {
      const left = renderWithStep('mfa');
      fireEvent.press(
        await left.findByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      );
      left.unmount();
      const back = renderWithStep('decision', 'pending');
      await waitFor(() => expect(setupEvent('returned')).toBeDefined());
      back.unmount();

      renderWithStep('decision', 'pending');
      await waitFor(() => expect(refreshStep).toHaveBeenCalledTimes(6));

      expect(
        setupEvents().filter(
          ([, properties]) => properties.status === 'returned',
        ),
      ).toHaveLength(1);
    });

    it('never sends KYC reasons or identity details', async () => {
      const screen = renderWithStep('decision', 'approved');
      await waitFor(() => expect(setupEvent('prompted')).toBeDefined());
      fireEvent.press(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
      );

      for (const [, properties] of setupEvents()) {
        expect(Object.keys(properties).sort()).toEqual(
          expect.arrayContaining(['kyc_flow_id', 'status', 'trigger_action']),
        );
        expect(properties).not.toHaveProperty('reasons');
        expect(properties).not.toHaveProperty('failure_reason');
      }
    });
  });
});
