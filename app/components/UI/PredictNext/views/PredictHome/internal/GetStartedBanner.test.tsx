import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import type {
  KycStep,
  KycStepObject,
  KycStepStatus,
} from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { strings } from '../../../../../../../locales/i18n';
import { METAMASK_SUPPORT_URL } from '../../../../../../constants/urls';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { PredictNextRoutes } from '../../../navigation/routes';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { resetPredictAccountSetupForTesting } from '../../../analytics/accountSetup';
import { resetPredictSessionForTesting } from '../../../analytics/predictSession';
import { GetStartedBanner } from './GetStartedBanner';

const mockNavigate = jest.fn();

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
    vendors: Record<string, { step: KycStepObject; status: KycStepStatus }>;
  };
};

const runAction = (_: string, action: () => void) => action();
const mockGuard = jest.fn(runAction);

const render = (step?: KycStep | null, status: KycStepStatus | null = 'none') =>
  renderWithProvider(<GetStartedBanner setupGuard={{ guard: mockGuard }} />, {
    state: {
      engine: {
        backgroundState: {
          VendorOnboardingController: {
            vendors: step ? { kalshi: { step: { id: step }, status } } : {},
          },
        },
      },
    },
  });

const copy = (key: string, field: 'title' | 'description' | 'action') =>
  strings(`predict_next.get_started_banner.${key}.${field}`);

describe('GetStartedBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetPredictAccountSetupForTesting();
    resetPredictSessionForTesting();
    controller.state = undefined;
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

  it('invites the user to get started when no session has started', () => {
    const screen = render();

    expect(screen.getByText(copy('get_started', 'title'))).toBeOnTheScreen();
    expect(screen.getByText(copy('get_started', 'action'))).toBeOnTheScreen();
  });

  it('opens Kalshi onboarding from the get-started card', () => {
    const screen = render();

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(mockNavigate).toHaveBeenCalledWith(
      PredictNextRoutes.KALSHI_ONBOARDING,
    );
  });

  it('continues onboarding through the setup guard, which may hold it back', () => {
    mockGuard.mockImplementation(() => undefined);
    const screen = render('mfa');

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(mockGuard).toHaveBeenCalledWith('setup', expect.any(Function));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('does not guard the support link of the can-not-verify card', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const screen = render('decision', 'rejected');

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(mockGuard).not.toHaveBeenCalled();
    openURL.mockRestore();
  });

  it('resumes onboarding from the need-more-info card', () => {
    const screen = render('kalshi_phone_link');

    expect(screen.getByText(copy('need_more_info', 'title'))).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(mockNavigate).toHaveBeenCalledWith(
      PredictNextRoutes.KALSHI_ONBOARDING,
    );
  });

  it('asks for more info when Kalshi wants another identity check', () => {
    const screen = render('sumsub', 'retry');

    expect(screen.getByText(copy('step_up', 'title'))).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    ).toBeNull();
  });

  it('shows the review as pending and static', () => {
    const screen = render('decision', 'pending');

    expect(screen.getByText(copy('verifying', 'title'))).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    ).toBeNull();

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens support from the can-not-verify card', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const screen = render('decision', 'rejected');

    expect(screen.getByText(copy('cant_verify', 'title'))).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    expect(openURL).toHaveBeenCalledWith(METAMASK_SUPPORT_URL);
    expect(mockNavigate).not.toHaveBeenCalled();
    openURL.mockRestore();
  });

  it.each([undefined, 'none', 'retry', 'pending'] as const)(
    'never offers a close button (status %s)',
    (status) => {
      const screen = render(status ? 'sumsub' : undefined, status);

      expect(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
      ).toBeNull();
    },
  );

  it('offers a close button on the can-not-verify card and hides it when closed', () => {
    const screen = render('decision', 'rejected');

    fireEvent.press(
      screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    );

    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    ).toBeNull();
  });

  it('confirms the identity is verified, without an action', () => {
    const screen = render('decision', 'approved');

    expect(screen.getByText(copy('verified', 'title'))).toBeOnTheScreen();
    expect(screen.getByText(copy('verified', 'description'))).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('offers a close button on the verified card and hides it when closed', () => {
    const screen = render('decision', 'approved');

    fireEvent.press(
      screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
    );

    expect(
      screen.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    ).toBeNull();
  });

  it.each(['rejected', 'approved'] as const)(
    'keeps the closed card closed after the user leaves Home and comes back (status %s)',
    (status) => {
      const firstVisit = render('decision', status);
      fireEvent.press(
        firstVisit.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
      );
      const persistedState = firstVisit.store.getState();
      firstVisit.unmount();

      const secondVisit = renderWithProvider(
        <GetStartedBanner setupGuard={{ guard: mockGuard }} />,
        { state: persistedState },
      );

      expect(secondVisit.toJSON()).toBeNull();
    },
  );

  it('shows a different state after an earlier one was closed', () => {
    const screen = renderWithProvider(
      <GetStartedBanner setupGuard={{ guard: mockGuard }} />,
      {
        state: {
          banners: { dismissedBanners: ['predict-kalshi-kyc-cantVerify'] },
          engine: {
            backgroundState: {
              VendorOnboardingController: {
                vendors: {
                  kalshi: { step: { id: 'decision' }, status: 'approved' },
                },
              },
            },
          },
        },
      },
    );

    expect(screen.getByText(copy('verified', 'title'))).toBeOnTheScreen();
  });

  it('logs, and still shows, when kyc-api cannot be reached', async () => {
    refreshStep.mockRejectedValue(new Error('offline'));
    const screen = render();

    await waitFor(() => expect(Logger.error).toHaveBeenCalled());
    expect(
      screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    ).toBeOnTheScreen();
  });

  describe('Predict Account Setup', () => {
    const setupEvents = () =>
      mockTrackEvent.mock.calls.filter(
        ([event]) => event === MetaMetricsEvents.PREDICT_ACCOUNT_SETUP,
      );

    const setupEvent = (status: string) =>
      setupEvents().find(([, properties]) => properties.status === status)?.[1];

    it.each([
      [undefined, 'none', 'get_started'],
      ['kalshi_phone_link', 'none', 'need_more_info'],
      ['sumsub', 'retry', 'step_up'],
      ['decision', 'pending', 'verifying'],
      ['decision', 'rejected', 'cant_verify'],
      ['decision', 'approved', 'verified'],
    ] as const)(
      'reports the %s card shown once kyc-api answers as %s',
      async (step, status, bannerState) => {
        render(step, status);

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
      render('mfa');

      await waitFor(() => expect(refreshStep).toHaveBeenCalled());
      await act(async () => undefined);

      expect(setupEvents()).toHaveLength(0);
    });

    it('does not report the card before kyc-api answers', async () => {
      refreshStep.mockReturnValue(new Promise(() => undefined));
      render('mfa');

      await waitFor(() => expect(refreshStep).toHaveBeenCalled());
      expect(setupEvents()).toHaveLength(0);
    });

    it('reports the same card state once per visit', async () => {
      const first = render('mfa');
      await waitFor(() => expect(setupEvent('prompted')).toBeDefined());
      first.unmount();

      render('mfa');
      await waitFor(() => expect(refreshStep).toHaveBeenCalledTimes(4));

      expect(setupEvents()).toHaveLength(1);
    });

    it('reports a new card state with the same kyc_flow_id', async () => {
      const first = render('mfa');
      await waitFor(() => expect(setupEvent('prompted')).toBeDefined());
      first.unmount();

      render('decision', 'pending');

      await waitFor(() => expect(setupEvents()).toHaveLength(2));
      const [[, getStarted], [, verifying]] = setupEvents();
      expect(verifying.banner_state).toBe('verifying');
      expect(verifying.kyc_flow_id).toBe(getStarted.kyc_flow_id);
    });

    it('reports the tap that opens the onboarding, step-up included', () => {
      const screen = render('sumsub', 'retry');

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

    it('does not report a start from the can-not-verify card, which opens support', () => {
      const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
      const screen = render('decision', 'rejected');

      fireEvent.press(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
      );

      expect(setupEvent('started')).toBeUndefined();
      openURL.mockRestore();
    });

    it.each([
      ['rejected', 'cant_verify'],
      ['approved', 'verified'],
    ] as const)('reports the %s card closed', (status, bannerState) => {
      const screen = render('decision', status);

      fireEvent.press(
        screen.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER_DISMISS),
      );

      expect(setupEvent('dismissed')).toEqual({
        status: 'dismissed',
        banner_state: bannerState,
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
        const left = render('mfa');
        fireEvent.press(
          left.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
        );
        const flowId = setupEvent('started')?.kyc_flow_id;
        left.unmount();

        render(step, status);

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
      const left = render('mfa');
      fireEvent.press(left.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
      const flowId = setupEvent('started')?.kyc_flow_id;
      left.unmount();
      // More than 30 minutes in the background on the onboarding.
      resetPredictSessionForTesting();

      render('decision', 'pending');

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
      const left = render('mfa');
      fireEvent.press(left.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
      left.unmount();
      const back = render('decision', 'pending');
      await waitFor(() => expect(setupEvent('returned')).toBeDefined());
      back.unmount();

      render('decision', 'pending');
      await waitFor(() => expect(refreshStep).toHaveBeenCalledTimes(6));

      expect(
        setupEvents().filter(
          ([, properties]) => properties.status === 'returned',
        ),
      ).toHaveLength(1);
    });

    it('never sends KYC reasons or identity details', async () => {
      const screen = render('decision', 'rejected');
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
