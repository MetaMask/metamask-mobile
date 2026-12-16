import {
  BRIDGE_MM_FEE_RATE,
  DiscountType,
  QuoteResponse,
} from '@metamask/bridge-controller';
import { isNullOrUndefined } from '@metamask/utils';
import { useMemo } from 'react';
import { strings } from '../../../../../locales/i18n';

/**
 * Checks if the fee is discounted and returns the appropriate strings to display in the fee disclaimer.

* @param activeQuote - The active quote from the bridge controller
 * @returns An object containing the following properties:
 * - discountBadge - The discount badge to show
 * - infoText: string - The text to display in the fee disclaimer
 * - infoSuffix: string - The suffix to display in the fee disclaimer
 * - baseFeePercentage: string - The base fee percentage to display in the fee disclaimer
 */
export const useFeeDisclaimer = ({
  activeQuote,
}: {
  activeQuote?: QuoteResponse | null;
}) => {
  const baseBpsFee = activeQuote?.quote.feeData?.metabridge?.[0]?.baseBpsFee;
  const baseFeePercentage = !isNullOrUndefined(baseBpsFee)
    ? baseBpsFee / 100
    : BRIDGE_MM_FEE_RATE;
  const quoteBpsFee = activeQuote?.quote.feeData?.metabridge?.[0]?.quoteBpsFee;
  const feePercentage = !isNullOrUndefined(quoteBpsFee)
    ? quoteBpsFee / 100
    : BRIDGE_MM_FEE_RATE;
  const discountType =
    activeQuote?.quote.feeData?.metabridge?.[0]?.discountType;
  const hasDiscountType =
    !isNullOrUndefined(discountType) && discountType !== '';

  const hasFee = activeQuote && feePercentage > 0;
  const isFree = discountType === DiscountType.FREE;

  const isDiscounted =
    activeQuote &&
    hasDiscountType &&
    !isNullOrUndefined(baseBpsFee) &&
    !isNullOrUndefined(quoteBpsFee) &&
    baseBpsFee > quoteBpsFee;

  const discountBadge = useMemo(() => {
    if (!hasDiscountType) {
      return undefined;
    }

    if (discountType === DiscountType.VIP) {
      return { type: DiscountType.VIP };
    }

    if (isFree) {
      return {
        type: DiscountType.FREE,
        label: strings('bridge.discount_badge_free'),
      };
    }

    if (discountType === DiscountType.DAO) {
      return {
        type: DiscountType.DAO,
        label: strings('bridge.discount_badge_dao'),
      };
    }

    if (discountType === DiscountType.SUBSCRIPTION) {
      return { type: DiscountType.SUBSCRIPTION };
    }

    return {
      type: DiscountType.PROMO,
      label: strings('bridge.discount_badge_promo'),
    };
  }, [discountType, hasDiscountType, isFree]);

  const isSubscriptionDiscount = discountType === DiscountType.SUBSCRIPTION;
  const showDiscountedFee = Boolean(isDiscounted) && !isFree;
  const isPartialOrangeDiscount =
    isSubscriptionDiscount && showDiscountedFee && feePercentage > 0;

  const infoText = useMemo(() => {
    if (isPartialOrangeDiscount) {
      return strings('bridge.fee_includes');
    }

    if (showDiscountedFee) {
      return;
    }

    if (isFree) {
      return strings('bridge.fee_percentage_meta_mask', {
        feePercentage: baseFeePercentage,
      });
    }
    if (hasFee) {
      return strings('bridge.fee_disclaimer', {
        feePercentage,
      });
    }

    if (!activeQuote) {
      return undefined;
    }

    return strings('bridge.no_mm_fee_disclaimer', {
      destTokenSymbol: activeQuote.quote.dest.asset.symbol,
    });
  }, [
    showDiscountedFee,
    hasFee,
    activeQuote,
    feePercentage,
    isFree,
    baseFeePercentage,
    isPartialOrangeDiscount,
  ]);

  const discountedFeeCopy = showDiscountedFee
    ? {
        infoSuffix: isPartialOrangeDiscount
          ? strings('bridge.partial_orange_fee_with', { feePercentage })
          : isSubscriptionDiscount
            ? strings('bridge.no_fees_with_orange')
            : strings('bridge.fee_percentage_meta_mask', { feePercentage }),
        baseFeePercentage: strings('bridge.fee_percentage', {
          feePercentage: baseFeePercentage,
        }),
      }
    : {
        infoSuffix: undefined,
        baseFeePercentage: undefined,
      };

  return {
    discountBadge,
    infoText,
    ...discountedFeeCopy,
  };
};
