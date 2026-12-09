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
    [undefined, 'getStarted'],
    [null, 'getStarted'],
    ['none', 'needMoreInfo'],
    ['retry', 'stepUp'],
    ['pending', 'verifying'],
    ['approved', 'verified'],
    ['rejected', 'cantVerify'],
  ] as const)('maps status %s to %s', (status, expected) => {
    expect(getKalshiBannerState(status)).toBe(expected);
  });
});
