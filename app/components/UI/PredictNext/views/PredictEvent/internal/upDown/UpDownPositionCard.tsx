import React from 'react';
import {
  FontWeight,
  SensitiveText,
  SensitiveTextLength,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../../locales/i18n';
import { formatAskPrice } from '../../../../events/shared/formatting';
import { isOutcomeTradeable } from '../../../../events/shared/tradeable';
import type {
  PredictMarket,
  PredictOutcome,
  PredictPosition,
} from '../../../../types';
import { getOutcomeName } from '../../../../utils/entryCopy';
import { formatUsdAmount } from '../../../../utils/portfolioFormatting';
import {
  PositionActions,
  PositionCardFrame,
  PositionOpenValue,
  getPositionChanceText,
  getPositionHoldingText,
  type EventPositionCardTestIds,
} from '../EventPositionCard';

export interface UpDownPositionCardTestIds extends EventPositionCardTestIds {
  /** The "Won $X", "Lost $X" or winner line of a resolved Position. */
  result: string;
}

interface UpDownPositionCardProps {
  position: PredictPosition;
  /** The window's Market, when it is loaded. */
  market?: PredictMarket;
  isPrivacyMode: boolean;
  /** The window is over (by clock or status), before Market status refreshes. */
  isWindowOver: boolean;
  onOrder: (market: PredictMarket, outcome: PredictOutcome) => void;
  onCashOut: (position: PredictPosition) => void;
  testIds: UpDownPositionCardTestIds;
}

export interface UpDownPositionOutcome {
  text: string;
  tone: 'won' | 'lost' | 'neutral';
  /** The text carries an amount, so privacy mode hides it. */
  isSensitive: boolean;
}

/**
 * How a resolved Position ended. The money line comes only from the Position
 * read: a payout above zero is "Won $X" (what it paid), a payout of zero is
 * "Lost $X" (what it cost). The Portfolio API withholds the payout while a
 * Market is disputed, and a stored `result` can survive a dispute, so without
 * a payout the line names the winner from the Market ("Down won"), or says the
 * result is disputed. Neither: no line.
 */
export const getUpDownPositionOutcome = (
  position: PredictPosition,
  market?: PredictMarket,
): UpDownPositionOutcome | undefined => {
  const { costBasis, currentValue, status } = position;
  if (status !== 'open' && currentValue !== undefined) {
    if (Number(currentValue) > 0) {
      return {
        text: strings('predict_next.event.position.won', {
          amount: formatUsdAmount(currentValue),
        }),
        tone: 'won',
        isSensitive: true,
      };
    }
    if (costBasis !== undefined) {
      return {
        text: strings('predict_next.event.position.lost', {
          amount: formatUsdAmount(costBasis),
        }),
        tone: 'lost',
        isSensitive: true,
      };
    }
  }
  if (market?.status === 'disputed') {
    return {
      text: strings('predict_next.up_down.result_disputed'),
      tone: 'neutral',
      isSensitive: false,
    };
  }
  const winner = market?.outcomes.find(
    (outcome) => outcome.side === market.result,
  );
  return winner
    ? {
        text: strings('predict_next.event.position.side_won', {
          outcome: winner.label,
        }),
        tone: 'neutral',
        isSensitive: false,
      }
    : undefined;
};

const OUTCOME_COLOR: Record<UpDownPositionOutcome['tone'], TextColor> = {
  won: TextColor.SuccessDefault,
  lost: TextColor.ErrorDefault,
  neutral: TextColor.TextAlternative,
};

/**
 * A Position in an Up/Down window. Its title is the side alone ("Up"): "Yes ·
 * Up" would read as two answers. While the window trades it shows the value
 * and PnL with Buy more and Cash Out; once the window is over Buy more is
 * disabled and Cash Out goes away, as on the Polymarket Up/Down page. A
 * resolved Position shows how it ended, with no buttons.
 */
const UpDownPositionCardComponent = ({
  position,
  market,
  isPrivacyMode,
  isWindowOver,
  onOrder,
  onCashOut,
  testIds,
}: UpDownPositionCardProps) => {
  const heldOutcome = market?.outcomes.find(
    (outcome) => outcome.side === position.side,
  );
  const heldLabel = heldOutcome?.label ?? '';
  const sideLabel =
    heldLabel === '' ? getOutcomeName(position.side) : heldLabel;
  const title = position.context?.marketLabels
    ? getOutcomeName(position.side, position.context)
    : (position.context?.outcomeLabel ?? sideLabel);
  const holding = getPositionHoldingText(position, isPrivacyMode);
  const frame = {
    testID: testIds.root,
    imageUrl: position.context?.imageUrl,
    title,
  };

  if (position.status !== 'open') {
    const outcome = getUpDownPositionOutcome(position, market);
    return (
      <PositionCardFrame
        {...frame}
        accessibilityLabel={[title, holding].filter(Boolean).join(', ')}
        value={
          outcome === undefined ? null : (
            <SensitiveText
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={OUTCOME_COLOR[outcome.tone]}
              isHidden={isPrivacyMode && outcome.isSensitive}
              length={SensitiveTextLength.Short}
              testID={testIds.result}
            >
              {outcome.text}
            </SensitiveText>
          )
        }
      />
    );
  }

  // A window past its close has no chance to win and nothing to sell into.
  const chanceText = isWindowOver
    ? undefined
    : getPositionChanceText(heldOutcome);
  const canBuy =
    !isWindowOver &&
    market !== undefined &&
    heldOutcome !== undefined &&
    isOutcomeTradeable(market, heldOutcome);
  const canCashOut = !isWindowOver && market?.status === 'active';

  return (
    <PositionCardFrame
      {...frame}
      detail={chanceText}
      detailTestID={testIds.chance}
      accessibilityLabel={[title, chanceText, holding]
        .filter(Boolean)
        .join(', ')}
      value={
        <PositionOpenValue
          position={position}
          isPrivacyMode={isPrivacyMode}
          valueTestID={testIds.value}
          pnlTestID={testIds.pnl}
        />
      }
      actions={
        <PositionActions
          price={formatAskPrice(heldOutcome?.askPrice)}
          closedLabel={
            isWindowOver
              ? strings('predict_next.event.position.trading_closed')
              : undefined
          }
          onBuy={
            canBuy && market && heldOutcome
              ? () => onOrder(market, heldOutcome)
              : undefined
          }
          onCashOut={canCashOut ? () => onCashOut(position) : undefined}
          buyTestID={testIds.buy}
          cashOutTestID={testIds.cashOut}
        />
      }
    />
  );
};

export const UpDownPositionCard = React.memo(UpDownPositionCardComponent);
