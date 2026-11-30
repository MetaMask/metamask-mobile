import React from 'react';
import { Image as ExpoImage } from 'expo-image';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  SensitiveText,
  SensitiveTextLength,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../../locales/i18n';
import { getTeamAbbreviation } from '../../../events/game';
import {
  formatAskPrice,
  getAskPricePercent,
} from '../../../events/shared/formatting';
import { isOutcomeTradeable } from '../../../events/shared/tradeable';
import { TeamLogo } from '../../../events/shared/ui';
import type {
  PredictGame,
  PredictMarket,
  PredictOutcome,
  PredictPosition,
  PredictTeam,
} from '../../../types';
import { getOutcomeName } from '../../../utils/entryCopy';
import {
  formatSharesAmount,
  formatUsdAmount,
  pnlToneClassName,
} from '../../../utils/portfolioFormatting';
import { formatPositionPnl } from '../../../utils/positionValue';

const NO_VALUE = '–';

export interface EventPositionCardTestIds {
  root: string;
  /** The "Won $X" or "Lost $X" line of a resolved Position. */
  result: string;
  value: string;
  pnl: string;
  chance: string;
  buy: string;
  cashOut: string;
}

interface EventPositionCardProps {
  position: PredictPosition;
  /** The Event's Market for this Position, when it is loaded. */
  market?: PredictMarket;
  game?: PredictGame;
  isPrivacyMode: boolean;
  /**
   * The Event is an Up/Down window: the title is the Outcome alone ("Up"), and
   * Cash Out is hidden once the Market is no longer active, as on the
   * Polymarket Up/Down page.
   */
  isUpDown?: boolean;
  /** The Up/Down window is over (by clock or status), before Market status refreshes. */
  isWindowOver?: boolean;
  onOrder: (market: PredictMarket, outcome: PredictOutcome) => void;
  onCashOut: (position: PredictPosition) => void;
  testIds: EventPositionCardTestIds;
}

/** The Team the Market's yes side backs; both sides show it. */
const getMarketTeam = (
  market?: PredictMarket,
  game?: PredictGame,
): PredictTeam | undefined => {
  const selection = market?.outcomes.find(
    (outcome) => outcome.side === 'yes',
  )?.gameSelection;
  if (selection === 'home') {
    return game?.homeTeam;
  }
  return selection === 'away' ? game?.awayTeam : undefined;
};

/**
 * "Yes · Chicago", or "Yes · Derrick Henry 60+ yards" for a titled `choice`
 * card. Other group types don't show their label. When the entry's context
 * names the Market with `marketLabels`, the title is the entry's name, as on
 * every other screen: "Yes · Josh Jacobs · 60+".
 */
const getTitle = (
  position: PredictPosition,
  heldOutcome?: PredictOutcome,
  market?: PredictMarket,
  isUpDown = false,
): string => {
  if (position.context?.marketLabels) {
    return getOutcomeName(position.side, position.context);
  }
  const outcome =
    position.context?.outcomeLabel ??
    (heldOutcome?.label || getOutcomeName(position.side));
  // "Yes · Up" would read as two answers: an Up/Down side is its own label.
  if (isUpDown) {
    return outcome;
  }
  const label =
    market?.group?.groupType === 'choice' ? market.group.label : undefined;
  const name = label ? `${label} ${outcome}` : outcome;
  return strings('predict_next.event.position.title', {
    side: strings(`predict_next.portfolio.outcome_side.${position.side}`),
    name,
  });
};

interface ResolvedResult {
  text: string;
  tone: 'won' | 'lost' | 'neutral';
  /** The text carries an amount, so privacy mode hides it. */
  isSensitive: boolean;
}

/**
 * Whether a resolved Position won. The Market's `result` decides, because the
 * Position's PnL includes the entry fees: a winner can show a PnL of zero or
 * below. Without a result, a payout above zero means it won; the PnL sign is
 * the last resort. `undefined` when none of them says.
 */
const didPositionWin = (
  position: PredictPosition,
  market?: PredictMarket,
): boolean | undefined => {
  const { currentValue, unrealizedPnl } = position;
  if (market?.result !== undefined) {
    return market.result === position.side;
  }
  if (currentValue !== undefined) {
    return Number(currentValue) > 0;
  }
  if (unrealizedPnl !== undefined && Number(unrealizedPnl) !== 0) {
    return Number(unrealizedPnl) > 0;
  }
  return undefined;
};

/**
 * How a resolved Position ended, as the Polymarket Up/Down page writes it:
 * "Won $X" (what it paid) or "Lost $X" (what it cost). Which one comes from
 * {@link didPositionWin}; the amount is the Position's own value (a win) or
 * cost (a loss). When that amount is missing, the line names the winning side
 * from the Market's `result` ("Down won"). Neither: no line.
 */
const getResolvedResult = (
  position: PredictPosition,
  market?: PredictMarket,
): ResolvedResult | undefined => {
  const { costBasis, currentValue } = position;
  const didWin = didPositionWin(position, market);
  if (didWin === true && currentValue !== undefined) {
    return {
      text: strings('predict_next.event.position.won', {
        amount: formatUsdAmount(currentValue),
      }),
      tone: 'won',
      isSensitive: true,
    };
  }
  if (didWin === false && costBasis !== undefined) {
    return {
      text: strings('predict_next.event.position.lost', {
        amount: formatUsdAmount(costBasis),
      }),
      tone: 'lost',
      isSensitive: true,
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

const RESULT_COLOR: Record<ResolvedResult['tone'], TextColor> = {
  won: TextColor.SuccessDefault,
  lost: TextColor.ErrorDefault,
  neutral: TextColor.TextAlternative,
};

/** The right-hand side of a resolved Position: how it ended. */
const ResolvedValue = ({
  result,
  isPrivacyMode,
  testID,
}: {
  result?: ResolvedResult;
  isPrivacyMode: boolean;
  testID: string;
}) =>
  result === undefined ? null : (
    <SensitiveText
      variant={TextVariant.BodyMd}
      fontWeight={FontWeight.Medium}
      color={RESULT_COLOR[result.tone]}
      isHidden={isPrivacyMode && result.isSensitive}
      length={SensitiveTextLength.Short}
      testID={testID}
    >
      {result.text}
    </SensitiveText>
  );

const PositionImage = ({
  team,
  imageUrl,
}: {
  team?: PredictTeam;
  imageUrl?: string;
}) => {
  const tw = useTailwind();
  if (team) {
    return (
      <TeamLogo
        team={team}
        abbreviation={getTeamAbbreviation(team)}
        size="medium"
      />
    );
  }
  return imageUrl ? (
    <ExpoImage
      source={imageUrl}
      recyclingKey={imageUrl}
      contentFit="cover"
      style={tw.style('h-10 w-10 rounded-lg')}
      accessible={false}
    />
  ) : null;
};

/**
 * One Position on the Event screen: what it is, its chance to win, its value
 * and PnL, and Buy more and Cash Out. A resolved Position (an Up/Down window
 * keeps them) shows how it ended instead, with no buttons. Amounts follow
 * privacy mode.
 */
const EventPositionCardComponent = ({
  position,
  market,
  game,
  isPrivacyMode,
  isUpDown = false,
  isWindowOver = false,
  onOrder,
  onCashOut,
  testIds,
}: EventPositionCardProps) => {
  const tw = useTailwind();
  const heldOutcome = market?.outcomes.find(
    (outcome) => outcome.side === position.side,
  );
  const title = getTitle(position, heldOutcome, market, isUpDown);
  const isResolved = position.status !== 'open';
  // A resolved Market's last price is not a chance to win.
  const chance = isResolved
    ? undefined
    : getAskPricePercent(heldOutcome?.askPrice);
  const chanceText =
    chance === undefined
      ? undefined
      : strings('predict_next.event.position.chance_to_win', {
          percent: Math.round(chance),
        });
  const price = formatAskPrice(heldOutcome?.askPrice);
  const isTradingOpen = !isWindowOver;
  const canBuy =
    isTradingOpen &&
    market !== undefined &&
    heldOutcome !== undefined &&
    isOutcomeTradeable(market, heldOutcome);
  // An Up/Down window that stopped trading has nothing to sell into.
  const canCashOut =
    !isUpDown || (isTradingOpen && market?.status === 'active');
  const { averagePrice, currentValue, unrealizedPnl, unrealizedPnlPercent } =
    position;
  const shares = formatSharesAmount(position.shares);
  const averagePriceText = formatAskPrice(averagePrice);
  let holding: string | undefined;
  if (!isPrivacyMode) {
    holding =
      averagePriceText === undefined
        ? strings('predict_next.event.position.holding_shares', { shares })
        : strings('predict_next.event.position.holding', {
            shares,
            price: averagePriceText,
          });
  }

  return (
    <Box testID={testIds.root} twClassName="gap-4 rounded-2xl bg-section p-4">
      <Box twClassName="flex-row items-center gap-3">
        <PositionImage
          team={getMarketTeam(market, game)}
          imageUrl={position.context?.imageUrl}
        />
        <Box
          twClassName="min-w-0 flex-1"
          accessible
          accessibilityLabel={[title, chanceText, holding]
            .filter(Boolean)
            .join(', ')}
        >
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            numberOfLines={2}
          >
            {title}
          </Text>
          {chanceText === undefined ? null : (
            <Text
              variant={TextVariant.BodySm}
              style={tw.style('text-alternative')}
              testID={testIds.chance}
            >
              {chanceText}
            </Text>
          )}
        </Box>
        {isResolved ? (
          <ResolvedValue
            result={getResolvedResult(position, market)}
            isPrivacyMode={isPrivacyMode}
            testID={testIds.result}
          />
        ) : (
          <Box twClassName="items-end">
            <SensitiveText
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              isHidden={isPrivacyMode}
              length={SensitiveTextLength.Short}
              testID={testIds.value}
            >
              {currentValue === undefined
                ? NO_VALUE
                : formatUsdAmount(currentValue)}
            </SensitiveText>
            {unrealizedPnl === undefined ? null : (
              <SensitiveText
                variant={TextVariant.BodySm}
                style={tw.style(pnlToneClassName(unrealizedPnl))}
                isHidden={isPrivacyMode}
                length={SensitiveTextLength.Short}
                testID={testIds.pnl}
              >
                {formatPositionPnl(unrealizedPnl, unrealizedPnlPercent)}
              </SensitiveText>
            )}
          </Box>
        )}
      </Box>
      {isResolved ? null : (
        <Box twClassName="flex-row gap-2">
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            style={tw.style('h-12 min-w-0 flex-1 rounded-full bg-muted')}
            isDisabled={!canBuy}
            accessibilityLabel={
              price === undefined
                ? strings('predict_next.event.position.buy_price_unavailable')
                : undefined
            }
            accessibilityState={{ disabled: !canBuy }}
            onPress={
              canBuy && market && heldOutcome
                ? () => onOrder(market, heldOutcome)
                : undefined
            }
            testID={testIds.buy}
          >
            {strings('predict_next.event.position.buy', {
              price: price ?? NO_VALUE,
            })}
          </Button>
          {canCashOut ? (
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Lg}
              style={tw.style('h-12 min-w-0 flex-1 rounded-full bg-muted')}
              onPress={() => onCashOut(position)}
              testID={testIds.cashOut}
            >
              {strings('predict_next.portfolio.cash_out')}
            </Button>
          ) : null}
        </Box>
      )}
    </Box>
  );
};

export const EventPositionCard = React.memo(EventPositionCardComponent);
