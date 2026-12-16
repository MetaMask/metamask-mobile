import { renderHook } from '@testing-library/react-native';
import { DiscountType, type QuoteResponse } from '@metamask/bridge-controller';
import { strings } from '../../../../../locales/i18n';
import { useFeeDisclaimer } from './useFeeDisclaimer';

const quoteWithFee = (metabridge: {
  quoteBpsFee?: number;
  baseBpsFee?: number;
  discountType?: DiscountType;
}): QuoteResponse =>
  ({
    quote: {
      dest: { asset: { symbol: 'ETH' } },
      feeData: { metabridge: [metabridge] },
    },
  }) as QuoteResponse;

describe('useFeeDisclaimer', () => {
  it('returns Includes and the remaining fee for a small Orange discount', () => {
    const { result } = renderHook(() =>
      useFeeDisclaimer({
        activeQuote: quoteWithFee({
          quoteBpsFee: 0.004156,
          baseBpsFee: 87.5,
          discountType: DiscountType.SUBSCRIPTION,
        }),
      }),
    );

    expect(result.current.infoText).toBe(strings('bridge.fee_includes'));
    expect(result.current.infoSuffix).toBe(
      strings('bridge.partial_orange_fee_with', {
        feePercentage: 0.004156 / 100,
      }),
    );
    expect(result.current.baseFeePercentage).toBe(
      strings('bridge.fee_percentage', { feePercentage: 0.875 }),
    );
    expect(result.current.discountBadge).toEqual({
      type: DiscountType.SUBSCRIPTION,
    });
  });

  it('returns Includes, the struck base fee, and the remaining fee for a partial Orange discount', () => {
    const { result } = renderHook(() =>
      useFeeDisclaimer({
        activeQuote: quoteWithFee({
          quoteBpsFee: 4.5,
          baseBpsFee: 87.5,
          discountType: DiscountType.SUBSCRIPTION,
        }),
      }),
    );

    expect(result.current.infoText).toBe(strings('bridge.fee_includes'));
    expect(result.current.baseFeePercentage).toBe(
      strings('bridge.fee_percentage', { feePercentage: 0.875 }),
    );
    expect(result.current.infoSuffix).toBe(
      strings('bridge.partial_orange_fee_with', { feePercentage: 0.045 }),
    );
    expect(result.current.discountBadge).toEqual({
      type: DiscountType.SUBSCRIPTION,
    });
  });

  it('returns no-fee copy when an Orange discount removes the whole fee', () => {
    const { result } = renderHook(() =>
      useFeeDisclaimer({
        activeQuote: quoteWithFee({
          quoteBpsFee: 0,
          baseBpsFee: 87.5,
          discountType: DiscountType.SUBSCRIPTION,
        }),
      }),
    );

    expect(result.current.infoText).toBeUndefined();
    expect(result.current.infoSuffix).toBe(
      strings('bridge.no_fees_with_orange'),
    );
    expect(result.current.baseFeePercentage).toBe(
      strings('bridge.fee_percentage', { feePercentage: 0.875 }),
    );
  });

  it('returns the regular MetaMask fee line when a subscription quote has no fee cut', () => {
    const { result } = renderHook(() =>
      useFeeDisclaimer({
        activeQuote: quoteWithFee({
          quoteBpsFee: 87.5,
          baseBpsFee: 87.5,
          discountType: DiscountType.SUBSCRIPTION,
        }),
      }),
    );

    expect(result.current.infoText).toBe(
      strings('bridge.fee_disclaimer', { feePercentage: 0.875 }),
    );
    expect(result.current.infoSuffix).toBeUndefined();
    expect(result.current.baseFeePercentage).toBeUndefined();
  });

  it('returns a Free badge and base-fee copy when discountType is free, even with a fee cut', () => {
    const { result } = renderHook(() =>
      useFeeDisclaimer({
        activeQuote: quoteWithFee({
          quoteBpsFee: 0,
          baseBpsFee: 87.5,
          discountType: DiscountType.FREE,
        }),
      }),
    );

    expect(result.current.discountBadge).toEqual({
      type: DiscountType.FREE,
      label: strings('bridge.discount_badge_free'),
    });
    expect(result.current.infoText).toBe(
      strings('bridge.fee_percentage_meta_mask', { feePercentage: 0.875 }),
    );
    expect(result.current.infoSuffix).toBeUndefined();
    expect(result.current.baseFeePercentage).toBeUndefined();
  });
});
