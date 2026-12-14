import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';
import {
  getKalshiBannerState,
  type KalshiBannerState,
} from '../../KYC/Kalshi/kalshiBannerState';
import {
  claimPredictBannerPrompt,
  getPredictKycFlowId,
  getPredictKycResult,
  markPredictKycStarted,
  PREDICT_BANNER_STATE,
  resetPredictAccountSetupForTesting,
  takePredictKycReturn,
  type PredictKycResult,
} from './accountSetup';
import { resetPredictSessionForTesting } from './predictSession';

describe('getPredictKycResult', () => {
  it.each<[KycStep | null, KycStepStatus | null, PredictKycResult | undefined]>(
    [
      ['decision', 'approved', 'approved'],
      ['decision', 'rejected', 'not_approved'],
      ['decision', 'pending', 'pending'],
      ['decision', 'none', 'pending'],
      ['sumsub', 'retry', undefined],
      ['sumsub', 'none', undefined],
      ['kalshi_phone_link', 'none', undefined],
      ['terms', 'none', undefined],
      [null, null, undefined],
    ],
  )('step %s status %s is %s', (step, status, result) => {
    expect(getPredictKycResult(step && { id: step }, status)).toBe(result);
  });
});

describe('PREDICT_BANNER_STATE', () => {
  it.each<[KycStep | null, KycStepStatus | null, string[] | undefined, string]>(
    [
      [null, null, undefined, 'get_started'],
      [null, 'none', undefined, 'get_started'],
      ['mfa', 'none', undefined, 'get_started'],
      ['terms', 'none', undefined, 'get_started'],
      ['kalshi_phone_link', 'none', undefined, 'need_more_info'],
      ['sumsub', 'retry', ['document_resubmit'], 'need_more_info'],
      [
        'sumsub',
        'retry',
        ['document_resubmit', 'invalid_address'],
        'need_more_info',
      ],
      ['sumsub', 'retry', [], 'need_more_info'],
      ['sumsub', 'retry', ['edd_required', 'selfie_required'], 'step_up'],
      ['sumsub', 'retry', ['edd_required', 'document_required'], 'step_up'],
      ['sumsub', 'retry', ['edd_required', 'selfie_resubmit'], 'step_up'],
      ['sumsub', 'retry', ['edd_required', 'document_resubmit'], 'step_up'],
      ['sumsub', 'retry', ['edd_required'], 'step_up'],
      ['decision', 'none', undefined, 'verifying'],
      ['decision', 'pending', undefined, 'verifying'],
      ['decision', 'rejected', undefined, 'cant_verify'],
      ['decision', 'approved', undefined, 'verified'],
    ],
  )(
    'names the card at step %s for status %s reasons %s as %s',
    (step, status, reasons, name) => {
      expect(
        PREDICT_BANNER_STATE[
          getKalshiBannerState(status, reasons, step && { id: step })
        ],
      ).toBe(name);
    },
  );

  it('covers every card state', () => {
    const states: KalshiBannerState[] = [
      'getStarted',
      'needMoreInfo',
      'retryStepUp',
      'retryIdentity',
      'retrySelfie',
      'retryDetails',
      'retryGeneric',
      'retryList',
      'verifying',
      'cantVerify',
      'verified',
    ];
    expect(Object.keys(PREDICT_BANNER_STATE).sort()).toEqual(states.sort());
  });
});

describe('setup memory of a visit', () => {
  beforeEach(() => {
    resetPredictAccountSetupForTesting();
    resetPredictSessionForTesting();
  });

  it('keeps one kyc_flow_id for the visit', () => {
    expect(getPredictKycFlowId()).toBe(getPredictKycFlowId());
  });

  it('starts a new kyc_flow_id with a new visit', () => {
    const first = getPredictKycFlowId();
    resetPredictSessionForTesting();

    expect(getPredictKycFlowId()).not.toBe(first);
  });

  it('claims each card state once per visit', () => {
    expect(claimPredictBannerPrompt('get_started')).toBe(true);
    expect(claimPredictBannerPrompt('get_started')).toBe(false);
    expect(claimPredictBannerPrompt('verifying')).toBe(true);
  });

  it('prompts again in a new visit', () => {
    claimPredictBannerPrompt('get_started');
    resetPredictSessionForTesting();

    expect(claimPredictBannerPrompt('get_started')).toBe(true);
  });

  it('gives the return once, and none without a start', () => {
    expect(takePredictKycReturn()).toBeUndefined();

    markPredictKycStarted('step_up', 'flow-1');

    expect(takePredictKycReturn()).toEqual({
      bannerState: 'step_up',
      kycFlowId: 'flow-1',
    });
    expect(takePredictKycReturn()).toBeUndefined();
  });

  it('keeps the return and its kyc_flow_id when the visit ends while away', () => {
    const flowId = getPredictKycFlowId();
    markPredictKycStarted('get_started', flowId);

    // 30 minutes in the background on the onboarding end the visit.
    resetPredictSessionForTesting();

    expect(getPredictKycFlowId()).not.toBe(flowId);
    expect(takePredictKycReturn()).toEqual({
      bannerState: 'get_started',
      kycFlowId: flowId,
    });
  });
});
