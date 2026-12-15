import '../../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import type {
  KycStep,
  KycStepStatus,
  OnboardingVendorState,
} from '@metamask/kyc-controller';
import { createEngineStateHarness } from '../../../../../../tests/component-view/helpers/createEngineStateHarness';
import { configurePredictNextFeeds } from '../../../../../../tests/component-view/fixtures/predictNext';
import { renderPredictRoot } from '../../../../../../tests/component-view/renderers/predictNext';
import { initialStatePredict } from '../../../../../../tests/component-view/presets/predict';
import Engine from '../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { updateBgState } from '../../../../../core/redux/slices/engine';
import { analytics } from '../../../../../util/analytics/analytics';
import { KalshiOtpLayoutSelectorsIDs } from '../../../KYC/Kalshi/KalshiOtpLayout';
import type { PredictConfig } from '../../config/predictConfig';
import { resetKalshiOnboardingStatusForTesting } from '../../accountReadiness';
import { resetLastPredictAccountReadinessForTesting } from '../../analytics/accountReadinessChange';
import { resetPredictAccountSetupForTesting } from '../../analytics/accountSetup';
import { resetPredictSessionForTesting } from '../../analytics/predictSession';
import { PredictHomeTestIds } from './PredictHome.testIds';

const KALSHI_ONLY: PredictConfig = {
  enabled: true,
  venues: { polymarket: { enabled: false }, kalshi: { enabled: true } },
  venueSelection: { enabled: false },
};

const refreshStep = Engine.context.VendorOnboardingController
  .refreshStep as unknown as jest.Mock;

/** The real Predict root on the PredictNext Home, at a Kalshi KYC step. */
const renderHomeAt = (
  step: KycStep,
  status: KycStepStatus | null,
  reasons: string[] = [],
) =>
  renderPredictRoot({
    predictConfig: KALSHI_ONLY,
    state: initialStatePredict()
      .withRemoteFeatureFlags({ predictConfig: KALSHI_ONLY })
      .withOverrides({
        engine: {
          backgroundState: {
            PredictVenueController: {
              venueSelectionPreference: null,
              lastActiveVenue: null,
              sessionDefault: { venue: 'kalshi', source: 'geolocation' },
            },
            VendorOnboardingController: {
              vendors: { kalshi: { step: { id: step }, status, reasons } },
            },
          },
        },
      })
      .build(),
  });

const setupEvents = (trackEvent: jest.SpyInstance) =>
  trackEvent.mock.calls
    .map(([event]) => event)
    .filter(
      (event) =>
        event.name === MetaMetricsEvents.PREDICT_ACCOUNT_SETUP.category,
    );

const engine = Engine as unknown as { state: Record<string, unknown> };
const originalEngineState = engine.state;

describe('PredictHome verification card analytics', () => {
  beforeEach(() => {
    configurePredictNextFeeds();
    // Analytics memory is process-wide: each case starts with none.
    resetPredictAccountSetupForTesting();
    resetPredictSessionForTesting();
    resetKalshiOnboardingStatusForTesting();
    resetLastPredictAccountReadinessForTesting();
    refreshStep.mockReset().mockResolvedValue(null);
  });

  afterEach(() => {
    engine.state = originalEngineState;
    jest.restoreAllMocks();
  });

  // The banner has shown the wrong state before: the event names the card
  // rendered, and its account_readiness comes from the one shared mapping.
  it.each([
    ['terms', null, 'get_started', 'setup_required', []],
    ['mfa', 'none', 'get_started', 'setup_required', []],
    ['kalshi_phone_link', 'none', 'need_more_info', 'setup_in_progress', []],
    [
      'sumsub',
      'retry',
      'step_up',
      'setup_in_progress',
      ['edd_required', 'selfie_required'],
    ],
    ['decision', 'pending', 'verifying', 'setup_in_progress', []],
    ['decision', 'rejected', 'cant_verify', 'ineligible', []],
    // Approved KYC without Predict's onboarding read cannot tell setup from ready.
    ['decision', 'approved', 'verified', 'unknown', []],
  ] as const)(
    'reports the card at %s %s as %s with account_readiness %s',
    async (step, status, bannerState, readiness, reasons) => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      const view = renderHomeAt(step, status, [...reasons]);
      await view.findByTestId(PredictHomeTestIds.GET_STARTED_BANNER);

      await waitFor(() => expect(setupEvents(trackEvent)).toHaveLength(1));
      expect(setupEvents(trackEvent)[0].properties).toEqual(
        expect.objectContaining({
          status: 'prompted',
          banner_state: bannerState,
          trigger_action: 'get_started_banner',
          kyc_flow_id: expect.any(String),
          account_readiness: readiness,
          predict_component: 'get_started_banner',
          predict_screen: 'predict_home',
          venue: 'kalshi',
          predict_implementation: 'next',
        }),
      );
    },
  );

  it('moves the card to verified when the controller decides, without Home reading kyc-api again', async () => {
    const view = renderHomeAt('decision', 'pending');
    await view.findByText('Verifying your identity');
    const focusReads = refreshStep.mock.calls.length;

    // The controller's own decision poll saved the approval.
    await act(async () => {
      engine.state = {
        ...engine.state,
        VendorOnboardingController: {
          vendors: { kalshi: { step: { id: 'decision' }, status: 'approved' } },
        },
      };
      view.store.dispatch(updateBgState({ key: 'VendorOnboardingController' }));
    });

    await waitFor(() =>
      expect(view.getByText('Identity verified')).toBeOnTheScreen(),
    );
    expect(view.queryByText('Verifying your identity')).not.toBeOnTheScreen();
    expect(refreshStep).toHaveBeenCalledTimes(focusReads);
  });

  it('reports the tap into the KYC onboarding with the prompt kyc_flow_id', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderHomeAt('terms', null);
    await waitFor(() => expect(setupEvents(trackEvent)).toHaveLength(1));

    fireEvent.press(view.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));

    const [prompted, started] = setupEvents(trackEvent);
    expect(started.properties).toEqual(
      expect.objectContaining({
        status: 'started',
        banner_state: 'get_started',
        kyc_flow_id: prompted.properties.kyc_flow_id,
        account_readiness: 'setup_required',
      }),
    );
  });

  it('reports the return from the onboarding with the decision the user came back to, once', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderHomeAt('kalshi_phone_link', 'none');
    await waitFor(() => expect(setupEvents(trackEvent)).toHaveLength(1));

    fireEvent.press(view.getByTestId(PredictHomeTestIds.GET_STARTED_BANNER));
    // The phone step of the KYC onboarding.
    await view.findByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON);
    // kyc-api decided while the user was away; Home's read on focus says so.
    refreshStep.mockImplementation(async () => {
      engine.state = {
        ...engine.state,
        VendorOnboardingController: {
          vendors: { kalshi: { step: { id: 'decision' }, status: 'pending' } },
        },
      };
      view.store.dispatch(updateBgState({ key: 'VendorOnboardingController' }));
      return 'decision';
    });
    await act(async () => {
      fireEvent.press(
        view.getByTestId(KalshiOtpLayoutSelectorsIDs.BACK_BUTTON),
      );
    });
    await view.findByTestId(PredictHomeTestIds.GET_STARTED_BANNER);

    await waitFor(() => expect(setupEvents(trackEvent)).toHaveLength(4));
    const [prompted, started, returned, promptedAgain] =
      setupEvents(trackEvent);
    expect(started.properties.status).toBe('started');
    expect(returned.properties).toEqual(
      expect.objectContaining({
        status: 'returned',
        kyc_result: 'pending',
        kyc_flow_id: prompted.properties.kyc_flow_id,
        account_readiness: 'setup_in_progress',
      }),
    );
    expect(returned.properties).not.toHaveProperty('banner_state');
    // The card changed state in the same visit: a new prompt, same flow.
    expect(promptedAgain.properties).toEqual(
      expect.objectContaining({
        status: 'prompted',
        banner_state: 'verifying',
        kyc_flow_id: prompted.properties.kyc_flow_id,
      }),
    );
  });

  it('holds the card with a placeholder until kyc-api first answers, reporting only the card', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    let answer: (step: string) => void = () => undefined;
    refreshStep.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const view = renderHomeAt('terms', null);

    await view.findByTestId(PredictHomeTestIds.GET_STARTED_BANNER_LOADING);
    expect(
      view.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
    ).not.toBeOnTheScreen();

    const kyc = createEngineStateHarness(
      view.store,
      'VendorOnboardingController',
    );
    const onboardingState =
      view.store.getState().engine.backgroundState.VendorOnboardingController;
    try {
      await act(async () => {
        kyc.publish({
          ...onboardingState,
          vendors: {
            kalshi: {
              step: { id: 'decision' },
              status: 'pending',
              reasons: [],
            } as unknown as OnboardingVendorState,
          },
        });
        answer('decision');
      });
    } finally {
      kyc.cleanup();
    }

    await waitFor(() =>
      expect(view.getByText('Verifying your identity')).toBeOnTheScreen(),
    );
    expect(
      view.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER_LOADING),
    ).not.toBeOnTheScreen();
    await waitFor(() => expect(setupEvents(trackEvent)).toHaveLength(1));
    expect(setupEvents(trackEvent)[0].properties).toEqual(
      expect.objectContaining({
        status: 'prompted',
        banner_state: 'verifying',
      }),
    );
  });
});
