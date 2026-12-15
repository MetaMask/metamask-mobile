import React, { useState } from 'react';
import { Image as ExpoImage } from 'expo-image';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  ButtonIcon,
  ButtonIconSize,
  FontWeight,
  IconColor,
  IconName,
  Text,
  TextColor,
  TextVariant,
  type ButtonIconProps,
} from '@metamask/design-system-react-native';
import HeaderStandardGlass from '../../../../../../component-library/components-temp/HeaderStandardGlass';
import HeaderSubpageGlass from '../../../../../../component-library/components-temp/HeaderSubpageGlass';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { strings } from '../../../../../../../locales/i18n';
import {
  createGamePresentation,
  getEventGame,
  getGameTeamOrder,
  getMatchupSlot,
  shouldMirrorTeamLogo,
  type GameSelection,
} from '../../../events/game';
import { formatEventCategory } from '../../../events/shared/formatting';
import { TeamLogo } from '../../../events/shared/ui';
import type { PredictEvent, PredictTeam } from '../../../types';
import { PredictEventScreenTestIds } from '../PredictEventScreen.testIds';
import { formatWindowEnd } from './windowEndDate';

export const EventLoadingHeader = () => (
  <Box
    testID={PredictEventScreenTestIds.LOADING}
    accessibilityLabel={strings('predict.event.loading_accessibility_label')}
    className="gap-3"
  >
    <Box className="h-24 rounded-xl bg-muted" />
    <Box className="h-4 w-2/3 rounded bg-muted" />
  </Box>
);

const eventHeaderEndButtons = ({
  onRulesPress,
  onSharePress,
}: {
  onRulesPress?: () => void;
  onSharePress?: () => void;
}): ButtonIconProps[] | undefined => {
  const buttons: ButtonIconProps[] = [];
  // First icon sits rightmost in both MMDS headers and HeaderGlass.
  if (onSharePress) {
    buttons.push({
      iconName: IconName.Share,
      onPress: onSharePress,
      testID: PredictEventScreenTestIds.SHARE_BUTTON,
      accessibilityLabel: strings('predict.buttons.share'),
      accessibilityRole: 'button',
      hitSlop: 16,
    });
  }
  if (onRulesPress) {
    buttons.push({
      iconName: IconName.Question,
      onPress: onRulesPress,
      testID: PredictEventScreenTestIds.EVENT_RULES_BUTTON,
      accessibilityLabel: strings('predict.rules.event_accessibility_label'),
      accessibilityRole: 'button',
      hitSlop: 16,
    });
  }
  return buttons.length > 0 ? buttons : undefined;
};

/**
 * Glass is blur. Offline is local-only UI on every hardware tier, so the Event
 * header keeps the plain icons; LOW hardware already gets an opaque capsule
 * fill from the glass material. An unknown network keeps the glass.
 */
const useEventHeaderGlass = () => useNetworkTier() !== 'NONE';

interface EventTopBarProps {
  onBack: () => void;
  /** Shows the Event rules button when set. */
  onRulesPress?: () => void;
  /** Shows the Event share button when set. */
  onSharePress?: () => void;
}

/**
 * The one-line top bar for an Event that is loading, failed to load, or is a
 * Game (whose Teams sit in their own header below it).
 */
export const EventTitleHeader = ({
  title,
  onBack,
  onRulesPress,
  onSharePress,
}: EventTopBarProps & { title?: string }) => {
  const isGlass = useEventHeaderGlass();
  return (
    <HeaderStandardGlass
      isGlass={isGlass}
      isFloating={false}
      includesTopInset
      title={title}
      titleProps={{
        testID: PredictEventScreenTestIds.TITLE,
        accessibilityRole: 'header',
        numberOfLines: 1,
      }}
      onBack={onBack}
      backButtonProps={{ testID: PredictEventScreenTestIds.BACK }}
      endButtonIconProps={eventHeaderEndButtons({ onRulesPress, onSharePress })}
    />
  );
};

/** Renders nothing once the image fails, so the bar drops the avatar. */
const EventAvatar = ({ imageUrl }: { imageUrl: string }) => {
  const tw = useTailwind();
  const [imageFailed, setImageFailed] = useState(false);

  if (imageFailed) {
    return null;
  }

  return (
    <ExpoImage
      testID={PredictEventScreenTestIds.IMAGE}
      source={imageUrl}
      recyclingKey={imageUrl}
      contentFit="cover"
      style={tw.style('h-10 w-10 rounded-lg')}
      onError={() => setImageFailed(true)}
      accessible={false}
    />
  );
};

/**
 * An Up/Down window's end time in place of the category, with the (i) button
 * that opens "How this market settles". The text keeps the description's own
 * style.
 */
const WindowEndDescription = ({
  endText,
  onInfoPress,
}: {
  endText: string;
  onInfoPress: () => void;
}) => (
  <Box className="flex-row items-center gap-1">
    <Text
      testID={PredictEventScreenTestIds.WINDOW_END}
      variant={TextVariant.BodySm}
      fontWeight={FontWeight.Medium}
      color={TextColor.TextAlternative}
    >
      {endText}
    </Text>
    <ButtonIcon
      iconName={IconName.Info}
      size={ButtonIconSize.Xs}
      iconProps={{ color: IconColor.IconAlternative }}
      accessibilityLabel={strings(
        'predict_next.up_down.settlement_info_accessibility_label',
      )}
      hitSlop={16}
      onPress={onInfoPress}
      testID={PredictEventScreenTestIds.WINDOW_INFO_BUTTON}
    />
  </Box>
);

/** The window an Up/Down Event's header shows in place of its category. */
export interface StandardEventHeaderWindow {
  /** The close of the window, as the backend sent it. */
  endsAt: string;
  /** Opens "How this market settles". */
  onInfoPress: () => void;
}

/**
 * The top bar of a standard Event: back, the Event image, the full title over
 * its category, and the Event share and rules buttons. The title never
 * truncates; the bar grows to fit it. An Up/Down window shows its end time (and
 * the settlement info button) where the category would be.
 */
export const StandardEventHeader = ({
  event,
  window: windowHeader,
  onBack,
  onRulesPress,
  onSharePress,
}: EventTopBarProps & {
  event: PredictEvent;
  window?: StandardEventHeaderWindow;
}) => {
  const isGlass = useEventHeaderGlass();
  // A close time that does not read as a date leaves the category in place.
  const windowEnd = windowHeader
    ? formatWindowEnd(windowHeader.endsAt)
    : undefined;
  return (
    <HeaderSubpageGlass
      testID={PredictEventScreenTestIds.STANDARD_HEADER}
      isGlass={isGlass}
      isFloating={false}
      includesTopInset
      className="h-auto min-h-14 justify-center bg-default"
      onBack={onBack}
      backButtonProps={{ testID: PredictEventScreenTestIds.BACK }}
      endButtonIconProps={eventHeaderEndButtons({ onRulesPress, onSharePress })}
      avatar={
        event.imageUrl ? (
          <EventAvatar key={event.imageUrl} imageUrl={event.imageUrl} />
        ) : undefined
      }
      title={event.title}
      titleProps={{
        variant: TextVariant.HeadingSm,
        testID: PredictEventScreenTestIds.TITLE,
        accessibilityRole: 'header',
      }}
      description={
        windowHeader && windowEnd ? (
          <WindowEndDescription
            endText={windowEnd}
            onInfoPress={windowHeader.onInfoPress}
          />
        ) : (
          formatEventCategory(event.category)
        )
      }
      descriptionProps={{ testID: PredictEventScreenTestIds.CATEGORY }}
    />
  );
};

interface GameTeamProps {
  team: PredictTeam;
  abbreviation: string;
  score?: string;
  selection: GameSelection;
  mirrored: boolean;
}

/** A Team: its helmet over its abbreviation. The score sits beside. */
const GameTeam = ({
  team,
  abbreviation,
  score,
  selection,
  mirrored,
}: GameTeamProps) => (
  <Box
    testID={PredictEventScreenTestIds.team(selection)}
    accessible
    accessibilityLabel={
      score === undefined ? team.name : `${team.name}, ${score}`
    }
    className="w-14 items-center gap-2"
  >
    <TeamLogo
      team={team}
      abbreviation={abbreviation}
      size="medium"
      flipped={mirrored}
      testID={PredictEventScreenTestIds.teamLogo(selection)}
      fallbackTestID={PredictEventScreenTestIds.teamLogoFallback(selection)}
    />
    <Text
      testID={PredictEventScreenTestIds.teamAbbreviation(selection)}
      variant={TextVariant.BodyXs}
      fontWeight={FontWeight.Bold}
      color={TextColor.TextAlternative}
      numberOfLines={1}
    >
      {abbreviation}
    </Text>
  </Box>
);

/** Read as part of its Team's label, so hidden from screen readers. */
const GameScore = ({
  score,
  selection,
}: {
  score?: string;
  selection: GameSelection;
}) =>
  score === undefined ? null : (
    <Text
      testID={PredictEventScreenTestIds.teamScore(selection)}
      variant={TextVariant.DisplayMd}
      fontWeight={FontWeight.Bold}
      className="shrink-0"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {score}
    </Text>
  );

/**
 * The short status indicator between the scores: LIVE, SCHEDULED, FINAL. Its
 * one line is all it is given, so a long word shrinks to fit the narrowest
 * supported width and ellipsizes past that instead of spilling over a score.
 */
const GameStatus = ({ label, isLive }: { label: string; isLive: boolean }) => (
  <Box className="flex-row items-center justify-center gap-1">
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
      adjustsFontSizeToFit
      minimumFontScale={0.8}
    >
      {label}
    </Text>
  </Box>
);

/**
 * Let the start time wrap rather than truncate it at larger text sizes.
 */
const GameStatusDetail = ({ metadata }: { metadata: string }) =>
  metadata ? (
    <Text
      testID={PredictEventScreenTestIds.GAME_METADATA}
      variant={TextVariant.BodyXs}
      fontWeight={FontWeight.Bold}
      color={TextColor.TextAlternative}
      className="text-center"
    >
      {metadata}
    </Text>
  ) : null;

export const GameEventHeader = ({ event }: { event: PredictEvent }) => {
  const game = getEventGame(event);
  if (!game) {
    return null;
  }

  const presentation = createGamePresentation(event, game);
  const order = getGameTeamOrder(game);
  // Live updates can omit scores. Keep the full row for the period and clock.
  const detailInColumn = game.status === 'scheduled' && !game.score;
  const detail = (
    <GameStatusDetail metadata={presentation.status.detail.metadata} />
  );
  const teamProps = (selection: GameSelection): GameTeamProps => {
    const { team, abbreviation } = presentation.teams[selection];
    return {
      team,
      abbreviation,
      score: game.score?.[selection],
      selection,
      mirrored: shouldMirrorTeamLogo(team, getMatchupSlot(order, selection)),
    };
  };

  // With the screen's 16px padding, the 56px Team columns put each 40px
  // helmet 40px from the screen edge. An 8px gap keeps the two Teams, their
  // scores and the status inside the narrowest supported width.
  return (
    <Box testID={PredictEventScreenTestIds.GAME_HEADER} className="gap-1 p-4">
      <Box className="flex-row items-center justify-between gap-2">
        <GameTeam {...teamProps(order[0])} />
        <GameScore score={game.score?.[order[0]]} selection={order[0]} />
        <Box
          testID={PredictEventScreenTestIds.GAME_STATUS_COLUMN}
          className="min-w-0 flex-1 gap-1"
        >
          <GameStatus
            label={presentation.status.detail.label}
            isLive={game.status === 'in_progress'}
          />
          {detailInColumn ? detail : null}
        </Box>
        <GameScore score={game.score?.[order[1]]} selection={order[1]} />
        <GameTeam {...teamProps(order[1])} />
      </Box>
      {detailInColumn ? null : detail}
    </Box>
  );
};
