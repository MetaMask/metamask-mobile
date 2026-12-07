import React, { type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { act, renderHook } from '@testing-library/react-native';
import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import StorageWrapper from '../../../../store/storage-wrapper';
import type { PredictConfiguredVenue } from '../implementation/types';
import {
  recordKalshiOnboardingStatus,
  resetKalshiOnboardingStatusForTesting,
} from './accountReadiness';
import { resetLastPredictAccountReadinessForTesting } from './accountReadinessChange';
import { usePredictAccountReadinessTracking } from './usePredictAccountReadinessTracking';

const mockTrackEvent = jest.fn();

jest.mock('./usePredictAnalytics', () => ({
  usePredictAnalytics: () => ({ trackEvent: mockTrackEvent }),
}));

const getItemSync = StorageWrapper.getItemSync as jest.Mock;
const setItem = StorageWrapper.setItem as jest.Mock;

interface Kyc {
  step: KycStep | null;
  status: KycStepStatus | null;
}

/** A store whose Kalshi KYC step can change under the hook. */
const createStore = (initial?: Kyc) => {
  let kyc = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => ({
      engine: {
        backgroundState: {
          VendorOnboardingController: { vendors: kyc ? { kalshi: kyc } : {} },
        },
      },
    }),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispatch: jest.fn(),
    setKyc: (next: Kyc) => {
      kyc = next;
      listeners.forEach((listener) => listener());
    },
  };
};

const render = (
  store: ReturnType<typeof createStore>,
  venue: PredictConfiguredVenue = 'kalshi',
) =>
  renderHook(() => usePredictAccountReadinessTracking(venue), {
    wrapper: ({ children }: { children: ReactNode }) => (
      // The hook reads only the KYC slice of the store.
      <Provider store={store as never}>{children}</Provider>
    ),
  });

const readinessEvents = () =>
  mockTrackEvent.mock.calls.filter(
    ([event]) => event === MetaMetricsEvents.PREDICT_ACCOUNT_READINESS_CHANGED,
  );

describe('usePredictAccountReadinessTracking', () => {
  let stored: string | null;

  beforeEach(() => {
    jest.clearAllMocks();
    resetKalshiOnboardingStatusForTesting();
    resetLastPredictAccountReadinessForTesting();
    stored = null;
    getItemSync.mockImplementation(() => stored);
    setItem.mockImplementation(async (_key: string, value: string) => {
      stored = value;
    });
  });

  it('only stores the first readiness it sees', () => {
    render(createStore({ step: 'terms', status: 'none' }));

    expect(readinessEvents()).toHaveLength(0);
    expect(stored).toBe('setup_required');
  });

  it('sends nothing when readiness is unchanged since the last report', () => {
    stored = 'setup_in_progress';

    render(createStore({ step: 'sumsub', status: 'none' }));

    expect(readinessEvents()).toHaveLength(0);
  });

  it('sends a change made while Predict was closed on the next open', () => {
    stored = 'setup_in_progress';

    render(createStore({ step: 'decision', status: 'rejected' }));

    expect(readinessEvents()).toEqual([
      [
        MetaMetricsEvents.PREDICT_ACCOUNT_READINESS_CHANGED,
        {
          venue: 'kalshi',
          previous_readiness: 'setup_in_progress',
          new_readiness: 'ineligible',
          readiness_reason: 'kyc_rejected',
          venue_onboarding_state: 'unsupported',
        },
      ],
    ]);
    expect(stored).toBe('ineligible');
  });

  it('sends each change once while Predict is open', () => {
    stored = 'setup_required';
    const store = createStore({ step: 'terms', status: 'none' });
    const { rerender } = render(store);

    act(() => store.setKyc({ step: 'sumsub', status: 'none' }));
    rerender({});
    act(() => store.setKyc({ step: 'sumsub', status: 'retry' }));
    rerender({});

    // A step-up keeps the user in progress: no second change.
    expect(readinessEvents()).toHaveLength(1);
    expect(readinessEvents()[0][1]).toEqual(
      expect.objectContaining({
        previous_readiness: 'setup_required',
        new_readiness: 'setup_in_progress',
        readiness_reason: 'kyc_pending',
        venue_onboarding_state: 'kyc_pending',
      }),
    );
  });

  it('waits for the onboarding read before reporting an approved KYC', () => {
    stored = 'setup_in_progress';
    const store = createStore({ step: 'decision', status: 'approved' });
    render(store);

    expect(readinessEvents()).toHaveLength(0);

    act(() => recordKalshiOnboardingStatus('active'));

    expect(readinessEvents()).toEqual([
      [
        MetaMetricsEvents.PREDICT_ACCOUNT_READINESS_CHANGED,
        expect.objectContaining({
          previous_readiness: 'setup_in_progress',
          new_readiness: 'ready',
          readiness_reason: 'setup_completed',
          venue_onboarding_state: 'active',
        }),
      ],
    ]);
  });

  it('sends nothing when KYC is approved but the wallet is not active yet', () => {
    stored = 'setup_in_progress';
    render(createStore({ step: 'decision', status: 'approved' }));

    act(() => recordKalshiOnboardingStatus('approved'));

    // Same readiness: approved is still in setup until the wallet is active.
    expect(readinessEvents()).toHaveLength(0);
  });

  it('does not track Polymarket', () => {
    stored = 'setup_required';

    render(createStore({ step: 'decision', status: 'rejected' }), 'polymarket');

    expect(readinessEvents()).toHaveLength(0);
    expect(setItem).not.toHaveBeenCalled();
  });
});
