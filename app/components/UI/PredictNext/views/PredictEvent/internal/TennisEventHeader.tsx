import React from 'react';
import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { useTheme } from '../../../../../../util/theme';
import {
  createGamePresentation,
  getEventGame,
  getGameTeamOrder,
  getTennisSetCells,
  getTennisTournamentLabel,
  type GameSelection,
  type GameStatusLine,
  type GameTeamPresentation,
  type TennisSetCell,
} from '../../../events/game';
import { TeamLogo } from '../../../events/shared/ui';
import type { PredictEvent, PredictGame } from '../../../types';
import { PredictEventScreenTestIds } from '../PredictEventScreen.testIds';

/**
 * One set's games, with the tiebreak points as a superscript. A won set is
 * in the default color, a lost or running set is muted. A set column is
 * wider only when either Player shows a tiebreak in it, so both rows line up
 * and plain sets leave the name more room.
 */
const SetCell = ({
  cell,
  selection,
  index,
  hasTiebreak,
}: {
  cell: TennisSetCell;
  selection: GameSelection;
  index: number;
  hasTiebreak: boolean;
}): React.ReactElement => (
  <Box
    testID={PredictEventScreenTestIds.tennisSet(selection, index)}
    className={`${hasTiebreak ? 'min-w-6' : 'min-w-4'} flex-row items-start justify-center`}
  >
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={cell.won ? FontWeight.Bold : FontWeight.Medium}
      color={cell.won ? TextColor.TextDefault : TextColor.TextAlternative}
      className="tabular-nums"
    >
      {cell.games}
    </Text>
    {cell.tiebreak !== undefined ? (
      <Text
        testID={PredictEventScreenTestIds.tennisTiebreak(selection, index)}
        variant={TextVariant.BodyXs}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
        className="-mt-0.5 tabular-nums"
      >
        {cell.tiebreak}
      </Text>
    ) : null}
  </Box>
);

/**
 * The thin line between the sets and the game points. It uses the muted icon
 * grey, not border-muted, which fades to near black on the dark background.
 */
const PointsDivider = ({
  selection,
}: {
  selection: GameSelection;
}): React.ReactElement => {
  const { colors } = useTheme();
  return (
    <Box
      testID={PredictEventScreenTestIds.tennisPointsDivider(selection)}
      className="h-5 w-px"
      style={{ backgroundColor: colors.icon.muted }}
    />
  );
};

/** A set's games as read aloud, with its tiebreak points when shown. */
const describeSetCell = (cell: TennisSetCell): string =>
  cell.tiebreak === undefined
    ? String(cell.games)
    : strings('predict_next.event.tennis.set_tiebreak_accessibility_label', {
        games: cell.games,
        tiebreak: cell.tiebreak,
      });

interface PlayerRowProps {
  game: PredictGame;
  player: GameTeamPresentation;
  selection: GameSelection;
  isLive: boolean;
  /** Per set, whether either Player shows a tiebreak in it. */
  tiebreakColumns: readonly boolean[];
}

/**
 * One Player's row: flag, seed, name and serving dot, then one cell per set,
 * a divider and the current game's points while the match is live. The name
 * gives way first: a long name wraps to a second line, then truncates, so the
 * score always shows.
 */
const PlayerRow = ({
  game,
  player: { team, abbreviation },
  selection,
  isLive,
  tiebreakColumns,
}: PlayerRowProps): React.ReactElement => {
  const tennis = game.tennis;
  const seed = tennis?.seed?.[selection];
  const cells = getTennisSetCells(game, selection);
  const isServing = isLive && tennis?.server === selection;
  const points = isLive ? tennis?.currentGame?.[selection] : undefined;
  // `score` holds sets won as a string; plural rules need a number.
  const setsWon = Number(game.score?.[selection]);
  const accessibilityLabel = [
    team.name,
    seed === undefined
      ? undefined
      : strings('predict_next.event.tennis.seed_accessibility_label', {
          seed,
        }),
    isServing ? strings('predict_next.event.tennis.serving') : undefined,
    game.score?.[selection] === undefined || !Number.isFinite(setsWon)
      ? undefined
      : strings('predict_next.event.tennis.sets_won_accessibility_label', {
          count: setsWon,
        }),
    cells.length > 0
      ? strings('predict_next.event.tennis.games_accessibility_label', {
          games: cells.map(describeSetCell).join(', '),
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
        variant="flag"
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
          numberOfLines={2}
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
      <Box className="shrink-0 flex-row items-center gap-1">
        {cells.map((cell, index) => (
          <SetCell
            // Sets only grow and never reorder.
            // eslint-disable-next-line react/no-array-index-key
            key={index}
            cell={cell}
            selection={selection}
            index={index}
            hasTiebreak={tiebreakColumns[index] ?? false}
          />
        ))}
      </Box>
      {isLive && tennis?.currentGame ? (
        <Box className="shrink-0 flex-row items-center gap-1.5">
          <PointsDivider selection={selection} />
          <Text
            testID={PredictEventScreenTestIds.tennisPoints(selection)}
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Bold}
            className="min-w-6 text-center tabular-nums"
          >
            {points}
          </Text>
        </Box>
      ) : null}
    </Box>
  );
};

/** LIVE with the dot, FINAL, or the start date and time before the match. */
const TennisStatus = ({
  status: { label, metadata },
  isLive,
}: {
  status: GameStatusLine;
  isLive: boolean;
}): React.ReactElement => (
  <Box
    testID={PredictEventScreenTestIds.TENNIS_STATUS_ROW}
    className="flex-row items-center justify-center gap-1"
  >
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

/**
 * The tennis match header: the match status and, below it, the tournament and
 * round in capitals, both centered over a two-row scoreboard. It sits on the screen background
 * and lines up with the back button: the list already pads it. Pre-match it shows the Players and the start;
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
  const presentation = createGamePresentation(event, game);
  const tiebreakColumns = (game.tennis?.sets ?? []).map(
    (set) => set.homeTiebreak !== undefined || set.awayTiebreak !== undefined,
  );
  const rowProps = (selection: GameSelection): PlayerRowProps => ({
    game,
    player: presentation.teams[selection],
    selection,
    isLive,
    tiebreakColumns,
  });

  return (
    <Box
      testID={PredictEventScreenTestIds.TENNIS_HEADER}
      className="gap-4 pt-4"
    >
      <Box
        testID={PredictEventScreenTestIds.TENNIS_LABELS}
        className="items-center gap-1"
      >
        <TennisStatus status={presentation.status.detail} isLive={isLive} />
        {tournament ? (
          <Text
            testID={PredictEventScreenTestIds.TENNIS_TOURNAMENT}
            variant={TextVariant.BodyXs}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextAlternative}
            numberOfLines={1}
            className="text-center uppercase"
          >
            {tournament}
          </Text>
        ) : null}
      </Box>
      <Box className="gap-3">
        <PlayerRow {...rowProps(order[0])} />
        <PlayerRow {...rowProps(order[1])} />
      </Box>
    </Box>
  );
};
