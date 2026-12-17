import React from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import type { PerpsFeeDiscountKind } from '../../utils/feeDiscount';
import PerpsFeeDiscountLabel from './PerpsFeeDiscountLabel';
import { SEAL_PERCENT_ICON_SIZE } from './SealPercentIcon';

/**
 * Null-byte sentinels stand in for the rates inside one translated sentence.
 * They cannot appear in locale copy, so a match is the placeholder itself.
 * A percent sign adjacent to the discounted sentinel joins its styled value,
 * while the translation still controls whether it appears before or after.
 */
const ORIGINAL_RATE_PLACEHOLDER = '\u0000originalFeePercentage\u0000';
const DISCOUNTED_RATE_PLACEHOLDER = '\u0000feePercentage\u0000';
const DISCOUNTED_RATE_PREFIX_PERCENT_PLACEHOLDER =
  '\u0000feePercentagePrefixPercent\u0000';
const DISCOUNTED_RATE_SUFFIX_PERCENT_PLACEHOLDER =
  '\u0000feePercentageSuffixPercent\u0000';
const ORIGINAL_RATE_KEY = 'original-fee-rate';
const DISCOUNTED_RATE_KEY = 'discounted-fee-rate';
const PROMO_RATE_SPLIT = new RegExp(
  `(${ORIGINAL_RATE_PLACEHOLDER}|${DISCOUNTED_RATE_PREFIX_PERCENT_PLACEHOLDER}|${DISCOUNTED_RATE_SUFFIX_PERCENT_PLACEHOLDER}|${DISCOUNTED_RATE_PLACEHOLDER})`,
);

/**
 * Copy slices are identified by their text. A repeated slice gets an
 * occurrence suffix so two identical fragments do not share a key, without
 * using the list index.
 */
const promoCopyKey = (segment: string, occurrence: number): string =>
  occurrence === 0 ? segment : `${segment}\u0000${occurrence}`;

interface PerpsFeeCaptionProps {
  feePercentage?: string;
  /** Charged MetaMask rate. Zero means the Orange allowance waived that fee. */
  metamaskFeeRate?: number;
  /** Pre-discount combined rate, shown struck through for a promo. */
  originalFeePercentage?: string;
  bridgeFee?: string;
  feeDiscountPercentage?: number;
  feeDiscountKind?: PerpsFeeDiscountKind;
  testID: string;
  /** Additional Tailwind classes for the caption row. */
  className?: string;
  /** Text size of the caption. Defaults to `BodyXs`. */
  textVariant?: TextVariant;
}

const promoSentenceKey = (
  hasOriginalRate: boolean,
  hasBridgeFee: boolean,
): string => {
  if (hasOriginalRate && hasBridgeFee) {
    return 'perps.trade_sheet.includes_fee_after_promo_with_bridge';
  }
  if (hasOriginalRate) {
    return 'perps.trade_sheet.includes_fee_after_promo';
  }
  if (hasBridgeFee) {
    return 'perps.trade_sheet.includes_fee_after_promo_discounted_with_bridge';
  }
  return 'perps.trade_sheet.includes_fee_after_promo_discounted';
};

/**
 * Replaces rate sentinels with styled text and leaves every other character,
 * including percent signs, in the translated sentence.
 */
const promoSentenceNodes = (
  template: string,
  feePercentage: string,
  originalFeePercentage: string | undefined,
  textVariant: TextVariant,
): React.ReactNode[] => {
  const copyOccurrence = new Map<string, number>();
  const templateWithStyledDiscountedPercent = template
    .replace(
      `%${DISCOUNTED_RATE_PLACEHOLDER}`,
      DISCOUNTED_RATE_PREFIX_PERCENT_PLACEHOLDER,
    )
    .replace(
      `${DISCOUNTED_RATE_PLACEHOLDER}%`,
      DISCOUNTED_RATE_SUFFIX_PERCENT_PLACEHOLDER,
    );

  return templateWithStyledDiscountedPercent
    .split(PROMO_RATE_SPLIT)
    .filter((segment) => segment !== '')
    .map((segment) => {
      if (segment === ORIGINAL_RATE_PLACEHOLDER) {
        return (
          <Text
            key={ORIGINAL_RATE_KEY}
            variant={textVariant}
            color={TextColor.TextAlternative}
            className="line-through"
          >
            {originalFeePercentage}
          </Text>
        );
      }
      if (
        segment === DISCOUNTED_RATE_PLACEHOLDER ||
        segment === DISCOUNTED_RATE_PREFIX_PERCENT_PLACEHOLDER ||
        segment === DISCOUNTED_RATE_SUFFIX_PERCENT_PLACEHOLDER
      ) {
        let displayedRate = feePercentage;
        if (segment === DISCOUNTED_RATE_PREFIX_PERCENT_PLACEHOLDER) {
          displayedRate = `%${feePercentage}`;
        } else if (segment === DISCOUNTED_RATE_SUFFIX_PERCENT_PLACEHOLDER) {
          displayedRate = `${feePercentage}%`;
        }
        return (
          <Text
            key={DISCOUNTED_RATE_KEY}
            variant={textVariant}
            color={TextColor.SuccessDefault}
          >
            {displayedRate}
          </Text>
        );
      }
      const occurrence = copyOccurrence.get(segment) ?? 0;
      copyOccurrence.set(segment, occurrence + 1);
      return (
        <Text
          key={promoCopyKey(segment, occurrence)}
          variant={textVariant}
          color={TextColor.TextAlternative}
        >
          {segment}
        </Text>
      );
    });
};

export const shouldShowPerpsFeeCaption = ({
  feePercentage,
  feeDiscountKind,
  metamaskFeeRate,
}: Pick<
  PerpsFeeCaptionProps,
  'feePercentage' | 'feeDiscountKind' | 'metamaskFeeRate'
>): boolean =>
  Boolean(feePercentage) ||
  (feeDiscountKind === 'member' &&
    metamaskFeeRate !== undefined &&
    Number.isFinite(metamaskFeeRate) &&
    metamaskFeeRate <= 0);

const PerpsFeeCaption = ({
  feePercentage,
  metamaskFeeRate,
  originalFeePercentage,
  bridgeFee,
  feeDiscountPercentage,
  feeDiscountKind,
  testID,
  className,
  textVariant = TextVariant.BodyXs,
}: PerpsFeeCaptionProps) => {
  const isPromotionalDiscount =
    feeDiscountKind === 'promotional' &&
    feeDiscountPercentage !== undefined &&
    feeDiscountPercentage > 0;
  const showOriginalRate =
    isPromotionalDiscount &&
    originalFeePercentage !== undefined &&
    originalFeePercentage !== feePercentage;

  const isMemberQuote = feeDiscountKind === 'member';
  const isMetamaskFeeWaived =
    isMemberQuote &&
    metamaskFeeRate !== undefined &&
    Number.isFinite(metamaskFeeRate) &&
    metamaskFeeRate <= 0;
  const showOrangeFee =
    isMemberQuote &&
    !isMetamaskFeeWaived &&
    (metamaskFeeRate === undefined
      ? Boolean(feePercentage)
      : metamaskFeeRate > 0);
  let standardCopy = strings('perps.trade_sheet.includes_fee', {
    feePercentage,
  });
  if (isMetamaskFeeWaived) {
    standardCopy = strings('perps.trade_sheet.no_mm_fee_with_orange');
  } else if (showOrangeFee && bridgeFee) {
    standardCopy = strings(
      'perps.trade_sheet.includes_fee_with_bridge_with_orange',
      {
        feePercentage,
        bridgeFee,
      },
    );
  } else if (showOrangeFee) {
    standardCopy = strings('perps.trade_sheet.includes_fee_with_orange', {
      feePercentage,
    });
  } else if (bridgeFee) {
    standardCopy = strings('perps.trade_sheet.includes_fee_with_bridge', {
      feePercentage,
      bridgeFee,
    });
  }

  const promoCopy = strings(
    promoSentenceKey(showOriginalRate, Boolean(bridgeFee)),
    {
      originalFeePercentage: ORIGINAL_RATE_PLACEHOLDER,
      feePercentage: DISCOUNTED_RATE_PLACEHOLDER,
      bridgeFee,
    },
  );
  // Strikethrough is visual only. Name the previous rate when it is shown.
  let promoAccessibilityLabel: string | undefined;
  if (showOriginalRate) {
    promoAccessibilityLabel = bridgeFee
      ? strings('perps.trade_sheet.includes_fee_after_promo_a11y_with_bridge', {
          feePercentage,
          originalFeePercentage,
          bridgeFee,
        })
      : strings('perps.trade_sheet.includes_fee_after_promo_a11y', {
          feePercentage,
          originalFeePercentage,
        });
  }

  return (
    <Box
      accessible={false}
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Center}
      gap={2}
      className={className}
    >
      <PerpsFeeDiscountLabel
        feeDiscountPercentage={feeDiscountPercentage}
        feeDiscountKind={feeDiscountKind}
        iconSize={SEAL_PERCENT_ICON_SIZE.caption}
      />
      {isPromotionalDiscount ? (
        <Text
          variant={textVariant}
          color={TextColor.TextAlternative}
          accessibilityLabel={promoAccessibilityLabel}
          testID={testID}
          className="tabular-nums"
        >
          {promoSentenceNodes(
            promoCopy,
            feePercentage ?? '',
            originalFeePercentage,
            textVariant,
          )}
        </Text>
      ) : (
        <Text
          variant={textVariant}
          color={TextColor.TextAlternative}
          testID={testID}
          className="tabular-nums"
        >
          {standardCopy}
        </Text>
      )}
    </Box>
  );
};

export default PerpsFeeCaption;
