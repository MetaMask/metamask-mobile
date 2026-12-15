import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';
import StorageWrapper from '../../../../store/storage-wrapper';
import type { KalshiOnboardingState } from '../contracts/v1/onboarding';
import { getKalshiOnboardingStateFromKyc } from '../accountReadiness';
import {
  getKalshiReadinessReason,
  readLastPredictAccountReadiness,
  resetLastPredictAccountReadinessForTesting,
  writeLastPredictAccountReadiness,
  type PredictReadinessReason,
} from './accountReadinessChange';
import type { PredictAccountReadiness } from './sharedProperties';

describe('getKalshiReadinessReason', () => {
  it.each<
    [
      KycStep | null,
      KycStepStatus | null,
      KalshiOnboardingState | undefined,
      PredictAccountReadiness,
      PredictReadinessReason,
    ]
  >([
    ['decision', 'approved', 'approved', 'setup_in_progress', 'kyc_approved'],
    ['decision', 'approved', 'active', 'setup_in_progress', 'setup_completed'],
    [null, null, 'active', 'setup_in_progress', 'setup_completed'],
    [
      'decision',
      'rejected',
      'unsupported',
      'setup_in_progress',
      'kyc_rejected',
    ],
    ['decision', 'pending', 'kyc_review', 'setup_required', 'kyc_pending'],
    ['sumsub', 'none', 'kyc_pending', 'setup_required', 'kyc_pending'],
    // A step-up is in progress, not blocked.
    ['sumsub', 'retry', 'kyc_pending', 'unknown', 'kyc_pending'],
    [
      'kalshi_email_link',
      'none',
      'link_pending',
      'setup_required',
      'kyc_pending',
    ],
    ['error', 'none', 'inconsistent', 'setup_in_progress', 'mapping_broken'],
    ['terms', 'none', 'none', 'setup_in_progress', 'setup_cancelled'],
    ['terms', 'none', 'none', 'ineligible', 'eligibility_changed'],
  ])(
    'step %s status %s (%s) from %s is %s',
    (step, status, onboardingState, previous, reason) => {
      expect(
        getKalshiReadinessReason({
          step: step && { id: step },
          status,
          onboardingState,
          previous,
        }),
      ).toBe(reason);
    },
  );

  it('agrees with the readiness mapping on a step-up', () => {
    expect(getKalshiOnboardingStateFromKyc({ id: 'sumsub' }, 'retry')).toBe(
      'kyc_pending',
    );
  });
});

const OWNER = { venue: 'kalshi', keyringId: 'keyring-1' } as const;

describe('last reported readiness', () => {
  const getItemSync = StorageWrapper.getItemSync as jest.Mock;
  const setItem = StorageWrapper.setItem as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    resetLastPredictAccountReadinessForTesting();
    setItem.mockResolvedValue(undefined);
  });

  it('reads a stored readiness per Venue', () => {
    getItemSync.mockReturnValue('setup_in_progress');

    expect(readLastPredictAccountReadiness(OWNER)).toBe('setup_in_progress');
    expect(getItemSync).toHaveBeenCalledWith(
      'predict.account-readiness.kalshi.keyring-1',
    );
  });

  it('ignores a value outside the readiness list', () => {
    getItemSync.mockReturnValue('approved');

    expect(readLastPredictAccountReadiness(OWNER)).toBeUndefined();
  });

  it("reads this run's copy when storage is not readable (E2E builds)", () => {
    getItemSync.mockReturnValue(null);
    writeLastPredictAccountReadiness(OWNER, 'setup_required');

    expect(readLastPredictAccountReadiness(OWNER)).toBe('setup_required');
  });

  it('keeps each primary keyring apart', () => {
    getItemSync.mockReturnValue(null);
    writeLastPredictAccountReadiness(OWNER, 'ready');

    expect(
      readLastPredictAccountReadiness({
        venue: 'kalshi',
        keyringId: 'keyring-2',
      }),
    ).toBeUndefined();
  });

  it('is undefined when nothing was stored', () => {
    getItemSync.mockReturnValue(null);

    expect(readLastPredictAccountReadiness(OWNER)).toBeUndefined();
  });

  it('stores the readiness, and survives a failed write', async () => {
    setItem.mockRejectedValue(new Error('disk'));

    writeLastPredictAccountReadiness(OWNER, 'ready');

    expect(readLastPredictAccountReadiness(OWNER)).toBe('ready');
    expect(setItem).toHaveBeenCalledWith(
      'predict.account-readiness.kalshi.keyring-1',
      'ready',
    );
  });
});
