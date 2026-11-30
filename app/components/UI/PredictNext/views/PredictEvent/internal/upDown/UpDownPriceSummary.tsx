import React from 'react';
import {
  Box,
  FontWeight,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../../../locales/i18n';
import {
  formatWindowPrice,
  getWindowPriceDelta,
  type WindowPriceDirection,
} from '../../../../events/window';
import type { PredictCryptoUpDownWindow } from '../../../../types';
import { PredictEventScreenTestIds } from '../../PredictEventScreen.testIds';
import { UpDownEventBodyTestIds } from './UpDownEventBody.testIds';

/** Shown where a price is not known. */
const NO_PRICE = '--';

const DELTA_COLOR: Record<WindowPriceDirection, TextColor> = {
  up: TextColor.SuccessDefault,
  down: TextColor.ErrorDefault,
  flat: TextColor.TextAlternative,
};

const DELTA_SIGN: Record<WindowPriceDirection, string> = {
  up: '+',
  down: '-',
  flat: '',
};

/**
 * A USD price split at the decimal point, so the cents can be smaller, as on
 * the Polymarket Up/Down page ("$60,461" + ".27").
 */
const splitPrice = (formatted: string | undefined) => {
  if (!formatted) {
    return { whole: NO_PRICE, fraction: '' };
  }
  const dot = formatted.lastIndexOf('.');
  return dot >= 0
    ? { whole: formatted.slice(0, dot), fraction: formatted.slice(dot) }
    : { whole: formatted, fraction: '' };
};

const LargePrice = ({
  value,
  color,
  accentColor,
  testID,
}: {
  value: string | undefined;
  color?: TextColor;
  accentColor?: string;
  testID: string;
}) => {
  const tw = useTailwind();
  const { whole, fraction } = splitPrice(value);
  const style = accentColor ? tw.style({ color: accentColor }) : undefined;
  return (
    <Text
      variant={TextVariant.DisplayMd}
      color={color}
      style={style}
      testID={testID}
    >
      {whole}
      {fraction ? (
        <Text variant={TextVariant.HeadingMd} color={color} style={style}>
          {fraction}
        </Text>
      ) : null}
    </Text>
  );
};

export interface UpDownPriceSummaryProps {
  window: PredictCryptoUpDownWindow;
  /**
   * The live 60-second average, or the settled price once the window is
   * over. `undefined` while it is not known.
   */
  price: string | undefined;
  /** The window is over: the right column is the final price. */
  isOver: boolean;
  /** The live price has not arrived yet: a skeleton in its place. */
  isPriceLoading: boolean;
  /** The coin's colour for the live price, as the chart line. */
  accentColor: string;
}

/**
 * The two prices of the Polymarket Up/Down page, side by side: the price to
 * beat (`--` while Kalshi has not set it) and the current price (the
 * 60-second average) in the coin's colour, with its gap to the price to beat
 * in green or red. Once the window is over the right column is the final
 * price.
 */
export const UpDownPriceSummary = React.memo(
  ({
    window: windowInfo,
    price,
    isOver,
    isPriceLoading,
    accentColor,
  }: UpDownPriceSummaryProps) => {
    const tw = useTailwind();
    const { priceToBeat, priceDecimals } = windowInfo;
    const delta = getWindowPriceDelta(price, priceToBeat, priceDecimals);
    const formattedPrice = formatWindowPrice(price, priceDecimals);

    return (
      <Box twClassName="flex-row gap-4">
        <Box
          twClassName="flex-1"
          testID={PredictEventScreenTestIds.PRICE_TO_BEAT}
        >
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {strings('predict_next.up_down.price_to_beat')}
          </Text>
          <LargePrice
            value={formatWindowPrice(priceToBeat, priceDecimals)}
            color={TextColor.TextAlternative}
            testID={PredictEventScreenTestIds.PRICE_TO_BEAT_VALUE}
          />
        </Box>
        <Box twClassName="flex-1" testID={UpDownEventBodyTestIds.CURRENT_PRICE}>
          <Box twClassName="flex-row flex-wrap items-center gap-x-1">
            <Text
              variant={TextVariant.BodySm}
              fontWeight={FontWeight.Medium}
              style={tw.style({ color: accentColor })}
              testID={UpDownEventBodyTestIds.CURRENT_PRICE_LABEL}
            >
              {strings(
                isOver
                  ? 'predict_next.up_down.final_price'
                  : 'predict_next.up_down.current_price',
              )}
            </Text>
            {delta ? (
              <Text
                variant={TextVariant.BodySm}
                fontWeight={FontWeight.Medium}
                color={DELTA_COLOR[delta.direction]}
                testID={UpDownEventBodyTestIds.CURRENT_PRICE_DELTA}
              >
                {`${DELTA_SIGN[delta.direction]}${delta.label}`}
              </Text>
            ) : null}
          </Box>
          {formattedPrice === undefined && isPriceLoading ? (
            <Skeleton
              width="70%"
              height={32}
              style={tw.style('mt-1 rounded-md')}
            />
          ) : (
            <LargePrice
              value={formattedPrice}
              accentColor={accentColor}
              testID={UpDownEventBodyTestIds.CURRENT_PRICE_VALUE}
            />
          )}
        </Box>
      </Box>
    );
  },
);
