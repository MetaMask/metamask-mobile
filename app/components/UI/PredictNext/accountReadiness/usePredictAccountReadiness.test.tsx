import React, { type PropsWithChildren } from 'react';
import {
  act,
  renderHook,
  type RenderHookResult,
} from '@testing-library/react-native';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import type { PredictVenueId } from '../types';
import {
  recordKalshiOnboardingRead,
  recordKalshiOnboardingStatus,
  resetKalshiOnboardingStatusForTesting,
} from './accountReadiness';
import {
  usePredictAccountReadiness,
  type PredictAccountReadinessView,
} from './usePredictAccountReadiness';

const renderReadiness = (
  venue: PredictVenueId,
): RenderHookResult<PredictAccountReadinessView, undefined> => {
  const state = {
    engine: {
      backgroundState: {
        VendorOnboardingController: {
          vendors: { kalshi: { step: { id: 'decision' }, status: 'approved' } },
        },
      },
    },
  };
  const store = configureStore({ reducer: () => state });
  const wrapper = ({ children }: PropsWithChildren): React.JSX.Element => (
    <Provider store={store}>{children}</Provider>
  );
  return renderHook(() => usePredictAccountReadiness(venue), { wrapper });
};

describe('usePredictAccountReadiness', () => {
  beforeEach(resetKalshiOnboardingStatusForTesting);

  it('checks an approved KYC decision before any onboarding read', () => {
    const { result } = renderReadiness('kalshi' as PredictVenueId);

    expect(result.current).toEqual({ readiness: 'unknown', check: 'checking' });
  });

  it.each([
    ['reading', 'checking'],
    ['failed', 'failed'],
    ['unavailable', 'unavailable'],
  ] as const)(
    'maps a %s onboarding read of an approved KYC decision to a %s check',
    (read, check) => {
      recordKalshiOnboardingRead(read);

      const { result } = renderReadiness('kalshi' as PredictVenueId);

      expect(result.current).toEqual({ readiness: 'unknown', check });
    },
  );

  it.each([
    ['approved', 'setup_in_progress'],
    ['active', 'ready'],
  ] as const)(
    'settles an approved KYC decision read as %s to %s',
    (state, readiness) => {
      recordKalshiOnboardingStatus(state);

      const { result } = renderReadiness('kalshi' as PredictVenueId);

      expect(result.current).toEqual({ readiness, check: 'settled' });
    },
  );

  it('stays settled when a refresh fails after an approved read', () => {
    recordKalshiOnboardingStatus('approved');
    recordKalshiOnboardingRead('failed');

    const { result } = renderReadiness('kalshi' as PredictVenueId);

    expect(result.current).toEqual({
      readiness: 'setup_in_progress',
      check: 'settled',
    });
  });

  it('re-renders when the onboarding read records a new state', () => {
    const { result } = renderReadiness('kalshi' as PredictVenueId);

    act(() => recordKalshiOnboardingStatus('active'));

    expect(result.current).toEqual({ readiness: 'ready', check: 'settled' });
  });

  it('returns ready for another venue even when the Kalshi read failed', () => {
    recordKalshiOnboardingRead('failed');

    const { result } = renderReadiness('polymarket' as PredictVenueId);

    expect(result.current).toEqual({ readiness: 'ready', check: 'settled' });
  });

  it('stops checking when the completed read disagrees with approved KYC', () => {
    recordKalshiOnboardingStatus('kyc_review');

    const { result } = renderReadiness('kalshi' as PredictVenueId);

    expect(result.current).toEqual({
      readiness: 'unknown',
      check: 'unavailable',
    });
  });
});
