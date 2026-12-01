import React from 'react';
import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../../locales/i18n';
import type { PredictMarket } from '../../../../types';
import { UpDownEventBodyTestIds } from './UpDownEventBody.testIds';

/**
 * How an ended window turned out: "Up won" in green or "Down won" in red once
 * the Market has a result, "Waiting for the result" before (no timer, no
 * promised time), and "Result disputed" while Kalshi reviews a dispute, even
 * when a result is stored. The final price is in the price summary above.
 * Once the page stops reading on its own, a second line says to pull down.
 */
export const UpDownResult = ({
  market,
  isRefreshExhausted,
}: {
  market: PredictMarket;
  /** The automatic reads stopped before the result or the final price came. */
  isRefreshExhausted: boolean;
}) => {
  const isDisputed = market.status === 'disputed';
  const winner =
    market.result === undefined || isDisputed
      ? undefined
      : market.outcomes.find((outcome) => outcome.side === market.result);
  let color: TextColor = TextColor.TextAlternative;
  if (winner) {
    color =
      winner.side === 'yes' ? TextColor.SuccessDefault : TextColor.ErrorDefault;
  }

  return (
    <Box
      twClassName="items-center gap-1 rounded-xl bg-muted px-4 py-3"
      testID={UpDownEventBodyTestIds.RESULT}
    >
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={color}
        testID={UpDownEventBodyTestIds.RESULT_TITLE}
      >
        {winner
          ? strings('predict_next.up_down.result_won', {
              outcome: winner.label,
            })
          : strings(
              isDisputed
                ? 'predict_next.up_down.result_disputed'
                : 'predict_next.up_down.awaiting_result',
            )}
      </Text>
      {isRefreshExhausted ? (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          twClassName="text-center"
          testID={UpDownEventBodyTestIds.RESULT_HINT}
        >
          {strings('predict_next.up_down.result_slow')}
        </Text>
      ) : null}
    </Box>
  );
};
