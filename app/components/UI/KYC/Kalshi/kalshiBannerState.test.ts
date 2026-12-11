import type { KycStepObject, KycStepStatus } from '@metamask/kyc-controller';
import {
  getKalshiBannerState,
  isKalshiStepUp,
  readKalshiStepUpRequired,
} from './kalshiBannerState';

const mockRefreshStep = jest.fn();
const mockVendors: Record<
  string,
  { step: KycStepObject; status: KycStepStatus; reasons?: readonly string[] }
> = {};

jest.mock('../../../../core/Engine', () => ({
  context: {
    VendorOnboardingController: {
      refreshStep: (...args: unknown[]) => mockRefreshStep(...args),
      get state() {
        return { vendors: mockVendors };
      },
    },
  },
}));
jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

describe('getKalshiBannerState', () => {
  it.each([
    [undefined, undefined, { state: 'getStarted' }],
    [null, undefined, { state: 'getStarted' }],
    ['none', [], { state: 'getStarted' }],
    ['pending', [], { state: 'verifying' }],
    ['approved', [], { state: 'verified' }],
    ['rejected', [], { state: 'cantVerify' }],
    ['rejected', ['document_expired'], { state: 'cantVerify' }],
    ['rejected', ['sanctions', 'compliance'], { state: 'cantVerify' }],
  ] as const)('maps status %s with reasons %s', (status, reasons, expected) => {
    expect(getKalshiBannerState(status, reasons)).toEqual(expected);
  });

  // kyc-api reports `none` until the review has a result, so the step says
  // whether the user hasn't started onboarding yet, is part way through, or
  // is waiting: `decision` with `none` is a relay still processing the review.
  it.each([
    [null, { state: 'getStarted' }],
    [{ id: 'mfa' }, { state: 'getStarted' }],
    [{ id: 'terms' }, { state: 'getStarted' }],
    [{ id: 'kalshi_email_link' }, { state: 'needMoreInfo' }],
    [{ id: 'kalshi_phone_link' }, { state: 'needMoreInfo' }],
    [{ id: 'kalshi_mfa_challenge' }, { state: 'needMoreInfo' }],
    [{ id: 'sumsub' }, { state: 'needMoreInfo' }],
    [{ id: 'error' }, { state: 'needMoreInfo' }],
    [{ id: 'decision' }, { state: 'verifying' }],
  ] as const)('maps status none at step %o', (step, expected) => {
    expect(getKalshiBannerState('none', [], step)).toEqual(expected);
  });

  it.each([
    [[], { state: 'retryOther' }],
    [undefined, { state: 'retryOther' }],
    [['other'], { state: 'retryOther' }],
    [['unknown_reason'], { state: 'retryOther' }],
    [['edd_required'], { state: 'retryEdd' }],
    [['document_required'], { state: 'retryDocumentRequired' }],
    [['selfie_required'], { state: 'retrySelfieRequired' }],
    [
      ['document_required', 'selfie_required'],
      { state: 'retryDocumentOrSelfieRequired' },
    ],
    [
      ['selfie_required', 'document_required'],
      { state: 'retryDocumentOrSelfieRequired' },
    ],
    [['poa_required'], { state: 'retryPoaRequired' }],
    [['document_resubmit'], { state: 'retryDocumentResubmit' }],
    [['selfie_resubmit'], { state: 'retrySelfieResubmit' }],
    [['poa_resubmit'], { state: 'retryPoaResubmit' }],
    [['invalid_phone'], { state: 'retryInvalidPhone' }],
    [['invalid_address'], { state: 'retryInvalidAddress' }],
    [['edd_required', 'poa_required'], { state: 'retryPoaRequired' }],
    [
      ['document_resubmit', 'selfie_resubmit'],
      { state: 'retryMultiple', reasonCount: 2 },
    ],
    [
      ['document_resubmit', 'selfie_resubmit', 'invalid_address'],
      { state: 'retryMultiple', reasonCount: 3 },
    ],
    [
      ['edd_required', 'document_resubmit', 'selfie_resubmit'],
      { state: 'retryMultiple', reasonCount: 2 },
    ],
    [
      ['document_resubmit', 'document_resubmit'],
      { state: 'retryDocumentResubmit' },
    ],
  ] as const)('maps retry status with reasons %s', (reasons, expected) => {
    expect(getKalshiBannerState('retry', reasons)).toEqual(expected);
  });
});

describe('readKalshiStepUpRequired', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const vendor of Object.keys(mockVendors)) {
      delete mockVendors[vendor];
    }
    mockRefreshStep.mockResolvedValue({ id: 'mfa' });
  });

  it('reads the step from kyc-api instead of trusting a cached answer', async () => {
    expect(mockVendors.kalshi).toBeUndefined();
    mockVendors.kalshi = {
      step: { id: 'mfa' },
      status: 'retry',
      reasons: ['edd_required', 'poa_required'],
    };

    await expect(readKalshiStepUpRequired()).resolves.toBe(true);
    expect(mockRefreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' });
  });

  it('answers no when the fresh step is not a step-up', async () => {
    mockVendors.kalshi = { step: { id: 'sumsub' }, status: 'pending' };

    await expect(readKalshiStepUpRequired()).resolves.toBe(false);
  });

  it('answers no when the read fails, without inventing a refusal', async () => {
    mockVendors.kalshi = { step: { id: 'mfa' }, status: 'retry' };
    mockRefreshStep.mockRejectedValue(new Error('offline'));

    await expect(readKalshiStepUpRequired()).resolves.toBe(false);
  });
});

describe('isKalshiStepUp', () => {
  it.each([
    ['retry', ['edd_required', 'poa_required'], true],
    ['retry', ['poa_required', 'edd_required'], true],
    ['retry', ['edd_required', 'edd_required'], false],
    ['retry', ['edd_required'], false],
    ['retry', ['poa_required', 'document_resubmit'], false],
    ['retry', undefined, false],
    ['pending', ['edd_required', 'poa_required'], false],
  ] as const)(
    'status %s with reasons %s is a step-up: %s',
    (status, reasons, expected) => {
      expect(isKalshiStepUp(status, reasons)).toBe(expected);
    },
  );
});
