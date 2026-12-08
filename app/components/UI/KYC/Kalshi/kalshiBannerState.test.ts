import type { KycStepObject, KycStepStatus } from '@metamask/kyc-controller';
import {
  getKalshiBannerState,
  readKalshiStepUpRequired,
} from './kalshiBannerState';

const mockRefreshStep = jest.fn();
const mockVendors: Record<
  string,
  { step: KycStepObject; status: KycStepStatus }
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
    ['terms', 'none', 'getStarted'],
    ['mfa', 'none', 'getStarted'],
    ['terms', 'retry', 'stepUp'],
    ['mfa', 'retry', 'stepUp'],
    ['error', 'none', 'needMoreInfo'],
    ['error', 'retry', 'stepUp'],
    ['kalshi_email_link', 'none', 'needMoreInfo'],
    ['kalshi_email_link', 'retry', 'stepUp'],
    ['kalshi_mfa_challenge', 'none', 'needMoreInfo'],
    ['kalshi_phone_link', 'none', 'needMoreInfo'],
    ['kalshi_phone_link', 'retry', 'stepUp'],
    ['sumsub', 'none', 'needMoreInfo'],
    ['sumsub', 'retry', 'stepUp'],
    ['decision', 'pending', 'verifying'],
    ['decision', 'none', 'verifying'],
    ['decision', 'retry', 'verifying'],
    ['decision', 'rejected', 'cantVerify'],
    ['decision', 'approved', 'verified'],
  ] as const)('maps step %s with status %s to %s', (step, status, expected) => {
    expect(getKalshiBannerState(step && { id: step }, status)).toBe(expected);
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
    mockVendors.kalshi = { step: { id: 'mfa' }, status: 'retry' };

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
