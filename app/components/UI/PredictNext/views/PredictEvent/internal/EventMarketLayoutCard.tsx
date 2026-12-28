import React, { useCallback, useEffect } from 'react';
import { DevLogger } from '../../../../../../core/SDKConnect/utils/DevLogger';
import { strings } from '../../../../../../../locales/i18n';
import { useTheme } from '../../../../../../util/theme';
import { PREDICT_MARKET_TYPES } from '../../../constants';
import { getGameOutcomeLabel, useGameTeamColors } from '../../../events/game';
import {
  ChoiceMarketGroupCard,
  MarketStandardCard,
  MoneylineMarketGroupCard,
  SpreadMarketGroupCard,
  ThresholdMarketGroupCard,
  TotalMarketGroupCard,
} from '../../../events/markets';
import type {
  PredictGame,
  PredictMarket,
  PredictOutcome,
} from '../../../types';
import type { TeamLogoVariant } from '../../../events/shared/ui';
import type { MarketLayoutCard } from './createMarketLayoutProjection';

export type EventMarketCardPresentation = 'section' | 'standalone';

export interface EventMarketLayoutCardProps {
  card: MarketLayoutCard;
  /**
   * `section` sits under a section header (no card title on spread/total);
   * `standalone` renders unlaid-out spread/total pickers with their own title.
   */
  presentation?: EventMarketCardPresentation;
  game?: PredictGame;
  /** `flag` for tennis Players. Defaults to Team logos. */
  logoVariant?: TeamLogoVariant;
  /** The line chosen in this card's picker, if any. */
  selectedMarketId?: PredictMarket['id'];
  onSelectMarket: (groupKey: string, marketId: PredictMarket['id']) => void;
  onOrder: (market: PredictMarket, outcome: PredictOutcome) => void;
  onRulesPress: (market: PredictMarket) => void;
}

const StandardCards = ({
  markets,
  onOrder,
  onRulesPress,
}: {
  markets: readonly PredictMarket[];
  onOrder: EventMarketLayoutCardProps['onOrder'];
  onRulesPress: EventMarketLayoutCardProps['onRulesPress'];
}): React.ReactElement => (
  <>
    {markets.map((market) => (
      <MarketStandardCard
        key={market.id}
        market={market}
        onOrder={onOrder}
        onRulesPress={onRulesPress}
      />
    ))}
  </>
);

/** Lines of a market type with no card yet: one standard card per line. */
const UnknownLineCards = ({
  marketType,
  ...props
}: {
  marketType: string;
  markets: readonly PredictMarket[];
  onOrder: EventMarketLayoutCardProps['onOrder'];
  onRulesPress: EventMarketLayoutCardProps['onRulesPress'];
}): React.ReactElement => {
  useEffect(() => {
    DevLogger.log(
      `[PredictNext] No card for marketType "${marketType}"; showing its lines as standard cards`,
    );
  }, [marketType]);

  return <StandardCards {...props} />;
};

/**
 * A team total is titled with its Team: the one its yes Outcome backs.
 * Without a Game or a Team, it reads "Team total".
 */
const getTeamTotalTitle = (
  markets: readonly PredictMarket[],
  game?: PredictGame,
): string => {
  const selection = markets[0]?.outcomes.find(
    (outcome) => outcome.side === 'yes',
  )?.gameSelection;
  const team =
    selection === 'home'
      ? game?.homeTeam
      : selection === 'away'
        ? game?.awayTeam
        : undefined;
  return team?.name ?? strings('predict_next.event.market_layout.team_total');
};

/**
 * A moneyline backs a different Team (or the tie) on every row. Rows that all
 * back one Team, or a single row, can't tell, so neither is one.
 */
const isMoneyline = (markets: readonly PredictMarket[]): boolean => {
  const selections = markets.map(
    (market) =>
      market.outcomes.find((outcome) => outcome.side === 'yes')
        ?.gameSelection ?? 'tie',
  );
  return (
    selections.length > 1 && new Set(selections).size === selections.length
  );
};

/**
 * A choice card read from its outcome labels: each row in the color of the Team its yes side backs, without an avatar;
 * neutral without a Game or a Team. Untitled when the backend sent no label.
 */
const LabelledChoiceCard = ({
  game,
  ...props
}: {
  groupKey: string;
  markets: readonly PredictMarket[];
  title?: string;
  game?: PredictGame;
  onOrder: EventMarketLayoutCardProps['onOrder'];
  onRulesPress: EventMarketLayoutCardProps['onRulesPress'];
}): React.ReactElement => {
  const { colors } = useTheme();
  const teamColors = useGameTeamColors(game);
  const describeRow = useCallback(
    (_market: PredictMarket, yes: PredictOutcome) => {
      const selection = yes.gameSelection;
      return {
        label: getGameOutcomeLabel(yes),
        color:
          game && (selection === 'home' || selection === 'away')
            ? teamColors[selection]
            : colors.text.alternative,
      };
    },
    [colors.text.alternative, game, teamColors],
  );

  return <ChoiceMarketGroupCard {...props} describeRow={describeRow} />;
};

/** Market types a line picker renders; any other type lists every line. */
const LINE_PICKER_MARKET_TYPES: ReadonlySet<string> = new Set([
  PREDICT_MARKET_TYPES.SPREAD,
  PREDICT_MARKET_TYPES.TOTAL,
  PREDICT_MARKET_TYPES.THRESHOLD,
  PREDICT_MARKET_TYPES.TEAM_TOTAL,
]);

/**
 * Market ids {@link EventMarketLayoutCard} prices for this card: the one
 * Market of a standard card, every row of a choice card, the selected line of
 * a line picker (its other lines show only their line value), and every line
 * of a market type with no picker, which renders as standard cards.
 */
export const getLayoutCardMarketIds = (
  card: MarketLayoutCard,
  selectedMarketId?: PredictMarket['id'],
): PredictMarket['id'][] => {
  if (card.type === 'standard') {
    return [card.market.id];
  }
  if (
    card.type === 'choice' ||
    !LINE_PICKER_MARKET_TYPES.has(card.marketType)
  ) {
    return card.markets.map((market) => market.id);
  }
  const selectedMarket =
    card.markets.find((market) => market.id === selectedMarketId) ??
    card.markets[0];
  return selectedMarket ? [selectedMarket.id] : [];
};

const LinePickerCard = ({
  card,
  presentation,
  game,
  selectedMarketId,
  onSelectMarket,
  onOrder,
  onRulesPress,
}: {
  card: Extract<MarketLayoutCard, { type: 'marketSelector' }>;
  presentation: EventMarketCardPresentation;
  game?: PredictGame;
  selectedMarketId?: PredictMarket['id'];
  onSelectMarket: EventMarketLayoutCardProps['onSelectMarket'];
  onOrder: EventMarketLayoutCardProps['onOrder'];
  onRulesPress: EventMarketLayoutCardProps['onRulesPress'];
}): React.ReactElement | null => {
  const handleSelectMarket = useCallback(
    (marketId: PredictMarket['id']): void => {
      onSelectMarket(card.key, marketId);
    },
    [card.key, onSelectMarket],
  );

  const selectedMarket =
    card.markets.find((market) => market.id === selectedMarketId) ??
    card.markets[0];
  if (!selectedMarket) {
    return null;
  }

  const groupProps = {
    groupKey: card.key,
    markets: card.markets,
    selectedMarket,
    onSelectMarket: handleSelectMarket,
    onOrder,
  };
  const isStandalone = presentation === 'standalone';
  const standaloneRulesPress = isStandalone ? onRulesPress : undefined;
  const outcomeRulesPress = isStandalone && !game ? undefined : onRulesPress;

  switch (card.marketType) {
    case PREDICT_MARKET_TYPES.SPREAD:
      return (
        <SpreadMarketGroupCard
          {...groupProps}
          title={
            isStandalone ? strings('predict.market_groups.spread') : undefined
          }
          game={game}
          onRulesPress={standaloneRulesPress}
          onOutcomeRulesPress={outcomeRulesPress}
        />
      );
    case PREDICT_MARKET_TYPES.TOTAL:
      return (
        <TotalMarketGroupCard
          {...groupProps}
          title={
            isStandalone
              ? strings('predict.market_groups.total_points')
              : undefined
          }
          onRulesPress={standaloneRulesPress}
          onOutcomeRulesPress={outcomeRulesPress}
        />
      );
    case PREDICT_MARKET_TYPES.THRESHOLD:
      return (
        <ThresholdMarketGroupCard {...groupProps} onRulesPress={onRulesPress} />
      );
    case PREDICT_MARKET_TYPES.TEAM_TOTAL:
      return (
        <TotalMarketGroupCard
          {...groupProps}
          title={getTeamTotalTitle(card.markets, game)}
          onOutcomeRulesPress={onRulesPress}
        />
      );
    default:
      return (
        <UnknownLineCards
          marketType={card.marketType}
          markets={card.markets}
          onOrder={onOrder}
          onRulesPress={onRulesPress}
        />
      );
  }
};

/**
 * Renders each projected card with the component for its group's shape.
 * Inside a section, spread and total pickers omit their title and open rules
 * from Outcome labels; standalone pickers carry their own title and rules
 * action. A team total's title names the Team but stays inert. A threshold
 * picker opens rules from its title.
 */
export const EventMarketLayoutCard = React.memo(
  ({
    card,
    presentation = 'section',
    game,
    logoVariant,
    selectedMarketId,
    onSelectMarket,
    onOrder,
    onRulesPress,
  }: EventMarketLayoutCardProps): React.ReactElement | null => {
    if (card.type === 'standard') {
      return (
        <MarketStandardCard
          market={card.market}
          onOrder={onOrder}
          onRulesPress={onRulesPress}
        />
      );
    }

    if (card.type === 'choice') {
      const label = card.markets.find((market) => market.group?.label)?.group
        ?.label;
      if (label === undefined && !game) {
        return (
          <StandardCards
            markets={card.markets}
            onOrder={onOrder}
            onRulesPress={onRulesPress}
          />
        );
      }
      if (label === undefined && game && isMoneyline(card.markets)) {
        return (
          <MoneylineMarketGroupCard
            groupKey={card.key}
            markets={card.markets}
            game={game}
            logoVariant={logoVariant}
            onOrder={onOrder}
            onRulesPress={onRulesPress}
          />
        );
      }
      return (
        <LabelledChoiceCard
          groupKey={card.key}
          markets={card.markets}
          title={label}
          game={game}
          onOrder={onOrder}
          onRulesPress={onRulesPress}
        />
      );
    }

    return (
      <LinePickerCard
        card={card}
        presentation={presentation}
        game={game}
        selectedMarketId={selectedMarketId}
        onSelectMarket={onSelectMarket}
        onOrder={onOrder}
        onRulesPress={onRulesPress}
      />
    );
  },
);
