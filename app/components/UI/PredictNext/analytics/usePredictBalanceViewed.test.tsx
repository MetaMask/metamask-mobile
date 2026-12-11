import { renderHook } from '@testing-library/react-native';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { PredictAmount } from '../types';
import { usePredictAnalytics } from './usePredictAnalytics';
import {
  usePredictBalanceViewed,
  type UsePredictBalanceViewedOptions,
} from './usePredictBalanceViewed';

jest.mock('./usePredictAnalytics', () => ({
  usePredictAnalytics: jest.fn(),
}));

const trackEvent = jest.fn();

const render = (initial: UsePredictBalanceViewedOptions) =>
  renderHook(
    (props: UsePredictBalanceViewedOptions) => usePredictBalanceViewed(props),
    { initialProps: initial },
  );

describe('usePredictBalanceViewed', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(usePredictAnalytics)
      .mockReturnValue({ trackEvent, capture: jest.fn(), restore: jest.fn() });
  });

  it('waits for the read in flight instead of sending the cached balance', () => {
    const view = render({
      availableBalance: '996.36' as PredictAmount,
      isFetching: true,
      hasOpenPositions: true,
    });
    expect(trackEvent).not.toHaveBeenCalled();

    view.rerender({
      availableBalance: '997.36' as PredictAmount,
      isFetching: false,
      hasOpenPositions: true,
    });

    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(trackEvent).toHaveBeenCalledWith(
      MetaMetricsEvents.PREDICT_BALANCE_VIEWED,
      { balance_usd: 997.36, has_open_positions: true },
    );
  });

  it('sends once per mount, whatever later reads answer', () => {
    const view = render({
      availableBalance: '10.00' as PredictAmount,
      isFetching: false,
      hasOpenPositions: false,
    });
    view.rerender({
      availableBalance: '10.00' as PredictAmount,
      isFetching: true,
      hasOpenPositions: false,
    });
    view.rerender({
      availableBalance: '12.00' as PredictAmount,
      isFetching: false,
      hasOpenPositions: false,
    });

    expect(trackEvent).toHaveBeenCalledTimes(1);
  });

  it('sends nothing until open Positions are known', () => {
    render({
      availableBalance: '10.00' as PredictAmount,
      isFetching: false,
      hasOpenPositions: undefined,
    });

    expect(trackEvent).not.toHaveBeenCalled();
  });
});
