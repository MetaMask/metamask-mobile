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
 * promised time). The final price is in the price summary above.
 */
export const UpDownResult = ({ market }: { market: PredictMarket }) => {
  const winner =
    market.result === undefined
      ? undefined
      : market.outcomes.find((outcome) => outcome.side === market.result);
  let color: TextColor = TextColor.TextAlternative;
  if (winner) {
    color =
      winner.side === 'yes' ? TextColor.SuccessDefault : TextColor.ErrorDefault;
  }

  return (
    <Box
      twClassName="items-center rounded-xl bg-muted px-4 py-3"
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
          : strings('predict_next.up_down.awaiting_result')}
      </Text>
    </Box>
  );
};
