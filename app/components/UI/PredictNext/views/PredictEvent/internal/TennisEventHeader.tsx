import React from 'react';
import {
  Box,
  FontWeight,
  Tag,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import {
  createGamePresentation,
  getEventGame,
  getGameTeamOrder,
  getTennisSetCells,
  getTennisTournamentLabel,
  type GameSelection,
  type TennisSetCell,
} from '../../../events/game';
import { TeamLogo } from '../../../events/shared/ui';
import type { PredictEvent, PredictGame } from '../../../types';
import { PredictEventScreenTestIds } from '../PredictEventScreen.testIds';

const TABULAR_NUMS = { fontVariant: ['tabular-nums' as const] };

/**
 * One set's games, with the tiebreak points as a superscript. A won set is
 * in the default color, a lost or running set is muted.
 */
const SetCell = ({
  cell,
  selection,
  index,
}: {
  cell: TennisSetCell;
  selection: GameSelection;
  index: number;
}): React.ReactElement => (
  <Box
    testID={PredictEventScreenTestIds.tennisSet(selection, index)}
    className="w-6 flex-row items-start justify-center"
  >
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={cell.won ? FontWeight.Bold : FontWeight.Medium}
      color={cell.won ? TextColor.TextDefault : TextColor.TextAlternative}
      style={TABULAR_NUMS}
    >
      {cell.games}
    </Text>
    {cell.tiebreak !== undefined ? (
      <Text
        testID={PredictEventScreenTestIds.tennisTiebreak(selection, index)}
        variant={TextVariant.BodyXs}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
        className="-mt-0.5"
        style={TABULAR_NUMS}
      >
        {cell.tiebreak}
      </Text>
    ) : null}
  </Box>
);

interface PlayerRowProps {
  event: PredictEvent;
  game: PredictGame;
  selection: GameSelection;
  isLive: boolean;
}

/**
 * One Player's row: flag, seed, name and serving dot, then one cell per set,
 * a divider and the current game's points while the match is live. The name
 * gives way first, so long names truncate and the score always shows.
 */
const PlayerRow = ({
  event,
  game,
  selection,
  isLive,
}: PlayerRowProps): React.ReactElement => {
  const { team, abbreviation } = createGamePresentation(event, game).teams[
    selection
  ];
  const tennis = game.tennis;
  const seed = tennis?.seed?.[selection];
  const cells = getTennisSetCells(game, selection);
  const isServing = isLive && tennis?.server === selection;
  const points = isLive ? tennis?.currentGame?.[selection] : undefined;
  const setsWon = game.score?.[selection];
  const accessibilityLabel = [
    team.name,
    seed === undefined
      ? undefined
      : strings('predict_next.event.tennis.seed_accessibility_label', {
          seed,
        }),
    isServing ? strings('predict_next.event.tennis.serving') : undefined,
    setsWon === undefined
      ? undefined
      : strings('predict_next.event.tennis.sets_won_accessibility_label', {
          count: setsWon,
        }),
    cells.length > 0
      ? strings('predict_next.event.tennis.games_accessibility_label', {
          games: cells.map((cell) => cell.games).join(', '),
        })
      : undefined,
    points === undefined
      ? undefined
      : strings('predict_next.event.tennis.points_accessibility_label', {
          points,
        }),
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Box
      testID={PredictEventScreenTestIds.team(selection)}
      accessible
      accessibilityLabel={accessibilityLabel}
      className="flex-row items-center gap-2"
    >
      <TeamLogo
        team={team}
        abbreviation={abbreviation}
        size="xs"
        testID={PredictEventScreenTestIds.teamLogo(selection)}
        fallbackTestID={PredictEventScreenTestIds.teamLogoFallback(selection)}
      />
      <Box className="min-w-0 flex-1 flex-row items-center gap-1">
        {seed === undefined ? null : (
          <Text
            testID={PredictEventScreenTestIds.tennisSeed(selection)}
            variant={TextVariant.BodySm}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextAlternative}
            className="shrink-0"
          >
            {`(${seed})`}
          </Text>
        )}
        <Text
          testID={PredictEventScreenTestIds.teamName(selection)}
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
          className="min-w-0 shrink"
        >
          {team.name}
        </Text>
        {isServing ? (
          <Box
            testID={PredictEventScreenTestIds.tennisServer(selection)}
            className="size-2 shrink-0 rounded-full bg-success-default"
          />
        ) : null}
      </Box>
      <Box className="shrink-0 flex-row items-center">
        {cells.map((cell, index) => (
          <SetCell
            // Sets only grow and never reorder.
            // eslint-disable-next-line react/no-array-index-key
            key={index}
            cell={cell}
            selection={selection}
            index={index}
          />
        ))}
      </Box>
      {isLive && tennis?.currentGame ? (
        <>
          <Box className="h-5 w-px shrink-0 bg-border-muted" />
          <Text
            testID={PredictEventScreenTestIds.tennisPoints(selection)}
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Bold}
            className="w-7 shrink-0 text-center"
            style={TABULAR_NUMS}
          >
            {points}
          </Text>
        </>
      ) : null}
    </Box>
  );
};

/** LIVE with the dot, FINAL, or the start date and time before the match. */
const TennisStatus = ({
  event,
  game,
}: {
  event: PredictEvent;
  game: PredictGame;
}): React.ReactElement => {
  const { label, metadata } = createGamePresentation(event, game).status.detail;
  const isLive = game.status === 'in_progress';
  return (
    <Box className="flex-row items-center gap-1">
      {isLive ? (
        <Box
          testID={PredictEventScreenTestIds.LIVE_DOT}
          className="size-2.5 shrink-0 rounded-full bg-success-default"
        />
      ) : null}
      <Text
        testID={PredictEventScreenTestIds.GAME_STATUS}
        variant={TextVariant.BodyXs}
        fontWeight={FontWeight.Bold}
        color={isLive ? TextColor.SuccessDefault : TextColor.TextAlternative}
        numberOfLines={1}
      >
        {label}
      </Text>
      {metadata ? (
        <Text
          testID={PredictEventScreenTestIds.GAME_METADATA}
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
          numberOfLines={1}
          className="min-w-0 shrink"
        >
          {`· ${metadata}`}
        </Text>
      ) : null}
    </Box>
  );
};

/**
 * The tennis match header: the tournament and round tag, the match status,
 * and a two-row scoreboard. Pre-match it shows the Players and the start;
 * live it adds the serving dot and the current game; settled it keeps the
 * final sets with the winner's sets in bold.
 */
export const TennisEventHeader = ({
  event,
}: {
  event: PredictEvent;
}): React.ReactElement | null => {
  const game = getEventGame(event);
  if (!game) {
    return null;
  }

  const order = getGameTeamOrder(game);
  const tournament = getTennisTournamentLabel(event);
  const isLive = game.status === 'in_progress';

  return (
    <Box
      testID={PredictEventScreenTestIds.TENNIS_HEADER}
      className="gap-3 px-4 pt-4"
    >
      <Box className="flex-row flex-wrap items-center gap-2">
        {tournament ? (
          <Tag
            testID={PredictEventScreenTestIds.TENNIS_TOURNAMENT}
            textProps={{ numberOfLines: 1 }}
          >
            {tournament}
          </Tag>
        ) : null}
        <TennisStatus event={event} game={game} />
      </Box>
      <Box className="gap-3 rounded-xl bg-muted p-3">
        <PlayerRow
          event={event}
          game={game}
          selection={order[0]}
          isLive={isLive}
        />
        <PlayerRow
          event={event}
          game={game}
          selection={order[1]}
          isLive={isLive}
        />
      </Box>
    </Box>
  );
};
