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
    [undefined, undefined, 'getStarted'],
    [null, undefined, 'getStarted'],
    ['none', [], 'getStarted'],
    ['pending', [], 'verifying'],
    ['approved', [], 'verified'],
    ['rejected', [], 'cantVerify'],
    ['rejected', ['document_expired'], 'cantVerify'],
    ['rejected', ['sanctions', 'compliance'], 'cantVerify'],
  ] as const)('maps status %s with reasons %s', (status, reasons, expected) => {
    expect(getKalshiBannerState(status, reasons)).toBe(expected);
  });

  // kyc-api reports `none` until the review has a result, so the step says
  // whether the user hasn't started onboarding yet, is part way through, or
  // is waiting: `decision` with `none` is a relay still processing the review.
  it.each([
    [null, 'getStarted'],
    [{ id: 'mfa' }, 'getStarted'],
    [{ id: 'terms' }, 'getStarted'],
    [{ id: 'kalshi_email_link' }, 'needMoreInfo'],
    [{ id: 'kalshi_phone_link' }, 'needMoreInfo'],
    [{ id: 'kalshi_mfa_challenge' }, 'needMoreInfo'],
    [{ id: 'sumsub' }, 'needMoreInfo'],
    [{ id: 'error' }, 'needMoreInfo'],
    [{ id: 'decision' }, 'verifying'],
  ] as const)('maps status none at step %o', (step, expected) => {
    expect(getKalshiBannerState('none', [], step)).toBe(expected);
  });

  it.each([
    [[], 'retryGeneric'],
    [undefined, 'retryGeneric'],
    [['other'], 'retryGeneric'],
    [['unknown_reason'], 'retryGeneric'],
    [['poa_required'], 'retryGeneric'],
    [['document_required'], 'retryIdentity'],
    [['document_resubmit'], 'retryIdentity'],
    [['document_resubmit', 'selfie_resubmit'], 'retryIdentity'],
    [['selfie_required'], 'retrySelfie'],
    [['selfie_resubmit'], 'retrySelfie'],
    [['invalid_address'], 'retryDetails'],
    [['invalid_ssn'], 'retryDetails'],
    [['document_resubmit', 'invalid_address'], 'retryList'],
    [['edd_required'], 'retryStepUp'],
    [['edd_required', 'selfie_required'], 'retryStepUp'],
    [['edd_required', 'document_required'], 'retryStepUp'],
    [['edd_required', 'selfie_resubmit'], 'retryStepUp'],
    [['edd_required', 'document_resubmit'], 'retryStepUp'],
  ] as const)('maps retry status with reasons %s', (reasons, expected) => {
    expect(getKalshiBannerState('retry', reasons)).toBe(expected);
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
      reasons: ['edd_required', 'selfie_required'],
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
    ['retry', ['edd_required', 'selfie_required'], true],
    ['retry', ['document_required', 'edd_required'], true],
    ['retry', ['edd_required', 'selfie_resubmit'], true],
    ['retry', ['edd_required', 'document_resubmit'], true],
    ['retry', ['edd_required'], true],
    ['retry', ['selfie_required'], false],
    ['retry', ['document_resubmit', 'selfie_resubmit'], false],
    ['retry', [], false],
    ['retry', undefined, false],
    ['pending', ['edd_required', 'selfie_required'], false],
    ['approved', ['edd_required', 'selfie_required'], false],
  ] as const)(
    'status %s with reasons %s is a step-up: %s',
    (status, reasons, expected) => {
      expect(isKalshiStepUp(status, reasons)).toBe(expected);
    },
  );
});
