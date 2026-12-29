import { renderHook, act } from '@testing-library/react-hooks';
import { useStickyFooterTracking } from './useStickyFooterTracking';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { createMockUseAnalyticsHook } from '../../../../util/test/analyticsMock';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';

jest.mock('../../../hooks/useAnalytics/useAnalytics');

describe('useStickyFooterTracking', () => {
  let mockTrackEvent: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    const analyticsHook = createMockUseAnalyticsHook({
      createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
    });
    mockTrackEvent = analyticsHook.trackEvent as jest.Mock;
    jest.mocked(useAnalytics).mockReturnValue(analyticsHook);
  });

  it('tracks token details CTA with the active indicators', () => {
    const { result } = renderHook(() => useStickyFooterTracking());

    act(() => {
      result.current({
        ctaType: 'buy',
        balanceFiatUsd: 150,
        tokenAddress: '0xabc',
        chainId: '0x1',
        indicatorsActive: ['RSI'],
      });
    });

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Token Details CTA Clicked',
        properties: expect.objectContaining({
          cta_type: 'buy',
          token_address: '0xabc',
          chain_id: '0x1',
          indicators_active: ['RSI'],
        }),
      }),
    );
  });

  it('includes tdp_version in the emitted properties when provided', () => {
    const { result } = renderHook(() => useStickyFooterTracking());

    act(() => {
      result.current({
        ctaType: 'quick_buy',
        balanceFiatUsd: 150,
        tokenAddress: '0xabc',
        chainId: '0x1',
        tdp_version: 'v3',
      });
    });

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Token Details CTA Clicked',
        properties: expect.objectContaining({
          cta_type: 'quick_buy',
          tdp_version: 'v3',
        }),
      }),
    );
  });

  it('omits tdp_version when not provided', () => {
    const { result } = renderHook(() => useStickyFooterTracking());

    act(() => {
      result.current({
        ctaType: 'buy',
        balanceFiatUsd: 150,
        tokenAddress: '0xabc',
        chainId: '0x1',
      });
    });

    expect(mockTrackEvent.mock.calls[0][0].properties).not.toHaveProperty(
      'tdp_version',
    );
  });

  it('tracks money deposit CTA type', () => {
    const { result } = renderHook(() => useStickyFooterTracking());

    act(() => {
      result.current({
        ctaType: 'money_deposit',
        balanceFiatUsd: 150,
        tokenAddress: '0xabc',
        chainId: '0x1',
      });
    });

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Token Details CTA Clicked',
        properties: expect.objectContaining({
          cta_type: 'money_deposit',
        }),
      }),
    );
  });

  it('includes multiple indicators_active values', () => {
    const { result } = renderHook(() => useStickyFooterTracking());

    act(() => {
      result.current({
        ctaType: 'swap',
        balanceFiatUsd: 50,
        tokenAddress: '0xdef',
        chainId: '0x89',
        indicatorsActive: ['RSI', 'MACD'],
      });
    });

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Token Details CTA Clicked',
        properties: expect.objectContaining({
          cta_type: 'swap',
          indicators_active: ['RSI', 'MACD'],
        }),
      }),
    );
  });

  it('defaults indicators_active to an empty array when value is omitted', () => {
    const { result } = renderHook(() => useStickyFooterTracking());

    act(() => {
      result.current({
        ctaType: 'quick_buy',
        balanceFiatUsd: undefined,
        tokenAddress: '0xabc',
        chainId: '0x1',
      });
    });

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.objectContaining({
          indicators_active: [],
        }),
      }),
    );
  });
});
