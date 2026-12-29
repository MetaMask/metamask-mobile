import React, { type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { act, renderHook } from '@testing-library/react-native';
import type { KycStepObject, KycStepStatus } from '@metamask/kyc-controller';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import StorageWrapper from '../../../../store/storage-wrapper';
import type { PredictConfiguredVenue } from '../implementation/types';
import {
  recordKalshiOnboardingRead,
  recordKalshiOnboardingStatus,
  resetKalshiOnboardingStatusForTesting,
} from '../accountReadiness';
import { resetLastPredictAccountReadinessForTesting } from './accountReadinessChange';
import { usePredictAccountReadinessTracking } from './usePredictAccountReadinessTracking';

const mockTrackEvent = jest.fn();

jest.mock('./usePredictAnalytics', () => ({
  usePredictAnalytics: () => ({ trackEvent: mockTrackEvent }),
}));

const getItemSync = StorageWrapper.getItemSync as jest.Mock;
const setItem = StorageWrapper.setItem as jest.Mock;

interface Kyc {
  step: KycStepObject | null;
  status: KycStepStatus | null;
}

/** A store whose Kalshi KYC step can change under the hook. */
const HD_KEYRING = {
  type: 'HD Key Tree',
  accounts: [],
  metadata: { id: 'keyring-1', name: '' },
};

const createStore = (initial?: Kyc) => {
  let kyc = initial;
  let keyring: typeof HD_KEYRING | undefined = HD_KEYRING;
  const listeners = new Set<() => void>();
  return {
    getState: () => ({
      engine: {
        backgroundState: {
          VendorOnboardingController: { vendors: kyc ? { kalshi: kyc } : {} },
          KeyringController: { keyrings: keyring ? [keyring] : [] },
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
    setKeyring: (next: typeof HD_KEYRING | undefined) => {
      keyring = next;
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
    render(createStore({ step: { id: 'terms' }, status: 'none' }));

    expect(readinessEvents()).toHaveLength(0);
    expect(stored).toBe('setup_required');
  });

  it('sends nothing when readiness is unchanged since the last report', () => {
    stored = 'setup_in_progress';

    render(createStore({ step: { id: 'sumsub' }, status: 'none' }));

    expect(readinessEvents()).toHaveLength(0);
  });

  it('sends a change made while Predict was closed on the next open', () => {
    stored = 'setup_in_progress';

    render(createStore({ step: { id: 'decision' }, status: 'rejected' }));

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
    const store = createStore({ step: { id: 'terms' }, status: 'none' });
    const { rerender } = render(store);

    act(() => store.setKyc({ step: { id: 'sumsub' }, status: 'none' }));
    rerender({});
    act(() => store.setKyc({ step: { id: 'sumsub' }, status: 'retry' }));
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
    const store = createStore({ step: { id: 'decision' }, status: 'approved' });
    render(store);

    act(() => recordKalshiOnboardingRead('keyring-1', 'reading'));
    act(() => recordKalshiOnboardingRead('keyring-1', 'failed'));

    expect(readinessEvents()).toHaveLength(0);

    act(() => recordKalshiOnboardingStatus('keyring-1', 'active'));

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
    render(createStore({ step: { id: 'decision' }, status: 'approved' }));

    act(() => recordKalshiOnboardingStatus('keyring-1', 'approved'));

    // Same readiness: approved is still in setup until the wallet is active.
    expect(readinessEvents()).toHaveLength(0);
  });

  it('starts over for another primary Secret Recovery Phrase', () => {
    const store = createStore({ step: { id: 'decision' }, status: 'rejected' });
    const { rerender } = render(store);
    expect(stored).toBe('ineligible');

    // Another wallet's phrase: its first readiness is stored, not a change.
    stored = null;
    getItemSync.mockReturnValue(null);
    act(() =>
      store.setKeyring({
        ...HD_KEYRING,
        metadata: { id: 'keyring-2', name: '' },
      }),
    );
    rerender({});

    expect(readinessEvents()).toHaveLength(0);
    expect(setItem).toHaveBeenLastCalledWith(
      'predict.account-readiness.kalshi.keyring-2',
      'ineligible',
    );
  });

  it('does not track without a primary keyring', () => {
    const store = createStore({ step: { id: 'decision' }, status: 'rejected' });
    store.setKeyring(undefined);

    render(store);

    expect(setItem).not.toHaveBeenCalled();
  });

  it('does not track Polymarket', () => {
    stored = 'setup_required';

    render(
      createStore({ step: { id: 'decision' }, status: 'rejected' }),
      'polymarket',
    );

    expect(readinessEvents()).toHaveLength(0);
    expect(setItem).not.toHaveBeenCalled();
  });
});
