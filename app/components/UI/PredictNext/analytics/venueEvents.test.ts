import type { RootState } from '../../../../reducers';
import { PredictError, PredictErrorCode } from '../errors';
import type { PredictVenueId } from '../types';
import {
  describeBlockedAction,
  selectAccountNotEnabledReason,
  toPredictAnalyticsVenue,
} from './venueEvents';

const kycState = (step: string | undefined, status: string | null = null) =>
  ({
    engine: {
      backgroundState: {
        VendorOnboardingController: {
          vendors: step ? { kalshi: { step: { id: step }, status } } : {},
        },
      },
    },
  }) as unknown as RootState;

describe('toPredictAnalyticsVenue', () => {
  it('keeps a Venue the schema allows and drops any other', () => {
    expect(toPredictAnalyticsVenue('kalshi')).toBe('kalshi');
    expect(toPredictAnalyticsVenue('polymarket')).toBe('polymarket');
    expect(
      toPredictAnalyticsVenue('another' as PredictVenueId),
    ).toBeUndefined();
  });
});

describe('selectAccountNotEnabledReason', () => {
  it.each([
    ['terms', null, 'kyc_required'],
    ['mfa', null, 'kyc_required'],
    ['kalshi_email_link', null, 'kyc_required'],
    ['sumsub', 'pending', 'kyc_required'],
    ['decision', 'pending', 'kyc_pending'],
    ['decision', 'rejected', 'kyc_rejected'],
    ['decision', 'approved', 'account_not_enabled'],
    ['error', null, 'account_not_enabled'],
    [undefined, null, 'account_not_enabled'],
  ])('reads KYC step %s (%s) as %s', (step, status, reason) => {
    expect(
      selectAccountNotEnabledReason(kycState(step, status), 'kalshi'),
    ).toBe(reason);
  });

  it('keeps account_not_enabled for a Venue without KYC', () => {
    expect(
      selectAccountNotEnabledReason(kycState('sumsub'), 'polymarket'),
    ).toBe('account_not_enabled');
  });
});

describe('describeBlockedAction', () => {
  const describe_ = (error: unknown, state = kycState(undefined)) =>
    describeBlockedAction({
      error,
      venue: 'kalshi',
      state,
      attemptedAction: 'buy',
      resolutionOffered: 'retry',
    });

  it.each([
    [PredictErrorCode.GEO_BLOCKED, 'geo_blocked'],
    [PredictErrorCode.VENUE_UNAVAILABLE, 'venue_unavailable'],
    [PredictErrorCode.INSUFFICIENT_BALANCE, 'insufficient_balance'],
    [PredictErrorCode.APP_UPDATE_REQUIRED, 'app_update_required'],
    [PredictErrorCode.VENUE_SIGNING_REFUSED, 'signing_refused'],
    [PredictErrorCode.DEPOSIT_IN_PROGRESS, 'deposit_in_progress'],
    [PredictErrorCode.UNAUTHENTICATED, 'unauthenticated'],
    [PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED, 'account_not_enabled'],
  ])('reports %s as block_reason %s', (code, reason) => {
    expect(describe_(PredictError.from(code))).toEqual({
      block_reason: reason,
      error_code: code,
      attempted_action: 'buy',
      resolution_offered: 'retry',
    });
  });

  it('takes an account-not-enabled reason from KYC and keeps the product code', () => {
    expect(
      describe_(
        PredictError.from(PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED),
        kycState('decision', 'rejected'),
      ),
    ).toMatchObject({
      block_reason: 'kyc_rejected',
      error_code: PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED,
    });
  });

  it.each([
    PredictErrorCode.NETWORK_ERROR,
    PredictErrorCode.MARKET_NOT_TRADEABLE,
    PredictErrorCode.PREVIEW_EXPIRED,
    PredictErrorCode.UNKNOWN,
  ])('sends nothing for %s, a failure rather than a block', (code) => {
    expect(describe_(PredictError.from(code))).toBeUndefined();
  });

  it('sends nothing for an error that is not a product error', () => {
    expect(describe_(new Error('boom'))).toBeUndefined();
  });
});
