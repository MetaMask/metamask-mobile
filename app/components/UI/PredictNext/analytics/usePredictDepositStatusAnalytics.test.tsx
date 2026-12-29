import React, { type ReactNode } from 'react';
import { Provider } from 'react-redux';
import type { Store } from 'redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import Engine from '../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { RootState } from '../../../../reducers';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import { createMockUseAnalyticsHook } from '../../../../util/test/analyticsMock';
import { selectActiveVenue } from '../implementation/activeVenue';
import type { PredictDepositOperation } from '../types';
import { usePredictDepositStatusAnalytics } from './usePredictDepositStatusAnalytics';

jest.mock('../../../hooks/useAnalytics/useAnalytics');
jest.mock('../implementation/activeVenue', () => ({
  selectActiveVenue: jest.fn(),
}));
jest.mock('../../../../core/Engine', () => ({
  controllerMessenger: {
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  },
}));

const ADDRESS = '0x1111111111111111111111111111111111111111';
const TX_HASH = `0x${'ab'.repeat(32)}`;
const OPERATION_ID = '6f1c7a52-8f3e-4d8b-9c1e-2a4b5c6d7e8f';

const store = {
  getState: () => ({ engine: { backgroundState: {} } }) as unknown as RootState,
  subscribe: () => () => undefined,
  dispatch: jest.fn(),
} as unknown as Store;

const wrapper = ({ children }: { children: ReactNode }) => (
  <Provider store={store}>
    <QueryClientProvider client={new QueryClient()}>
      {children}
    </QueryClientProvider>
  </Provider>
);

describe('usePredictDepositStatusAnalytics', () => {
  const trackEvent = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(selectActiveVenue).mockReturnValue({
      status: 'ready',
      venue: 'kalshi',
      source: 'rollout',
    } as never);
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        trackEvent,
        createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
      }),
    );
  });

  it('sends each reported API status with its amount, never an address, hash or ID', () => {
    const { unmount } = renderHook(() => usePredictDepositStatusAnalytics(), {
      wrapper,
    });
    const [[eventName, listener]] = jest.mocked(
      Engine.controllerMessenger.subscribe,
    ).mock.calls as unknown as [
      string,
      (payload: { venueId: string; deposit: PredictDepositOperation }) => void,
    ][];
    expect(eventName).toBe('PredictFundingService:depositStatusReported');

    listener({
      venueId: 'kalshi',
      deposit: {
        operationId: OPERATION_ID,
        status: 'under_review',
        amount: '25.00',
        chainId: 8453,
        tokenContract: ADDRESS,
        depositAddress: ADDRESS,
        planExpiresAt: null,
        txHash: TX_HASH,
        createdAt: '2026-12-08T10:00:00.000Z',
        next: { kind: 'review', supportReference: OPERATION_ID },
      } as unknown as PredictDepositOperation,
    });

    expect(trackEvent).toHaveBeenCalledTimes(1);
    const [[event]] = trackEvent.mock.calls;
    expect(event.name).toBe(MetaMetricsEvents.PREDICT_DEPOSIT.category);
    expect(event.properties).toEqual(
      expect.objectContaining({
        status: 'under_review',
        amount_usd: 25,
        deposit_rail: 'base_usdc',
        venue: 'kalshi',
        predict_implementation: 'next',
      }),
    );
    const sent = JSON.stringify(event.properties).toLowerCase();
    for (const identifier of [ADDRESS, TX_HASH, OPERATION_ID]) {
      expect(sent).not.toContain(identifier.toLowerCase());
    }

    trackEvent.mockClear();
    listener({
      venueId: 'not-a-venue',
      deposit: { status: 'completed', amount: '1.00', chainId: 8453 } as never,
    });
    expect(trackEvent).not.toHaveBeenCalled();

    unmount();
    expect(Engine.controllerMessenger.unsubscribe).toHaveBeenCalledWith(
      'PredictFundingService:depositStatusReported',
      listener,
    );
  });
});
