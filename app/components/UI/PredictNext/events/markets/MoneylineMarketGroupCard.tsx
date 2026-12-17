import React, { useCallback } from 'react';
import { Box } from '@metamask/design-system-react-native';
import { useTheme } from '../../../../../util/theme';
import type { PredictGame, PredictMarket, PredictOutcome } from '../../types';
import {
  getGameTeamPresentation,
  useGameTeamColors,
  type GameSelection,
} from '../game';
import { TeamLogo, type TeamLogoVariant } from '../shared/ui';
import {
  ChoiceMarketGroupCard,
  type ChoiceRowAppearance,
} from './ChoiceMarketGroupCard';
import { MoneylineMarketGroupCardTestIds } from './MoneylineMarketGroupCard.testIds';

export interface MoneylineMarketGroupCardProps {
  groupKey: string;
  /** The Markets of one moneyline `choice` group, one per option. */
  markets: readonly PredictMarket[];
  game: PredictGame;
  /** `flag` for tennis Players. Defaults to Team logos. */
  logoVariant?: TeamLogoVariant;
  onOrder?: (market: PredictMarket, outcome: PredictOutcome) => void;
  /** Opens an option's Market rules from its Team name. */
  onRulesPress?: (market: PredictMarket) => void;
}

const toSelection = (outcome: PredictOutcome): GameSelection | undefined =>
  outcome.gameSelection === 'home' || outcome.gameSelection === 'away'
    ? outcome.gameSelection
    : undefined;

/**
 * A moneyline: a choice card with no title, one row per option. Team rows
 * show the Team logo, name and color; an option without a Team (a period
 * tie) uses a neutral avatar and color.
 */
export const MoneylineMarketGroupCard = React.memo(
  ({
    groupKey,
    markets,
    game,
    logoVariant,
    onOrder,
    onRulesPress,
  }: MoneylineMarketGroupCardProps) => {
    const { colors } = useTheme();
    const teamColors = useGameTeamColors(game);
    const describeRow = useCallback(
      (market: PredictMarket, yes: PredictOutcome): ChoiceRowAppearance => {
        const selection = toSelection(yes);
        const presentation = selection
          ? getGameTeamPresentation(game, selection)
          : undefined;
        return {
          label: presentation?.team.name ?? yes.label,
          color: selection ? teamColors[selection] : colors.text.alternative,
          leading: presentation ? (
            <TeamLogo
              {...presentation}
              size="medium"
              variant={logoVariant}
              testID={MoneylineMarketGroupCardTestIds.logo(groupKey, market.id)}
              fallbackTestID={MoneylineMarketGroupCardTestIds.logoFallback(
                groupKey,
                market.id,
              )}
            />
          ) : (
            <Box
              className="size-10 rounded-full bg-muted"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              testID={MoneylineMarketGroupCardTestIds.logoFallback(
                groupKey,
                market.id,
              )}
            />
          ),
        };
      },
      [colors.text.alternative, game, groupKey, logoVariant, teamColors],
    );

    return (
      <ChoiceMarketGroupCard
        groupKey={groupKey}
        markets={markets}
        describeRow={describeRow}
        onOrder={onOrder}
        onRulesPress={onRulesPress}
        testIds={MoneylineMarketGroupCardTestIds}
      />
    );
  },
);

MoneylineMarketGroupCard.displayName = 'MoneylineMarketGroupCard';
