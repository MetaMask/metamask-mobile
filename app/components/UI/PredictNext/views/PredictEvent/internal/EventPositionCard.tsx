import React, { type ReactNode } from 'react';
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
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../../locales/i18n';
import {
  getGameOutcomeLabel,
  getGameTeamPresentation,
  isDrawOutcome,
  type GameTeamPresentation,
} from '../../../events/game';
import {
  formatAskPrice,
  formatPercentValue,
  formatPriceCents,
  getAskPricePercent,
} from '../../../events/shared/formatting';
import { isOutcomeTradeable } from '../../../events/shared/tradeable';
import { TeamLogo, type TeamLogoVariant } from '../../../events/shared/ui';
import type {
  PredictGame,
  PredictMarket,
  PredictOutcome,
  PredictPosition,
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
  /** `flag` for tennis Players. Defaults to Team logos. */
  logoVariant?: TeamLogoVariant;
  isPrivacyMode: boolean;
  onOrder: (market: PredictMarket, outcome: PredictOutcome) => void;
  onCashOut: (position: PredictPosition) => void;
  testIds: EventPositionCardTestIds;
}

/** The Team the Market's yes side backs; both sides show it. */
const getMarketTeam = (
  market?: PredictMarket,
  game?: PredictGame,
): GameTeamPresentation | undefined => {
  const selection = market?.outcomes.find(
    (outcome) => outcome.side === 'yes',
  )?.gameSelection;
  return game && (selection === 'home' || selection === 'away')
    ? getGameTeamPresentation(game, selection)
    : undefined;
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
): string => {
  if (position.context?.marketLabels) {
    return getOutcomeName(position.side, position.context);
  }
  const outcome =
    heldOutcome && isDrawOutcome(heldOutcome)
      ? getGameOutcomeLabel(heldOutcome)
      : (position.context?.outcomeLabel ??
        (heldOutcome?.label || getOutcomeName(position.side)));
  const label =
    market?.group?.groupType === 'choice' ? market.group.label : undefined;
  const name = label ? `${label} ${outcome}` : outcome;
  return strings('predict_next.event.position.title', {
    side: strings(`predict_next.portfolio.outcome_side.${position.side}`),
    name,
  });
};

/** "64% chance to win" from the held Outcome's ask, or `undefined`. */
export const getPositionChanceText = (
  heldOutcome?: PredictOutcome,
): string | undefined => {
  const chance = getAskPricePercent(heldOutcome?.askPrice);
  const percent = formatPercentValue(chance);
  return percent === undefined
    ? undefined
    : strings('predict_next.event.position.chance_to_win', { percent });
};

/** "12 shares at 64¢" for screen readers, or `undefined` in privacy mode. */
export const getPositionHoldingText = (
  position: PredictPosition,
  isPrivacyMode: boolean,
): string | undefined => {
  if (isPrivacyMode) {
    return undefined;
  }
  const shares = formatSharesAmount(position.shares);
  const averagePriceText = formatPriceCents(position.averagePrice);
  return averagePriceText === undefined
    ? strings('predict_next.event.position.holding_shares', { shares })
    : strings('predict_next.event.position.holding', {
        shares,
        price: averagePriceText,
      });
};

const PositionImage = ({
  teamPresentation,
  logoVariant,
  imageUrl,
}: {
  teamPresentation?: GameTeamPresentation;
  logoVariant?: TeamLogoVariant;
  imageUrl?: string;
}) => {
  const tw = useTailwind();
  if (teamPresentation) {
    return (
      <TeamLogo {...teamPresentation} size="medium" variant={logoVariant} />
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

export interface PositionCardFrameProps {
  testID: string;
  teamPresentation?: GameTeamPresentation;
  /** `flag` for tennis Players. Defaults to Team logos. */
  logoVariant?: TeamLogoVariant;
  imageUrl?: string;
  title: string;
  /** The line under the title, such as the chance to win. */
  detail?: string;
  detailTestID?: string;
  /** What a screen reader says for the title block. */
  accessibilityLabel: string;
  /** The right-hand side: the value, or how the Position ended. */
  value: ReactNode;
  /** The row of buttons under the card, if any. */
  actions?: ReactNode;
}

/**
 * The frame every Position card on the Event screen shares: the image, the
 * title over its detail line, a value on the right, and an optional row of
 * actions. Each caller composes its own value and actions.
 */
export const PositionCardFrame = ({
  testID,
  teamPresentation,
  logoVariant,
  imageUrl,
  title,
  detail,
  detailTestID,
  accessibilityLabel,
  value,
  actions,
}: PositionCardFrameProps) => {
  const tw = useTailwind();
  return (
    <Box testID={testID} className="gap-4 rounded-2xl bg-section p-4">
      <Box className="flex-row items-center gap-3">
        <PositionImage
          teamPresentation={teamPresentation}
          logoVariant={logoVariant}
          imageUrl={imageUrl}
        />
        <Box
          className="min-w-0 flex-1"
          accessible
          accessibilityLabel={accessibilityLabel}
        >
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            numberOfLines={2}
          >
            {title}
          </Text>
          {detail === undefined ? null : (
            <Text
              variant={TextVariant.BodySm}
              style={tw.style('text-alternative')}
              testID={detailTestID}
            >
              {detail}
            </Text>
          )}
        </Box>
        {value}
      </Box>
      {actions ?? null}
    </Box>
  );
};

/** An open Position's value and PnL. Both follow privacy mode. */
export const PositionOpenValue = ({
  position,
  isPrivacyMode,
  valueTestID,
  pnlTestID,
}: {
  position: PredictPosition;
  isPrivacyMode: boolean;
  valueTestID: string;
  pnlTestID: string;
}) => {
  const tw = useTailwind();
  const { currentValue, unrealizedPnl, unrealizedPnlPercent } = position;
  return (
    <Box className="items-end">
      <SensitiveText
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        isHidden={isPrivacyMode}
        length={SensitiveTextLength.Short}
        testID={valueTestID}
      >
        {currentValue === undefined ? NO_VALUE : formatUsdAmount(currentValue)}
      </SensitiveText>
      {unrealizedPnl === undefined ? null : (
        <SensitiveText
          variant={TextVariant.BodySm}
          style={tw.style(pnlToneClassName(unrealizedPnl))}
          isHidden={isPrivacyMode}
          length={SensitiveTextLength.Short}
          testID={pnlTestID}
        >
          {formatPositionPnl(unrealizedPnl, unrealizedPnlPercent)}
        </SensitiveText>
      )}
    </Box>
  );
};

/**
 * "Buy 64¢" and, when `onCashOut` is given, "Cash out". Buy is disabled
 * without `onBuy`, and `closedLabel` replaces it on a Market that no longer
 * trades.
 */
export const PositionActions = ({
  price,
  closedLabel,
  onBuy,
  onCashOut,
  buyTestID,
  cashOutTestID,
}: {
  /** The held Outcome's ask, already formatted (`64¢`). */
  price?: string;
  /** Shown on a disabled Buy instead of a price ("Trading closed"). */
  closedLabel?: string;
  onBuy?: () => void;
  onCashOut?: () => void;
  buyTestID: string;
  cashOutTestID: string;
}) => {
  const tw = useTailwind();
  const canBuy = onBuy !== undefined;
  return (
    <Box className="flex-row gap-2">
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Lg}
        style={tw.style('h-12 min-w-0 flex-1 rounded-full bg-muted')}
        isDisabled={!canBuy}
        accessibilityLabel={
          closedLabel === undefined && price === undefined
            ? strings('predict_next.event.position.buy_price_unavailable')
            : undefined
        }
        accessibilityState={{ disabled: !canBuy }}
        onPress={onBuy}
        testID={buyTestID}
      >
        {closedLabel ??
          strings('predict_next.event.position.buy', {
            price: price ?? NO_VALUE,
          })}
      </Button>
      {onCashOut === undefined ? null : (
        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          style={tw.style('h-12 min-w-0 flex-1 rounded-full bg-muted')}
          onPress={onCashOut}
          testID={cashOutTestID}
        >
          {strings('predict_next.portfolio.cash_out')}
        </Button>
      )}
    </Box>
  );
};

/**
 * One open Position on the Event screen: what it is, its chance to win, its
 * value and PnL, and Buy more and Cash Out. Amounts follow privacy mode.
 */
const EventPositionCardComponent = ({
  position,
  market,
  game,
  logoVariant,
  isPrivacyMode,
  onOrder,
  onCashOut,
  testIds,
}: EventPositionCardProps) => {
  const heldOutcome = market?.outcomes.find(
    (outcome) => outcome.side === position.side,
  );
  const title = getTitle(position, heldOutcome, market);
  const chanceText = getPositionChanceText(heldOutcome);
  const holding = getPositionHoldingText(position, isPrivacyMode);
  const canBuy =
    market !== undefined &&
    heldOutcome !== undefined &&
    isOutcomeTradeable(market, heldOutcome);

  return (
    <PositionCardFrame
      testID={testIds.root}
      teamPresentation={getMarketTeam(market, game)}
      logoVariant={logoVariant}
      imageUrl={position.context?.imageUrl}
      title={title}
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
          onBuy={
            canBuy && market && heldOutcome
              ? () => onOrder(market, heldOutcome)
              : undefined
          }
          onCashOut={() => onCashOut(position)}
          buyTestID={testIds.buy}
          cashOutTestID={testIds.cashOut}
        />
      }
    />
  );
};

export const EventPositionCard = React.memo(EventPositionCardComponent);
