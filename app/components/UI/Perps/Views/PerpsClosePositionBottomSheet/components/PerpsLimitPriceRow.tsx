import React from 'react';
import { Animated, TouchableOpacity } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { PerpsClosePositionBottomSheetSelectorsIDs } from '../../../Perps.testIds';
import { useBlinkingCursor } from '../../../../../../component-library/components-temp/AnimatedAmountDisplay';
import { formatLimitPriceInput } from '../../../utils/formatUtils';

/** Muted stand-in that reads as an input the keypad is waiting to fill. */
const EMPTY_LIMIT_PRICE_DRAFT = '0.00';

/** Visual row is 32px (`h-8`). 4px above and below makes the touch target 40px. */
const LIMIT_PRICE_ROW_HIT_SLOP = { top: 4, bottom: 4, left: 0, right: 0 };

export interface PerpsLimitPriceRowProps {
  /** The complete localized draft, currency included (`formatLimitPriceInput`). */
  value: string;
  hasValue: boolean;
  /** Drives the caret, which sits after the digits once a price is entered. */
  isEditing: boolean;
  onPress: () => void;
}

/**
 * Tappable limit price row for the close sheet. Unlike the control screen's
 * row, this one is filled by an inline keypad rather than a nested sheet, so
 * it renders a caret instead of navigating away.
 */
const PerpsLimitPriceRow: React.FC<PerpsLimitPriceRowProps> = ({
  value,
  hasValue,
  isEditing,
  onPress,
}) => {
  const tw = useTailwind();
  const cursorOpacity = useBlinkingCursor(isEditing);

  const priceColor = hasValue ? TextColor.TextDefault : TextColor.TextMuted;

  const isEmptyInReview = !hasValue && !isEditing;
  const displayValue = hasValue
    ? value
    : formatLimitPriceInput(EMPTY_LIMIT_PRICE_DRAFT);

  // Split the currency symbol off the digits so the caret sits next to the
  // digits in prefix (`$1,234.50`) and suffix (`1.234,50 $`) locales alike:
  // before them while the draft is empty, after them once a price is typed.
  const currencyPrefix = /^\s*[^\d.,\s]+\s*/u.exec(displayValue)?.[0] ?? '';
  const afterPrefix = displayValue.slice(currencyPrefix.length);
  const suffixEnd = afterPrefix.trimEnd().length;
  let suffixStart = suffixEnd;
  while (suffixStart > 0 && /[^\d.,\s]/u.test(afterPrefix[suffixStart - 1])) {
    suffixStart -= 1;
  }
  const digitsEnd =
    suffixStart === suffixEnd
      ? afterPrefix.length
      : afterPrefix.slice(0, suffixStart).trimEnd().length;
  const digitsValue = afterPrefix.slice(0, digitsEnd);
  const currencySuffix = afterPrefix.slice(digitsEnd);

  const cursor = isEditing ? (
    <Animated.View
      testID={PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_CURSOR}
      style={[
        tw.style('w-0.5 h-4 bg-text-default'),
        { opacity: cursorOpacity },
      ]}
    />
  ) : null;

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${strings('perps.order.limit_price')}, ${
          isEmptyInReview ? strings('perps.order.set_price') : displayValue
        }`}
        onPress={onPress}
        hitSlop={LIMIT_PRICE_ROW_HIT_SLOP}
        testID={PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_ROW}
      >
        <Box className="h-8 flex-row items-center justify-between px-4">
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            fontWeight={FontWeight.Medium}
            numberOfLines={1}
            className="mr-3 flex-1"
          >
            {strings('perps.order.limit_price')}
          </Text>

          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="gap-0.5"
          >
            {isEmptyInReview ? (
              <>
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextDefault}
                  fontWeight={FontWeight.Medium}
                  testID={
                    PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_INPUT
                  }
                >
                  {strings('perps.order.set_price')}
                </Text>
                <Icon
                  name={IconName.ArrowRight}
                  size={IconSize.Sm}
                  color={IconColor.IconDefault}
                  className="pt-0.5"
                />
              </>
            ) : (
              <>
                {currencyPrefix ? (
                  <Text
                    variant={TextVariant.BodyMd}
                    color={priceColor}
                    fontWeight={FontWeight.Medium}
                    testID={
                      PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_CURRENCY
                    }
                  >
                    {currencyPrefix}
                  </Text>
                ) : null}
                {hasValue ? null : cursor}
                <Text
                  variant={TextVariant.BodyMd}
                  color={priceColor}
                  fontWeight={FontWeight.Medium}
                  testID={
                    PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_INPUT
                  }
                >
                  {digitsValue}
                </Text>
                {hasValue ? cursor : null}
                {currencySuffix ? (
                  <Text
                    variant={TextVariant.BodyMd}
                    color={priceColor}
                    fontWeight={FontWeight.Medium}
                    testID={
                      PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_CURRENCY
                    }
                  >
                    {currencySuffix}
                  </Text>
                ) : null}
                {!isEditing ? (
                  <Icon
                    name={IconName.ArrowRight}
                    size={IconSize.Sm}
                    color={IconColor.IconDefault}
                    className="pt-0.5"
                  />
                ) : null}
              </>
            )}
          </Box>
        </Box>
      </TouchableOpacity>
    </>
  );
};

export default PerpsLimitPriceRow;
