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

  it('updates the approved KYC decision as the onboarding read changes', () => {
    const { result } = renderReadiness('kalshi' as PredictVenueId);

    expect(result.current).toEqual({ readiness: 'unknown', check: 'checking' });
    act(() => recordKalshiOnboardingRead('reading'));
    expect(result.current).toEqual({ readiness: 'unknown', check: 'checking' });
    act(() => recordKalshiOnboardingRead('failed'));
    expect(result.current).toEqual({ readiness: 'unknown', check: 'failed' });
    act(() => recordKalshiOnboardingRead('unavailable'));
    expect(result.current).toEqual({
      readiness: 'unknown',
      check: 'unavailable',
    });
    act(() => recordKalshiOnboardingStatus('approved'));
    expect(result.current).toEqual({
      readiness: 'setup_in_progress',
      check: 'settled',
    });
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
