import React from 'react';
import {
  Box,
  Button,
  ButtonBase,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../../locales/i18n';
import { formatAskPrice } from '../../../../events/shared/formatting';
import { isOutcomeTradeable } from '../../../../events/shared/tradeable';
import type {
  PredictMarket,
  PredictOutcome,
  PredictOutcomeSide,
} from '../../../../types';
import { UpDownEventBodyTestIds } from './UpDownEventBody.testIds';

const NO_PRICE = '--';

const SIDES: readonly {
  side: PredictOutcomeSide;
  testID: string;
  className: string;
  color: TextColor;
}[] = [
  {
    side: 'yes',
    testID: UpDownEventBodyTestIds.UP_BUTTON,
    className: 'h-12 flex-1 rounded-xl bg-success-muted',
    color: TextColor.SuccessDefault,
  },
  {
    side: 'no',
    testID: UpDownEventBodyTestIds.DOWN_BUTTON,
    className: 'h-12 flex-1 rounded-xl bg-error-muted',
    color: TextColor.ErrorDefault,
  },
];

export interface UpDownActionsProps {
  eventTitle: string;
  market: PredictMarket;
  /** The window's close time: a tap after it never opens the Order flow. */
  endsAt: string;
  /** The window is open: the Up and Down buttons. Else the next round. */
  isLive: boolean;
  onOrder: (market: PredictMarket, outcome: PredictOutcome) => void;
  /** Opens the next window. Absent when the backend names none. */
  onNextRound?: () => void;
}

/**
 * The bar under the page, as on the Polymarket Up/Down page: "Up · 64¢" in
 * green and "Down · 37¢" in red while the window is open; each opens the
 * Order flow. A side with no buy quote is disabled. Once the window is over
 * the bar offers the next round instead, when there is one.
 */
export const UpDownActions = ({
  eventTitle,
  market,
  endsAt,
  isLive,
  onOrder,
  onNextRound,
}: UpDownActionsProps) => {
  if (!isLive) {
    return onNextRound ? (
      <Box
        twClassName="border-t border-muted bg-default px-4 pt-4 pb-8"
        testID={UpDownEventBodyTestIds.ACTIONS}
      >
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={onNextRound}
          testID={UpDownEventBodyTestIds.NEXT_ROUND_BUTTON}
        >
          {strings('predict_next.up_down.next_round')}
        </Button>
      </Box>
    ) : null;
  }

  return (
    <Box
      twClassName="flex-row gap-3 border-t border-muted bg-default px-4 pt-4 pb-8"
      testID={UpDownEventBodyTestIds.ACTIONS}
    >
      {SIDES.map(({ side, testID, className, color }) => {
        const outcome = market.outcomes.find((item) => item.side === side);
        if (!outcome) {
          return null;
        }
        const formattedPrice = formatAskPrice(outcome.askPrice);
        const price = formattedPrice ?? NO_PRICE;
        const isEnabled = isOutcomeTradeable(market, outcome);
        return (
          <ButtonBase
            key={side}
            testID={testID}
            twClassName={className}
            isDisabled={!isEnabled}
            accessibilityState={{ disabled: !isEnabled }}
            accessibilityLabel={strings(
              'predict_next.event.standard_outcome_accessibility_label',
              {
                title: eventTitle,
                outcome: outcome.label,
                price:
                  formattedPrice ??
                  strings('predict.market_groups.price_unavailable'),
              },
            )}
            onPress={
              isEnabled
                ? () => {
                    const endMs = Date.parse(endsAt);
                    if (!Number.isFinite(endMs) || Date.now() < endMs) {
                      onOrder(market, outcome);
                    }
                  }
                : undefined
            }
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Bold}
              color={color}
            >
              {`${outcome.label} · ${price}`}
            </Text>
          </ButtonBase>
        );
      })}
    </Box>
  );
};
